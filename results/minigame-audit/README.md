# 미니게임 10종 2인 검증

독립된 Chrome 컨텍스트 두 개가 실제 HTTP 서버에 접속했다. 각 종목을 새 방에서 시작해 두 브라우저의 연습 화면에 합성 Pose 좌표를 전달했다. 준비 취소와 전원 준비를 거쳐 본게임에서도 같은 입력 경로를 사용했다. 아래 표는 그래픽 변경 후 두 번째 브라우저 실행에서 기록된 값이다.

| 경기 화면 | 유나 점수·순위·지급 금화 | 민수 점수·순위·지급 금화 |
|---|---|---|
| [깃발 신호소](01-flag-call.webp) | 5점 · 1위 · +30 | 5점 · 2위 · +20 |
| [교대 채굴장](02-crystal-mine.webp) | 8점 · 1위 · +30 | 8점 · 2위 · +20 |
| [찌를 봐!](03-quick-catch.webp) | 3점 · 1위 · +30 | 3점 · 2위 · +20 |
| [포즈 사진관](04-pose-photo.webp) | 3점 · 2위 · +20 | 3점 · 1위 · +30 |
| [어깨 퍼팅](05-tilt-putt.webp) | 3점 · 2위 · +20 | 3점 · 1위 · +30 |
| [우주 운석 피하기](06-meteor-run.webp) | 20점 · 1위 · +30 | 20점 · 2위 · +20 |
| [리듬 도마](07-rhythm-chop.webp) | 10점 · 2위 · +20 | 10점 · 1위 · +30 |
| [흔들흔들 탑 쌓기](08-balance-stack.webp) | 10점 · 1위 · +30 | 10점 · 1위 · +30 |
| [어디 숨었게?](09-hide-seek.webp) | 4점 · 1위 · +30 | 4점 · 1위 · +30 |
| [눈덩이 한 방!](10-snow-fight.webp) | 2점 · 1위 · +30 | 2점 · 1위 · +30 |

모든 경기에서 두 사람의 결과가 자동으로 기록됐고, 양쪽 모두 확인 후 보드의 다음 참가자 차례로 복귀했다. 두 지갑의 잔액은 각각 시작 금화 30개와 지급액의 합이었다. 첫 결과 화면에서 새로고침 후 같은 결과를 확인했다. 마지막 결과는 390px 화면에서도 가로 넘침이 없었다. 이 실행에서 페이지 예외와 HTTP 오류 응답은 각각 0건이었다. [결과 화면](results.webp) · [390px 결과](mobile.webp) · [실행 기록 JSON](report.json)

## 다시 실행하기

프로젝트 루트에서 `npm run check`와 `npm test`로 판정·서버 통합 검사를 실행한다. 브라우저 재현에는 Playwright Core와 Chrome이 필요하다. 다음 두 명령을 별도의 터미널에서 실행한다. 첫 번째 명령은 재현용 로컬 서버에서만 주사위와 추첨 순서를 고정한다.

```sh
PORT=4194 HOST=127.0.0.1 ROLL_HTTPS=0 ROLL_DATA_DIR="$(mktemp -d)" TEST_DRAW_SEQUENCE=1 node --import ./src/test/fixtures/roll-three.mjs src/server.js
```

```sh
PLAYWRIGHT_MODULE=/path/to/playwright-core AUDIT_OUTPUT=/tmp/roll-minigame-check node scripts/verify-minigames.cjs
```

브라우저 검증은 합성 입력에서 화면·판정·보상이 연결되는지 검사한다. 실제 웹캠에서의 정확도, 8인 렌더링 성능과 서로 다른 네트워크에서의 통화 품질은 별도 실험 항목이다.

## 그래픽 최종 확인 — 2026-12-03 11:51 KST

최종 소스에서 10종 연습장을 각각 열어 GLB 무대·내 캐릭터 화살표·가로 넘침·JS/HTTP 오류를 확인했다. WebGL 컨텍스트 생성을 차단한 별도 브라우저에서도 운석 게임의 2D 대체 필드가 표시됐다. 이 확인에서는 카메라를 촬영하거나 학습하지 않았다.

[깃발](final-preview/flag-call.jpg) · [채굴](final-preview/crystal-mine.jpg) · [낚시](final-preview/quick-catch.jpg) · [사진관](final-preview/pose-photo.jpg) · [퍼팅](final-preview/tilt-putt.jpg) · [운석](final-preview/meteor-run.jpg) · [리듬](final-preview/rhythm-chop.jpg) · [탑 쌓기](final-preview/balance-stack.jpg) · [숨바꼭질](final-preview/hide-seek.jpg) · [눈싸움](final-preview/snow-fight.jpg) · [WebGL 대체 화면](final-preview/fallback.jpg) · [최종 확인 JSON](final-preview/verification.json)

`npm run check`, `npm test` 26개와 `git diff --check`가 통과했다. 앞의 2인 본게임 기록은 실제 경기 상태 캡처이며, 이 절의 이미지는 배치 확인을 위한 입력 전 연습장 캡처다.
