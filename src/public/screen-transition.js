/**
 * 주요 화면 사이의 원형 전환. 기존 화면의 원을 줄여 가린 뒤 다음 화면의 원을 펼친다.
 * 앱과 주사위 팝업이 같은 전환기를 공유한다. 서버 상태는 변경하지 않고 화면 교체만 감싼다.
 */

/**
 * 최상위 dialog에 원형 구멍을 그리는 전환기를 만든다. 대기 중인 전환은 순서대로 처리한다.
 * @returns {{run:Function}} run(change)는 화면을 가린 동안 change를 실행하고 전환 완료를 반환한다.
 */
export function createScreenTransition() {
  let queue = Promise.resolve();
  /**
   * 원형 마스크의 반지름을 보간한다. 초점은 화면 중앙이며 창 크기가 바뀌어도 전체를 덮는다.
   * @param {HTMLCanvasElement} canvas 전환 전용 캔버스.
   * @param {number} from 시작 반지름 비율(0~1).
   * @param {number} to 종료 반지름 비율(0~1).
   * @param {number} duration 애니메이션 길이(ms).
   * @returns {Promise<void>} 마지막 프레임을 그리면 완료된다.
   */
  function animate(canvas,from,to,duration) {
    const context = canvas.getContext('2d');
    const start = performance.now();
    return new Promise(resolve => {
      /** RAF 시각으로 원 크기를 갱신한다. 배경을 지운 뒤 원 안쪽만 투명하게 만든다. */
      function frame(now) {
        const width = innerWidth, height = innerHeight;
        if (canvas.width !== width || canvas.height !== height) {canvas.width=width;canvas.height=height;}
        const t = Math.min(1,(now-start)/duration);
        const eased = t*t*(3-2*t);
        const radius = Math.hypot(width,height)*.51*(from+(to-from)*eased);
        context.globalCompositeOperation='source-over';
        context.clearRect(0,0,width,height);
        context.fillStyle='#29223f';
        context.fillRect(0,0,width,height);
        context.globalCompositeOperation='destination-out';
        context.beginPath();
        context.arc(width/2,height/2,Math.max(0,radius),0,Math.PI*2);
        context.fill();
        if (t < 1) requestAnimationFrame(frame); else resolve();
      }
      requestAnimationFrame(frame);
    });
  }
  return {
    /**
     * 원이 완전히 닫혔을 때 화면을 교체한다. 모션 줄이기 설정에서는 즉시 교체한다.
     * @param {Function} change DOM을 갱신하는 동기 또는 비동기 콜백.
     * @returns {Promise<void>} 화면 교체와 펼치기 완료. 교체 실패 시 오버레이를 제거한 뒤 오류를 전달한다.
     */
    run(change) {
      const task = queue.then(async () => {
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
        const cover=document.createElement('dialog');
        cover.className='screen-iris';
        cover.setAttribute('aria-label','화면 이동 중');
        cover.addEventListener('cancel',event => event.preventDefault());
        const canvas=document.createElement('canvas');
        cover.append(canvas);
        document.body.append(cover);
        cover.showModal();
        try {
          await animate(canvas,1,0,260);
          await change();
          // 교체 중 다른 dialog가 열렸다면 전환막을 다시 최상단으로 올려 가린 상태를 유지한다.
          cover.close();
          cover.showModal();
          await animate(canvas,0,1,340);
        } finally {cover.close();cover.remove();}
      });
      queue=task.catch(() => {});
      return task;
    },
  };
}
