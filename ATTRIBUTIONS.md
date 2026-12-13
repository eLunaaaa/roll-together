# Roll Together 출처 및 이용 내역

2026-12-13 기준으로 저장소의 의존성 목록, 설치 스크립트, 동봉 라이선스와 이전 버전의 제작 기록을 대조했다. 아래 라이선스 표기는 각 자료에 해당한다. 출처 기록이 없는 코드 조각의 원저자나 별도 배포 허가 여부까지 확인할 수는 없다.

## 게임 구현과 참고 자료

방과 턴 관리, 봇, 미니게임 추첨과 판정, 금화·왕관 정산, 동작 수집과 분류기 학습은 이 프로젝트에서 구현했다. OpenAI Codex로 설계·코드 작성·디버깅·문서화를 진행했다. [AI 활용과 검증 방법](README.md#ai-활용-내역)과 [개발 기록](Development.md)에 작업 과정을 기록했다.

- Nintendo의 Mario Party 시리즈에서 주사위 보드와 전원 연습 흐름을, Fall Guys에서 캐주얼한 캐릭터와 화면 연출 방향을 참고했다. 실제 플레이 모델은 아래 Kenney 자료를 편집했다.
- [DesignBookmark Motion](https://designbookmark.com/motion)의 Copy code 예제를 참고해 방 코드 복사·입력, 맵 선택, 판수 조절, 준비 완료와 체크 표시를 구현했다. [예제 6개와 적용 화면](README.md#미니게임-연습)은 README 하단 표에 정리했다. 저장소에서 예제의 별도 라이선스는 확인되지 않았다.

## 게임 효과음

[효과음 모듈](src/public/minigames/sounds.js)은 OpenAI Codex를 활용해 이 프로젝트에서 작성했다. 브라우저 내장 Web Audio API의 OscillatorNode와 GainNode로 짧은 음을 합성한다. 버튼, 주사위, 이동, 상점, 추첨, 경기 진행 및 결과에 사용하며 외부 녹음·샘플·음악 파일은 사용하지 않는다.

## 실행 코드와 모델

| 출처 | 버전 또는 파일 | 사용 범위 |
|---|---|---|
| [Three.js](https://github.com/mrdoob/three) | 0.187.0 · MIT | 보드, 캐릭터 GLB 로딩과 3D 애니메이션 |
| [node-postgres](https://github.com/brianc/node-postgres) | pg 8.23.1 · MIT | [PostgreSQL 연결](src/database.js) |
| [Google MediaPipe](https://github.com/google-ai-edge/mediapipe) | @mediapipe/tasks-vision 1.2.3 · Apache-2.0 | 브라우저에서 자세 추정. 패키지의 라이선스 표기 |
| [Google Pose Landmarker Lite](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) | float16 v1 | [공식 예제](https://github.com/google-ai-edge/mediapipe-samples-web/blob/main/src/tasks/pose-landmarker.ts)를 참고해 [설치 및 해시 검사](scripts/setup-pose.js) |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) · [모델 배포처](https://huggingface.co/ggerganov/whisper.cpp/tree/5359861c739e955e79d9a303bcbc70fb988958b1) | ggml-base.bin | [음성 테스트 설치](scripts/setup-stt.js)와 [로컬 추론](src/stt.js) |

직접 의존성과 하위 패키지의 버전·라이선스 기록은 [package-lock.json](package-lock.json)에 있다. 자세 추정과 음성 인식은 외부 사전학습 모델을 사용한다. 프로젝트에서 수집한 관절 데이터로 학습한 동작 분류기의 결과는 [실험 기록](results/quantitative/20261208/README.md)에서 확인할 수 있다.

- [수집 환경](scripts/requirements-gestures.txt)에서 MediaPipe, OpenCV, Pillow, NumPy와 macOS용 PyObjC를 사용했다. [학습 환경](scripts/requirements-train-gestures.txt)에는 PyTorch와 Matplotlib을 추가했다.
- [미니게임 브라우저 검증](scripts/verify-minigames.cjs)에는 [Microsoft Playwright](https://github.com/microsoft/playwright)를 사용한다. [CI](.github/workflows/ci.yml)는 GitHub의 [checkout](https://github.com/actions/checkout)과 [setup-node](https://github.com/actions/setup-node)를 사용한다.

## 현재 게임의 모델과 애니메이션

| 원작과 제작자 | 적용 및 변경 | 이용 조건 기록 |
|---|---|---|
| Kenney · [Platformer Kit 4.1](https://opengameart.org/content/platformer-kit-0) | [지형·소품과 컬러맵](src/assets/kenney-platformer-kit/), [캐릭터](src/assets/characters/kenney/) 5종의 리깅·표정·동작 편집 및 [색상 변형 3종](scripts/prepare-kenney-variants.py) | [CC0](src/assets/kenney-platformer-kit/License.txt) |
| RazielNozac · [Crow_rig](https://blendswap.com/blend/31727) | 상점 NPC. 원본의 83프레임 포즈와 재질을 게임용 GLB로 변환 | [CC BY, 버전 미표기 및 변경 내역](src/assets/npc/crow/ATTRIBUTION.md) |
| Kay Lousberg · [KayKit Character Animations 1.1](https://kaylousberg.itch.io/kaykit-character-animations) | [수록 클립과 후보 목록](src/assets/animations/kaykit/README.md). 구버전 미라의 환호에도 사용 | [CC0](src/assets/animations/kaykit/License.txt) |

[Blender](https://www.blender.org/)에서 캐릭터를 편집했다. [리깅 스크립트](scripts/rig-kenney-characters.py)는 mushus의 [Smooth Weight operator.py](https://github.com/mushus/blender-addons/tree/dc3e2636c272b9a497cdd7769eb0621b602974f8/addons/weight_smooth)를 외부 경로에서 불러온다.

## 저장소에 남아 있는 구버전 판타지 캐릭터

[편집 파일](src/assets/characters/)과 [이전 게임 모델](src/assets/characters/game/)의 제작 기록이다. 현재 플레이 캐릭터 8종과 구분한다. 로컬 보관 태그 `archive/throne-tournament-2026-11-28`의 README에서 복원했다. 특히 루비는 원본에 비상업용 팬아트 안내가 있어 공개 배포 전에 별도 확인이 필요하다.

- 미라를 제외한 사람형 여섯 모델의 공통 몸 리그는 **SebastianL**의 Simple Character (rigged)를 수정했습니다. 원본 몸 메시의 웨이트를 사용했습니다. [BlendSwap 원본](https://blendswap.com/blend/14431) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- 루비의 Blender 모델, 게임 모델, 초상화와 로비 일러스트는 **Dynamic123**의 **Dark Spyro**를 바탕으로 합니다. 네발 체형을 사용하고 색, 뿔, 눈과 게임용 리그·모션을 수정했습니다. 제공된 파일의 이용 안내에 비상업용 팬아트로 표시되어 있습니다. [BlendSwap 원본](https://www.blendswap.com/blends/view/93349) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- 에린·레오의 얼굴 메시와 텍스처는 **DANILKO**의 Base Female Model with Anime Face를 수정했습니다. 캐릭터 키에 맞춰 얼굴 전체의 크기를 균일하게 조정했습니다. 에린은 엘프 귀와 금발, 레오는 갈색 앞머리와 열린 투구를 적용했습니다. [BlendSwap 원본](https://blendswap.com/blend/22080) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/)
- 미라는 **girl. woman, mesh base.**의 몸·얼굴·눈·상의와 팔 웨이트를 사용합니다. 뿔, 날개와 치마를 새로 만들었습니다. [원본 메시](https://www.blendswap.com/blends/view/84698) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/)
- 미라의 머리카락은 **neutralize**의 *Anime Hair 8*을 사용했습니다. 미라의 이마·뿔에 맞춰 위치와 길이를 조정하고 은백색 재질과 머리뼈 웨이트를 적용했습니다. [머리카락 원본](https://sketchfab.com/3d-models/anime-hair-8-1dfdb8070a8a42e1aab9fd38fa5630ac) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- 미라의 걷기·달리기는 팔꿈치·손목의 굽힘, 골반의 체중 이동과 발목의 접지 동작을 포함합니다. Blender 5.3에서 Wiggle Bones 1.1.2로 계산한 뒷머리와 치마의 움직임을 걷기·달리기·던지기·환호에 구워 GLB에 담았습니다. 편집용 모델의 Action Editor에서 `Walk · before articulated gait`와 `Run · before articulated gait`로 이전 동작을 볼 수 있습니다. [Wiggle Bones 소스](https://github.com/Hans-xwh/wiggle-bones/tree/7952297b573d966384c00de41e0ca8a8be812c47)
- 미라의 걷기·달리기 팔 동작은 CC0 Mesh2Motion 클립을 기존 리그에 옮겼습니다. 승리 환호는 Mesh2Motion의 양팔 환호와 KayKit의 짧은 점프를 합쳤습니다. 양손 주사위 던지기는 Mesh2Motion의 양손 동작을 참고해 손목 경로와 주사위가 떠나는 순간을 조정했습니다. [Mesh2Motion 고정 버전](https://github.com/Mesh2Motion/mesh2motion-app/tree/2609e0345371763c4c390f751d79021285da04b1) · [KayKit 원본](https://kaylousberg.itch.io/kaykit-character-animations)
- 웃음·슬픔·화남·놀람·눈 깜빡임·입 벌리기는 Sean Buckley와 Olaf Delgado-Friedrichs의 CC0 Vitruvian 변형을 Blender용 Mesh Expression Retargeter의 대응점 보간으로 변환했습니다. 편집용 Blender 모델의 `Atelier · body`에서 Shape Keys 슬라이더로 조절할 수 있습니다. 게임 미리보기에서 표정을 고르면 얼굴을 확대합니다. [Vitruvian 고정 버전](https://github.com/Upliner/CharMorph-Vitruvian/tree/c252d1fc7f00ba59d87b66b3d32fa3471fc6ee44) · [표정 전송 도구](https://github.com/Vidyut/mesh-expression-retargeter/tree/c53e0a14dbc5deef680c0c38378fdf23250cfe1c)
- 브록·도르·핀의 얼굴은 MakeHuman Community의 MPFB2 2.0.18 남성 베이스와 CC0 형태 타깃을 바탕으로 제작했습니다. [MPFB2 자산 라이선스](https://github.com/makehumancommunity/mpfb2/blob/v2.0.18/LICENSE.ASSETS.md)
