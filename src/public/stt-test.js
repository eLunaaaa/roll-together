/**
 * 브라우저 마이크 진단 화면. 녹음 데이터를 로컬 STT API에 보내 텍스트, 등록 명령과 응답 시간을 표시한다.
 */
const button = document.querySelector('#stt-toggle');
const status = document.querySelector('#stt-status');
const text = document.querySelector('#stt-text');
const command = document.querySelector('#stt-command');
const latency = document.querySelector('#stt-latency');
const commands = new Map([
  ['손들어','손 들기'], ['손을들어','손 들기'], ['손들어줘','손 들기'],
  ['양팔벌려','양팔 벌리기'], ['양팔을벌려','양팔 벌리기'], ['양팔벌려줘','양팔 벌리기'],
  ['팔꿈치굽혀','팔꿈치 굽히기'], ['팔꿈치를굽혀','팔꿈치 굽히기'], ['팔꿈치굽혀줘','팔꿈치 굽히기'],
]);
let stream, recorder, timer, stoppedAt, active = true;

/**
 * 지정한 미디어의 트랙을 모두 종료한다.
 * @param {MediaStream} [media] 종료할 스트림. 생략하면 현재 녹음 스트림을 사용한다.
 */
function stopTracks(media = stream) {
  media?.getTracks().forEach(track => track.stop());
  if (media === stream) stream = undefined;
}
/**
 * 녹음 타이머와 마이크를 정리하고 다시 녹음할 수 있게 버튼 상태를 복원한다.
 */
function reset() {
  clearTimeout(timer);
  stopTracks();
  recorder = undefined;
  button.disabled = false;
  button.textContent = '녹음 시작';
}
/**
 * 녹음을 끝내고 인식 요청이 완료될 때까지 입력을 잠근다. 호출 시각은 결과 응답 시간 계산에 사용한다.
 */
function finish() {
  if (recorder?.state !== 'recording') return;
  stoppedAt = performance.now();
  recorder.stop();
  clearTimeout(timer);
  button.disabled = true;
  status.textContent = '음성 인식 중…';
}
// 클릭으로 녹음을 시작하거나 멈춘다. 종료 뒤 모은 오디오 조각을 로컬 전사 API에 전달한다.
button.addEventListener('click', async () => {
  if (recorder?.state === 'recording') return finish();
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    status.textContent = '마이크 녹음을 지원하는 브라우저에서 localhost로 열어 주세요.';
    return;
  }
  button.disabled = true;
  status.textContent = '마이크 권한 확인 중…';
  try {
    const media = await navigator.mediaDevices.getUserMedia({audio:true});
    if (!active) return stopTracks(media);
    stream = media;
    recorder = new MediaRecorder(media);
    const chunks = [];
    recorder.addEventListener('dataavailable', event => chunks.push(event.data));
    recorder.addEventListener('error', () => {
      reset();
      status.textContent = '녹음 중 오류가 발생했어요.';
    }, {once:true});
    recorder.addEventListener('stop', async () => {
      stopTracks(media);
      if (!active || !recorder || stoppedAt === undefined) return;
      try {
        const audio = new Blob(chunks,{type:recorder.mimeType});
        const response = await fetch('/stt/transcribe',{method:'POST',body:audio});
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        const normalized = result.text.normalize('NFKC').replace(/[\s\p{P}]/gu,'');
        text.textContent = result.text || '인식된 문장 없음';
        command.textContent = commands.get(normalized) ?? '등록된 명령과 일치하지 않아요.';
        latency.textContent = Math.round(performance.now()-stoppedAt) + ' ms';
        status.textContent = '인식 완료';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        reset();
      }
    }, {once:true});
    stoppedAt = undefined;
    text.textContent = command.textContent = latency.textContent = '—';
    recorder.start();
    timer = setTimeout(finish,5000);
    button.disabled = false;
    button.textContent = '녹음 종료';
    status.textContent = '녹음 중';
  } catch {
    reset();
    status.textContent = '마이크를 열 수 없어요. 브라우저 권한과 마이크 연결을 확인해 주세요.';
  }
});
window.addEventListener('pagehide', () => {
  active = false;
  reset();
});
window.addEventListener('pageshow', () => { active = true; });
