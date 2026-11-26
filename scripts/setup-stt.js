/**
 * Whisper 다국어 base 모델 설치 명령. 버전이 고정된 파일을 받고 SHA-256 확인을 통과할 때만 src/models에 저장한다.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const directory = new URL('../src/models/', import.meta.url);
const model = new URL('ggml-base.bin', directory);
const url = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin';
const expected = '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe';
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
  if (!response.ok) throw new Error('Whisper model download failed: ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!verified(bytes)) throw new Error('Whisper model checksum mismatch');
  await mkdir(directory,{recursive:true});
  await writeFile(model,bytes);
}
console.log('Whisper base multilingual model is installed and verified.');
