/**
 * 주사위 입력의 임시 규칙 판정. 상체 좌표에서 양손을 함께 올렸다 내리는 동작 두 번을 찾는다.
 * 학습 가중치를 연결하기 전에도 시점을 검증할 수 있게 pose-frame 이벤트의 좌표를 사용한다.
 */
export class DiceGesture {
  /** 새 주사위 입력 세션의 상태를 초기화한다. */
  constructor() { this.reset(); }

  /** 추적이 끊기거나 새 턴이 시작되면 누적 동작을 비운다. */
  reset() {
    this.anchor = null;
    this.peak = null;
    this.count = 0;
    this.started = null;
    this.last = null;
    this.height = 0;
  }

  /**
   * 양손이 각각 어깨 너비의 0.4배 이상 올라갔다 내려오면 한 번으로 센다.
   * @param {object[]} points MediaPipe 정규화 관절 좌표.
   * @param {number} now 단조 증가하는 프레임 시각(ms).
   * @returns {{complete:boolean,count:number,height:number,tracked:boolean}} 완료·횟수와 손 연출 높이.
   */
  update(points, now) {
    const valid = [11,12,13,14,15,16].every(index =>
      points?.[index]?.visibility >= .55 && Number.isFinite(points[index].x) && Number.isFinite(points[index].y));
    if (!valid || !Number.isFinite(now)) {
      this.reset();
      return {complete:false,count:0,height:0,tracked:false};
    }
    if (this.last !== null && (now-this.last>600 || now<=this.last || now-this.started>7000)) this.reset();
    const width = Math.hypot(points[11].x-points[12].x,points[11].y-points[12].y);
    if (width<.02) { this.reset(); return {complete:false,count:0,height:0,tracked:false}; }
    const heights = [11,12].map((shoulder,index) => (points[shoulder].y-points[15+index].y)/width);
    this.last = now;
    this.started ??= now;
    this.anchor ??= heights;
    this.height = (heights[0]+heights[1])/2;
    if (!this.peak) {
      this.anchor = this.anchor.map((value,index) => Math.min(value,heights[index]));
      if (heights.every((value,index) => value-this.anchor[index]>=.4)) this.peak = heights;
    } else {
      this.peak = this.peak.map((value,index) => Math.max(value,heights[index]));
      if (heights.every((value,index) => this.peak[index]-value>=.4)) {
        this.count++;
        this.peak = null;
        this.anchor = heights;
      }
    }
    return {complete:this.count>=2,count:this.count,height:this.height,tracked:true};
  }
}
