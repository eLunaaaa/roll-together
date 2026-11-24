import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const directory = new URL('../src/models/', import.meta.url);
const model = new URL('pose_landmarker_lite.task', directory);
const url = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const expected = '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a';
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
