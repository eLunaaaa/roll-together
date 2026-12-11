# Roll Together

멀리 있는 친구들과 주사위 보드와 모션 미니게임을 즐기는 소프트웨어랩 EE370 텀프로젝트입니다.

## 실행

Node.js 24 이상에서 저장소 루트에 아래 명령을 실행합니다.

```sh
npm ci
npm start
```

브라우저에서 http://127.0.0.1:4173 을 엽니다. 한 화면에서 두 계정을 테스트하려면 http://127.0.0.1:4173/debug 를 열면 플레이어1과 플레이어2로 자동 로그인됩니다. 로컬에서 계정·로그인 세션·친구는 SQLite에 저장됩니다. 서버를 재시작하면 진행 중인 방은 초기화됩니다.

플랫폼 초기 버전에는 계정·친구·초대, 2~8인 방, 맵과 정원 설정, 캐릭터 선택과 준비, 동기화된 주사위 턴과 승리 판정이 포함됩니다. 카메라 버튼은 자신의 화면을 확인하는 기능입니다. 참가자 간 영상·음성, 연결 끊김 시 일시정지, 파티 미션 실행, 모션·음성 미니게임은 후속 작업입니다.

```sh
npm run check
npm test
```

[설계](Architecture.md) · [과제 요구사항](Requirements.md) · [강의 연계](LectureConnections.md) · [평가·정량 실험 계획](EvaluationPlan.md) · [개발 기록](Development.md)

## 클라우드 배포

`DATABASE_URL`을 설정하면 같은 서버가 PostgreSQL에 접속합니다. GitHub Actions에서 SQLite와 PostgreSQL의 게임 흐름을 테스트하고 Docker 이미지도 확인합니다. Cloud Run, Cloud SQL, Secret Manager를 연결하는 방법은 [클라우드 배포](Cloud.md)에 정리했습니다.

## AI 활용 내역

Codex를 사용해 설계 문서, 초기 GitHub Actions, 플랫폼 코드와 CSS 기반 원본 캐릭터의 초안을 작성했습니다. 서버 API로 계정·초대·4인 준비·주사위 턴부터 결승까지 검증했습니다.

## 3D 보드와 캐릭터

