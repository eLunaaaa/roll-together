"""macOS 수집기를 제품 이름의 로컬 앱 번들로 실행한다.

PrepareGestures.command가 호출한다. .roll-together 아래 런처/아이콘/venv 연결만
만들고 실행한다. Python이나 의존성을 복제하지 않아 기존 수집 환경을 그대로 쓴다.
다른 OS는 현재 인터프리터로 메뉴를 실행한다.
"""
from pathlib import Path
import os
import plistlib
import shlex
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def build_app():
    """현재 작업 경로에 맞는 앱 번들을 만들고 경로를 반환한다. 수집 데이터는 변경하지 않는다."""
    app=ROOT/".roll-together/Roll Together Capture.app"
    contents=app/"Contents";executables=contents/"MacOS";resources=contents/"Resources"
    executables.mkdir(parents=True,exist_ok=True);resources.mkdir(exist_ok=True)
    python=executables/"capture-python"
    python.unlink(missing_ok=True)
    python.symlink_to(ROOT/".venv-gesture/bin/python")
    shutil.copy(ROOT/".venv-gesture/pyvenv.cfg",contents/"pyvenv.cfg")
    library=contents/"lib"
    if not library.exists():library.symlink_to(ROOT/".venv-gesture/lib",target_is_directory=True)
    shutil.copy(ROOT/"scripts/assets/capture-icon.png",resources/"Capture.png")
    launcher=executables/"RollTogetherCapture"
    launcher.write_text("#!/bin/zsh\nexec "+shlex.quote(str(python))+" "+shlex.quote(str(ROOT/"scripts/prepare-gestures.py"))+"\n")
    launcher.chmod(0o755)
    (contents/"Info.plist").write_bytes(plistlib.dumps({
        "CFBundleName":"Roll Together Capture","CFBundleDisplayName":"Roll Together Capture",
        "CFBundleIdentifier":"local.rolltogether.capture","CFBundleExecutable":"RollTogetherCapture",
        "CFBundlePackageType":"APPL","CFBundleIconFile":"Capture.png","CFBundleVersion":"1",
        "NSCameraUsageDescription":"미니게임 학습용 관절 좌표 수집에 카메라를 사용합니다.",
        "NSHighResolutionCapable":True,
    }))
    return app


def main():
    """macOS는 LaunchServices로 제품 앱을 열고, 다른 OS는 직접 메뉴를 실행한다."""
    if sys.platform=="darwin":
        subprocess.run(["open","-a",str(build_app())],check=True)
    else:
        os.execv(sys.executable,[sys.executable,str(ROOT/"scripts/prepare-gestures.py")])


if __name__=="__main__":main()
