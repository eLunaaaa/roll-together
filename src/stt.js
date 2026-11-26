/**
 * 로컬 마이크 테스트에서 넘긴 녹음을 한국어 텍스트로 변환한다.
 * 녹음을 임시 경로에 작성해 FFmpeg로 변환하고 whisper-cli로 추론한 뒤 임시 파일을 제거한다.
 */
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

/**
 * 음성 API가 사용할 요청 오류를 발생시킨다.
 * @param {string} message 화면에 표시할 실패 이유.
 * @param {number} status HTTP 상태 코드.
 */
function reject(message, status) {
  throw Object.assign(new Error(message), {status});
}

/**
 * 지원되는 오디오 스트림을 한 번에 하나씩 처리한다. 처리 완료 후 임시 파일과 동시 실행 잠금을 정리한다.
 * @param {import("node:http").IncomingMessage} req 콘텐츠 유형 헤더와 녹음 바이트를 담은 요청.
 * @returns {Promise<{text:string,inferenceMs:number}>} 한국어 전사와 Whisper 처리 시간(ms).
 */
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
