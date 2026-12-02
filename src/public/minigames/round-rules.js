/** 미니게임 10종의 종료·실패·순위 계약. 안내, 브라우저 타이머, 서버 결과 검증이 같은 정의를 사용한다. */
const definitions = [
  ['flag-call',5,'틀린 손을 들면 유지 시간이 초기화돼요. 같은 신호를 0.35초 유지해요.'],
  ['crystal-mine',8,'8초 안에 못 캐면 처음부터 다시 해요. 가장 많이 캔 기록은 남아요.'],
  ['quick-catch',3,'너무 일찍 들거나 입질 후 0.9초를 넘기면 그 물고기부터 다시 도전해요.'],
  ['pose-photo',3,'2.4초 카운트가 끝나는 순간 자세를 확인해요. 틀리면 같은 포즈를 다시 찍어요.'],
  ['tilt-putt',3,'홀 위에서 어깨를 수평으로 0.45초 유지해요. 벗어나면 유지 시간이 초기화돼요.'],
  ['meteor-run',20,'운석과 부딪히면 다시 출발해요. 연속으로 가장 많이 피한 기록은 남아요.'],
  ['rhythm-chop',10,'표시선 앞뒤 0.18초 안에 내려쳐요. 빗나가면 득점 없이 다음 박자로 넘어가요.'],
  ['balance-stack',10,'탑이 넘어지면 다시 쌓아요. 가장 높이 쌓은 기록은 남아요.'],
  ['hide-seek',null,'선택 시간은 매 라운드 12초예요. 미응답자는 그 라운드에 점수를 얻지 못해요.'],
  ['snow-fight',null,'명중하면 충전량만큼, 피하면 1점이에요. 미응답자는 그 라운드 무득점이에요.'],
];
export const roundRules = Object.fromEntries(definitions.map(([id,goal,failure])=>[id,{
  goal, limitMs: goal===null?null:45000, failure,
  ending: goal===null?'모두 공격을 두 번씩 하면 종료해요. 총점이 높은 순서로 순위를 정해요.':'45초 안에 목표를 완성하면 먼저 마친 순서예요. 미완성은 최고 진행 기록으로 순위를 정해요.',
}]));
export const readyCountdownMs = 3000;
export const resultGraceMs = 2000;

/**
 * 개인 판정에 벽시계 제한과 최고 기록을 추가한다. 자세 검출이 끊겨도 제한 시간은 흐른다.
 * @param {object} core 종목의 원래 세션. @param {object} rule goal,limitMs 규칙.
 * @returns {object} update/tick, 본게임 시계 설정, 종료 보고를 제공하는 세션.
 */
export function timedSession(core,rule) {
  if(!rule?.limitMs)return core;
  let start, finished=false, report;
  const state=core.state;
  state.bestScore=0;
  state.remainingMs=rule.limitMs;
  /** @param {number} now 단조 증가 브라우저 시각(ms). @returns {boolean} 입력을 받을 수 있는지 여부. */
  function tick(now) {
    if(finished || start===undefined || !Number.isFinite(now))return false;
    state.remainingMs=Math.max(0,Math.min(rule.limitMs,start+rule.limitMs-now));
    state.countdown=Math.max(0,Math.ceil((start-now)/1000));
    if(now<start)return false;
    if(now>=start+rule.limitMs)finish('timeout',rule.limitMs);
    return !finished;
  }
  /** @param {string} outcome complete/timeout. @param {number} elapsedMs 경과 ms. 종료 기록을 한 번 확정한다. */
  function finish(outcome,elapsedMs) {
    finished=true;
    report={outcome,score:state.bestScore,elapsedMs:Math.round(elapsedMs)};
    state.cue=outcome==='complete'?'도전 성공!':'시간 종료';
  }
  return {
    state,
    get complete(){return finished;},
    get report(){return report;},
    /** 서버의 시작 시각을 브라우저 단조 시계로 옮긴다. 재조회에서는 기존 입력을 초기화하지 않는다. */
    setClock({startedAt,serverNow},now){start=now+startedAt-serverNow;tick(now);},
    tick,
    /** @param {object} frame Pose 좌표와 now(ms). @returns {string} 안내. 연습 시계는 첫 유효 자세에서 시작한다. */
    update(frame){
      if(start===undefined && frame.points?.[11]?.visibility>=.55 && frame.points?.[12]?.visibility>=.55)start=frame.now;
      if(!tick(frame.now))return finished?state.cue:state.countdown?`${state.countdown} · 곧 시작해요`:'카메라를 켜고 자세를 맞춰 주세요.';
      const hint=core.update(frame);
      state.bestScore=Math.max(state.bestScore,state.score);
      if(core.complete)finish('complete',Math.min(rule.limitMs,Math.max(0,frame.now-start)));
      return hint;
    },
    dispose(){core.dispose?.();},
  };
}

/**
 * @param {object[]} members 이름, result, score, elapsedMs가 확정된 참가자.
 * @param {boolean} competitive 서버 대결이면 점수만 비교한다.
 * @returns {object[]} 공동 순위를 포함한 정렬 결과와 금화. 포기·무득점은 0개, 그 외 30/20/10/5개.
 */
export function rankMinigame(members,competitive=false){
  const compare=(a,b)=>(a.result==='skip')-(b.result==='skip') || b.score-a.score ||
    (!competitive && a.result==='complete' && b.result==='complete'?a.elapsedMs-b.elapsedMs:0);
  const sorted=members.map(p=>({...p})).sort(compare);
  return sorted.map((p,i)=>{
    const place=sorted.filter(other=>compare(other,p)<0).length+1;
    return {...p,place,gold:p.result==='skip'||p.score===0?0:([30,20,10][place-1]??5)};
  });
}
