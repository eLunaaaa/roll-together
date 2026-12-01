/**
 * 주사위 던지기 인식기의 임시 규칙 구현.
 * 양손을 어깨 아래에서 준비한 뒤 함께 위로 올리는 한 번의 동작을 찾는다.
 * 학습 모델은 같은 update(frame), reset(), dispose()와 결과 형식으로 교체한다.
 */

/**
 * @typedef {object} DiceRecognition
 * @property {boolean} complete 던지기 동작 완료 여부.
 * @property {boolean} tracked 양쪽 상체 관절이 보이는지 여부.
 * @property {number} progress 준비 위치부터의 상승 진행률(0~1).
 * @property {number} height 어깨 너비로 정규화한 양손 평균 높이. 1인칭 손 연출에 사용한다.
 * @property {'waiting'|'ready'|'rising'|'complete'} phase 현재 인식 단계.
 */
export class DiceGesture {
  /** 새 턴의 준비·상승 상태를 초기화한다. */
  constructor() { this.reset(); }

  /** 새 시도 또는 추적 중단 시 준비 위치와 동작 시간을 비운다. */
  reset() {
    this.anchor=null;
    this.movingSince=null;
    this.last=null;
    this.complete=false;
  }

  /**
   * 연속된 관절 프레임에서 아래→위로 던져 올리는 동작을 판정한다.
   * @param {{points?:object[],world?:object[],now:number}} frame 좌표와 단조 증가하는 시각(ms).
   * @returns {DiceRecognition} 시점 모듈과 입력 세션이 사용하는 공통 인식 결과.
   */
  update({points,now}) {
    const valid=[11,12,13,14,15,16].every(index =>
      points?.[index]?.visibility>=.55 && Number.isFinite(points[index].x) && Number.isFinite(points[index].y));
    if (!valid || !Number.isFinite(now)) {
      this.reset();
      return {complete:false,tracked:false,progress:0,height:0,phase:'waiting'};
    }
    if (this.last!==null && (now-this.last>600 || now<=this.last)) this.reset();
    this.last=now;
    const width=Math.hypot(points[11].x-points[12].x,points[11].y-points[12].y);
    if (width<.02) {
      this.reset();
      return {complete:false,tracked:false,progress:0,height:0,phase:'waiting'};
    }
    const heights=[11,12].map((shoulder,index)=>(points[shoulder].y-points[15+index].y)/width);
    if (this.movingSince!==null && now-this.movingSince>2500) this.reset();
    this.last=now;
    if (!this.anchor && heights.every(height=>height<=-.5)) this.anchor=heights;
    if (this.anchor && !this.complete) {
      const rise=Math.min(...heights.map((height,index)=>height-this.anchor[index]));
      if (rise>.15) this.movingSince??=now;
      if (rise<=.05) {
        this.movingSince=null;
        this.anchor=this.anchor.map((height,index)=>Math.min(height,heights[index]));
      }
      this.complete=rise>=.6 && heights.every(height=>height>=-.1);
    }
    const progress=this.anchor
      ? Math.max(0,Math.min(1,Math.min(...heights.map((height,index)=>height-this.anchor[index]))/.6)) : 0;
    return {
      complete:this.complete,tracked:true,progress,height:(heights[0]+heights[1])/2,
      phase:this.complete?'complete':!this.anchor?'waiting':this.movingSince!==null?'rising':'ready',
    };
  }

  /** 규칙 인식기 상태를 비운다. 학습 모델 구현에서는 여기서 추론 자원도 해제한다. */
  dispose() { this.reset(); }
}

/**
 * 현재 입력에 사용할 인식기를 만드는 교체 지점.
 * 학습 모델을 연결할 때 같은 규약을 구현한 인식기를 여기서 반환한다.
 * @returns {DiceGesture} update(frame), reset(), dispose()를 제공하는 인식기.
 */
export function createDiceRecognizer() { return new DiceGesture(); }
