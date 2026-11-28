# Roll Together

멀리 있는 친구들과 주사위 보드와 모션 미니게임을 즐기는 소프트웨어랩 EE370 텀프로젝트입니다.

## 실행

Node.js 24 이상에서 저장소 루트에 아래 명령을 실행합니다.

```sh
npm ci
npm start
```

브라우저에서 http://127.0.0.1:4173 을 엽니다. 한 화면에서 두 계정을 테스트하려면 http://127.0.0.1:4173/debug 에서 A와 B를 각각 로그인합니다. 인증과 친구 목록은 로컬 SQLite에 저장되며, 방과 게임 상태는 서버 재시작 시 초기화됩니다.

플랫폼 초기 버전에는 계정·친구·초대, 2~8인 방, 맵과 정원 설정, 캐릭터 선택과 준비, 동기화된 주사위 턴과 승리 판정이 포함됩니다. 카메라 버튼은 자신의 화면을 확인하는 기능입니다. 참가자 간 영상·음성, 연결 끊김 시 일시정지, 파티 미션 실행, 모션·음성 미니게임은 후속 작업입니다.

```sh
npm run check
npm test
```

[설계](Architecture.md) · [과제 요구사항](Requirements.md) · [개발 기록](Development.md)

## AI 활용 내역

Codex를 사용해 설계 문서, 초기 GitHub Actions, 플랫폼 코드와 CSS 기반 원본 캐릭터의 초안을 작성했습니다. 서버 API로 계정·초대·4인 준비·주사위 턴부터 결승까지 검증했습니다.

## 3D 보드

