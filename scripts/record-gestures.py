"""게임 동작 학습용 관절 좌표 시계열을 폴더별로 자동 분할 수집한다.

터미널에서 폴더 이름·횟수·구간 길이를 입력한다. 기본은 3초 좌표 구간 20개다.
전체 화면 미리보기에서 Space를 누르면 준비·시작·종료 안내와 함께 좌표를 순서대로 수집한다.
카메라에 관절점을 표시하고 손목·팔꿈치·어깨의 좌표와 시각을 JSON으로 저장한다.
화면은 좌우 반전해 표시하고 저장 좌표는 원래 카메라 기준을 유지한다.
"""

import argparse
import os
import subprocess
from functools import lru_cache
import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
import sys
import time
import uuid

from gesture_guides import BY_LABEL, draw_demo
from capture_identity import configure_capture_app

try:
    import cv2
    import mediapipe as mp
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont, ImageOps
except ImportError:
    raise SystemExit(
        "수집 도구 의존성 설치가 필요해요. 실행 안내는 README의 '동작 학습 데이터 수집'을 확인하세요."
    )

ROOT = Path(__file__).resolve().parents[1]
DATA_ROOT = ROOT / "data" / "gestures"
WINDOW = "Roll Together · 동작 데이터 수집"
CAPTURE_PROFILE = None
PREPARE_SECONDS = 2
AUTO_EXAMPLE_CLIPS = 5
MODEL = ROOT / "src" / "models" / "pose_landmarker_lite.task"
JOINTS = (
    (11, "left_shoulder"), (12, "right_shoulder"),
    (13, "left_elbow"), (14, "right_elbow"),
    (15, "left_wrist"), (16, "right_wrist"),
)
CONNECTIONS = ((11, 12), (11, 13), (13, 15), (12, 14), (14, 16))
VISIBILITY = 0.55
KST = timezone(timedelta(hours=9))


class HelpRequested(Exception):
    """현재 구간을 저장하지 않고 동작 예시 화면으로 이동한다."""


class CaptureCancelled(Exception):
    """Q·Esc 또는 창 닫기로 사용자가 수집을 중단했음을 전달한다."""


def ask_number(prompt, default, convert):
    """양수 입력을 반환한다. 빈 입력은 기본값, 변환 실패·무한값은 재입력을 요청한다.

    Args:
        prompt: 터미널에 표시할 설명.
        default: Enter만 눌렀을 때의 값.
        convert: int 또는 float 변환 함수.
    Returns:
        변환한 양수.
    """
    while True:
        raw = input(f"{prompt} [{default}]: ").strip()
        try:
            value = convert(raw or str(default))
            if value > 0 and math.isfinite(value):
                return value
        except ValueError:
            pass
        print("0보다 큰 숫자를 입력해 주세요.")


def ask_folder():
    """단일 폴더 이름을 입력받는다. 한글·영문·숫자·밑줄·하이픈을 허용한다."""
    while True:
        name = input("폴더 이름 [dice_throw]: ").strip() or "dice_throw"
        if re.fullmatch(r"[\w-]+", name, re.UNICODE):
            return name
        print("한글·영문·숫자·밑줄·하이픈으로 입력해 주세요.")


def select_camera(index=None):
    """macOS에서는 장치 이름으로 내장 FaceTime 카메라를 고르고 인덱스·백엔드·이름을 반환한다."""
    if sys.platform != "darwin":
        return (0 if index is None else index), cv2.CAP_ANY, "Webcam"
    devices = cv2.videoio_registry.enumerateDevices(cv2.CAP_AVFOUNDATION)
    if index is None:
        selected = next((device for device in devices if "facetime" in device.cam_name.lower()), None)
    else:
        selected = next((device for device in devices if device.cam_idx == index), None)
    if selected is None:
        available = ", ".join(f"{device.cam_idx}: {device.cam_name}" for device in devices)
        raise RuntimeError(f"내장 카메라를 찾지 못했어요. 연결된 장치: {available or '없음'}")
    return selected.cam_idx, selected.backend, selected.cam_name


