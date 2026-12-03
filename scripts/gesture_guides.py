"""수집 메뉴와 구간별 예시 화면이 함께 쓰는 동작 정의·게임별 수집 목록과 애니메이션.

관절 모델과 독립적인 0~1 좌표의 상체 시범을 만든다. 좌우 반전 웹캠과 같은
방향으로 왼손은 화면 왼쪽에 그리며, 기존 수집 JSON의 라벨은 유지한다.
"""

import math

# 팔은 어깨→팔꿈치→손목 순서다. 시범의 좌표는 저장하는 실제 관절 데이터와 별개다.
DOWN = (.25, .66, .29, .80)
UP = (.19, .35, .25, .15)
SIDE = (.16, .43, .04, .43)


def guide(label, title, instruction, games, motion):
    """라벨·한글 안내·사용 종목·시범 종류를 한 개의 수집 프로필로 반환한다."""
    return dict(label=label, title=title, instruction=instruction, games=games, motion=motion, version=1)


PROFILES = [
    guide("dice_throw", "주사위 던지기", "양손을 배 앞에서 위로 한 번 던져 올린 뒤 편하게 내려요.",
          "보드 주사위", "throw"),
    guide("left_raise", "왼손 들기", "오른손은 내리고 왼손만 올려요. 올린 자세를 끝까지 유지해요.",
          "깃발 청기 · 낚아채기 · 숨바꼭질 1번", "left"),
    guide("right_raise", "오른손 들기", "왼손은 내리고 오른손만 올려요. 올린 자세를 끝까지 유지해요.",
          "깃발 홍기 · 낚아채기 · 사진 · 숨바꼭질 4번", "right"),
    guide("both_raise", "양손 들기", "양손을 함께 어깨 위로 올리고 끝까지 유지해요.",
          "양쪽 깃발 · 만세 사진 · 숨바꼭질 2번 · 눈싸움 확정", "both"),
    guide("arms_spread", "양팔 벌리기", "양팔을 어깨 높이로 옆으로 펴고 끝까지 유지해요.",
          "포즈 사진관", "spread"),
    guide("tilt_left", "왼쪽으로 기울이기", "왼쪽 어깨를 낮추고 몸을 살짝 기울인 채 유지해요.",
          "퍼팅 · 운석 피하기 · 탑 균형 · 눈싸움 왼쪽", "tilt_left"),
    guide("tilt_right", "오른쪽으로 기울이기", "오른쪽 어깨를 낮추고 몸을 살짝 기울인 채 유지해요.",
          "퍼팅 · 운석 피하기 · 탑 균형 · 눈싸움 오른쪽", "tilt_right"),
    guide("alternate_mine", "교대 채굴", "왼손 올리기 → 양손 내리기 → 오른손 올리기를 반복해요.",
          "교대 채굴장", "alternate"),
    guide("right_chop", "오른손 내려치기", "오른손을 어깨 위로 준비했다가 아래로 한 번 내려쳐요.",
          "리듬 도마", "chop"),
    guide("snow_charge", "눈덩이 충전", "양손을 옆으로 벌렸다가 배 앞에 모으는 동작을 반복해요.",
          "눈덩이 한 방 충전", "charge"),
    guide("idle", "대기", "양쪽 어깨를 수평으로 맞추고 두 손은 어깨 아래에 편하게 둬요.",
          "수평 유지 · 숨바꼭질 3번 · 눈싸움 가운데", "idle"),
    guide("other", "기타 움직임", "손은 어깨 아래에서 가볍게 흔들고 얼굴 만지기, 자세 고치기를 해요.",
          "오인식 방지", "other"),
]
BY_LABEL = {profile["label"]: profile for profile in PROFILES}

