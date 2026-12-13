/**
 * 카메라 진단과 미니게임에서 공유하는 MediaPipe 입력 처리.
 * 카메라 프레임을 추론해 화면에 골격을 그리고, pose-frame 이벤트로 화면 좌표·3D 추정 좌표·시각을 전달한다.
 * 진단 화면에 관절 표가 있으면 좌표와 가시성을 표시한다.
 */
import {acquireCamera,releaseCamera,hasActiveCamera} from '/minigames/camera-session.js';
import { FilesetResolver, PoseLandmarker } from '/pose/vision_bundle.mjs';

const video = document.querySelector('video');
const canvas = document.querySelector('canvas');
const context = canvas.getContext('2d');
const toggle = document.querySelector('#pose-toggle');
const status = document.querySelector('#pose-status');
const table = document.querySelector('#pose-joints');
const joints = [[11,'왼쪽 어깨'],[12,'오른쪽 어깨'],[13,'왼쪽 팔꿈치'],[14,'오른쪽 팔꿈치'],[15,'왼쪽 손목'],[16,'오른쪽 손목']];
const visibilityThreshold = .55;
let stream, detector, frame, operation = 0;
let lastVideoTime, lastInference, lastTable;

/**
 * 어깨부터 손목까지의 추정 좌표와 가시성을 진단 표에 표시한다.
 * @param {object[]} [world] 골반 중앙을 기준으로 한 미터 단위 관절 추정 좌표.
 * @param {object[]} [image] 정규화된 화면 관절 좌표와 가시성.
 */
function coordinates(world, image) {
  if (!table) return;
  table.innerHTML = joints.map(([index,name]) => {
    const point = world?.[index];
    const visibility = image?.[index]?.visibility;
    const fields = point ? [point.x, point.y, point.z].map(value => value.toFixed(2)) : ['–','–','–'];
    fields.push(Number.isFinite(visibility) ? Math.round(visibility*100) + '%' : '–');
    return `<tr><th scope="row">${name}</th>${fields.map(value => '<td>' + value + '</td>').join('')}</tr>`;
  }).join('');
}
coordinates();

/**
 * 영상의 크기에 맞춰 캔버스를 지우고 조건을 만족하는 골격과 관절 점을 그린다.
 * @param {object[]} [landmarks] 영상 기준 정규화 좌표. 미검출이면 기존 골격만 지운다.
 */
function draw(landmarks) {
  const {videoWidth:width, videoHeight:height} = video;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  context.clearRect(0,0,width,height);
  if (!landmarks) return;
  context.lineWidth = Math.max(2, width/240);
  context.lineCap = 'round';
  context.strokeStyle = '#93ffe1';
  for (const {start,end} of PoseLandmarker.POSE_CONNECTIONS) {
    const a = landmarks[start], b = landmarks[end];
    if (!a || !b || a.visibility < visibilityThreshold || b.visibility < visibilityThreshold) continue;
    context.beginPath();
    context.moveTo(a.x*width,a.y*height);
    context.lineTo(b.x*width,b.y*height);
    context.stroke();
  }
  for (const [index,point] of landmarks.entries()) {
    if (point.visibility < .25 || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) continue;
    context.fillStyle = point.visibility < visibilityThreshold ? '#bdc7c2' : index % 2 ? '#ffe170' : '#76ddff';
    context.beginPath();
    context.arc(point.x*width,point.y*height,Math.max(3,width/190),0,Math.PI*2);
    context.fill();
  }
}

/**
 * 화면 전용 복제 트랙을 종료한다. explicit이면 공유 원본도 해제한다.
 * 추론 요청과 스트림을 종료하고 화면과 구독자에게 관절 입력이 끊겼음을 알린다.
 * @param {boolean} [explicit=false] 사용자가 직접 끄기를 눌렀는지.
 * @param {string} [message] 종료 상태에 표시할 문구.
 */
function stop(message = '카메라 꺼짐', explicit=false) {
  if(explicit)releaseCamera();
  operation++;
  document.dispatchEvent(new CustomEvent('pose-frame'));
  cancelAnimationFrame(frame);
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
  video.srcObject = null;
  video.hidden = true;
  if (context) context.clearRect(0,0,canvas.width,canvas.height);
  coordinates();
  toggle.disabled = false;
  toggle.textContent = '카메라 켜기';
  status.textContent = message;
}

