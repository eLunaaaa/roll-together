import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const model = fileURLToPath(new URL('./models/ggml-base.bin', import.meta.url));
const maxBytes = 1024 * 1024;
let transcribing = false;

function reject(message, status) {
  throw Object.assign(new Error(message), {status});
}

export async function transcribe(req) {
  if (!/^(audio\/(webm|mp4|ogg)|video\/webm)(?:;|$)/i.test(req.headers['content-type'] || '')) {
    reject('지원되는 마이크 녹음 형식이 필요해요.', 415);
  }
  if (transcribing) reject('다른 녹음을 인식 중이에요. 잠시 후 다시 시도해 주세요.', 429);
  transcribing = true;
  let directory;
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of req.iterator({destroyOnReturn:false})) {
      length += chunk.length;
      if (length > maxBytes) reject('녹음이 너무 길어요.', 413);
      chunks.push(chunk);
    }
    if (!length) reject('녹음이 비어 있어요.', 400);
    directory = await mkdtemp(join(tmpdir(),'roll-stt-'));
    const input = join(directory,'recording');
    const wav = join(directory,'recording.wav');
    const output = join(directory,'transcript');
    await writeFile(input,Buffer.concat(chunks));
    await execute('ffmpeg',['-nostdin','-v','error','-i',input,'-t','6','-vn','-ar','16000','-ac','1','-c:a','pcm_s16le',wav],{timeout:10000});
    const started = performance.now();
    await execute('whisper-cli',['-m',model,'-l','ko','-f',wav,'-otxt','-of',output,'-nt','-np'],{timeout:25000});
    const text = (await readFile(output+'.txt','utf8')).trim();
    return {text, inferenceMs:Math.round(performance.now()-started)};
  } catch (error) {
    if (error.status) throw error;
    console.error('STT failed:', error.code ?? error.name);
    reject('인식하지 못했어요. Whisper 모델과 whisper-cli, FFmpeg 설치를 확인해 주세요.', 422);
  } finally {
    try {
      if (directory) await rm(directory,{recursive:true,force:true});
    } finally {
      transcribing = false;
    }
  }
}
