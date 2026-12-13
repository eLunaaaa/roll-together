/**
 * 서버가 이미 추첨한 미니게임을 세로 슬롯 릴로 보여준다. app.js가 보드 위 roulette 모달에 연결한다.
 * 서버 시각을 performance.now()에 맞춰 늦게 들어온 화면도 같은 종목·종료 시점으로 복귀한다.
 */
/**
 * @param {HTMLElement} container 보드 위 자동 추첨 모달.
 * @param {object} draw 후보, 선택 ID, 서버 시작/종료/현재 시각(ms).
 * @param {number} playerCount 전원 참가 안내에 표시할 인원.
 * @param {Function} cue 릴 이동과 당첨 시 호출할 효과음 함수.
 * @returns {{update:Function,dispose:Function}} 시각 동기화와 자원 해제 API.
 */
export function mountRoulette(container,draw,playerCount,cue=()=>{}){
  container.innerHTML=`<p class="crumb roulette-trigger"></p><h2 id="roulette-title">다 같이 미니게임!</h2>
    <section class="roulette-machine" aria-label="미니게임 추첨">
      <div class="roulette-lights" aria-hidden="true">● ● ● ● ● ● ● ● ●</div>
      <div class="roulette-window" aria-hidden="true"><div class="roulette-reel"><div></div><div></div><div></div></div></div>
      <p class="roulette-status" role="status" aria-live="polite">무슨 게임이 나올까?</p>
    </section><p class="roulette-footnote">최근에 나온 게임은 조금 덜 나와요.</p>`;
  const trigger=container.querySelector('.roulette-trigger');
  trigger.textContent=draw.trigger+'님이 미니게임 칸에 도착했어요 · '+playerCount+'명 전원 참가';
  const machine=container.querySelector('.roulette-machine');
  const reel=container.querySelector('.roulette-reel');
  const rows=[...reel.children];
  const status=container.querySelector('.roulette-status');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let elapsed=0,anchor=0,frame=0,lastStep=-1,lastReduced=reduce.matches,revealed=false;
  /** @param {object} next 같은 서버 추첨 스냅샷. 로컬 벽시계와 무관하게 경과 시간을 맞춘다. */
  function update(next){draw=next;elapsed=next.serverNow-next.startAt;anchor=performance.now();}
  update(draw);
  /** @param {number} now 브라우저 단조 시각(ms). 감속하다 서버 결과에서 정확히 멈춘다. */
  function tick(now){
    const progress=Math.max(0,Math.min(1,(elapsed+now-anchor)/(draw.stopAt-draw.startAt)));
    const distance=48*(1-Math.pow(1-progress,3));
    const step=Math.floor(distance);
    const winner=draw.options.findIndex(g=>g.id===draw.game);
    const index=((winner-48+step)%draw.options.length+draw.options.length)%draw.options.length;
    if(reduce.matches && progress<1){rows[0].textContent='미니게임 고르는 중';reel.style.transform='none';}
    else{
      if(step!==lastStep || lastReduced!==reduce.matches || reduce.matches){
        rows.forEach((row,i)=>{row.textContent=draw.options[(index+i-1+draw.options.length)%draw.options.length].title;});
      }
      reel.style.transform=`translateY(${-96*(1+distance-step)}px)`;
    }
    if(!reduce.matches && step!==lastStep && step%3===0 && progress<1)cue('tick');
    lastStep=step;lastReduced=reduce.matches;
    if(progress===1 && !revealed){
      cue('selected');
      revealed=true;machine.classList.add('is-selected');
      status.textContent=draw.options[winner].title+'! 연습장으로 이동해요.';
    }
    frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);
  return {update,
    /** 장면 전환 시 RAF를 취소한다. 이전 추첨이 다음 연습 화면을 변경하지 못하게 한다. */
    dispose(){cancelAnimationFrame(frame);},
  };
}
