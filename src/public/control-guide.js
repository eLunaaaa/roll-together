/**
 * 조작 방법 칸의 흰 장갑 시범. 종목의 demo 데이터를 SVG와 Web Animations로 재생한다.
 * 실제 카메라나 게임 점수에는 접근하지 않는다. 안내를 닫으면 애니메이션·이벤트 구독을 해제한다.
 */
const namespace='http://www.w3.org/2000/svg';

/**
 * 손 시범을 마운트한다. 좌우뿐 아니라 한 손·엇갈린 동작도 같은 프레임 형식으로 표현할 수 있다.
 * @param {HTMLElement} container 시범 전용 영역. 기존 내용은 교체한다.
 * @param {{label:string,duration:number,cues:string[],hands:object[],direction?:string}} demo 360×210 좌표계의 키프레임 데이터. duration은 ms.
 * @returns {{dispose:Function}} 프레임·모션 설정 구독을 정리하고 영역을 비우는 함수.
 */
export function mountControlGuide(container,demo) {
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  const animations=[];
  container.innerHTML=`<div class="hand-demo-stage"><svg viewBox="0 0 360 210" role="img"><title></title>
    <ellipse cx="180" cy="186" rx="108" ry="10" fill="#d6c8ee" opacity=".5"/>
    <g class="hand-demo-arrow"><path d="M180 137V76m-10 10 10-10 10 10" fill="none" stroke="#bba5df" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g>
    </svg><button type="button" class="hand-demo-toggle" aria-label="손 시범 일시 정지">Ⅱ</button></div><div class="hand-demo-cues"></div>`;
  const svg=container.querySelector('svg');
  svg.querySelector('title').textContent=demo.label;
  const angle={up:0,right:90,down:180,left:270}[demo.direction];
  const arrow=svg.querySelector('.hand-demo-arrow');
  if (angle === undefined) arrow.remove(); else arrow.setAttribute('transform',`rotate(${angle} 180 106)`);
  const cues=container.querySelector('.hand-demo-cues');
  for (const text of demo.cues ?? []) {
    const cue=document.createElement('span');cue.textContent=text;cues.append(cue);
  }
  for (const hand of demo.hands) {
    const group=document.createElementNS(namespace,'g');
    const mirror=hand.side==='right'?-1:1;
    // 원본 벡터는 한 손만 정의하고 엄지 방향만 반전한다. 외부 이미지나 캐릭터 IP를 사용하지 않는다.
    group.innerHTML=`<g transform="scale(${mirror} 1)">
      <path d="M-19 20h38v25q-19 8-38 0z" fill="#a688d3" stroke="#695484" stroke-width="2.5"/>
      <path d="M-23 17C-27 5-34-1-37-12c-2-7 4-12 9-8l12 13-6-31c-1-8 10-11 12-3l5 20-2-29c0-9 12-9 13-1l2 27 4-22c2-8 13-6 12 2l-3 27 5-16c3-8 13-4 11 3l-6 35c-2 15-10 23-24 24-12 1-21-3-25-8z" fill="#fffefa" stroke="#7d728d" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M-10 7q11-7 22-1" fill="none" stroke="#ded8e8" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M-17 29h34" stroke="#d6c5ee" stroke-width="5" stroke-linecap="round"/>
    </g>`;
    svg.append(group);
    const frames=hand.frames.map(({offset,x,y,rotation=0})=>({offset,transform:`translate(${x}px, ${y}px) rotate(${rotation}deg)`}));
    // 정지 화면에서도 완성 자세를 보여 준다. 설정이 바뀌면 같은 애니메이션을 멈추거나 이어 재생한다.
    const animation=group.animate(frames,{duration:demo.duration,iterations:Infinity,easing:'ease-in-out'});
    animations.push(animation);
  }
  const button=container.querySelector('button');
  let manuallyPaused=false;
  /** 모션 줄이기와 사용자의 일시 정지를 함께 반영하고 버튼 접근성 상태를 맞춘다. */
  function sync() {
    const paused=media.matches || manuallyPaused;
    for (const animation of animations) {
      if (paused) {
        animation.pause();
        if (media.matches) animation.currentTime=demo.duration*.55;
      } else animation.play();
    }
    button.textContent=paused?'▶':'Ⅱ';
    button.setAttribute('aria-label',paused?'손 시범 재생':'손 시범 일시 정지');
    button.disabled=media.matches;
  }
  /** 반복 시범만 정지·재개한다. 게임의 카메라 입력이나 준비 상태는 바뀌지 않는다. */
  function toggle() {manuallyPaused=!manuallyPaused;sync();}
  button.addEventListener('click',toggle);
  media.addEventListener('change',sync);
  sync();
  return {
    /** 화면 교체 시 무한 애니메이션과 모션 설정 감시를 해제한다. */
    dispose() {
      animations.forEach(animation=>animation.cancel());
      media.removeEventListener('change',sync);
      button.removeEventListener('click',toggle);
      container.replaceChildren();
    },
  };
}
