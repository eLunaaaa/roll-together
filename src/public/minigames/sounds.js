/**
 * app.js가 보드와 단체 경기에서 공유하는 효과음. 첫 사용자 클릭으로 오디오를 열고
 * 설정 패널에서 전체와 클릭 음량을 조절하고 음높이(Hz)와 길이(초)로 짧은 음을 합성한다. 재생 실패는 게임 진행에 영향을 주지 않는다.
 */
import {movementStart,rollTiming} from '/series.js';

const notes = {
  click:[1080], avatar:[523,784], toss:[330,440,554,740], land:[392,784],
  step:[185], shop:[659,988,831], coin:[988,1319], tick:[880],
  selected:[523,659,784,1047], count:[440], start:[880,1320],
  point:[740,988], timeout:[392,294], win:[523,659,784,1047,1319]
};
let context, output, muted=false, previous;
try { muted=localStorage.getItem('roll-muted')==='1'; } catch { /* 저장소가 차단되면 탭 안에서만 유지한다. */ }

/** @param {string} key 저장된 음량 키. @returns {number} 0~100 사이의 값, 최초 실행 시 75. */
function readLevel(key){
  try{
    const value=Number(localStorage.getItem(key)??75);
    if(Number.isFinite(value))return Math.max(0,Math.min(100,value));
  }catch{}
  return 75;
}
let volume=readLevel('roll-volume'), clicks=readLevel('roll-clicks');
const panel=document.createElement('div');
panel.id='sound-settings';
panel.setAttribute('popover','auto');
panel.setAttribute('aria-label','소리 설정');
panel.innerHTML='<strong>소리 설정</strong><label>전체 음량<output></output><input type="range" min="0" max="100" aria-label="전체 음량"></label><label>클릭음<output></output><input type="range" min="0" max="100" aria-label="클릭음"></label><div><button data-mute></button><button data-preview>미리 듣기</button></div>';
document.body.append(panel);
const [master,buttonLevel]=panel.querySelectorAll('input');
/** @returns {string} 상단 설정 버튼에 표시하는 실제 음량. */
export function soundLabel(){return muted||!volume?'소리 꺼짐':'소리 '+volume+'%';}

/** 슬라이더와 메인 출력 게인을 맞추고 설정을 브라우저에 보관한다. */
function syncSound(){
  if(output)output.gain.setTargetAtTime(muted?0:volume/100,context.currentTime,.01);
  for(const [slider,value] of [[master,volume],[buttonLevel,clicks]]){
    slider.value=value;
    slider.previousElementSibling.textContent=value+'%';
  }
  panel.querySelector('[data-mute]').textContent=muted||!volume?'소리 켜기':'음소거';
  const trigger=document.querySelector('[data-sound]');
  if(trigger)trigger.textContent=soundLabel();
  try{
    localStorage.setItem('roll-muted',muted?'1':'0');
    localStorage.setItem('roll-volume',String(volume));
    localStorage.setItem('roll-clicks',String(clicks));
  }catch{}
}
syncSound();
// 조절 중에는 음량만 바꾸고 손을 놓으면 해당 음을 한 번 재생한다.
panel.oninput=event=>{
  if(event.target===master){volume=master.valueAsNumber;muted=false;}
  else clicks=buttonLevel.valueAsNumber;
  syncSound();
};
panel.onchange=event=>playCue(event.target===master?'coin':'click');
/** @param {string} name 음형 이름. @param {number} delay 현재부터 재생까지 초. */
export function playCue(name,delay=0){
  if(!context || muted || !volume || (name==="click" && !clicks) || document.hidden || !Object.hasOwn(notes,name))return;
  const short=['step','tick','click'].includes(name);
  const span=name==='click' ? .095 : short ? .065 : .19;
  const peak=name==='click' ? .22*clicks/100 : short ? .075 : .105;
  notes[name].forEach((hz,i)=>{
    const at=context.currentTime+delay+i*.085;
    const tone=context.createOscillator(),gain=context.createGain();
    tone.type=short && name!=='click'?'sine':'triangle';
    tone.frequency.setValueAtTime(hz,at);
    if(short)tone.frequency.exponentialRampToValueAtTime(hz*.56,at+span);
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(peak,at+.006);
    gain.gain.exponentialRampToValueAtTime(.0001,at+span);
    tone.connect(gain).connect(output);
    tone.start(at);tone.stop(at+span+.01);
  });
}

/** 사용자 입력으로만 재생을 허용한다. 음소거하면 예약한 발소리도 즉시 차단한다. */
function handleClick(event){
  const button=event.target.closest('button');
  if(!button || button.disabled)return;
  if(button.hasAttribute('data-sound')){
    const rect=button.getBoundingClientRect();
    panel.style.top=rect.bottom+8+'px';
    panel.style.right=Math.max(12,innerWidth-rect.right)+'px';
  }
  if(button.hasAttribute('data-mute')){
    if(!volume){volume=75;muted=false;}
    else muted=!muted;
    syncSound();
  }
  if(muted || !window.AudioContext)return;
  try{
    if(!context){
      context=new AudioContext();
      output=context.createGain();
      output.gain.value=volume/100;
      output.connect(context.destination);
    }
    if(context.state==='suspended')context.resume().catch(()=>{});
    playCue(button.hasAttribute('data-preview')?'selected':button.dataset.action==='avatar'?'avatar':'click');
  }catch{ /* 오디오 장치가 없어도 버튼 입력은 계속 처리한다. */ }
}
document.addEventListener('click',handleClick,true);
// 같은 출처의 주사위 창과 미니게임에서도 상위 창의 음량을 공유한다.
document.addEventListener('load',event=>{
  if(event.target instanceof HTMLIFrameElement)event.target.contentDocument?.addEventListener('click',handleClick,true);
},true);

/** @param {object} roll 서버 이동 기록. @param {boolean} reduced 모션 축소 시 눈금만 알린다. */
export function soundRoll(roll,reduced){
  if(reduced){playCue('land');return;}
  if(!roll.continuation){
    playCue('toss');
    playCue('land',rollTiming.toss/1000);
  }
  for(let i=0;i<roll.to-roll.from;i++){
    playCue('step',((roll.continuation?0:movementStart)+(i+.7)*rollTiming.step)/1000);
  }
}

/** @param {object|null} room 서버 스냅샷. @param {string} name 내 이름. 폴링으로 같은 상태를 받아도 한 번만 알린다. */
export function soundRoom(room,name){
  if(!room){previous=undefined;return;}
  const gold=room.players.find(p=>p.name===name)?.gold;
  const key=room.code+'/'+room.round;
  if(previous?.key===key){
    if(previous.phase!==room.phase){
      if(room.phase==='shop')playCue('shop');
      if(room.phase==='finished')playCue('win');
      if(room.phase==='minigame-results'){
        playCue(room.minigame.results.some(p=>p.name===name&&p.place===1)?'win':'selected');
      }
    }
    if(gold>previous.gold)playCue('coin',.48);
  }
  previous={key,phase:room.phase,gold};
}
