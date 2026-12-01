"""세 동작을 차례로 수집한 뒤 MPS GPU 학습을 실행하는 안내 진입점.

각 단계는 전체 화면 미리보기를 바로 열고, 카메라 창에서 Space를 눌러 시작한다.
수집이 취소되거나 실패하면 멈춘다. 완료된 자료는 보존하며 자동으로 다시 촬영하지 않는다.
"""

from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
STEPS = [
    ("dice_throw", "주사위 던지기", "양손을 배 앞에서 준비한 뒤 아래에서 위로 한 번 던져 올리세요."),
    ("idle", "대기", "손을 내리거나 배 앞에 모으고 가만히 기다리세요."),
    ("other", "다른 움직임", "한 손 인사 7번, 한 손만 올리기 7번, 자세 바꾸기 6번을 순서대로 해주세요."),
]


def main():
    """설치·모델·GPU를 확인하고 동작별 20개 수집이 끝나면 학습 스크립트를 실행한다."""
    import cv2
    import mediapipe
    import torch

    if not (ROOT / "src/models/pose_landmarker_lite.task").exists():
        raise RuntimeError("Pose 모델이 없어요. npm run setup:pose를 먼저 실행하세요.")
    if not torch.backends.mps.is_available():
        raise RuntimeError("MPS GPU를 사용할 수 없어요. Python 환경과 macOS를 확인하세요.")
    print("Roll Together · 동작 수집과 학습", flush=True)
    print(f"OpenCV {cv2.__version__} · MediaPipe {mediapipe.__version__} · PyTorch {torch.__version__}", flush=True)
    print("GPU 준비 완료 · 동작별 3초 × 20개 · 총 60개", flush=True)
    print("각 구간은 준비 3초 뒤 시작합니다. Q·Esc로 중단할 수 있어요.", flush=True)
    for index, (label, title, instruction) in enumerate(STEPS, 1):
        print(f"\n{index}/3 · {title} ({label})", flush=True)
        print(instruction, flush=True)
        result = subprocess.run([
            sys.executable, str(ROOT / "scripts/record-gestures.py"),
            "--label", label, "--count", "20", "--seconds", "3",
            "--instruction", {
                "dice_throw": "주사위 던지기\n양손을 아래에서 위로\n시작하려면 SPACE",
                "idle": "대기\n손을 모으고 가만히\n시작하려면 SPACE",
                "other": "다른 움직임\n한 손 인사·한 손 들기·자세 변경\n시작하려면 SPACE",
            }[label],
        ], cwd=ROOT)
        if result.returncode != 0:
            print("수집을 중단했어요. 완료된 좌표는 저장되어 있으며 학습은 시작하지 않았어요.")
            return result.returncode
    print("\n세 동작 수집 완료 · Mac GPU 학습을 시작합니다.", flush=True)
    return subprocess.run([
        sys.executable, str(ROOT / "scripts/train-gestures.py"), "--device", "mps",
    ], cwd=ROOT).returncode


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (KeyboardInterrupt, EOFError):
        print("\n종료했어요.")
        sys.exit(2)
    except (ImportError, RuntimeError, OSError) as error:
        print(f"준비 오류: {error}", file=sys.stderr)
        sys.exit(1)
