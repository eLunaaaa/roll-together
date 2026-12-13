# Pose Landmarker는 내려받은 파일의 체크섬을 검증한 뒤 런타임 이미지에 넣는다.
FROM node:24-bookworm-slim AS pose
WORKDIR /app
COPY scripts/setup-pose.js scripts/
ADD https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task src/models/pose_landmarker_lite.task
RUN node scripts/setup-pose.js

# 런타임에 쓰는 코드, GLB, 텍스처와 모델만 포함한다.
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 ROLL_DATA_DIR=/app/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && mkdir /app/data && chown node:node /app/data
COPY src/server.js src/database.js src/stt.js src/bots.js src/minigame-round.js src/
COPY src/assets/npc/crow/ src/assets/npc/crow/
COPY src/public/ src/public/
COPY src/assets/animations/kaykit/ src/assets/animations/kaykit/
COPY src/assets/characters/kenney/game/ src/assets/characters/kenney/game/
COPY src/assets/kenney-platformer-kit/ src/assets/kenney-platformer-kit/
COPY --from=pose --chown=node:node /app/src/models/pose_landmarker_lite.task src/models/
USER node
EXPOSE 8080
CMD ["node", "src/server.js"]