[Three.js](https://threejs.org/) (MIT)로 성 앞마당과 반짝숲, 여덟 캐릭터, 주사위를 그립니다. WebGL 2를 사용할 수 없으면 2D 보드를 표시합니다.

캐주얼 보드 제작용 Kenney Platformer Kit 4.1 원본 GLB는 `src/assets/kenney-platformer-kit/`에 있습니다. 캐릭터 5개와 잔디·눈 지형, 발판, 울타리, 나무, 코인, 상자 등 맵·소품 148개를 포함합니다. GLB와 `Textures/colormap.png`의 상대 경로를 함께 유지합니다. [Kenney 배포본](https://opengameart.org/content/platformer-kit-0) · [동봉 CC0 안내](src/assets/kenney-platformer-kit/License.txt) · [캐릭터 리깅 계획](Story.md#kenney-우주복-캐릭터)

Kenney 우주복 5종의 편집 파일과 게임용 GLB는 `src/assets/characters/kenney/`에 있습니다. 서버를 실행하고 [캐릭터 미리보기](http://127.0.0.1:4173/kenney-preview)에서 캐릭터와 동작을 선택할 수 있습니다. 얼굴 확대에서는 표정을 바꿔 보고, 타임라인으로 양손에 있던 주사위가 16프레임에서 손을 떠나는 모습을 확인합니다.

[Oobi.blend](src/assets/characters/kenney/Oobi.blend) 같은 편집 파일의 Action Editor에는 대기, 걷기, 달리기, 점프, 양손 던지기, 환호, 양손 들기, 아쉬움을 담은 `game-*` 액션이 있습니다. `body-mesh`의 오브젝트 데이터 속성에서 원하는 표정 키를 골라 값을 조절할 수 있습니다. 원본 25개 클립과 `rig-joint-preview`도 포함합니다.

편집 파일을 재생성할 때는 Blender 5.3과 [Smooth Weight 소스](https://github.com/mushus/blender-addons/tree/dc3e2636c272b9a497cdd7769eb0621b602974f8/addons/weight_smooth)의 `operator.py`를 사용합니다.

```sh
blender --factory-startup -b --python-exit-code 1 --python scripts/rig-kenney-characters.py -- \
  ../blender-addons/addons/weight_smooth/operator.py src/assets/characters/kenney
```

에린의 편집용 [Blender 모델](src/assets/characters/Erin.blend)은 약 165cm·3.5등신에 맞췄습니다. 원본 몸의 관절과 웨이트를 이용하고, 금발과 엘프 귀, 숲 초록 튜닉, 망토, 활과 화살통을 에린에 맞게 제작했습니다. Blender 파일에는 걷기와 달리기 액션이 들어 있습니다. 게임에는 편집용 모델에서 내보낸 GLB를 사용합니다.

레오의 편집용 [Blender 모델](src/assets/characters/Leo.blend)은 175cm에 맞춘 인간 용사입니다. 애니풍 얼굴, 위로 올린 중세식 안면판 아래 드러나는 갈색 앞머리, 로열 블루 튜닉과 짧은 망토, 금색 방패 문장, 허리춤의 나무 검이 특징입니다. Blender 파일에서 걷기와 달리기를 재생할 수 있습니다. 투구의 `Helmet · visor control` 오브젝트에서 `Open angle` 값을 0으로 설정하면 안면판이 닫힙니다.

브록의 편집용 [Blender 모델](src/assets/characters/Brock.blend)은 200cm에 맞춘 붉은 피부의 오크 전사입니다. 넓은 어깨, 두꺼운 팔, 사각 턱과 엄니, 황토 주황 조끼와 챔피언 벨트가 특징입니다.

나머지 편집용 캐릭터 모델은 [도르](src/assets/characters/Dor.blend), [루비](src/assets/characters/Ruby.blend), [핀](src/assets/characters/Finn.blend), [미라](src/assets/characters/Mira.blend), [본](src/assets/characters/Bon.blend)입니다. 모두 걷기와 달리기 액션이 들어 있습니다. 루비에는 날개와 꼬리를 움직이는 `Flutter` 액션이 있습니다.

- 미라를 제외한 사람형 여섯 모델의 공통 몸 리그는 **SebastianL**의 Simple Character (rigged)를 수정했습니다. 원본 몸 메시의 웨이트를 사용했습니다. [BlendSwap 원본](https://blendswap.com/blend/14431) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- 루비의 Blender 모델, 게임 모델, 초상화와 로비 일러스트는 **Dynamic123**의 **Dark Spyro**를 바탕으로 합니다. 네발 체형을 사용하고 색, 뿔, 눈과 게임용 리그·모션을 수정했습니다. 제공된 파일의 이용 안내에 비상업용 팬아트로 표시되어 있습니다. [BlendSwap 원본](https://www.blendswap.com/blends/view/93349) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- 에린·레오의 얼굴 메시와 텍스처는 **DANILKO**의 Base Female Model with Anime Face를 수정했습니다. 캐릭터 키에 맞춰 얼굴 전체의 크기를 균일하게 조정했습니다. 에린은 엘프 귀와 금발, 레오는 갈색 앞머리와 열린 투구를 적용했습니다. [BlendSwap 원본](https://blendswap.com/blend/22080) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/)

- 미라는 **girl. woman, mesh base.**의 몸·얼굴·눈·상의와 팔 웨이트를 사용합니다. 뿔, 날개와 치마를 새로 만들었습니다. [원본 메시](https://www.blendswap.com/blends/view/84698) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/) · [원본 얼굴과 리뉴얼 비교](results/mira-renewal.webp)
- 미라의 머리카락은 **neutralize**의 *Anime Hair 8*을 사용했습니다. 미라의 이마·뿔에 맞춰 위치와 길이를 조정하고 은백색 재질과 머리뼈 웨이트를 적용했습니다. [머리카락 원본](https://sketchfab.com/3d-models/anime-hair-8-1dfdb8070a8a42e1aab9fd38fa5630ac) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [세 방향에서 본 미라](results/mira-hair.webp)
- 미라의 걷기·달리기는 팔꿈치·손목의 굽힘, 골반의 체중 이동과 발목의 접지 동작을 포함합니다. Blender 5.3에서 Wiggle Bones 1.1.2로 계산한 뒷머리와 치마의 움직임을 걷기·달리기·던지기·환호에 구워 GLB에 담았습니다. 편집용 모델의 Action Editor에서 `Walk · before articulated gait`와 `Run · before articulated gait`로 이전 동작을 볼 수 있습니다. [Wiggle Bones 소스](https://github.com/Hans-xwh/wiggle-bones/tree/7952297b573d966384c00de41e0ca8a8be812c47)

- 미라의 걷기·달리기 팔 동작은 CC0 Mesh2Motion 클립을 기존 리그에 옮겼습니다. 승리 환호는 Mesh2Motion의 양팔 환호와 KayKit의 짧은 점프를 합쳤습니다. 양손 주사위 던지기는 Mesh2Motion의 양손 동작을 참고해 손목 경로와 주사위가 떠나는 순간을 조정했습니다. [Mesh2Motion 고정 버전](https://github.com/Mesh2Motion/mesh2motion-app/tree/2609e0345371763c4c390f751d79021285da04b1) · [KayKit 원본](https://kaylousberg.itch.io/kaykit-character-animations)
- 웃음·슬픔·화남·놀람·눈 깜빡임·입 벌리기는 Sean Buckley와 Olaf Delgado-Friedrichs의 CC0 Vitruvian 변형을 Blender용 Mesh Expression Retargeter의 대응점 보간으로 변환했습니다. 편집용 Blender 모델의 `Atelier · body`에서 Shape Keys 슬라이더로 조절할 수 있습니다. 게임 미리보기에서 표정을 고르면 얼굴을 확대합니다. [Vitruvian 고정 버전](https://github.com/Upliner/CharMorph-Vitruvian/tree/c252d1fc7f00ba59d87b66b3d32fa3471fc6ee44) · [표정 전송 도구](https://github.com/Vidyut/mesh-expression-retargeter/tree/c53e0a14dbc5deef680c0c38378fdf23250cfe1c)

- 브록·도르·핀의 얼굴은 MakeHuman Community의 MPFB2 2.0.18 남성 베이스와 CC0 형태 타깃을 바탕으로 제작했습니다. [MPFB2 자산 라이선스](https://github.com/makehumancommunity/mpfb2/blob/v2.0.18/LICENSE.ASSETS.md)

## 모션 인식 개발 환경

`npm ci` 후 `npm run setup:pose`로 MediaPipe Pose Landmarker Lite 모델을 설치합니다. 모델은 Google 공식 예제에 지정된 float16 버전 1을 받고 SHA-256으로 확인합니다. 앱에서 패키지와 모델을 로컬 서버를 통해 불러올 수 있습니다.

[Google 공식 모델 설정 예제](https://github.com/google-ai-edge/mediapipe-samples-web/blob/main/src/tasks/pose-landmarker.ts)

웹캠 인식은 [로컬 모션 인식 테스트](http://127.0.0.1:4173/pose-test)에서 확인할 수 있습니다. 카메라를 켜면 영상에 관절점과 골격선을 표시하고, 어깨·팔꿈치·손목의 3D 좌표와 가시성을 보여줍니다. 영상은 브라우저에서 처리합니다.

## 음성 인식 테스트

맥에서 `brew install whisper-cpp ffmpeg`로 실행 도구를 준비합니다. 이어 `npm run setup:stt`로 Whisper base 다국어 모델을 설치합니다. 서버를 띄우고 [음성 인식 테스트](http://127.0.0.1:4173/stt-test)를 열면 인식 문장, 게임 명령 매칭, 응답 시간을 확인할 수 있습니다. 녹음은 로컬 서버에서 처리하고 임시 파일은 처리 후 삭제합니다.

[whisper.cpp 공식 저장소](https://github.com/ggml-org/whisper.cpp)

공통 3D 캐릭터 모션은 Kay Lousberg의 KayKit Character Animations Free 1.1(CC0)을 사용하도록 준비했습니다. 포함 파일과 후보 클립은 [모션 목록](src/assets/animations/kaykit/README.md)에 정리했습니다.

## 미니게임 연습

방의 **미니게임 연습** 버튼에서 종목을 고른 뒤 카메라를 켭니다. 대표를 고르기 전에는 에린으로 연습합니다. 양손 들기는 두 손목을 어깨 위로 1초간 유지하면 성공합니다. 사람형은 양팔 방향, 루비는 양팔 높이를 날개에 반영합니다. 연습 결과는 해당 브라우저에서만 처리합니다.

새 종목은 `src/public/minigames/`에 소문자·숫자·하이픈으로 이름을 붙인 JS 파일을 만들고 `registry.js`의 `games`에 등록합니다. 서버를 다시 시작하면 연습 목록에 나타납니다. 기존 `hand-raise.js`처럼 종목별 `id`, `title`, `instruction`, `create()`를 내보냅니다. `create()`는 연습을 시작하거나 재시작할 때마다 호출됩니다. 반환한 객체의 `update({points, world, now})`는 화면 관절점, 3D 추정 관절점, 밀리초 시각을 받아 안내 문구를 반환합니다. 미검출·카메라 종료 시 관절점이 비어 있으므로 연속 동작의 타이머를 초기화합니다. 자원을 할당한 종목은 `dispose()`를 구현합니다.

방 설정에서 **한 바퀴 후 단체 미니게임**을 켜면 매 판 첫 주사위 순환 뒤 같은 방 전원이 단체 연습장에 입장합니다. 내 캐릭터를 크게 보고 다른 대표는 뒤편에서 확인합니다. 연습이 끝나면 각자 준비를 누릅니다. 전원 준비 후 본게임에서 성공을 기록하거나 건너뛰고, 전원이 마치면 다음 주사위 차례로 돌아갑니다. 단체 종목은 세션의 `complete` 속성으로 성공 여부를 제공합니다. 현 버전은 이 결과를 보드 점수에 더하지 않습니다.
