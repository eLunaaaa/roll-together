# Roll Together 클라우드 배포

포트폴리오 데모는 Cloud Run에 게임 서버를 배포하고, Cloud SQL for PostgreSQL에 계정·세션·친구를 보관하는 구성이다. 로컬에서는 별도 DB 설치 없이 SQLite를 쓴다. [Cloud Run 소스 배포](https://cloud.google.com/run/docs/deploying-source-code) · [Cloud SQL 연결](https://cloud.google.com/sql/docs/postgres/connect-run)

```mermaid
flowchart LR
    Browser["브라우저<br/>3D 보드 · 카메라 동작 판정"] -->|HTTPS| Run["Cloud Run<br/>Node.js · 방과 턴 관리"]
    Run -->|PostgreSQL · Unix 소켓| DB[("Cloud SQL<br/>계정 · 세션 · 친구")]
    Secret["Secret Manager"] -->|DATABASE_URL| Run
    Repo["GitHub Actions"] -->|SQLite · PostgreSQL 테스트 / 이미지 빌드| Docker["Dockerfile"]
```

| 테이블 | 키와 저장 데이터 |
| --- | --- |
| `accounts` | 닉네임이 기본 키. 비밀번호는 무작위 salt와 scrypt 해시로 저장한다. |
| `sessions` | 세션 토큰이 기본 키. 계정과 만료 시각을 기록한다. |
| `friends` | 요청을 보낸 사람과 받은 사람이 복합 기본 키. 수락 여부를 기록한다. |

테이블은 앱을 처음 실행할 때 생성한다. 개발 PC의 SQLite 데이터와 배포한 PostgreSQL 데이터는 각 환경에서 따로 관리한다. 진행 중인 방, 턴, 판수와 점수는 서버 메모리에 있으므로 유휴 상태로 인스턴스가 종료되거나 새 버전을 배포하면 새 방을 만들어야 한다. 데모는 서비스 최대 인스턴스를 1개로 제한하고 단일 리비전에 트래픽을 연결한다. 여러 서버에서 방을 이어가려면 방 상태를 공유 저장소로 옮기고 턴 전환을 원자적으로 갱신하는 작업이 필요하다. [Cloud Run 인스턴스 제한](https://cloud.google.com/run/docs/configuring/max-instances)

## 영상·음성 통화 설계

방 통화를 붙일 때 Cloud Run은 방 생성·입장에 성공한 사용자에게 LiveKit Cloud 입장 토큰을 같은 응답으로 보낸다. 브라우저는 대기실에 들어가면서 통화를 연결한다. LiveKit의 API 키와 비밀은 Secret Manager를 통해 서버에 주입한다. 브라우저가 영상·음성을 LiveKit에 직접 송신하고 참가자 영상을 구독한다. 화면 UX, 권한과 검증 순서는 [방 영상·음성 통화](Architecture.md#방-영상음성-통화)에 적었다.

## 로컬 PostgreSQL 테스트

빈 테스트 DB의 주소를 넣으면 SQLite에서 실행하던 통합 테스트를 PostgreSQL에서도 실행한다. 새 계정을 만들고 친구 요청·8인 방·두 판 진행을 확인한 뒤 서버를 재시작해 세션과 친구 목록이 남는지 검사한다.

```sh
TEST_DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:5432/roll_test' npm test
```

실제 앱은 `DATABASE_URL`을 읽는다. 값을 생략하면 기존 `.roll-together/game.sqlite`를 사용한다. `GET /healthz`는 DB가 응답하면 200, 연결 확인에 실패하면 503을 반환한다. `Dockerfile`은 게임용 자산과 버전이 고정된 MediaPipe 모델을 포함한다. 브라우저에서 카메라를 쓰는 동작 판정은 배포판에서도 실행할 수 있고, Whisper 마이크 진단은 기존 로컬 환경에서 실행한다.

## Cloud Run에 올리기

1. Google Cloud 프로젝트에서 Cloud Run, Cloud Build, Artifact Registry, Cloud SQL Admin, Secret Manager API를 사용 설정한다. 같은 리전의 Cloud SQL에 빈 PostgreSQL DB `roll_together`와 앱 계정을 만든다. 앱 계정에는 해당 DB에서 테이블을 만들 수 있는 권한을 부여한다.
2. Cloud Run 서비스 계정에 Cloud SQL Client 권한을 부여한다. Secret Manager에 `roll-db-url` 비밀을 만들고 버전을 추가한다. 이 비밀에 대해 서비스 계정에 Secret Manager Secret Accessor 권한을 부여한다. 비밀 값은 아래 형식을 사용하고 비밀번호에 URI 예약 문자가 있으면 인코딩한다. [Cloud SQL 권한](https://cloud.google.com/sql/docs/postgres/connect-run) · [Cloud Run 비밀 연결](https://cloud.google.com/run/docs/configuring/services/secrets)

   ```text
   postgresql://APP_USER:APP_PASSWORD@localhost/roll_together?host=/cloudsql/PROJECT_ID:REGION:INSTANCE
   ```

3. 저장소 루트에서 변수의 예시 값을 바꿔 실행한다. 커밋된 소스에서 `.gcloudignore`가 허용하는 파일로 컨테이너를 빌드한다. 공개 데모에서는 Cloud Run의 호출자 IAM 확인을 끄고, 가입·로그인은 게임 화면에서 처리한다. [gcloud run deploy](https://cloud.google.com/sdk/gcloud/reference/run/deploy)

   ```sh
   roll_project='PROJECT_ID'
   roll_region='REGION'
   roll_instance="${roll_project}:${roll_region}:INSTANCE"
   roll_runtime="roll-runtime@${roll_project}.iam.gserviceaccount.com"
   roll_source=$(mktemp -d)
   git archive HEAD | tar -x -C "$roll_source"

   gcloud run deploy roll-together \
     --source "$roll_source" \
     --project "$roll_project" --region "$roll_region" \
     --service-account "$roll_runtime" --execution-environment gen2 \
     --add-cloudsql-instances "$roll_instance" \
     --set-secrets DATABASE_URL=roll-db-url:1 \
     --set-env-vars ROLL_HTTPS=1 --max 1 \
     --startup-probe='httpGet.path=/healthz,httpGet.port=8080,periodSeconds=5,timeoutSeconds=4,failureThreshold=6' \
     --no-invoker-iam-check
   ```

4. 배포 URL의 `/healthz`에서 200을 확인한다. 두 브라우저에서 다른 계정으로 가입한 뒤 방 입장, 캐릭터 선택, 주사위 턴과 카메라 연습을 확인한다. 새 리비전에 올린 뒤 계정으로 다시 로그인해 친구 목록이 남는지 확인한다.