def warm_camera(camera):
    """카메라가 첫 프레임을 내보낼 때까지 최대 10초 기다리며 준비 창을 갱신한다."""
    deadline = time.monotonic() + 10
    blank = np.zeros((720, 960, 3), dtype=np.uint8)
    while time.monotonic() < deadline:
        ok, frame = camera.read()
        if ok and frame is not None and frame.size:
            return
        try:
            show_preview(blank, "Waiting for camera", center="카메라 연결 중")
        except HelpRequested:
            show_full_example(CAPTURE_PROFILE)
            deadline = time.monotonic() + 10
        time.sleep(.05)
    raise RuntimeError("카메라가 영상을 보내지 않아요. 다른 앱의 카메라 사용과 권한을 확인하세요.")


class PoseTracker:
    """기존 Pose Lite 모델을 열고 카메라 프레임을 상체 관절 좌표와 미리보기로 변환한다."""

    def __init__(self):
        """VIDEO 모드 추론기를 만든다. 수집 전 모델이 준비되어야 한다."""
        if not MODEL.exists():
            raise RuntimeError("모델 파일이 없어요. 저장소에서 npm run setup:pose를 실행하세요.")
        options = mp.tasks.vision.PoseLandmarkerOptions(
            base_options=mp.tasks.BaseOptions(model_asset_path=str(MODEL)),
            running_mode=mp.tasks.vision.RunningMode.VIDEO,
            num_poses=1,
        )
        self.detector = mp.tasks.vision.PoseLandmarker.create_from_options(options)
        self.last_timestamp = -1

    def read(self, camera):
        """프레임을 추론해 골격 표시 이미지와 좌표 표본을 반환한다.

        표본의 camera_time은 monotonic 초다. 구간 저장 시 시작점 기준 ms로 바꾼다.
        미검출은 빈 image/world와 tracked_joints=0으로 기록한다.
        """
        ok, frame = camera.read()
        if not ok or frame is None or not frame.size:
            raise RuntimeError("카메라 영상을 읽지 못했어요. 연결과 다른 앱의 카메라 사용을 확인하세요.")
        camera_time = time.monotonic()
        timestamp = max(self.last_timestamp + 1, int(camera_time * 1000))
        self.last_timestamp = timestamp
        image = mp.Image(
            image_format=mp.ImageFormat.SRGB,
            data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB),
        )
        result = self.detector.detect_for_video(image, timestamp)
        landmarks = result.pose_landmarks[0] if result.pose_landmarks else []
        world = result.pose_world_landmarks[0] if result.pose_world_landmarks else []
        selected = []
        selected_world = []
        for index, name in JOINTS:
            if landmarks:
                point = landmarks[index]
                selected.append({
                    "id": index, "name": name, "x": point.x, "y": point.y, "z": point.z,
                    "visibility": point.visibility, "presence": point.presence,
                })
            if world:
                point = world[index]
                selected_world.append({
                    "id": index, "name": name, "x": point.x, "y": point.y, "z": point.z,
                })
        visible = sum(point["visibility"] >= VISIBILITY for point in selected)
        draw_tracking(frame, landmarks)
        return frame, {
            "camera_time": camera_time, "image": selected, "world": selected_world,
            "tracked_joints": visible,
        }

    def close(self):
        """추론기가 사용하는 모델 자원을 해제한다."""
        self.detector.close()


def draw_tracking(frame, landmarks):
    """카메라 이미지에 어깨·팔꿈치·손목 점과 연결선을 그린다. 좌표 데이터는 변경하지 않는다."""
    if not landmarks:
        return
    height, width = frame.shape[:2]
    for start, end in CONNECTIONS:
        a, b = landmarks[start], landmarks[end]
        if min(a.visibility, b.visibility) >= VISIBILITY:
            cv2.line(frame, (round(a.x * width), round(a.y * height)),
                     (round(b.x * width), round(b.y * height)), (120, 255, 150), 3)
    for index, _ in JOINTS:
        point = landmarks[index]
        if point.visibility >= VISIBILITY:
            color = (80, 210, 255) if index in (15, 16) else (255, 220, 120)
            cv2.circle(frame, (round(point.x * width), round(point.y * height)), 7, color, -1)