# 같은 클래스는 여러 게임에서 공유한다. 이미 저장한 자료 수는 메뉴에서 공통 경로로 조회한다.
COLLECTION_GROUPS = {
    "추가 5종 전체": ("right_chop", "snow_charge", "tilt_left", "tilt_right",
                   "left_raise", "right_raise", "both_raise", "idle", "other"),
    "우주 운석 피하기": ("tilt_left", "tilt_right", "idle", "other"),
    "리듬 도마": ("right_chop", "idle", "other"),
    "흔들흔들 탑 쌓기": ("tilt_left", "tilt_right", "idle", "other"),
    "어디 숨었게?": ("left_raise", "both_raise", "idle", "right_raise", "other"),
    "눈덩이 한 방!": ("snow_charge", "tilt_left", "tilt_right", "idle", "both_raise", "other"),
    "전체 미니게임 동작": tuple(profile["label"] for profile in PROFILES if profile["label"] != "dice_throw"),
}
BY_LABEL["snow_charge"]["version"] = 2


def pose_at(profile, progress):
    """동작과 0~1 진행률에서 거울 방향 상체 관절 사전을 반환한다. 파일·장치는 사용하지 않는다."""
    motion = profile["motion"]
    progress = min(1, max(0, progress))
    lifted = min(1, max(0, (progress - .18) / .28))
    # 정적 포즈도 준비 자세에서 목표로 이동하는 과정을 보여준다.
    base = DOWN
    left, right = DOWN, DOWN
    if motion in ("throw", "both", "left"):
        left = UP
    if motion in ("throw", "both", "right"):
        right = UP
    if motion == "throw":
        # 양손 유지와 구분되도록 던진 뒤 손을 내려 한 구간 안에 동작을 끝낸다.
        lifted = min(lifted, max(0, (1-progress)/.25))
    if motion == "chop":
        right = UP
        lifted = 1-min(1,max(0,(progress-.38)/.18))
    if motion == "charge":
        base = (.32,.56,.43,.68)
        left = right = (.16,.56,.10,.68)
        lifted = math.sin(progress*math.pi*2)**2
    if motion == "spread":
        left = right = SIDE
    if motion == "alternate":
        phase = progress * 3
        left = UP if phase < 1.5 else DOWN
        right = UP if phase >= 1.5 else DOWN
        lifted = math.sin((phase % 1.5) / 1.5 * math.pi) ** 2
    if motion == "other":
        left = (.25, .56, .19 + .055 * math.sin(progress * 22), .62)
    points = {"head": (.5, .29), "hip": (.5, .76), "ls": (.35, .43), "rs": (.65, .43)}
    for side, target in (("l", left), ("r", right)):
        values = [a + (b-a)*lifted for a,b in zip(base, target)]
        ex, ey, wx, wy = values
        points[side+"e"] = (ex if side == "l" else 1-ex, ey)
        points[side+"w"] = (wx if side == "l" else 1-wx, wy)
    if motion.startswith("tilt_"):
        angle = lifted * (.20 if motion == "tilt_right" else -.20)
        cosine, sine = math.cos(angle), math.sin(angle)
        points = {key: (.5+(x-.5)*cosine-(y-.65)*sine,
                        .65+(x-.5)*sine+(y-.65)*cosine) for key,(x,y) in points.items()}
    return points


def draw_demo(draw, box, profile, progress, font):
    """Pillow 그리기 객체와 사각 영역에 움직이는 상체·흰 손·좌우 이름을 그린다."""
    x, y, width, height = box
    draw.rounded_rectangle((x,y,x+width,y+height), radius=16, fill="#ffffff")
    points = {key: (x+px*width,y+py*height) for key,(px,py) in pose_at(profile,progress).items()}
    for start,end in (("ls","rs"),("ls","hip"),("rs","hip"),("ls","le"),("le","lw"),("rs","re"),("re","rw")):
        color = "#7962bf" if start.startswith("l") else "#787480"
        draw.line((points[start],points[end]),fill=color,width=max(4,int(width*.018)))
    hx, hy = points["head"]
    radius = width*.075
    draw.ellipse((hx-radius,hy-radius,hx+radius,hy+radius),fill="#f1eff5",outline="#787480",width=2)
    for side, color in (("l","#7962bf"),("r","#787480")):
        wx, wy = points[side+"w"]
        radius = width*.032
        draw.ellipse((wx-radius,wy-radius,wx+radius,wy+radius),fill="white",outline=color,width=3)
    draw.text((x+16,y+height-35),"왼손",font=font,fill="#5942aa")
    draw.text((x+width-70,y+height-35),"오른손",font=font,fill="#666370")
