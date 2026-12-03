"""게임별 동작 예시를 먼저 보고 수집 조건을 고르는 데스크톱 진입점.

PrepareGestures.command가 실행한다. 메뉴는 카메라를 열지 않고 예시를 재생하며,
수집 버튼을 누르면 기존 record-gestures.py를 별도 프로세스로 실행한다.
게임별로 필요한 공통 라벨과 저장된 구간 수를 보여주며, 완료·취소 후 다음 동작을 고를 수 있다. 이미 학습한 주사위는 새 수집 목록에서 제외한다.
"""

import signal
import subprocess
import sys
import time
from pathlib import Path
import tkinter as tk
from tkinter import ttk, messagebox
from PIL import Image, ImageDraw, ImageFont, ImageTk
from gesture_guides import BY_LABEL, COLLECTION_GROUPS, draw_demo

ROOT = Path(__file__).resolve().parents[1]
DATA_ROOT = ROOT / "data/gestures-party"


def saved_count(label):
    """라벨 폴더의 저장 완료 좌표 파일 개수를 반환한다. 품질 검사는 학습 단계에서 수행한다."""
    return sum(1 for _ in (DATA_ROOT / label).glob("*/clip_*.json"))


def main():
    """예시 선택·조건 입력·수집 실행과 프로세스 종료를 같은 메뉴에서 관리한다."""
    root = tk.Tk()
    root.title("Roll Together · 동작 수집 준비")
    root.geometry("940x760")
    root.minsize(900,720)
    root.configure(background="#faf8ff",padx=24,pady=22)
    ttk.Label(root,text="게임 동작 수집",font=("",23,"bold")).pack(anchor="w")
    ttk.Label(root,text="동작을 고르고 예시를 따라 해 보세요. 주사위 학습은 완료됐어요. 새 동작은 3초씩 20회 모아요.").pack(anchor="w",pady=(6,16))
    columns = ttk.Frame(root)
    columns.pack(fill="both",expand=True)
    left, right = ttk.Frame(columns), ttk.Frame(columns)
    left.pack(side="left",fill="both",expand=True,padx=(0,22))
    right.pack(side="right",fill="both",expand=True)
    ttk.Label(left,text="게임 선택").pack(anchor="w")
    group = ttk.Combobox(left,state="readonly",values=list(COLLECTION_GROUPS),width=32)
    group.pack(fill="x",pady=(5,12))
    # 10종 전체의 공통 라벨을 기본으로 열어 추가 5종에만 수집이 제한되지 않게 한다.
    group.set("전체 미니게임 동작")
    profiles = [BY_LABEL[label] for label in COLLECTION_GROUPS[group.get()]]
    ttk.Label(left,text="수집할 동작").pack(anchor="w")
    select = ttk.Combobox(left,state="readonly",values=[profile["title"] for profile in profiles],width=32)
    select.pack(fill="x")
    select.current(0)
    info = tk.StringVar()
    ttk.Label(left,textvariable=info,wraplength=360,justify="left",font=("",13)).pack(fill="x",pady=16)
    ttk.Label(left,text="촬영 횟수").pack(anchor="w")
    count = ttk.Spinbox(left,from_=1,to=200,width=12)
    count.set("20")
    count.pack(anchor="w",pady=(5,12))
    ttk.Label(left,text="한 구간 길이(초)").pack(anchor="w")
    seconds = ttk.Spinbox(left,from_=1,to=30,width=12)
    seconds.set("3")
    seconds.pack(anchor="w",pady=(5,12))
    ttk.Label(left,text="매회 예시 3초 → 준비 2초 → 촬영 → 저장\n촬영창에서 Space 시작 · Q/Esc 중단",wraplength=360).pack(anchor="w",pady=8)
    preview = ttk.Label(right)
    preview.pack(fill="both",expand=True)
    ttk.Label(right,text="거울 방향 예시 · 왼손은 화면 왼쪽",anchor="center").pack(fill="x",pady=8)
    status = tk.StringVar(value="수집 시작을 누르면 노트북 웹캠을 열어요.")
    ttk.Label(root,textvariable=status,wraplength=820).pack(anchor="w",pady=(14,6))
    child = None
    capture_log = None
    log_path = ROOT / ".roll-together" / "gesture-capture.log"
    closing = False
    epoch = time.monotonic()
    path = "/System/Library/Fonts/AppleSDGothicNeo.ttc"
    font = ImageFont.truetype(path,20) if Path(path).exists() else ImageFont.load_default(size=20)

    def refresh(event=None):
        """선택한 동작의 종목·행동 지시·라벨을 표시하고 예시 진행을 처음으로 돌린다."""
        nonlocal epoch
        profile = profiles[select.current()]
        info.set(profile["games"]+"\n\n"+profile["instruction"]+"\n\n저장 라벨  "+profile["label"]+"\n저장된 구간 "+str(saved_count(profile["label"]))+"개 · 같은 동작은 게임끼리 공유해요.")
        epoch = time.monotonic()

    def select_group(event=None):
        """게임의 공통 라벨 목록으로 메뉴를 바꾼다. 선택한 라벨이 있으면 유지하고 예시를 갱신한다."""
        previous = profiles[select.current()]["label"]
        profiles[:] = [BY_LABEL[label] for label in COLLECTION_GROUPS[group.get()]]
        select["values"] = [profile["title"] for profile in profiles]
        labels = [profile["label"] for profile in profiles]
        select.current(labels.index(previous) if previous in labels else 0)
        refresh()

    def animate():
        """80ms마다 시범을 다시 그린다. 사용자 입력과 실제 카메라 좌표에는 접근하지 않는다."""
        image = Image.new("RGB",(370,390),"#faf8ff")
        draw_demo(ImageDraw.Draw(image),(0,0,370,390),profiles[select.current()],
                  ((time.monotonic()-epoch)%3.6)/3, font)
        preview.image = ImageTk.PhotoImage(image)
        preview.configure(image=preview.image)
        root.after(80,animate)

    def poll():
        """수집 프로세스가 끝나면 메뉴를 복원한다. 자동 학습은 호출 경로에 포함하지 않는다."""
        nonlocal child, capture_log
        code = child.poll()
        if code is None:
            root.after(200,poll)
            return
        child = None
        if capture_log:
            capture_log.close()
            capture_log = None
        if closing:
            root.destroy()
            return
        group.configure(state="readonly")
        select.configure(state="readonly")
        refresh()
        start.configure(state="normal")
        if code not in (0, 130):
            details = log_path.read_text(encoding="utf-8", errors="replace")[-2500:]
            messagebox.showerror("수집창 실행 오류", details or f"종료 코드: {code}", parent=root)
        root.deiconify()
        root.lift()
        status.set("수집 완료 · 다음 동작을 골라 주세요." if code == 0 else
                   "수집이 중단됐어요. 저장된 구간은 보존돼요. 오류 안내와 .roll-together/gesture-capture.log를 확인하세요.")

    def collect():
        """입력 범위를 검사하고 선택 라벨로만 수집기를 실행한다. 기본 카메라는 내장 FaceTime이다."""
        nonlocal child, capture_log
        if child is not None:
            return
        status.set("수집창을 여는 중이에요…")
        root.update_idletasks()
        try:
            repetitions, duration = int(count.get()), float(seconds.get())
            if not 1 <= repetitions <= 200 or not 1 <= duration <= 30:
                raise ValueError()
        except ValueError:
            messagebox.showinfo("수집 조건","횟수는 1~200의 정수, 길이는 1~30초로 입력해 주세요.",parent=root)
            return
        profile = profiles[select.current()]
        log_path.parent.mkdir(parents=True, exist_ok=True)
        try:
            capture_log = log_path.open("w", encoding="utf-8")
            child = subprocess.Popen([
                sys.executable,"-u",str(ROOT/"scripts/record-gestures.py"),"--label",profile["label"],
                "--data-dir",str(DATA_ROOT),
                "--count",str(repetitions),"--seconds",str(duration),
            ],cwd=ROOT,stdout=capture_log,stderr=subprocess.STDOUT)
        except OSError as error:
            if capture_log:
                capture_log.close()
                capture_log = None
            status.set("수집창 실행 실패")
            messagebox.showerror("수집창 실행 오류",str(error),parent=root)
            return
        group.configure(state="disabled")
        select.configure(state="disabled")
        start.configure(state="disabled")
        status.set(profile["title"]+" 수집창을 열었어요. 웹캠 구도를 확인하고 Space를 누르세요.")
        root.after(200,poll)

    def close():
        """수집 중이면 정상 중단 신호를 보내 세션 기록이 끝난 뒤 메뉴를 닫는다."""
        nonlocal closing
        if child is not None:
            closing = True
            try:
                child.send_signal(signal.SIGINT)
            except ProcessLookupError:
                pass
            status.set("완료된 구간을 정리하는 중이에요.")
        else:
            root.destroy()

    start = ttk.Button(root,text="선택한 동작 수집 시작",command=collect)
    start.pack(anchor="w",pady=8)
    group.bind("<<ComboboxSelected>>",select_group)
    select.bind("<<ComboboxSelected>>",refresh)
    root.protocol("WM_DELETE_WINDOW",close)
    refresh()
    animate()
    root.mainloop()


if __name__ == "__main__":
    main()