@lru_cache(maxsize=8)
def overlay_font(size):
    """중앙 안내 크기에 맞는 한글 폰트와 한글 지원 여부를 반환한다."""
    candidates = [
        "/System/Library/Fonts/AppleSDGothicNeo.ttc",
        "C:/Windows/Fonts/malgun.ttf",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
        "/usr/share/fonts/truetype/nanum/NanumGothic.ttf",
    ]
    path = next((path for path in candidates if Path(path).exists()), None)
    if path:
        return ImageFont.truetype(path, size), True
    return ImageFont.load_default(size=size), False


def wrapped_text(draw, text, at, font, fill, width, spacing=8):
    """한글을 포함한 문장을 픽셀 폭으로 줄바꿈한다. 반환값은 마지막 줄 아래 y 좌표다."""
    x, y = at
    line = ""
    for character in text + "\n":
        if character == "\n" or draw.textlength(line + character, font=font) > width:
            draw.text((x, y), line, font=font, fill=fill)
            y += font.size + spacing
            line = "" if character == "\n" else character
        else:
            line += character
    return y


def preview_image(frame, text, center, recording):
    """웹캠 복사본을 제품 프레임에 넣고 단계/추적/키 안내를 분리해 BGR 미리보기를 반환한다.

    출력은 1280×800이며 원본 프레임·저장 좌표를 바꾸지 않는다. 중앙에는 짧은
    준비/남은 시간만 두고, 긴 동작 설명은 오른쪽 패널에서 줄바꿈한다.
    """
    image = Image.new("RGB", (1280, 800), "#f5f5f6")
    draw = ImageDraw.Draw(image)
    regular, _ = overlay_font(20)
    small, _ = overlay_font(16)
    title_font, _ = overlay_font(28)
    large, _ = overlay_font(64)
    draw.rectangle((0, 0, 1280, 72), fill="#ffffff")
    draw.text((24, 22), "Roll Together", font=title_font, fill="#25232b")
    draw.text((244, 30), "동작 데이터 수집", font=small, fill="#666370")
    draw.text((1000, 28), "좌표만 저장 · 영상 저장 안 함", font=small, fill="#666370")
    camera = Image.fromarray(cv2.cvtColor(cv2.flip(frame, 1), cv2.COLOR_BGR2RGB))
    camera = ImageOps.contain(camera, (888, 500))
    draw.rounded_rectangle((24, 104, 912, 604), radius=16, fill="#25232b")
    image.paste(camera, (24 + (888-camera.width)//2, 104 + (500-camera.height)//2))
    draw = ImageDraw.Draw(image)
    profile = CAPTURE_PROFILE
    phase = "좌표 수집 중" if recording else "동작 예시" if text.startswith("Example") else "저장 완료" if "SAVED" in text else "준비" if "준비" in center else "시작 대기"
    draw.rounded_rectangle((936, 104, 1256, 604), radius=16, fill="#ffffff")
    draw.text((960, 128), phase, font=small, fill="#5942aa")
    wrapped_text(draw, profile["title"] if profile else "관절 좌표 수집", (960, 168), title_font, "#25232b", 268)
    wrapped_text(draw, profile["instruction"] if profile else center, (960, 264), regular, "#666370", 268)
    draw.line((960, 448, 1232, 448), fill="#e5e3e9", width=1)
    draw.text((960, 472), "어깨 · 팔꿈치 · 손목", font=small, fill="#25232b")
    draw.text((960, 508), "양팔이 화면 안에 보이게 앉아요", font=small, fill="#666370")
    draw.text((960, 556), "거울 방향 미리보기", font=small, fill="#666370")
    # 카운트 숫자만 몸 위에 표시한다. 긴 사용 지시는 카메라를 가리지 않는다.
    number = center.split("\n")[-1].replace("준비 ", "")
    if number.replace(".", "", 1).isdigit():
        bounds = draw.textbbox((0,0),number,font=large)
        w = bounds[2]-bounds[0]
        draw.rounded_rectangle((468-w/2-24,288,468+w/2+24,392),radius=16,fill="#25232b")
        draw.text((468-w/2,300),number,font=large,fill="#ffffff")
    draw.rounded_rectangle((24, 628, 1256, 704), radius=12, fill="#ffffff")
    draw.text((48, 648), phase, font=regular, fill="#5942aa" if recording else "#25232b")
    # 기존 추적 수/클립 번호를 유지하되 화면 아래의 한 줄로 모은다.
    draw.text((216, 652), text, font=small, fill="#666370")
    draw.text((24, 744), "SPACE  시작", font=small, fill="#25232b")
    draw.text((208, 744), "H  동작 보기 / 일시정지    Q / ESC  종료", font=small, fill="#666370")
    draw.text((936, 744), "예시: 처음 5개만 · 준비 2초", font=small, fill="#666370")
    return cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)


def show_preview(frame, text, recording=False, center=""):
    """전체 화면에 안내를 표시한다. H는 도움말 예외, Q/Esc/창 닫기는 종료 예외를 전달한다."""
    cv2.imshow(WINDOW, preview_image(frame, text, center, recording))
    key = cv2.waitKey(1) & 0xFF
    if key in (27, ord("q"), ord("Q")) or cv2.getWindowProperty(WINDOW, cv2.WND_PROP_VISIBLE) < 1:
        raise CaptureCancelled()
    if key in (ord("h"), ord("H")):
        raise HelpRequested()
    return key


def wait_to_start(camera, tracker, instruction="시작하려면 SPACE", camera_name="Webcam"):
    """실시간 관절 추적을 보여주고 Space를 누르면 수집 준비 단계로 돌아간다."""
    while True:
        frame, sample = tracker.read(camera)
        name = camera_name.replace("카메라", "camera")
        status = f"{name} | Tracking: {sample['tracked_joints']}/6    SPACE: start"
        try:
            if show_preview(frame, status, center=instruction) == 32:
                return
        except HelpRequested:
            show_full_example(CAPTURE_PROFILE)


def show_example(camera, tracker, profile, number, count):
    """초기 5개 구간 전에 3초 예시를 보여준다. 이 단계의 실제 좌표는 저장하지 않는다."""
    started = time.monotonic()
    while time.monotonic() - started < 3:
        frame, _ = tracker.read(camera)
        elapsed = time.monotonic() - started
        preview = preview_image(frame, f"Example {number}/{count}", "먼저 동작을 봐 주세요", False)
        image = Image.fromarray(cv2.cvtColor(preview, cv2.COLOR_BGR2RGB))
        draw = ImageDraw.Draw(image)
        width, height = image.size
        font, _ = overlay_font(22)
        # 예시도 같은 카메라 영역을 사용해 단계 전환 때 레이아웃이 바뀌지 않는다.
        draw.rounded_rectangle((24,104,912,604),radius=16,fill="#ffffff")
        draw_demo(draw, (218,112,500,480), profile, elapsed/3, font)
        preview = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
        cv2.imshow(WINDOW, preview)
        key = cv2.waitKey(1) & 0xFF
        if key in (27, ord("q"), ord("Q")) or cv2.getWindowProperty(WINDOW, cv2.WND_PROP_VISIBLE) < 1:
            raise CaptureCancelled()
        if key in (ord("h"),ord("H")):
            raise HelpRequested()


def show_full_example(profile):
    """H키 도움말에서 전체 화면 동작을 반복한다. 좌표를 읽거나 저장하지 않는다.

    Space/H는 복귀, Q/Esc/창 닫기는 수집 종료다. 복귀 후 호출부가 현재 구간을
    준비부터 재시도하므로 도움말 전후 표본이 한 파일에 섞이지 않는다.
    """
    started = time.monotonic()
    while True:
        image = Image.new("RGB", (1280, 800), "#f5f5f6")
        draw = ImageDraw.Draw(image)
        title, _ = overlay_font(28)
        font, _ = overlay_font(20)
        draw.text((32,24), "수집 일시정지 · 동작 다시 보기",font=title,fill="#25232b")
        if profile:
            draw_demo(draw, (340,80,600,580), profile, ((time.monotonic()-started)%3.6)/3, font)
            draw.text((32,680),profile["title"],font=title,fill="#5942aa")
            wrapped_text(draw,profile["instruction"],(32,724),font,"#666370",840)
        else:
            draw.text((32,240),"자세를 확인한 뒤 수집을 이어가세요",font=title,fill="#25232b")
        draw.text((920,724),"SPACE / H  수집 이어가기",font=font,fill="#25232b")
        draw.text((920,760),"Q / ESC  수집 종료",font=font,fill="#666370")
        cv2.imshow(WINDOW,cv2.cvtColor(np.array(image),cv2.COLOR_RGB2BGR))
        key=cv2.waitKey(30)&0xFF
        if key in (27,ord("q"),ord("Q")) or cv2.getWindowProperty(WINDOW,cv2.WND_PROP_VISIBLE)<1:
            raise CaptureCancelled()
        if key in (32,ord("h"),ord("H")):
            return


def countdown(camera, tracker, number, count, title=""):
    """해당 좌표 구간의 수집 전에 2초 동안 골격과 카운트다운을 표시한다."""
    deadline = time.monotonic() + PREPARE_SECONDS
    while time.monotonic() < deadline:
        frame, sample = tracker.read(camera)
        remaining = max(1, math.ceil(deadline - time.monotonic()))
        status = f"{number}/{count}   Tracking: {sample['tracked_joints']}/6"
        show_preview(frame, status, center=f"{title}\n준비 {remaining}")


def save_json(destination, value):
    """JSON을 임시 파일에 쓴 뒤 교체해 완료된 데이터가 부분 파일로 남는 것을 막는다."""
    temporary = destination.with_suffix(".tmp.json")
    try:
        temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)