/**
 * 새 카메라 프레임이고 최소 추론 간격이 지났으면 MediaPipe를 실행한 뒤 다음 화면 프레임을 예약한다.
 * @param {number} now requestAnimationFrame의 시각(ms).
 */
function processFrame(now) {
  if (!stream) return;
  try {
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime && now-lastInference >= 65) {
      lastVideoTime = video.currentTime;
      lastInference = now;
      const result = detector.detectForVideo(video,now);
      const image = result.landmarks[0];
      draw(image);
      document.dispatchEvent(new CustomEvent('pose-frame',{detail:{points:image,world:result.worldLandmarks[0],now}}));
      if (now-lastTable >= 150) {
        lastTable = now;
        coordinates(result.worldLandmarks[0],image);
        const visible = joints.filter(([index]) => image?.[index]?.visibility >= visibilityThreshold).length;
        const nextStatus = visible ? `상체 관절 ${visible}/6 추적 중` : '몸을 카메라 화면 안으로 옮겨 주세요.';
        if (status.textContent !== nextStatus) status.textContent = nextStatus;
      }
    }
    frame = requestAnimationFrame(processFrame);
  } catch (error) {
    console.error(error);
    stop('인식 중 오류가 발생했어요. 카메라를 다시 켜 주세요.');
  }
}

/**
 * 모델과 복제 카메라를 연결하고 추론을 시작한다.
 * 이전 화면에서 원본이 살아 있으면 사용자 클릭 없이 호출한다.
 * 실패하면 재시도 버튼을 복원하고 operation으로 늦은 요청을 정리한다.
 * @returns {Promise<void>} 화면·모델·추론 루프를 갱신한다.
 */
async function startCamera(){
  if(stream || toggle.disabled)return;
  if (!navigator.mediaDevices?.getUserMedia || !context) {
    status.textContent = '카메라를 지원하는 브라우저에서 localhost 또는 HTTPS로 열어 주세요.';
    return;
  }
  const id = ++operation;
  toggle.disabled = true;
  status.textContent = '모델 불러오는 중…';
  try {
    if (!detector) {
      const files = await FilesetResolver.forVisionTasks('/pose/wasm');
      const loaded = await PoseLandmarker.createFromOptions(files, {
        baseOptions:{modelAssetPath:'/pose/pose_landmarker_lite.task'},
        runningMode:'VIDEO',
        numPoses:1,
      });
      if (id !== operation) return loaded.close();
      detector = loaded;
    }
  } catch (error) {
    console.error(error);
    if (id === operation) stop('모델을 열지 못했어요. npm run setup:pose 실행 결과를 확인해 주세요.');
    return;
  }
  status.textContent = '카메라 권한 확인 중…';
  try {
    const media = await acquireCamera({audio:false,video:{width:{ideal:640},height:{ideal:480},facingMode:'user'}});
    if (id !== operation) {
      media.getTracks().forEach(track => track.stop());
      return;
    }
    stream = media;
    media.getVideoTracks().forEach(track => track.addEventListener('ended', () => stop('카메라 연결이 끊겼어요.'), {once:true}));
    video.srcObject = media;
    await video.play();
    if (id !== operation) return;
    video.hidden = false;
    toggle.disabled = false;
    toggle.textContent = '카메라 끄기';
    status.textContent = '자세 찾는 중…';
    lastVideoTime = undefined;
    lastInference = lastTable = -Infinity;
    frame = requestAnimationFrame(processFrame);
  } catch (error) {
    console.error(error);
    if (id === operation) stop('카메라를 열 수 없어요. 브라우저 권한과 카메라 연결을 확인해 주세요.');
  }
}
toggle.addEventListener('click',()=>{
  if(stream)stop('카메라 꺼짐',true);
  else startCamera();
});
// 최초 권한은 사용자가 켠다. 화면 전환 후에는 살아 있는 세션만 자동 재연결한다.
if(hasActiveCamera())startCamera();
window.addEventListener('pagehide', () => {
  stop();
  detector?.close();
  detector = undefined;
});
