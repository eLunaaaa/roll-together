export const handRaise = {
  id:'hand-raise', title:'양손 들기',
  instruction:'두 손목을 어깨보다 높이 올려 1초 유지하세요.',
  create() {
    let start, complete = false;
    return {
      get complete() { return complete; },
      update({points, now}) {
        if (complete) return '연습 성공!';
        const visible = [11,12,13,14,15,16].every(i => points?.[i]?.visibility >= .55);
        if (!visible || points[15].y >= points[11].y || points[16].y >= points[12].y) {
          start = undefined;
          return visible ? '양손을 올려 주세요.' : '양쪽 어깨와 팔을 화면에 넣어 주세요.';
        }
        start ??= now;
        complete = now-start >= 1000;
        return complete ? '연습 성공!' : '그대로 유지하세요…';
      },
    };
  },
};