def record_clip(camera, tracker, destination, seconds, number, count, label):
    """정해진 시간 동안 좌표와 시각을 모아 구간 JSON과 요약을 저장한다.

    Args:
        camera: 열린 cv2.VideoCapture.
        tracker: 상체 관절 추론기.
        destination: 새 구간 JSON 경로.
        seconds: 수집 길이(초).
        number: 현재 구간 번호.
        count: 전체 구간 수.
        label: 폴더 이름으로 지정한 정답 라벨.
    Returns:
        파일 이름, 표본 수, 추적 비율과 수집 시각을 담은 요약 dict.
    Raises:
        CaptureCancelled: 사용자 중단. 진행 중인 구간은 저장하지 않는다.
        RuntimeError: 카메라 오류 또는 빈 구간.
    """
    if destination.exists():
        raise RuntimeError(f"이미 저장된 파일이 있어요: {destination}")
    started_at = datetime.now(KST).isoformat(timespec="seconds")
    started = time.monotonic()
    samples = []
    while time.monotonic() - started < seconds:
        frame, sample = tracker.read(camera)
        elapsed = sample.pop("camera_time") - started
        if elapsed >= seconds:
            break
        sample["t_ms"] = round(elapsed * 1000, 3)
        samples.append(sample)
        remaining = max(0, seconds - (time.monotonic() - started))
        center = f"{remaining:.1f}"
        status = f"{number}/{count}   Tracking: {sample['tracked_joints']}/6"
        if sample["tracked_joints"] < len(JOINTS):
            status += "   Keep both arms in view"
        show_preview(frame, status, recording=True, center=center)
    if not samples:
        raise RuntimeError("수집된 좌표 표본이 없어요. 카메라와 추론 속도를 확인하세요.")
    tracked = sum(sample["tracked_joints"] == len(JOINTS) for sample in samples)
    entry = {
        "file": destination.name, "label": label, "started_at": started_at,
        "duration_seconds": seconds, "sample_count": len(samples),
        "fully_tracked_samples": tracked,
        "tracking_ratio": round(tracked / len(samples), 4),
    }
    save_json(destination, {**entry, "schema_version": 1, "samples": samples})
    return entry


