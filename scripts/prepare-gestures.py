"""Roll Together 동작 수집 데스크톱 화면.

PrepareGestures.command에서 실행한다. 좌표 파일 현황을 읽어 완료 표시/선택을 분리하고,
선택한 라벨만 기존 수집기에 순차 전달한다. 원본 데이터는 덮어쓰지 않으며 학습은 실행하지 않는다.
화면 구성은 unslop by Damir Sokolovsky (@heydamir), CC BY 4.0 지침을 적용했다.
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
from gesture_inventory import inventory, pending_labels
from capture_identity import configure_capture_app

ROOT = Path(__file__).resolve().parents[1]
DATA_ROOT = ROOT / "data/gestures-party"
BG, SURFACE, INK, SECONDARY, LINE, ACCENT = "#f5f5f6", "#ffffff", "#25232b", "#666370", "#e5e3e9", "#5942aa"


class CaptureStudio:
    """메뉴 선택·예시·프로세스 수명을 관리한다. root는 Tk 창, data_root는 좌표 저장 루트다."""

    def __init__(self, root, data_root=DATA_ROOT):
        self.root, self.data_root = root, Path(data_root)
        self.labels = list(COLLECTION_GROUPS["전체 미니게임 동작"])
        self.rows = inventory(self.data_root, self.labels)
        self.chosen = pending_labels(self.rows, 20)
        self.current = self.labels[0]
        self.child, self.log, self.queue = None, None, []
        self.closing, self.stopping = False, False
        self.epoch = time.monotonic()
        root.title("Roll Together · 동작 데이터 수집")
        root.geometry("1120x824+80+80")
        root.minsize(1000, 760)
        root.configure(bg=BG)
        root.option_add("*Font", ("Apple SD Gothic Neo", 13))
        self.style = ttk.Style(root)
        self.style.theme_use("clam")
        self.style.configure("TFrame", background=BG)
        self.style.configure("TLabel", background=BG, foreground=INK, font=("Apple SD Gothic Neo",13))
        self.style.configure("TButton", padding=(12,8), background=SURFACE, foreground=INK, borderwidth=1, relief="flat",bordercolor=LINE,lightcolor=LINE,darkcolor=LINE)
        self.style.map("TButton", background=[("active","#eceaef")])
        self.style.configure("Primary.TButton", background=ACCENT, foreground="white", borderwidth=0)
        self.style.map("Primary.TButton", background=[("disabled","#d2cddd"),("active","#49358e")], foreground=[("disabled","#696372")])
        self.style.configure("Treeview", rowheight=36, font=("Apple SD Gothic Neo",13), background=SURFACE,
                             fieldbackground=SURFACE, foreground=INK, borderwidth=0)
        self.style.configure("Treeview.Heading", font=("Apple SD Gothic Neo",11), background=BG, foreground=SECONDARY, relief="flat")
        self.style.map("Treeview", background=[("selected","#eeebf7")],foreground=[("selected",INK)])
        self.style.configure("TCombobox", padding=8, fieldbackground=SURFACE,background=SURFACE,bordercolor=LINE,lightcolor=LINE,darkcolor=LINE,arrowcolor=SECONDARY)
        self.style.configure("TSpinbox", padding=8, fieldbackground=SURFACE,background=SURFACE,bordercolor=LINE,lightcolor=LINE,darkcolor=LINE,arrowsize=16)
        root.grid_columnconfigure(0, weight=1)
        root.grid_rowconfigure(1, weight=1)
        header = tk.Frame(root,bg=SURFACE,padx=24,pady=16)
        header.grid(row=0,column=0,sticky="ew")
        tk.Label(header,text="Roll Together",bg=SURFACE,fg=INK,font=("Apple SD Gothic Neo",18,"bold")).pack(side="left")
        tk.Label(header,text="동작 데이터 수집",bg=SURFACE,fg=SECONDARY,font=("Apple SD Gothic Neo",13)).pack(side="left",padx=20)
        self.summary=tk.Label(header,bg=SURFACE,fg=SECONDARY,font=("Apple SD Gothic Neo",12))
        self.summary.pack(side="right")
        body=ttk.Frame(root,padding=24)
        body.grid(row=1,column=0,sticky="nsew")
        body.grid_columnconfigure(1,weight=1)
        body.grid_rowconfigure(0,weight=1)
        left=ttk.Frame(body,width=368)
        left.grid(row=0,column=0,sticky="nsew",padx=(0,24))
        left.grid_columnconfigure(0,weight=1)
        left.grid_rowconfigure(3,weight=1)
        ttk.Label(left,text="수집할 동작",font=("Apple SD Gothic Neo",20)).grid(row=0,column=0,sticky="w",pady=(0,12))
        self.group=ttk.Combobox(left,state="readonly",values=["전체 미니게임 동작"]+[k for k in COLLECTION_GROUPS if k!="전체 미니게임 동작"],width=30)
        self.group.set("전체 미니게임 동작")
        self.group.grid(row=1,column=0,sticky="ew",pady=(0,12))
        tools=ttk.Frame(left)
        tools.grid(row=2,column=0,sticky="ew",pady=(0,12))
        ttk.Button(tools,text="미완료만 선택",command=self.select_pending).pack(side="left")
        ttk.Button(tools,text="선택 해제",command=self.clear_selection).pack(side="left",padx=(8,0))
        self.tree=ttk.Treeview(left,columns=("pick","title","count","done"),show="headings",selectmode="browse",height=11)
        for key,title,width in [("pick","선택",40),("title","동작",150),("count","구간",48),("done","현황",76)]:
            self.tree.heading(key,text=title)
            self.tree.column(key,width=width,stretch=key=="title",anchor="w" if key=="title" else "center")
        self.tree.grid(row=3,column=0,sticky="nsew")
        scrollbar=ttk.Scrollbar(left,orient="vertical",command=self.tree.yview)
        scrollbar.grid(row=3,column=1,sticky="ns")
        self.tree.configure(yscrollcommand=scrollbar.set)
        self.tree.bind("<Button-1>",self.click_row)
        self.tree.bind("<<TreeviewSelect>>",self.preview_selection)
        self.tree.bind("<space>",self.toggle_current)
        self.group.bind("<<ComboboxSelected>>",self.filter_rows)
        ttk.Label(left,text="완료는 목표 개수 기준 · 학습 품질 검사는 별도",foreground=SECONDARY,font=("Apple SD Gothic Neo",11)).grid(row=4,column=0,sticky="w",pady=(12,0))
        right=ttk.Frame(body)
        right.grid(row=0,column=1,sticky="nsew")
        right.grid_columnconfigure(0,weight=1)
        right.grid_rowconfigure(2,weight=1)
        self.title=ttk.Label(right,font=("Apple SD Gothic Neo",28))
        self.title.grid(row=0,column=0,sticky="w")
        self.games=ttk.Label(right,foreground=SECONDARY,wraplength=580,font=("Apple SD Gothic Neo",12))
        self.games.grid(row=1,column=0,sticky="w",pady=(8,16))
        self.preview=tk.Label(right,bg=SURFACE,bd=0)
        self.preview.grid(row=2,column=0,sticky="nsew")
        self.instruction=ttk.Label(right,wraplength=570,font=("Apple SD Gothic Neo",15))
        self.instruction.grid(row=3,column=0,sticky="w",pady=(16,8))
        self.meta=ttk.Label(right,foreground=SECONDARY,font=("Apple SD Gothic Neo",11))
        self.meta.grid(row=4,column=0,sticky="w")
        settings=ttk.Frame(root,padding=(24,16))
        settings.grid(row=2,column=0,sticky="ew")
        ttk.Label(settings,text="동작당 추가 구간").pack(side="left")
        self.count=ttk.Spinbox(settings,from_=1,to=200,width=5)
        self.count.set("20");self.count.pack(side="left",padx=(8,20))
        ttk.Label(settings,text="구간 길이(초)").pack(side="left")
        self.seconds=ttk.Spinbox(settings,from_=1,to=30,width=5)
        self.seconds.set("3");self.seconds.pack(side="left",padx=(8,20))
        ttk.Label(settings,text="예시: 처음 5개만 · 준비 2초 · H 동작 보기",foreground=SECONDARY,font=("Apple SD Gothic Neo",12)).pack(side="right")
        footer=tk.Frame(root,bg=SURFACE,padx=24,pady=16)
        footer.grid(row=3,column=0,sticky="ew")
        self.status=tk.Label(footer,text="선택한 동작만 새 세션에 추가해요",bg=SURFACE,fg=SECONDARY,font=("Apple SD Gothic Neo",12))
        self.status.pack(side="left")
        self.start=ttk.Button(footer,style="Primary.TButton",command=self.collect)
        self.start.pack(side="right")
        self.stop=ttk.Button(footer,text="수집 중단",command=self.stop_queue)
        self.stop.pack(side="right",padx=8)
        self.target=20
        self.render_rows()
        self.show_profile()
        root.protocol("WM_DELETE_WINDOW",self.close)
        root.after(80,self.animate)
        root.after(1500,self.refresh_disk)

    def visible_labels(self):
        """선택한 게임 필터의 라벨을 반환한다. 필터는 다른 게임에서 고른 체크를 지우지 않는다."""
        return list(COLLECTION_GROUPS[self.group.get()])

    def render_rows(self):
        """현황·선택 체크를 각 열에 갱신하고 현재 예시 행의 포커스를 보존한다."""
        self.tree.delete(*self.tree.get_children())
        for label in self.visible_labels():
            row=self.rows[label]
            done="✓ 완료" if row["count"]>=self.target else "일부 수집" if row["count"] else "미수집"
            self.tree.insert("","end",iid=label,values=("☑" if label in self.chosen else "☐",BY_LABEL[label]["title"],str(row["count"]),done))
        if self.current in self.tree.get_children():self.tree.selection_set(self.current)
        complete=sum(r["count"]>=self.target for r in self.rows.values())
        self.summary.configure(text=f"{complete} / {len(self.labels)} 동작 완료  ·  총 {sum(r['count'] for r in self.rows.values())}개 구간")
        self.start.configure(text=f"선택 {len(self.chosen)}개 수집",state="normal" if self.chosen and not self.child else "disabled")
        self.stop.configure(state="normal" if self.child else "disabled")

    def filter_rows(self,event=None):
        """게임 필터 변경 후 유효한 예시 행을 선택한다."""
        if self.current not in self.visible_labels():self.current=self.visible_labels()[0]
        self.render_rows();self.show_profile()

    def select_pending(self):
        """현재 게임에서 20개 미만인 동작만 선택한다. 완료 자료는 기본 재수집에서 제외한다."""
        if self.child:return
        self.chosen=pending_labels({k:self.rows[k] for k in self.visible_labels()},self.target)
        self.render_rows()

    def clear_selection(self):
        """사용자가 고른 대기 목록만 비운다. 저장된 좌표에는 접근하지 않는다."""
        if not self.child:self.chosen.clear();self.render_rows()

    def click_row(self,event):
        """선택 열을 클릭하면 체크만 바꾸고 다른 열은 예시를 고른다."""
        label=self.tree.identify_row(event.y)
        if not label:return
        self.current=label
        if self.tree.identify_column(event.x)=="#1":self.toggle_current()
        self.show_profile()

    def toggle_current(self,event=None):
        """현재 행을 Space 또는 선택 열 클릭으로 추가/제외한다. 수집 중에는 선택을 고정한다."""
        if self.child:return "break"
        if self.current in self.chosen:self.chosen.remove(self.current)
        else:self.chosen.add(self.current)
        self.render_rows()
        return "break"

    def preview_selection(self,event=None):
        """키보드/마우스로 선택한 행의 설명과 예시만 갱신한다."""
        rows=self.tree.selection()
        if rows and self.current!=rows[0]:self.current=rows[0];self.show_profile()

    def show_profile(self):
        """현재 프로필의 실제 사용 게임·지시·파일 수를 표시하고 예시 시계를 재시작한다."""
        profile=BY_LABEL[self.current];row=self.rows[self.current]
        self.title.configure(text=profile["title"])
        self.games.configure(text=profile["games"])
        self.instruction.configure(text=profile["instruction"])
        invalid=f" · 형식 오류 {row['invalid']}개 제외" if row["invalid"] else ""
        self.meta.configure(text=f"{self.current}  ·  저장 {row['count']}개{invalid}  ·  거울 방향 예시")
        self.epoch=time.monotonic()

    def animate(self):
        """예시 패널 크기에 맞춰 80ms 간격으로 안티앨리어싱한 관절 시범을 표시한다."""
        width=max(320,self.preview.winfo_width());height=max(240,self.preview.winfo_height())
        im=Image.new("RGB",(width*2,height*2),SURFACE)
        size=min(width,height)*2
        draw_demo(ImageDraw.Draw(im),((width*2-size)/2,0,size,height*2),BY_LABEL[self.current],((time.monotonic()-self.epoch)%3.6)/3,
                  ImageFont.truetype("/System/Library/Fonts/AppleSDGothicNeo.ttc",24))
        im=im.resize((width,height),Image.Resampling.LANCZOS)
        self.preview.image=ImageTk.PhotoImage(im)
        self.preview.configure(image=self.preview.image)
        self.root.after(80,self.animate)

    def refresh_disk(self):
        """외부/현재 수집의 새 저장을 주기적으로 읽는다. 사용자 체크는 완료돼도 임의 변경하지 않는다."""
        rows=inventory(self.data_root,self.labels)
        if rows!=self.rows:self.rows=rows;self.render_rows();self.show_profile()
        self.root.after(1500,self.refresh_disk)

    def collect(self):
        """입력 범위를 검증하고 현재 체크된 라벨만 순서가 고정된 대기열로 만든다."""
        if self.child:return
        try:
            self.repetitions,self.duration=int(self.count.get()),float(self.seconds.get())
            if not 1<=self.repetitions<=200 or not 1<=self.duration<=30:raise ValueError()
        except ValueError:
            messagebox.showinfo("수집 조건","추가 구간은 1~200개, 길이는 1~30초로 입력해 주세요",parent=self.root);return
        self.queue=[label for label in self.labels if label in self.chosen]
        self.stopping=False
        self.launch_next()

    def launch_next(self):
        """대기열 첫 라벨을 새 세션으로 실행한다. 카메라는 수집기에서 열며 Space 전에는 저장하지 않는다."""
        if not self.queue or self.stopping:
            self.status.configure(text="수집을 마쳤어요 · 저장된 구간을 확인해 주세요")
            self.render_rows();return
        label=self.queue.pop(0);self.current=label;self.show_profile()
        log_path=ROOT/".roll-together/gesture-capture.log";log_path.parent.mkdir(parents=True,exist_ok=True)
        try:
            self.log=log_path.open("w",encoding="utf-8")
            self.child=subprocess.Popen([sys.executable,"-u",str(ROOT/"scripts/record-gestures.py"),"--label",label,"--data-dir",str(self.data_root),"--count",str(self.repetitions),"--seconds",str(self.duration)],cwd=ROOT,stdout=self.log,stderr=subprocess.STDOUT)
        except OSError as error:
            if self.log:self.log.close()
            self.queue=[];self.child=None
            messagebox.showerror("수집 실행 오류",str(error),parent=self.root);self.render_rows();return
        self.status.configure(text=f"{BY_LABEL[label]['title']} · Space 시작 / H 일시정지·예시 / Q·Esc 종료 · 다음 {len(self.queue)}개")
        self.render_rows();self.root.after(200,self.poll)

    def poll(self):
        """수집 종료 시 현황을 다시 읽고 성공한 동작만 체크 해제한다. 취소/오류면 다음 동작을 열지 않는다."""
        code=self.child.poll()
        if code is None:self.root.after(200,self.poll);return
        self.child=None
        if self.log:self.log.close();self.log=None
        self.rows=inventory(self.data_root,self.labels)
        if code==0 and not self.stopping:self.chosen.discard(self.current)
        else:self.queue=[]
        if self.closing:self.root.destroy();return
        self.root.deiconify();self.root.lift();self.render_rows();self.show_profile()
        if code not in (0,2,130):
            detail=(ROOT/".roll-together/gesture-capture.log").read_text(encoding="utf-8",errors="replace")[-1800:]
            messagebox.showerror("수집 실행 오류",detail,parent=self.root)
        if code==0 and not self.stopping:self.root.after(400,self.launch_next)
        else:self.status.configure(text="수집 중단 · 완료된 구간은 보존했어요")

    def stop_queue(self):
        """현재 수집에 정상 중단 신호를 보내고 남은 대기열을 비운다. 파일은 삭제하지 않는다."""
        self.stopping=True;self.queue=[]
        if self.child:
            try:self.child.send_signal(signal.SIGINT)
            except ProcessLookupError:pass
        self.status.configure(text="수집을 정리하는 중이에요")

    def close(self):
        """진행 중인 수집을 먼저 정리한 뒤 창을 닫는다."""
        if self.child:self.closing=True;self.stop_queue()
        else:self.root.destroy()


def main():
    """macOS 제품 이름/아이콘을 적용하고 수집 메뉴 하나를 실행한다."""
    configure_capture_app()
    root=tk.Tk()
    configure_capture_app(ready=True)
    CaptureStudio(root)
    root.mainloop()


if __name__=="__main__":main()
