/**
 * MediaPipe Pose Landmarker Lite 모델 설치 명령. 버전이 고정된 파일을 받고 SHA-256 확인을 통과할 때만 src/models에 저장한다.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const directory = new URL('../src/models/', import.meta.url);
const model = new URL('pose_landmarker_lite.task', directory);
const url = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const expected = '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a';
/**
 * 파일 바이트의 SHA-256이 고정된 기대값과 같은지 판정한다.
 * @param {Buffer} bytes 기존 파일 또는 다운로드 바이트.
 * @returns {boolean} 해시 일치 여부.
 */
const verified = bytes => createHash('sha256').update(bytes).digest('hex') === expected;

const existing = await readFile(model).catch(error => {
  if (error.code !== 'ENOENT') throw error;
});
if (!existing || !verified(existing)) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Pose model download failed: ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!verified(bytes)) throw new Error('Pose model checksum mismatch');
  await mkdir(directory, {recursive:true});
  await writeFile(model, bytes);
}
console.log('MediaPipe Pose Landmarker Lite is installed and verified.');