def show_end(camera, tracker, number, count):
    """저장 피드백을 0.35초 표시한다. 마지막 구간은 2초 표시하며 H 도움말도 받을 수 있다."""
    last = number == count
    deadline = time.monotonic() + (2 if last else .35)
    while time.monotonic() < deadline:
        frame, _ = tracker.read(camera)
        try:
            show_preview(frame, f"{number}/{count}   SAVED",center="전체 촬영 완료" if last else "촬영 종료")
        except HelpRequested:
            show_full_example(CAPTURE_PROFILE)
            return


def save_session(directory, session):
    """설정·완료 목록을 임시 JSON에 쓴 뒤 교체해 중간 저장 실패에 대비한다."""
    save_json(directory / "session.json", session)


def collect(camera, tracker, directory, session):
    """시작 입력을 받은 뒤 준비·좌표 수집·기록을 지정 횟수만큼 반복한다.

    중단 시 완료된 구간은 보존하고 세션 상태를 기록한다. 카메라·창은 호출자가 해제한다.
    """
    try:
        print("미리보기에서 구도를 확인하고 Space를 누르면 시작합니다. Q·Esc로 중단할 수 있어요.")
        wait_to_start(camera, tracker, session.get("instruction", "시작하려면 SPACE"), session.get("camera_name", "Webcam"))
        session["status"] = "recording"
        profile = session.get("guide")
        for number in range(1, session["requested_count"] + 1):
            automatic_example = bool(profile) and number <= AUTO_EXAMPLE_CLIPS
            while True:
                try:
                    if automatic_example:
                        show_example(camera, tracker, profile, number, session["requested_count"])
                    countdown(camera, tracker, number, session["requested_count"], profile["title"] if profile else "")
                    entry = record_clip(
                        camera, tracker, directory / f"clip_{number:03d}.json",
                        session["clip_seconds"], number, session["requested_count"], session["label"],
                    )
                    break
                except HelpRequested:
                    # 중단한 미저장 표본은 버리고 같은 구간 번호를 준비부터 다시 수집한다.
                    show_full_example(profile)
                    automatic_example = False
            if profile:
                entry["guide_version"] = profile["version"]
            session["clips"].append(entry)
            save_session(directory, session)
            print(f"저장 {number}/{session['requested_count']} · {entry['file']}")
            if entry["tracking_ratio"] < .8:
                print("관절이 충분히 잡히지 않은 구간이에요. tracking_ratio를 확인하세요.")
            show_end(camera, tracker, number, session["requested_count"])
        session["status"] = "completed"
    except (CaptureCancelled, KeyboardInterrupt):
        session["status"] = "completed" if len(session["clips"]) == session["requested_count"] else "cancelled"
        print("\n수집을 중단했어요. 완료된 좌표 구간은 저장되어 있어요.")
    except Exception as error:
        session["status"] = "failed"
        session["error"] = str(error)
        raise
    finally:
        session["finished_at"] = datetime.now(KST).isoformat(timespec="seconds")
        save_session(directory, session)


