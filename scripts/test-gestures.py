"""동작과 학습 모델을 고르는 재사용 가능한 실시간 테스트 프로그램.

gesture-tests.json의 테스트 목록과 모델 폴더를 읽어 선택 화면을 만든다.
선택 후 내장 카메라에서 골격·예측 클래스·점수·검출 횟수를 표시한다.
Esc로 테스트를 끝내면 선택 화면으로 돌아오며 좌표나 영상은 저장하지 않는다.
"""

import argparse
import importlib.util
import json
from pathlib import Path
import sys
import tkinter as tk
from tkinter import ttk, messagebox

from gesture_test_runtime import load_model, create_test
from gesture_guides import BY_LABEL
from gesture_joint_profiles import PROFILES

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("gesture_capture",ROOT / "scripts/record-gestures.py")
capture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(capture)
LABELS = {label: profile["title"] for label,profile in BY_LABEL.items()}


def read_profiles(path):
    """등록 파일을 읽어 테스트 ID·이름과 필요한 설정을 검증한다."""
    config = json.loads(path.read_text(encoding="utf-8"))
    profiles = config["tests"]
    if config.get("schema_version") != 1 or not profiles:
        raise ValueError("테스트 목록이 비어 있거나 버전이 달라요.")
    ids = set()
    for profile in profiles:
        for key in ["id","title","instruction","target_class","model_glob","window_seconds","threshold"]:
            if key not in profile:
                raise ValueError(f"테스트 설정의 {key}가 없어요.")
        if profile["id"] in ids:
            raise ValueError("테스트 ID가 중복됐어요.")
        ids.add(profile["id"])
    return profiles


def list_models(profile):
    """설정의 경로에서 목표 동작을 포함한 유효 모델 목록을 최신 순으로 찾는다."""
    matches, rejected = [], []
    for path in sorted(ROOT.glob(profile["model_glob"]),reverse=True):
        try:
            model = load_model(path)
            create_test(model,profile).dispose()
            matches.append((path,model))
        except (ValueError,KeyError,TypeError,OSError) as error:
            rejected.append(f"{path.parent.name}: {error}")
    return matches,rejected


def run_camera(profile, model):
    """선택한 테스트를 웹캠에서 실행한다. Esc·Q·창 닫기는 선택 화면으로 복귀한다."""
    cv2 = capture.cv2
    camera, tracker, test = None, None, None
    try:
        cv2.namedWindow(capture.WINDOW,cv2.WINDOW_NORMAL)
        blank = capture.np.zeros((720,960,3),dtype=capture.np.uint8)
        cv2.imshow(capture.WINDOW,capture.preview_image(blank,"Model test","카메라 연결 중",False))
        cv2.waitKey(1)
        cv2.setWindowProperty(capture.WINDOW,cv2.WND_PROP_FULLSCREEN,cv2.WINDOW_FULLSCREEN)
        index,backend,name = capture.select_camera()
        camera = cv2.VideoCapture(index,backend)
        if not camera.isOpened():
            raise RuntimeError("내장 카메라를 열지 못했어요.")
        capture.warm_camera(camera)
        tracker = capture.PoseTracker()
        test = create_test(model,profile)
        while True:
            frame,sample = tracker.read(camera)
            result = test.update(sample)
            predicted = LABELS.get(result["predicted"],result["predicted"] or "준비")
            scores = " · ".join(f"{LABELS.get(label,label)} {score:.0%}" for label,score in result["scores"].items())
            center = f"{profile['title']} 테스트\n예측: {predicted}\n{result['message']}\n검출 {result['count']}회"
            preview = capture.preview_image(frame,f"Tracking: {sample['tracked_joints']}/6    R: reset",center,result["matched"])
            # 클래스 점수는 한글 폰트로 표시해 사용자 지정 라벨도 읽을 수 있게 한다.
            image = capture.Image.fromarray(cv2.cvtColor(preview,cv2.COLOR_BGR2RGB))
            draw = capture.ImageDraw.Draw(image)
            font,_ = capture.overlay_font(22)
            draw.rectangle((0,preview.shape[0]-105,preview.shape[1],preview.shape[0]),fill=(25,25,35))
            draw.text((18,preview.shape[0]-94),scores or profile["instruction"],font=font,fill="white")
            draw.text((18,preview.shape[0]-50),"R 초기화 · Esc/Q 선택 화면",font=font,fill="white")
            cv2.imshow(capture.WINDOW,cv2.cvtColor(capture.np.array(image),cv2.COLOR_RGB2BGR))
            key = cv2.waitKey(1) & 0xFF
            if key in (27,ord("q"),ord("Q")) or cv2.getWindowProperty(capture.WINDOW,cv2.WND_PROP_VISIBLE)<1:
                break
            if key in (ord("r"),ord("R")):
                test.reset()
    finally:
        if test is not None:
            test.dispose()
        if tracker is not None:
            tracker.close()
        if camera is not None:
            camera.release()
        cv2.destroyAllWindows()


