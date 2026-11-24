import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const directory = new URL('../src/models/', import.meta.url);
const model = new URL('ggml-base.bin', directory);
const url = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin';
const expected = '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe';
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