[Three.js](https://threejs.org/) (MIT)로 잔디 놀이터와 눈꽃 마을을 그립니다. 두 맵 모두 12칸의 경로를 쓰며, Kenney Platformer Kit 4.1의 GLB와 컬러맵으로 지형, 나무, 발판, 꽃, 울타리, 깃발과 상자를 배치했습니다. WebGL 2를 사용할 수 없으면 2D 보드를 표시합니다. [Kenney 배포본](https://opengameart.org/content/platformer-kit-0) · [동봉 CC0 안내](src/assets/kenney-platformer-kit/License.txt)

원본 GLB 153개와 공유 컬러맵은 `src/assets/kenney-platformer-kit/`에 있습니다. 캐릭터 선택은 Oobi, Oodi, Ooli, Oopi, Oozi와 기존 메시의 색상을 바꾼 Oomi, Oona, Ooru를 지원합니다. 세 색상 변형은 Pillow가 설치된 Python에서 `python scripts/prepare-kenney-variants.py`로 다시 만들 수 있습니다.

게임에서는 턴의 주사위를 양손 사이에 붙이고 16프레임에 놓습니다. 이후 이동 길이에 맞춰 걷기나 달리기를 재생합니다. 시상대에서는 점프 환호와 웃는 표정을 사용합니다.

기본 5종의 편집 파일과 게임용 GLB는 `src/assets/characters/kenney/`에 있습니다. [캐릭터 미리보기](http://127.0.0.1:4173/kenney-preview)에서 각 동작과 표정을 재생할 수 있습니다. [Oobi.blend](src/assets/characters/kenney/Oobi.blend)를 열면 Action Editor에서 `game-*` 액션을 고를 수 있고, `body-mesh`의 오브젝트 데이터 속성에서 표정 키를 조절할 수 있습니다.

편집 파일을 재생성할 때는 Blender 5.3과 [Smooth Weight 소스](https://github.com/mushus/blender-addons/tree/dc3e2636c272b9a497cdd7769eb0621b602974f8/addons/weight_smooth)의 `operator.py`를 사용합니다.

```sh
blender --factory-startup -b --python-exit-code 1 --python scripts/rig-kenney-characters.py -- \
  ../blender-addons/addons/weight_smooth/operator.py src/assets/characters/kenney
```

이전 판타지 버전의 설명과 원본 출처는 Git 태그 `archive/throne-tournament-2026-11-28`의 `README.md`에 있습니다.

## 모션 인식 개발 환경

`npm ci` 후 `npm run setup:pose`로 MediaPipe Pose Landmarker Lite 모델을 설치합니다. 모델은 Google 공식 예제에 지정된 float16 버전 1을 받고 SHA-256으로 확인합니다. 앱에서 패키지와 모델을 로컬 서버를 통해 불러올 수 있습니다.

[Google 공식 모델 설정 예제](https://github.com/google-ai-edge/mediapipe-samples-web/blob/main/src/tasks/pose-landmarker.ts)

웹캠 인식은 [로컬 모션 인식 테스트](http://127.0.0.1:4173/pose-test)에서 확인할 수 있습니다. 카메라를 켜면 영상에 관절점과 골격선을 표시하고, 어깨·팔꿈치·손목의 3D 좌표와 가시성을 보여줍니다. 영상은 브라우저에서 처리합니다.

## 1인칭 주사위 입력

내 차례가 되면 양손에 주사위를 든 1인칭 화면이 열린다. 카메라를 켜고 양손을 아래에서 위로 던져 올리면 서버에 굴리기를 요청한 뒤 기존 던지기·보드 이동 화면으로 돌아온다. 입력창을 닫았다면 ‘주사위 들기’로 다시 열 수 있다. ‘버튼으로 던지기’도 같은 요청과 연출을 사용한다.

현재는 양손을 아래에서 위로 올리는 임시 규칙 인식기를 연결했다. 학습 결과의 `model.json`을 실제 게임에 적용하는 작업은 후속 단계다. 자동 검증에서는 가상 관절 프레임을 사용했으며, 실제 웹캠에서의 동작 인식은 수동 확인이 필요하다.

주사위 입력은 `dice-input-session.js`에서 인식기를 주입받도록 구성했다. 학습 모델은 `dice-gesture.js`의 `createDiceRecognizer()`에서 교체한다. 프레임 입력·결과·초기화·해제 규약은 [주사위 입력 모듈](Architecture.md#주사위-입력-모듈)에 정리했다. 수집할 주사위 라벨의 동작은 양손을 낮게 준비한 뒤 위로 던져 올리는 한 번의 동작이다. 기본 수집 폴더는 `dice_throw`를 사용하며, 기존 폴더 이름도 학습기의 클래스 이름으로 사용할 수 있다.

## 동작 학습 데이터 수집

저장소 루트에서 실행한다. Python 3.10 이상이 필요하며, 설치와 실행 명령은 다음과 같다.

```sh
python3 -m venv .venv-gesture
.venv-gesture/bin/python -m pip install -r scripts/requirements-gestures.txt
.venv-gesture/bin/python scripts/record-gestures.py
```

폴더 이름, 촬영 횟수, 좌표 구간 한 개의 길이를 입력한다. Enter만 누르면 `dice_throw`, 20개, 3초를 사용한다. 전체 화면 미리보기에서 Space를 누르면 각 구간마다 **준비 3·2·1 → 시작 → 촬영 종료**가 중앙에 표시된다. 마지막 구간은 **전체 촬영 완료**를 표시한다. Q·Esc 또는 창 닫기로 중단할 수 있다.

`dice_throw`(주사위), `idle`(대기), `other`(다른 움직임)로 각각 실행하면 총 60개를 수집할 수 있다. 같은 폴더로 다시 실행하면 새 수집 폴더를 만들어 기존 좌표 데이터를 보존한다.

```text
data/gestures/dice_throw/날짜_시간_식별자/
  clip_001.json
  ...
  clip_020.json
  session.json
```

전체 화면에는 손목·팔꿈치·어깨의 관절점과 골격선, 추적 상태(최대 6/6)가 표시된다. 미리보기는 좌우 반전하며 저장 좌표는 원래 카메라 기준을 유지한다. 각 JSON에는 3초 동안의 표본별 시각 `t_ms`, 영상 좌표 `image`, 추정 3D 좌표 `world`, 관절 가시성이 들어간다. 폴더 이름은 정답 라벨로 저장된다. 영상과 음성 파일은 생성하지 않는다.

완료된 구간과 설정은 `session.json`에 기록한다. 중단한 구간은 저장하지 않고 이전에 완료한 구간을 보존한다. 관절이 미검출된 시각도 빈 좌표로 남기고, `tracking_ratio`에 상체 관절 6개가 모두 추적된 표본 비율을 기록한다. 표본 간격은 실제 추론 속도에 따라 달라지므로 학습 시 `t_ms`를 기준으로 다룬다. 데이터와 Python 환경은 Git 제외 항목이다. 수집한 구간은 [1인 실험 계획](LectureConnections.md#1인-시연용-실험-목표)에 따라 학습·검증·평가로 나눈다.

기존 Pose Lite 모델을 사용한다. 모델이 없으면 저장소에서 `npm run setup:pose`를 먼저 실행한다.

macOS에서 카메라가 열리지 않으면 시스템 설정의 개인정보 보호 및 보안 → 카메라에서 실행한 터미널 또는 IDE의 권한을 확인한다. 다른 앱이 카메라를 사용 중이면 종료한 뒤 다시 실행한다. Windows에서는 위 명령의 Python 경로를 `.venv-gesture/Scripts/python.exe`로 바꾼다.

카메라 표시는 OpenCV, 관절 추론은 MediaPipe Pose Landmarker Lite, 한글 안내 표시는 Pillow를 사용한다. 한글 폰트는 macOS의 Apple SD Gothic Neo, Windows의 맑은 고딕, Linux의 Noto CJK·나눔고딕 순으로 해당 시스템의 폰트를 찾는다. 한글 폰트가 없으면 화면 안내는 영어로 표시된다. [MediaPipe Python 안내](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/python)

### 게임 동작 수집 준비

[PrepareGestures.command](PrepareGestures.command)를 더블클릭하면 **Roll Together Capture** 앱이 열립니다. macOS에서는 `.roll-together/`에 제품 이름과 아이콘을 가진 로컬 앱 런처를 만들고 기존 `.venv-gesture` 환경을 사용합니다. 앱을 다시 만들려면 같은 명령을 실행하면 됩니다. Python 버전은 내부 실행 환경이며 화면과 Dock은 제품 이름을 사용합니다.

```sh
.venv-gesture/bin/python scripts/launch-capture.py
```

주사위는 기존 학습 결과를 사용합니다. 새 수집 메뉴는 미니게임 동작 9개와 대기·기타 움직임 2개를 제공합니다. 메뉴의 **게임 선택**에서 추가한 다섯 종목을 각각 고르면 필요한 공통 동작만 표시됩니다. 기본은 **전체 미니게임 동작**이며 10종에서 공유하는 동작을 한 번씩 수집합니다. 각 라벨에 저장된 구간 수를 표시하므로 여러 게임에서 같은 동작을 쓸 때 자료를 공유할 수 있습니다. 저장 개수는 품질 검사 전 파일 수입니다.

| 추가 게임 | 수집 메뉴의 동작 |
| --- | --- |
| 우주 운석 피하기 · 흔들흔들 탑 쌓기 | 왼쪽 기울이기, 오른쪽 기울이기, 대기, 기타 움직임 |
| 리듬 도마 | 오른손 내려치기, 대기, 기타 움직임 |
| 어디 숨었게? | 왼손, 양손, 대기, 오른손, 기타 움직임 |
| 눈덩이 한 방! | 눈덩이 충전, 좌우 기울이기, 대기, 양손 들기, 기타 움직임 |

오른손 내려치기는 높은 준비 자세에서 한 번 내려칩니다. 눈덩이 충전은 배 앞에서 손을 모았다가 옆으로 벌리고 다시 모으기를 반복합니다. 대기는 어깨를 수평으로 두고 손을 어깨 아래에 둡니다. 신규 5종에 필요한 고유 라벨은 9개이며 주사위는 이미 학습한 결과를 사용합니다.

동작을 고르면 거울 방향 예시와 게임에서 쓰는 위치를 보여줍니다. 수집 시작을 눌러 웹캠을 연 뒤 Space를 누르면 **처음 5개는 예시 3초 → 준비 2초 → 좌표 수집 3초**로 진행하고, **6개째부터는 예시 없이 준비 2초 → 좌표 수집**으로 이어집니다. 구간 사이 저장 안내는 0.35초입니다. 기본은 한 동작당 20회이며 메뉴에서 횟수와 길이를 바꿀 수 있습니다. 수집창의 Q/Esc로 중단하고 다음 동작을 고를 수 있습니다.

| 라벨 | 시연할 동작 | 연결할 게임 |
| --- | --- | --- |
| `left_raise` | 왼손 올리고 유지, 오른손 내리기 | 청기 · 낚시 |
| `right_raise` | 오른손 올리고 유지, 왼손 내리기 | 홍기 · 낚시 · 사진 |
| `both_raise` | 양손을 함께 올리고 유지 | 양쪽 깃발 · 만세 사진 |
| `arms_spread` | 양팔을 어깨 높이로 옆으로 펴고 유지 | 사진 |
| `tilt_left` / `tilt_right` | 해당 방향 어깨를 낮추고 유지 | 퍼팅 |
| `alternate_mine` | 왼손 올리기 → 양손 내리기 → 오른손 올리기 반복 | 채굴 |
| `idle` | 두 손을 내리거나 배 앞에 모아 대기 | 중립 자세 |
| `other` | 손을 어깨 아래서 흔들기 · 얼굴 만지기 · 자세 고치기 | 오인식 방지 |

정적 포즈는 촬영 시작 후 약 1초 안에 자세를 잡고 끝까지 유지합니다. 채굴은 구간 동안 좌우를 반복합니다. 낚시 입질과 사진 셔터 시각은 게임 규칙으로 처리하고 손 들기 클래스를 재사용할 예정입니다.

새 메뉴의 자료는 `data/gestures-party/<라벨>/<세션>/`에 저장합니다. 과거 주사위 실험의 `other`에는 한 손을 높이 올린 동작도 들어 있어 새 클래스를 수집하는 경로를 분리했습니다. 세션에는 사용한 예시 버전과 동작 설명을 함께 기록합니다. 메뉴는 수집만 실행합니다. 학습과 게임의 인식기 교체는 이후 작업입니다. 퍼팅의 경사 방향처럼 기존 16개 특징에 직접 포함되지 않은 정보는 학습할 때 전처리도 확장해야 합니다.

### 세 동작 수집 후 자동 학습

[CollectAndTrain.command](CollectAndTrain.command)를 Finder에서 실행하거나 아래 명령을 실행한다.

```sh
.venv-gesture/bin/python scripts/collect-and-train.py
```

주사위 던지기 → 대기 → 다른 움직임을 순서대로 안내한다. 각 단계의 미리보기와 동작 안내가 바로 열리며, 화면에서 Space를 눌러 시작한다. macOS에서는 이름에 FaceTime이 포함된 내장 카메라를 자동으로 선택한다. 동작별 3초·20개를 모두 수집하면 MPS GPU 학습을 자동 실행한다. 중단하거나 오류가 나면 완료된 데이터를 보존하고 해당 실행을 멈춘다.

## 동작 분류 모델 학습

수집한 라벨 폴더가 준비되면 아래 명령으로 학습한다. 현재 Mac의 `.venv-gesture`에는 학습 의존성이 설치되어 있다. 새 환경에서는 설치 명령부터 실행한다.

```sh
.venv-gesture/bin/python -m pip install -r scripts/requirements-train-gestures.txt
.venv-gesture/bin/python scripts/train-gestures.py --device mps
```

기본 입력은 `data/gestures/`다. `dice_throw`, `idle`, `other`에 각각 20개를 수집하면 라벨별 앞 12개를 학습, 다음 4개를 검증, 마지막 4개를 최종 평가에 사용한다. 클래스 이름은 수집 폴더와 JSON 라벨에서 읽는다. 클래스별 구간 수가 다르면 같은 비율로 분리하며, 각 클래스에 유효 구간이 5개 이상 있어야 한다. 손상·추적 부족 구간은 이유를 출력하고 제외한다.

학습 흐름은 **좌표 JSON → 시간 보간·움직임 특징 16개 → 학습 세트 기준 표준화 → 로지스틱 회귀 → 검증 손실로 모델 선택 → 최종 평가·저장**이다. 기존 3D 추정 좌표도 수집 파일에 남아 있으며, 현재 분류 특징은 영상 x·y 좌표로 계산한다. 어깨 중심을 원점으로, 구간 내 어깨 너비의 중앙값을 크기 기준으로 사용한다. 양손 높이 범위·평균 속도·방향 전환 횟수·동시 움직임 등을 입력한다.

모델은 은닉층 없는 `torch.nn.Linear`와 다중 클래스 교차엔트로피를 사용한다. 최대 500 epoch, 학습률 0.03으로 시작하고, 검증 손실이 80 epoch 동안 개선되지 않으면 종료한다. 표준화 통계는 학습 세트에서만 계산하고 모델 선택에는 검증 세트를 사용한다.

`--device mps`는 Mac MPS GPU를 명시한다. 옵션을 생략하면 사용 가능한 MPS를 우선하며, MPS를 사용할 수 없는 환경에서는 CPU를 선택한다. 출력 첫 줄에서 실제 장치를 확인할 수 있다. 다른 입력과 실행 설정은 다음처럼 지정한다.

```sh
.venv-gesture/bin/python scripts/train-gestures.py --data-dir /path/to/gestures --epochs 300
.venv-gesture/bin/python scripts/train-gestures.py --device cpu
```

결과는 실행별로 `results/gesture-training/날짜_시간_식별자/`에 저장한다.

| 파일 | 내용 |
| --- | --- |
| `model.json` | 클래스·특징 순서, 전처리 설정, 평균·표준화 계수, 가중치와 편향 |
| `checkpoint.pt` | 선택한 PyTorch 모델 파라미터와 모델 정보 |
| `metrics.json` | 실제 장치, 설정, 클래스 순서, 검증·최종 정확도, 혼동행렬, 재현율, 제외 사유 |
| `split.json` | 각 구간 파일의 학습·검증·평가 배정 |
| `history.csv` | epoch별 학습·검증 손실과 정확도 |
| `predictions.csv` | 최종 평가 구간별 정답·예측·클래스 점수 |
| `learning-curve.png` | 학습·검증 손실 그래프 |
| `confusion-matrix.png` | 최종 평가 혼동행렬 |

모델을 내보낼 때 JSON 가중치로 계산한 결과와 PyTorch 추론 결과가 일치하는지 확인한다. `model.json`은 브라우저 추론에 사용할 형식이며 실제 게임과 연결할 때 동일한 특징 계산식을 적용한다. 최종 평가는 잘라 놓은 구간 분류 성능이며, 게임에서의 연속 동작 검출·반응 시간은 별도 실험으로 기록한다. [PyTorch MPS 안내](https://docs.pytorch.org/docs/stable/notes/mps.html)

## 동작·모델 선택 테스트

[TestGestures.command](TestGestures.command)를 실행하면 동작과 학습 모델을 고르는 창이 열린다. 현재는 주사위 던지기·대기·다른 움직임을 선택할 수 있다. 같은 동작을 지원하는 학습 결과를 최신 순으로 표시한다.

```sh
.venv-gesture/bin/python scripts/test-gestures.py
```

‘카메라로 테스트’를 누르면 내장 FaceTime 카메라의 골격·예측 클래스·클래스별 점수·목표 동작 검출 횟수를 표시한다. 최근 3초 구간을 계속 분석하며 첫 3초는 입력을 모은다. R은 판정 초기화, Esc·Q·창 닫기는 모델 선택 화면 복귀다. 이 프로그램은 테스트 중 영상·좌표 파일을 저장하지 않는다.

새 동작은 [테스트 목록](scripts/gesture-tests.json)에 항목을 추가하고 프로그램을 다시 열어 선택한다. 각 항목은 다음 설정을 사용한다.

| 설정 | 의미 |
| --- | --- |
| `id`, `title`, `instruction` | 고유 ID, 선택 화면 이름, 동작 안내 |
| `target_class` | 모델 클래스 목록에서 검출 대상으로 삼을 이름 |
| `model_glob` | 모델 JSON을 검색할 저장소 기준 경로 |
| `window_seconds` | 실시간 판정에 사용할 좌표 구간 길이. 학습 구간과 맞춘다. |
| `threshold` | 목표 클래스 점수의 초기 판정 기준. 기본 0.8 |

카메라·메뉴는 [테스트 화면](scripts/test-gestures.py), 모델 로딩·버퍼·검출은 [테스트 런타임](scripts/gesture_test_runtime.py)이 맡는다. 현재와 같은 특징·모델을 쓰는 새 동작은 목록에 추가하면 된다. 다른 특징이나 모델을 적용할 때는 `validate(model)`, `update(sample)`, `reset()`, `dispose()`를 구현한 어댑터를 `TEST_ADAPTERS`에 등록한다. 예측 결과는 message, scores, predicted, matched, count 형식을 따른다.

현재 본인 데이터의 GPU 학습 결과는 [2026-12-01 학습 결과](results/gesture-training/20261201_185928_a219755f/metrics.json)에 있다. 수집한 60개 중 관절 추적이 부족한 5개를 제외해 학습 32개·검증 10개·평가 13개를 사용했다. 최종 평가는 10/13개 정답(76.9%)이며 주사위 던지기는 4/4개를 검출했다. 이 수치는 미리 자른 구간 평가 결과다. 실시간 연속 동작 성능은 테스트 프로그램으로 확인한다.

## 음성 인식 테스트

맥에서 `brew install whisper-cpp ffmpeg`로 실행 도구를 준비합니다. 이어 `npm run setup:stt`로 Whisper base 다국어 모델을 설치합니다. 서버를 띄우고 [음성 인식 테스트](http://127.0.0.1:4173/stt-test)를 열면 인식 문장, 게임 명령 매칭, 응답 시간을 확인할 수 있습니다. 녹음은 로컬 서버에서 처리하고 임시 파일은 처리 후 삭제합니다.

[whisper.cpp 공식 저장소](https://github.com/ggml-org/whisper.cpp)

공통 3D 캐릭터 모션은 Kay Lousberg의 KayKit Character Animations Free 1.1(CC0)을 사용하도록 준비했습니다. 포함 파일과 후보 클립은 [모션 목록](src/assets/animations/kaykit/README.md)에 정리했습니다.

## 미니게임 연습

캐릭터 선택 후 전원이 준비하면 **시작 전 주사위 연습**이 열립니다. 왼쪽에서 실제로 던져 보고 다시 연습할 수 있으며, 오른쪽 흰 장갑 손이 조작을 반복해서 보여 줍니다. 연습한 눈금이나 성공은 보드에 반영되지 않습니다. 각자 준비 완료를 누르면 보드가 시작됩니다. 연습·본게임 화면 이동과 주사위 입력 후 복귀는 원형 전환으로 이어집니다.

방의 **미니게임 연습** 버튼에서 종목을 고른 뒤 카메라를 켭니다. 캐릭터를 고르기 전에는 Oobi로 연습합니다. 양손 들기는 두 손목을 어깨 위로 1초간 유지하면 성공합니다. MediaPipe의 어깨·팔꿈치·손목 3D 좌표에서 좌우 팔의 위아래 움직임을 각각 반영합니다. 연습 결과는 해당 브라우저에서만 처리합니다.

개인 연습은 `/practice`에서 바로 열 수 있습니다. 아래 다섯 게임은 `MarioPartyReference.md`의 규칙을 노트북 웹캠에 맞춰 바꿨습니다. MediaPipe가 이미 추정한 어깨와 손목 좌표, 프레임 시각으로 판정하므로 별도 동작 학습이 필요 없습니다.

| 연습 종목 | 참고 게임 | 조작과 성공 조건 |
| --- | --- | --- |
| 깃발 신호소 | Shy Guy Says | 청기는 왼손, 홍기는 오른손, 두 깃발은 양손. 신호마다 0.35초씩 유지해 다섯 번 맞힙니다. |
| 교대 채굴장 | Pickax Dash | 두 손을 내리면 시간이 흐릅니다. 왼손과 오른손을 번갈아 들어 8초 안에 광석 여덟 개를 캡니다. |
| 찌를 봐! | Fast Fishing | 두 손을 낮추고 기다렸다가 찌가 잠기면 0.9초 안에 한 손을 올립니다. 세 마리를 잡으면 성공합니다. |
| 포즈 사진관 | Flash Forward | 셔터가 닫히는 순간에 만세, 양팔 옆으로 벌리기, 오른손 들기를 차례로 맞춥니다. |
| 어깨 퍼팅 | Tilt-a-Golf | 낮춘 어깨 쪽으로 공을 굴립니다. 홀 위에서 0.45초 동안 어깨를 수평으로 유지해 세 홀을 마칩니다. |

추가 종목 다섯 개도 개인 연습과 보드 추첨에 포함됩니다.

| 종목 | 현재 규칙 | 조작 |
| --- | --- | --- |
| 우주 운석 피하기 | 운석 20개를 연속으로 피하면 성공, 충돌하면 재시작 | 몸 좌우 기울이기 |
| 리듬 도마 | 표시선 타이밍에 10회 썰면 성공 | 오른손 올린 뒤 내려치기 |
| 흔들흔들 탑 쌓기 | 쟁반을 유지하며 2초마다 하나씩 10개 쌓기 | 반대쪽으로 몸 기울이기 |
| 어디 숨었게? | 각자 술래 2회, 찾은 사람당 2점·생존 1점 | 왼손·양손·내리기·오른손으로 4곳 선택 후 1초 유지 |
| 눈덩이 한 방! | 각자 공격 2회, 같은 레인에 있는 상대에게 충전만큼 득점·회피 1점 | 기울여 3방향 선택, 벌렸다 모아 충전, 양손 들어 확정 |

숨바꼭질과 눈싸움에서는 매 라운드 12초 안에 선택합니다. 서버가 선택을 모아 명중과 회피 점수를 계산합니다. 연습에서는 같은 규칙으로 봇과 대결합니다. 기록형 8종은 45초 동안 최고 진행도를 보존합니다. 모두 준비하면 3초 후 본게임이 시작되며, 경기 후 결과 화면에서 순위와 지급 금화를 확인합니다. [10종별 조작·실패·종료 기준](MiniGameRules.md) · [2인 검증과 화면](results/minigame-audit/README.md)

미니게임 무대는 보드에 쓰던 Kenney Platformer Kit 4.1의 플랫폼·소나무·눈나무·바위·보석·울타리·깃발·상자 모델과 컬러맵을 재사용합니다. 운석·조리대·쌓이는 상자·선택 발판은 현재 플레이 상태에 따라 움직입니다. [Kenney 배포본](https://opengameart.org/content/platformer-kit-0) · [동봉 CC0 안내](src/assets/kenney-platformer-kit/License.txt)

동작 수집 메뉴에는 리듬 도마의 `right_chop`와 눈싸움 충전 `snow_charge` 예시를 추가했습니다. 발사는 양손 들기 동작을 사용합니다.

새 종목은 `src/public/minigames/`에 소문자·숫자·하이픈으로 이름을 붙인 JS 파일을 만들고 `registry.js`의 `games`에 등록합니다. 서버를 다시 시작하면 연습 목록에 나타납니다. 기존 `hand-raise.js`처럼 종목별 `id`, `title`, `instruction`, `create()`를 내보냅니다. `create()`는 연습을 시작하거나 재시작할 때마다 호출됩니다. 반환한 객체의 `update({points, world, now})`는 화면 관절점, 3D 추정 관절점, 밀리초 시각을 받아 안내 문구를 반환합니다. 미검출·카메라 종료 시 관절점이 비어 있으므로 연속 동작의 타이머를 초기화합니다. 자원을 할당한 종목은 `dispose()`를 구현합니다.

방의 **맵과 옵션 → 미니게임 칸 사용**은 기본으로 켜져 있습니다. 누구든 4·7·10번 칸에 도착하면 보드 위 중앙 팝업에서 이름이 슬롯처럼 돌아가다 무작위 종목에서 멈추고 전원이 연습장으로 이동합니다. 단순 통과에는 발동하지 않습니다. 최근·누적 출현이 많은 종목은 확률이 낮아집니다. 전원이 연습 후 준비하면 본게임을 시작하고, 순위와 지급 금화를 모두 확인하면 다음 주사위 차례로 돌아갑니다. 학습 모델 변경 없이 기존 입력 모듈을 사용합니다.

종목에 `controls: ['첫 번째 조작', '다음 조작']`와 `demo`를 추가하면 같은 안내 화면을 사용합니다. 예를 들어 `hand-raise.js`는 `control-motions.js`의 `raiseAndHold`를 `demo`로 등록합니다. 새 동작은 손별 위치·회전·유지 시간 키프레임만 정의합니다. 형식과 단위는 [조작 안내 모듈](Architecture.md#미니게임-조작-안내-모듈)을 참고하세요. SVG 흰 장갑과 원형 전환은 직접 작성한 코드이며 추가 외부 에셋은 없습니다.

대기실의 방 코드 버튼은 복사가 끝나면 체크로 바뀐다. DesignBookmark의 Copy code 예제를 참고해 게임 색상과 브라우저 클립보드 동작에 맞춰 구현했다. [Copy Button 원본](https://designbookmark.com/motion#db-copy-button)

방 설정과 연습에는 DesignBookmark의 Copy code 예제를 게임 입력과 서버 상태에 맞게 적용했다.

| 게임에서 쓰는 곳 | 참고한 동작 |
| --- | --- |
| 여섯 자리 방 코드 입력 | 글자를 쓰거나 지울 때 해당 칸을 표시하는 [OTP code](https://designbookmark.com/motion#db-otp-code) |
| 맵 선택 | 선택한 카드로 표시선이 이동하는 [Segmented control](https://designbookmark.com/motion#db-segmented-control) |
| 판수 설정 | 증감 방향에 맞춰 숫자가 바뀌는 [Number stepper](https://designbookmark.com/motion#db-number-stepper) |
| 캐릭터 준비 확정 | 요청 중에 진행 표시를 띄우고 응답으로 완료를 확인하는 [Loading to success](https://designbookmark.com/motion#db-loading-success) |
| 연습 참가자 목록 | 준비한 사람의 체크가 그려지는 [Checkbox list](https://designbookmark.com/motion#db-checkbox-list) |

## 금화·왕관과 까마귀 상점

미니게임과 보드 도착 순위로 금화를 모아 아이템에 쓰거나 왕관으로 바꾼다. 1~5판이 끝나면 왕관이 가장 많은 사람이 우승한다. 금화 잔액은 최종 동점 판정에 사용하지 않는다.

- 시작 금화 30개. 도착 1~8위 보상은 80·60·45·35·30·25·20·15개.
- 10종 모두 순위별 30·20·10·5개(4위 이하 5개). 공동 순위는 같은 보상이며, 건너뛰기·무득점은 0개.
- 5번 칸을 지나면 상점에 들르거나 통과한다. 구매 후 남은 이동을 이어간다.
- 아이템: 이동 +2칸(20개), 다음 눈금 3 고정(15개), 두 주사위 합산(30개). 방문당 1개 구매·최대 3개 보유·턴당 1개 사용.
- 판 종료 시 **직접 100금화 → 1왕관 교환**. 금화를 남겨 다음 판에 써도 된다. 전원 교환을 마치면 방장이 다음 판을 시작한다. 마지막 판도 교환한 뒤 우승을 확정한다.
- 수치는 [경제 규칙](src/public/economy.js), 흐름은 [Architecture.md](Architecture.md#금화왕관과-상점-2026-12-02)를 참고한다. 방 지갑은 메모리 상태이므로 서버 재시작 시 초기화된다.

NPC는 [Crow_rig — RazielNozac, BlendSwap](https://blendswap.com/blend/31727), **CC-BY** 모델이다. 사용자가 제공한 원본을 보존했고 게임용 포즈 메시와 호환 재질로 변환했다. [출처와 변경 내역](src/assets/npc/crow/ATTRIBUTION.md)을 배포물에 함께 포함한다. 가판대는 프로젝트 자체 도형이다.

## 미니게임 슬롯 추첨

현재 게임 10종을 서버가 한 번 추첨하고 모두에게 같은 결과를 보냅니다. 개인 입력 테스트인 양손 들기는 제외합니다. 같은 방의 추첨 이력은 다음 판에도 유지합니다.

처음에는 각 10%, 한 종목이 한 번 나온 직후에는 해당 종목 약 1.10%, 나머지는 각 약 10.99%입니다. 최근 3회와 누적 횟수에 따라 계속 달라지며 반복 출현 자체를 금지하지는 않습니다. 보드를 배경으로 띄운 슬롯 팝업은 3.8초간 감속하고 결과를 1.2초 표시한 뒤 전원 연습으로 넘어갑니다. 새로고침해도 다시 추첨하지 않습니다.

- 규칙: [Architecture.md](Architecture.md#미니게임-칸과-이력-기반-추첨-2026-12-02)
- 구현: [selection.js](src/public/minigames/selection.js), [roulette.js](src/public/minigames/roulette.js)
- 검증: [계산 확률·화면](results/minigame-selection/README.md), `npm test`

### 수집 완료 표시와 선택 수집

동작 목록은 **선택 / 동작 / 구간 / 현황**으로 나뉩니다. 같은 라벨의 기존 좌표 파일을 세션 전체에서 읽고 20개 이상이면 `✓ 완료`, 1~19개면 `일부 수집`으로 표시합니다. 임시·손상 파일은 합산하지 않습니다. 완료는 파일 수 기준이며 추적 품질이나 학습 성공을 뜻하지 않습니다.

기본으로 미완료 동작만 선택합니다. `선택 해제` 후 필요한 동작의 선택 칸만 체크하면 원하는 동작만 추가 수집할 수 있습니다. 완료된 동작도 다시 선택할 수 있으며 기존 파일은 보존하고 **동작당 추가 구간** 수만큼 새 세션에 저장합니다. 게임 필터를 바꿔도 직접 고른 체크는 유지됩니다. `미완료만 선택`은 현재 게임의 미완료 목록으로 선택을 다시 만듭니다.

선택한 순서대로 수집창을 열며 각 동작은 Space로 시작합니다. Q/Esc 또는 메뉴의 중단을 누르면 다음 동작을 자동 실행하지 않고 이미 저장한 구간을 보존합니다. 의존성 설치는 `uv pip install --python .venv-gesture/bin/python -r scripts/requirements-gestures.txt`로도 가능합니다.

[수집 화면 개선·검증](results/gesture-collector-ui/README.md). 화면 설계에는 [unslop by Damir Sokolovsky (@heydamir)](https://heydamir.design/unslop), CC BY 4.0 지침을 적용했습니다.

수집창에서 **H**를 누르면 현재 수집을 일시정지하고 전체 화면 동작 예시를 반복해서 볼 수 있습니다. **Space 또는 H**로 복귀하면 준비 2초 후 같은 구간을 다시 수집합니다. 중간까지 모은 미완성 표본은 저장하지 않아 도움말 전후 동작이 섞이지 않습니다. 이미 저장한 구간은 유지하며, 도움말에서도 **Q/Esc**로 전체 수집을 종료할 수 있습니다. 이 설정은 각 동작의 새 수집 세션마다 적용됩니다.

### 2026-12-08 미니게임 부분 학습 결과

[8종 모델·평가·품질 보고서](results/gesture-training/20261208_021205_5cb75195/README.md). MPS GPU 학습의 최종 구간 평가는 22/26(84.6%)입니다. 내려치기·좌우 기울이기 3종은 손목 검출 부족으로 제외했고, 기타 움직임의 평가 재현율은 0%여서 실시간 오인식 방지는 추가 검증이 필요합니다. 기존 주사위 모델은 유지하며 새 동작은 TestGestures.command에서 선택할 수 있습니다. 게임 입력은 현재 좌표 규칙을 사용합니다.

### 동작마다 필요한 관절로 다시 학습하기 위한 준비

[JointTrainingPlan.md](JointTrainingPlan.md)에 고정 관절 프로필, 기존 자료 품질 검사 결과와 이후 실행 명령을 정리했습니다. `.venv-gesture/bin/python scripts/prepare-training.py`는 모델 학습 없이 품질 보고서만 만듭니다. 좌우 기울임은 어깨만, 팔 올림·내려치기는 해당 팔꿈치까지, 눈덩이 충전은 두 손목을 사용하도록 준비했습니다. **v3 학습은 아직 실행하지 않았습니다.**

### 최신 관절별 재학습 결과 (2026-12-08)

사용자 요청에 따라 v3 프로필5개를 MPS에서 학습했고 평가 정답 수는 어깨13/16, 왼팔9/12, 오른팔14/16, 상체12/16, 양손7/8입니다. 모델마다 클래스·유효 자료가 다르고 대기/기타 파일이 겹치므로 합산 전체 정확도로 제시하지 않습니다. [모델·로그·기준 비교](results/gesture-training-v3/20261208/README.md). TestGestures.command에서 각 동작과 관절 프로필 모델을 선택할 수 있습니다.

### 정량 비교 실험 결과 (2026-12-08)

[원시 CSV·지표·그래프·실패 분석](results/quantitative/20261208/README.md)에 주사위 RNG10만회(평균3.49439, 이론3.5), 균등/가중 추첨 각10만회(연속 중복률10.099%→2.009%), 같은13개 주사위 구간의 규칙/모델 비교, 관절 가시성 민감도를 보관했습니다. 규칙은 평가 구간에 낮은 준비 자세가 없어 던지기를 놓쳤으므로 실시간 성능 우열로 단정하지 않습니다. 새 모델은 실제 웹캠 테스트 후 게임 연결을 검토합니다.

### 20분 목표 코스와 상점

기본 1판이며 실제 참가 인원에 맞춰 길이를 조정합니다(2인 90칸, 4인 45칸, 8인 21칸). 중간 상점에서 6종 아이템을 구매해 내 턴에 사용할 수 있습니다. 시간은 미니게임을 포함한 설계 목표로, 실측이 아닌 시뮬레이션 기준 평균 19.2~20.6분입니다. [배치·상품·시간 산정·검증 화면](results/board-pace/README.md)을 참고하세요.

### 혼자 시연하기: 난이도별 봇

방 만들기 → 참가자 영역에서 **봇 난이도 → 봇 추가**를 누르세요. 사람 한 명으로도 봇과 본게임을 진행할 수 있습니다. 봇은 준비·주사위·미니게임·결과 확인을 자동 처리합니다. 난이도의 행동 성공률과 반응 시간은 모의 설정이며 실제 모션 인식 정확도가 아닙니다. [지원 범위·시연 화면·검증](results/bots/README.md).