def main():
    """수집 조건을 입력받고 기본 웹캠을 열어 수집한다. 종료 시 장치와 창을 해제한다."""
    global CAPTURE_PROFILE
    configure_capture_app()
    print("Roll Together · 관절 좌표 데이터 수집")
    print("폴더 예시: dice_throw(주사위), idle(대기), other(다른 움직임)")
    parser = argparse.ArgumentParser(description="전체 화면에서 관절 좌표 구간을 수집합니다.")
    parser.add_argument("--data-dir", type=Path, default=DATA_ROOT, help="라벨 폴더를 만들 데이터 경로.")
    parser.add_argument("--camera", type=int, help="카메라 인덱스. Mac 기본값은 내장 FaceTime 카메라.")
    parser.add_argument("--instruction", default="시작하려면 SPACE", help="준비 화면 중앙의 동작 안내.")
    parser.add_argument("--label", help="폴더 이름. 생략하면 입력받습니다.")
    parser.add_argument("--count", type=int, help="수집 횟수. 생략하면 입력받습니다.")
    parser.add_argument("--seconds", type=float, help="구간 길이(초). 생략하면 입력받습니다.")
    args = parser.parse_args()
    if args.label is not None and not re.fullmatch(r"[\w-]+", args.label, re.UNICODE):
        parser.error("폴더 이름은 한글·영문·숫자·밑줄·하이픈으로 입력하세요.")
    if args.count is not None and args.count < 1:
        parser.error("횟수는 양수여야 합니다.")
    if args.seconds is not None and (not math.isfinite(args.seconds) or args.seconds <= 0):
        parser.error("구간 길이는 양수여야 합니다.")
    label = args.label if args.label is not None else ask_folder()
    count = args.count if args.count is not None else ask_number("촬영 횟수", 20, int)
    seconds = args.seconds if args.seconds is not None else ask_number("좌표 구간 한 개의 길이(초)", 3, float)
    profile = BY_LABEL.get(label)
    CAPTURE_PROFILE = profile
    if profile and args.instruction == "시작하려면 SPACE":
        args.instruction = profile["title"] + "\n" + profile["instruction"] + "\n시작하려면 SPACE"
    camera = None
    tracker = None
    try:
        # 장치 권한과 모델 로딩을 기다리는 동안에도 창을 먼저 보여준다.
        cv2.namedWindow(WINDOW, cv2.WINDOW_NORMAL)
        configure_capture_app(ready=True)
        cv2.imshow(WINDOW, preview_image(np.zeros((720, 960, 3), dtype=np.uint8),
                                        "Roll Together", "카메라 연결 중", False))
        cv2.waitKey(1)
        # 에이전트/백그라운드 터미널에서 실행해도 수집창이 다른 앱 뒤에 숨지 않게 한다.
        # 자동화 권한이 없으면 창 실행은 계속하고 오류는 실행 로그에 남긴다.
        if sys.platform == "darwin":
            try:
                subprocess.run(["osascript", "-e",
                    f'tell application "System Events" to set frontmost of first process whose unix id is {os.getpid()} to true'],
                    timeout=3, check=False)
            except (OSError, subprocess.TimeoutExpired) as error:
                print(f"창 앞으로 가져오기 실패(수집은 계속): {error}", flush=True)
        cv2.setWindowProperty(WINDOW, cv2.WND_PROP_FULLSCREEN, cv2.WINDOW_FULLSCREEN)
        camera_index, camera_backend, camera_name = select_camera(args.camera)
        print(f"선택한 카메라: {camera_name} (장치 {camera_index})", flush=True)
        camera = cv2.VideoCapture(camera_index, camera_backend)
        if not camera.isOpened():
            raise RuntimeError("웹캠을 열지 못했어요. 터미널의 카메라 권한과 장치 연결을 확인하세요.")
        warm_camera(camera)
        tracker = PoseTracker()
        session_id = datetime.now(KST).strftime("%Y%m%d_%H%M%S") + "_" + uuid.uuid4().hex[:8]
        directory = args.data_dir / label / session_id
        directory.mkdir(parents=True, exist_ok=False)
        session = {
            "label": label, "guide": profile, "example_seconds": 3 if profile else 0, "auto_example_clips": AUTO_EXAMPLE_CLIPS if profile else 0, "help_key": "H", "instruction": args.instruction, "requested_count": count, "clip_seconds": seconds,
            "prepare_seconds": PREPARE_SECONDS, "camera_index": camera_index, "camera_name": camera_name,
            "schema_version": 1, "model": MODEL.name, "image_mirrored": False,
            "joint_ids": {str(index): name for index, name in JOINTS},
            "visibility_threshold": VISIBILITY,
            "coordinates": {
                "image": "Normalized camera coordinates; y increases downward; z is model-relative depth",
                "world": "Estimated metres, origin at hip midpoint",
                "time": "t_ms is elapsed capture time since this clip started",
            },
            "status": "waiting", "clips": [],
        }
        save_session(directory, session)
        print(f"저장 위치: {directory}")
        collect(camera, tracker, directory, session)
        print(f"완료된 좌표 구간: {len(session['clips'])}개")
        return session["status"] == "completed"
    finally:
        if tracker is not None:
            tracker.close()
        if camera is not None:
            camera.release()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    try:
        sys.exit(0 if main() else 2)
    except (KeyboardInterrupt, EOFError, CaptureCancelled):
        print("\n종료했어요.")
        sys.exit(2)
    except Exception as error:
        print(f"수집 오류: {error}", file=sys.stderr)
        sys.exit(1)
