/**
 * 같은 게임 탭의 보드·주사위·연습 iframe에 카메라 세션을 공유한다.
 * 원본 트랙은 상위 탭에 유지하고 각 화면에는 복제 트랙을 전달한다.
 * 권한은 브라우저가 관리한다. 명시적 끄기나 탭 종료 시 원본도 해제한다.
 */
const key='__rollCameraSession';
/** @returns {Window} 같은 출처 상위 탭 또는 독립 테스트 창. */
function owner(){
  try{if(window.top.location.origin===location.origin)return window.top;}catch{}
  return window;
}
/** @param {MediaStreamConstraints} constraints 카메라 요청 설정. @returns {Promise<MediaStream>} 화면 전용 복제 스트림. */
export async function acquireCamera(constraints){
  const host=owner();
  let session=host[key];
  if(!session || session.stream?.getVideoTracks().some(t=>t.readyState==='ended')){
    session={};
    host[key]=session;
    session.pending=host.navigator.mediaDevices.getUserMedia(constraints).then(stream=>{
      if(host[key]!==session){
        stream.getTracks().forEach(t=>t.stop());
        throw new Error('카메라 요청이 취소됐어요.');
      }
      session.stream=stream;
      return stream;
    }).catch(error=>{if(host[key]===session)delete host[key];throw error;});
    host.addEventListener('pagehide',()=>{session.stream?.getTracks().forEach(t=>t.stop());if(host[key]===session)delete host[key];},{once:true});
  }
  const stream=await session.pending;
  return stream.clone();
}
/** 명시적 카메라 끄기·로그아웃 시 공유 원본을 중지한다. */
export function releaseCamera(){
  const host=owner(),session=host[key];
  delete host[key];
  session?.stream?.getTracks().forEach(t=>t.stop());
}

/** @returns {boolean} 이전 화면에서 승인받은 카메라 원본이 현재 살아 있는지. */
export function hasActiveCamera(){
  return owner()[key]?.stream?.getVideoTracks().some(track=>track.readyState==='live')??false;
}
