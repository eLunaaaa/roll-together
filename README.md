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

[설계](Architecture.md) · [과제 요구사항](Requirements.md) · [강의 연계](LectureConnections.md) · [개발 기록](Development.md)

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

## 음성 인식 테스트

맥에서 `brew install whisper-cpp ffmpeg`로 실행 도구를 준비합니다. 이어 `npm run setup:stt`로 Whisper base 다국어 모델을 설치합니다. 서버를 띄우고 [음성 인식 테스트](http://127.0.0.1:4173/stt-test)를 열면 인식 문장, 게임 명령 매칭, 응답 시간을 확인할 수 있습니다. 녹음은 로컬 서버에서 처리하고 임시 파일은 처리 후 삭제합니다.

[whisper.cpp 공식 저장소](https://github.com/ggml-org/whisper.cpp)

공통 3D 캐릭터 모션은 Kay Lousberg의 KayKit Character Animations Free 1.1(CC0)을 사용하도록 준비했습니다. 포함 파일과 후보 클립은 [모션 목록](src/assets/animations/kaykit/README.md)에 정리했습니다.

## 미니게임 연습

방의 **미니게임 연습** 버튼에서 종목을 고른 뒤 카메라를 켭니다. 캐릭터를 고르기 전에는 Oobi로 연습합니다. 양손 들기는 두 손목을 어깨 위로 1초간 유지하면 성공합니다. MediaPipe의 어깨·팔꿈치·손목 3D 좌표에서 좌우 팔의 위아래 움직임을 각각 반영합니다. 연습 결과는 해당 브라우저에서만 처리합니다.

새 종목은 `src/public/minigames/`에 소문자·숫자·하이픈으로 이름을 붙인 JS 파일을 만들고 `registry.js`의 `games`에 등록합니다. 서버를 다시 시작하면 연습 목록에 나타납니다. 기존 `hand-raise.js`처럼 종목별 `id`, `title`, `instruction`, `create()`를 내보냅니다. `create()`는 연습을 시작하거나 재시작할 때마다 호출됩니다. 반환한 객체의 `update({points, world, now})`는 화면 관절점, 3D 추정 관절점, 밀리초 시각을 받아 안내 문구를 반환합니다. 미검출·카메라 종료 시 관절점이 비어 있으므로 연속 동작의 타이머를 초기화합니다. 자원을 할당한 종목은 `dispose()`를 구현합니다.

방 설정에서 **한 바퀴 후 단체 미니게임**을 켜면 매 판 첫 주사위 순환 뒤 같은 방 전원이 단체 연습장에 입장합니다. 내 캐릭터를 크게 보고 다른 대표는 뒤편에서 확인합니다. 연습이 끝나면 각자 준비를 누릅니다. 전원 준비 후 본게임에서 성공을 기록하거나 건너뛰고, 전원이 마치면 다음 주사위 차례로 돌아갑니다. 단체 종목은 세션의 `complete` 속성으로 성공 여부를 제공합니다. 현 버전은 이 결과를 보드 점수에 더하지 않습니다.
