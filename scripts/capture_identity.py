"""macOS 수집 도구의 앱 이름·Dock 아이콘을 설정한다. 다른 OS에서는 아무 작업도 하지 않는다.

이름 설정은 창 생성 전에, ready=True 아이콘 설정은 창 생성 후에 호출한다. PyObjC 미설치 또는 네이티브 API 실패는
수집을 막지 않고 stderr로만 알린다. 데이터나 사용자 시스템 설정은 변경하지 않는다.
"""
from pathlib import Path
import sys

APP_NAME = "Roll Together Capture"


def configure_capture_app(ready=False):
    """현재 프로세스 이름을 적용한다. ready=True는 Tk/OpenCV 생성 후에만 넘겨 Dock 아이콘을 설정한다."""
    if sys.platform != "darwin":
        return False
    try:
        from Foundation import NSBundle, NSProcessInfo
        from AppKit import NSApplication, NSImage
        NSBundle.mainBundle().infoDictionary()["CFBundleName"] = APP_NAME
        NSBundle.mainBundle().infoDictionary()["CFBundleDisplayName"] = APP_NAME
        NSProcessInfo.processInfo().setProcessName_(APP_NAME)
        if not ready:
            return True
        app = NSApplication.sharedApplication()
        icon = NSImage.alloc().initWithContentsOfFile_(str(Path(__file__).parent / "assets/capture-icon.png"))
        if icon:
            app.setApplicationIconImage_(icon)
        app.setActivationPolicy_(0)
        return True
    except Exception as error:
        print(f"수집 앱 표시 설정을 적용하지 못했어요: {error}", file=sys.stderr)
        return False
