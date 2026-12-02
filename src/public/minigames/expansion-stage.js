/**
 * 신규 종목의 조작 필드. 기존 3D 캐릭터 무대에 겹쳐 운석·박자·균형·선택을 그린다.
 * 세션 상태만 읽으며 좌표 판정이나 서버 요청을 수행하지 않는다.
 */
const ids = ['meteor-run', 'rhythm-chop', 'balance-stack', 'hide-seek', 'snow-fight'];
/** @param {HTMLElement} parent 무대. @returns {object} 상태 갱신 API. */
export function mountExpansionStage(parent) {
  const canvas = document.createElement('canvas');
  canvas.className = 'expansion-stage';
  canvas.setAttribute('aria-label', '미니게임 진행 필드');
  canvas.width = 600;
  canvas.height = 280;
  canvas.hidden = true;
  parent.append(canvas);
  const ctx = canvas.getContext('2d');
  /** @param {number} x 중심 x. @param {number} y 중심 y. @param {number} r 반지름. @param {string} color 색. */
  function circle(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  /** @param {string} text 문구. @param {number} x 위치. @param {number} y 위치. */
  function label(text, x, y) {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, x, y);
  }
  return {
    /** @param {string} id 종목. @param {object} state 현재 세션 상태. */
    update(id, state) {
      canvas.hidden = !ids.includes(id);
      if (canvas.hidden) return;
      ctx.clearRect(0, 0, 600, 280);
      ctx.fillStyle = id === 'meteor-run' ? '#24253e' : '#433c57';
      ctx.fillRect(0, 0, 600, 280);
      if (id === 'meteor-run') {
        for (let i = 0; i < 20; i++) circle((i * 137) % 600, (i * 51 + state.phase * 80) % 280, 2, '#a1adce');
        circle(state.obstacle * 540 + 30, state.phase * 220, 25, '#bc8c79');
        ctx.fillStyle = '#a6ebd7';
        ctx.beginPath();
        ctx.moveTo(state.x * 540 + 30, 208);
        ctx.lineTo(state.x * 540 + 12, 246);
        ctx.lineTo(state.x * 540 + 48, 246);
        ctx.fill();
        label('운석을 피해요', 300, 32);
      } else if (id === 'rhythm-chop') {
        ctx.fillStyle = '#c99970';
        ctx.fillRect(25, 105, 550, 95);
        ctx.fillStyle = '#fff0a8';
        ctx.fillRect(380, 80, 5, 140);
        circle(30 + state.phase * 540, 150, 23, '#f28b61');
        label('오른손 준비 → 표시선에서 내려치기', 300, 45);
      } else if (id === 'balance-stack') {
        ctx.save();
        ctx.translate(300, 210);
        ctx.rotate(state.balance * 0.55);
        ctx.fillStyle = '#edcca0';
        ctx.fillRect(-130, 0, 260, 12);
        for (let i = 0; i < Math.max(1, state.score); i++) {
          ctx.fillStyle = ['#e6b5d7', '#91d6c5', '#f1d488'][i % 3];
          ctx.fillRect(-34, -(i + 1) * 17, 68, 16);
        }
        ctx.restore();
        label('반대쪽으로 기울여 균형 잡기', 300, 30);
      } else {
        const count = id === 'hide-seek' ? 4 : 3;
        for (let i = 0; i < count; i++) {
          const x = 300 + (i - (count - 1) / 2) * 125;
          circle(x, 150, 43, state.lane === i ? '#d8f18c' : '#786d91');
          label(String(i + 1), x, 157);
        }
        label(
          id === 'hide-seek' ? '선택한 장소에서 1초 유지' : '방향 선택 · 충전 ' + state.power + '/3',
          300,
          40
        );
        label(state.cue, 300, 247);
      }
    }
  };
}