def main():
    """테스트·모델 선택 메뉴를 열고 카메라 테스트 종료 후 같은 메뉴로 돌아온다."""
    parser = argparse.ArgumentParser(description="모델과 동작을 선택해 실시간 인식을 확인합니다.")
    parser.add_argument("--registry",type=Path,default=ROOT / "scripts/gesture-tests.json")
    args = parser.parse_args()
    profiles = read_profiles(args.registry)
    root = tk.Tk()
    root.title("Roll Together · 동작 테스트")
    root.geometry("680x400")
    root.minsize(600,370)
    root.configure(padx=24,pady=24)
    ttk.Label(root,text="동작 테스트",font=("",22,"bold")).pack(anchor="w",pady=(0,18))
    ttk.Label(root,text="테스트할 동작").pack(anchor="w")
    tests = ttk.Combobox(root,state="readonly",values=[profile["title"] for profile in profiles])
    tests.pack(fill="x",pady=(5,14))
    ttk.Label(root,text="학습 모델").pack(anchor="w")
    models = ttk.Combobox(root,state="readonly")
    models.pack(fill="x",pady=(5,12))
    info = tk.StringVar()
    ttk.Label(root,textvariable=info,wraplength=620).pack(anchor="w",pady=8)
    current = []

    def refresh(event=None):
        """선택 동작에 맞는 모델을 다시 찾아 메뉴와 상태 설명을 갱신한다."""
        current.clear()
        found,rejected = list_models(profiles[tests.current()])
        current.extend(found)
        models["values"] = [path.parent.name+" · "+PROFILES.get(model.get("preprocessing",{}).get("joint_profile"),{}).get("title","공통 관절") for path,model in current]
        if current:
            models.current(0)
            info.set(profiles[tests.current()]["instruction"] + "\n최근 3초를 계속 판정합니다. 시작 직후에는 3초 준비가 필요해요.")
        else:
            models.set("")
            info.set("선택한 동작의 학습 모델이 없어요." + ("\n"+rejected[0] if rejected else ""))

    def start():
        """선택한 모델을 로드한 상태로 카메라 테스트를 열고 종료하면 메뉴를 복원한다."""
        if models.current()<0:
            messagebox.showinfo("모델 선택","먼저 학습 모델을 준비해 주세요.",parent=root)
            return
        profile = profiles[tests.current()]
        model = current[models.current()][1]
        root.withdraw()
        root.update_idletasks()
        try:
            run_camera(profile,model)
        except capture.CaptureCancelled:
            pass
        except (ValueError,RuntimeError,OSError,capture.cv2.error) as error:
            root.deiconify()
            messagebox.showerror("테스트 오류",str(error),parent=root)
        finally:
            root.deiconify()

    tests.bind("<<ComboboxSelected>>",refresh)
    tests.current(0)
    ttk.Button(root,text="카메라로 테스트",command=start).pack(fill="x",pady=(12,6))
    ttk.Button(root,text="모델 목록 새로고침",command=refresh).pack(fill="x")
    refresh()
    root.mainloop()


if __name__ == "__main__":
    try:
        main()
    except (ValueError,KeyError,OSError,ImportError) as error:
        print(f"테스트 준비 오류: {error}",file=sys.stderr)
        sys.exit(1)
