import { roundOptions, starsByPlace } from '/series.js';
import { characters, erinAvatar, maxPlayers } from '/characters.js';
const panelRoot = location.pathname.match(/^\/debug\/[ab]\//)?.[0] ?? '/';
const roomKey = panelRoot === '/' ? 'roll-room' : 'roll-room:' + panelRoot;
const app = document.querySelector('#app');
const notice = document.querySelector('#notice');
const mapNames = {island:'구름섬', meadow:'햇살 목장'};
let profile, room, step = 'options', signup = false, displayedRoll = 0, toastTimer, revision = 0, busy = false;
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function message(text) {
  notice.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { notice.textContent = ''; }, 3800);
}
async function api(path, data) {
  const response = await fetch(panelRoot + 'api/' + path, data === undefined ? {} : {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)});
  const value = await response.json();
  if (!response.ok) throw new Error(value.error);
  return value;
}
const mascot = (color, extra = '') => `<span class="mascot ${color === erinAvatar ? 'erin' : color} ${extra}" aria-hidden="true"><span class="silhouette"></span><i></i><b></b></span>`;
const die = n => `<span class="die face-${n}" aria-hidden="true">${'<i></i>'.repeat(7)}</span>`;
function artwork() {
  return `<div class="art" aria-hidden="true"><span class="sun"></span><span class="cloud c1"></span><span class="cloud c2"></span><span class="spark s1">✦</span><span class="spark s2">✧</span><div class="hill"></div><div class="platform"><span class="path-tile t1"></span><span class="path-tile t2"></span><span class="path-tile t3"></span><span class="path-tile t4"></span></div><div class="art-die">${die(5)}</div><div class="art-mascot green">${mascot('lime')}</div><div class="art-mascot pink">${mascot('berry')}</div><div class="art-mascot yellow">${mascot('peach')}</div><span class="leaf l1">✿</span><span class="leaf l2">✿</span></div>`;
}
function header() {
  return `<header><button class="brand" data-action="home" aria-label="Roll Together 홈"><span class="logo">${die(4)}</span> Roll Together</button>${profile ? `<div class="account"><span>${escape(profile.name)}</span><button class="text-button" data-action="logout">로그아웃</button></div>` : ''}</header>`;
}
function auth() {
  return `<main class="landing">${artwork()}<section class="auth"><h1>멀리 있어도,<br><em>같이 한 판!</em></h1><p>친구와 방을 만들고 주사위를 굴려요.</p><form id="auth"><label>닉네임<input name="name" required minlength="2" maxlength="16" autocomplete="username" placeholder="닉네임 입력"></label><label>비밀번호<input name="password" type="password" required minlength="8" maxlength="128" autocomplete="${signup ? 'new-password' : 'current-password'}" placeholder="8자 이상"></label><button class="primary" type="submit">${signup ? '계정 만들기' : '로그인'}</button></form><button class="text-button switch" data-action="signup">${signup ? '이미 계정이 있어요 · 로그인' : '처음 왔어요 · 계정 만들기'}</button></section></main>`;
}
function dashboard() {
  const friends = profile.links.map(link => {
    const name = link.sender === profile.name ? link.receiver : link.sender;
    return `<li><span><b>${escape(name)}</b><small>${link.accepted ? '친구' : link.receiver === profile.name ? '받은 요청' : '요청 보냄'}</small></span>${!link.accepted && link.receiver === profile.name ? `<button data-action="friend" data-value="${escape(name)}">수락</button>` : ''}</li>`;
  }).join('');
  return `<main class="dashboard"><section class="greeting"><h1>${escape(profile.name)}님, 한 판 할까요?</h1><p>새 방을 열거나 친구에게 받은 코드로 들어가요.</p></section><div class="dashboard-grid"><section class="panel rooms"><div class="room-art">${die(5)}${mascot('lime')}${mascot('berry')}</div><h2>게임 방</h2><button class="primary" data-action="create">방 만들기</button><form id="join" class="inline"><label class="sr" for="room-code">방 코드</label><input id="room-code" name="code" required pattern="[a-fA-F0-9]{6}" maxlength="6" placeholder="방 코드 6자리" value="${escape(inviteCode())}"><button>방 찾기</button></form></section><section class="panel"><h2>친구</h2><form id="friend" class="inline"><label class="sr" for="friend-name">친구 닉네임</label><input id="friend-name" name="target" required placeholder="친구 닉네임"><button>요청</button></form><ul class="people">${friends || '<li class="muted">닉네임으로 친구를 추가해 보세요.</li>'}</ul><h3>받은 방 초대</h3><ul class="people">${profile.invites.map(({host,code}) => `<li><b>${escape(host)}</b><button data-action="join" data-value="${code}">입장</button></li>`).join('') || '<li class="muted">새로운 초대가 없어요.</li>'}</ul><button class="text-button" data-action="refresh">친구·초대 새로고침</button></section></div></main>`;
}
function inviteCode() {
  const value = new URLSearchParams(location.search).get('room') || '';
  return /^[a-f0-9]{6}$/i.test(value) ? value : '';
}
let localStream;
const camera = document.createElement('video');
camera.autoplay = true;
camera.muted = true;
camera.playsInline = true;
function cameraPanel() {
  return '<section class="camera-panel"><div id="camera-preview"></div><button data-action="camera">' + (localStream ? '카메라 끄기' : '내 카메라 테스트') + '</button><a href="/pose-test" target="_blank" rel="noopener">관절 인식 테스트</a></section>';
}
function stopCamera() {
  localStream?.getTracks().forEach(track => track.stop());
  localStream = undefined;
  camera.srcObject = null;
}
const selectionDialog = document.createElement('dialog');
selectionDialog.className = 'selection-dialog';
selectionDialog.setAttribute('aria-labelledby', 'selection-title');
document.body.append(selectionDialog);
let selection;
let resultsRoom, podiumTimer, activeRound, podiumScene, rankingOpened = false;
function previewSelection(value) {
  const self = room.players.find(player => player.name === profile.name);
  const available = Object.keys(characters).filter(key =>
    !room.players.some(player => player !== self && player.avatar === key)
  );
  const alternatives = available.filter(key => key !== self.avatar);
  const pool = alternatives.length ? alternatives : available;
  const key = value === 'random' ? pool[Math.floor(Math.random()*pool.length)] : value;
  if (!available.includes(key)) throw new Error('이미 선택된 캐릭터예요.');
  selection = {key, value, roomCode:room.code};
  const name = characters[key];
  selectionDialog.innerHTML = `
    <div class="selection-stage ${key}">
      <span class="selection-spark" aria-hidden="true">✦</span>
      ${mascot(key)}
    </div>
    <div class="selection-copy">
      <h2 id="selection-title">${name}</h2>
      ${key === erinAvatar ? '<a href="/erin-preview" target="_blank" rel="noopener">3D 모션 미리보기</a>' : ''}
      <p class="selection-error" role="alert"></p>
      <div class="selection-controls">
        <button data-selection="cancel">다시 고르기</button>
        <button class="primary" data-selection="confirm" autofocus>준비 완료</button>
      </div>
    </div>`;
  selectionDialog.showModal();
}
selectionDialog.addEventListener('close', () => {
  if (room?.phase === 'lobby' && selection) {
    app.querySelector(`.avatar[data-value="${selection.value}"]`)?.focus();
  }
  selection = null;
});
selectionDialog.addEventListener('click', event => {
  const button = event.target.closest('[data-selection]');
  if (!button || busy) return;
  if (button.dataset.selection === 'cancel') return selectionDialog.close();
  run(async () => {
    if (selection?.roomCode !== room?.code) return selectionDialog.close();
    button.disabled = true;
    try {
      room = await act('avatar', {avatar:selection.key, ready:true});
      render();
      if (selectionDialog.open) selectionDialog.close();
      message(room.phase === 'game' ? '전원 준비 완료! 게임을 시작해요.' : '준비 완료! 친구들을 기다리는 중이에요.');
    } catch (error) {
      selectionDialog.querySelector('.selection-error').textContent = error.message;
      button.disabled = false;
    }
  });
});
function lobby() {
  const self = room.players.find(player => player.name === profile.name);
  const host = room.host === profile.name;
  const stage = step === 'options' && host;
  const friends = profile.links.filter(link => link.accepted).map(link => link.sender === profile.name ? link.receiver : link.sender);
  return `<main class="room"><div class="room-heading"><div><div class="crumb">${stage ? '방 설정' : '캐릭터 선택'} · ${room.players.length}/${room.limit}명</div><h1>${stage ? '어디서 놀까요?' : '누구로 놀까요?'}</h1></div><button data-action="copy">방 코드 <strong>${room.code}</strong> 복사</button></div><div class="dashboard-grid"><section class="panel">${stage ? `<form id="options"><div class="map-grid">${Object.entries(mapNames).map(([key,label]) => `<label class="map-choice"><input type="radio" name="map" value="${key}" ${room.map === key ? 'checked' : ''}><span class="map-preview ${key}"></span><strong>${label}</strong></label>`).join('')}</div><label>최대 인원<select name="limit">${Array.from({length:maxPlayers - 1}, (_, index) => index + 2).map(number => `<option ${number === room.limit ? 'selected' : ''} ${number < room.players.length ? 'disabled' : ''}>${number}</option>`).join('')}</select></label><label>전체 판수<select name="roundCount">${roundOptions.map(count => `<option value="${count}" ${count === room.roundCount ? 'selected' : ''}>${count}판</option>`).join('')}</select></label><label class="toggle"><input type="checkbox" name="party" value="on" ${room.party ? 'checked' : ''}> 파티 미션 옵션</label><button class="primary">캐릭터 고르기</button></form>` : `<div class="avatars">${Object.entries(characters).map(([key,label]) => `<button class="avatar ${self.avatar === key ? (self.ready ? 'selected locked' : 'selected') : ''}" data-action="avatar" data-value="${key}" aria-pressed="${self.avatar === key}" ${room.players.some(player => player.name !== self.name && player.avatar === key) ? 'disabled' : ''}>${mascot(key)}<strong>${label}</strong>${self.avatar === key && self.ready ? '<span class="avatar-lock">✓ 준비 완료</span>' : ''}</button>`).join('')}<button class="avatar avatar-random" data-action="avatar" data-value="random">${die(5)}<strong>랜덤</strong></button></div><div class="row"><button class="primary" data-action="ready" ${self.avatar ? '' : 'disabled'}>${self.ready ? '준비 취소' : '준비하기'}</button>${host ? '<button data-action="options">맵과 옵션</button>' : ''}</div><p class="muted">2명 이상이 모이고 모두 준비되면 시작해요.</p>`}</section><aside class="panel"><h2>${mapNames[room.map]}</h2><p>총 ${room.roundCount}판</p><ul class="people">${room.players.map(player => `<li><span><b>${escape(player.name)}</b><small>${player.name === room.host ? '방장 · ' : ''}${characters[player.avatar] || '선택 중'}</small></span><strong>${player.ready ? '준비 완료' : '대기'}</strong></li>`).join('')}</ul>${cameraPanel()}${friends.length ? `<h3>친구 초대</h3><ul class="people">${friends.filter(name => !room.players.some(player => player.name === name)).map(name => `<li>${escape(name)}<button data-action="invite" data-value="${escape(name)}" ${room.invited.includes(name) ? 'disabled' : ''}>${room.invited.includes(name) ? '초대함' : '초대'}</button></li>`).join('')}</ul>` : ''}</aside></div></main>`;
}
const routes = {
  island: [[0,2],[1,2],[2,2],[3,2],[4,2],[5,2],[5,1],[4,1],[3,1],[2,1],[2,0],[3,0]],
  meadow: [[0,0],[1,0],[2,0],[3,0],[3,1],[2,1],[1,1],[1,2],[2,2],[3,2],[4,2],[5,2]],
};
let boardScene, boardCode, board3d, webglUnavailable = false;
function syncBoardScene(animated) {
  const container = app.querySelector('[data-board-scene]');
  if (!container || boardCode !== room.code) {
    boardScene?.dispose();
    boardScene = undefined;
    boardCode = room?.code;
  }
  if (!container || !board3d || webglUnavailable) return;
  try {
    boardScene ??= board3d.createBoardScene(room.map,routes[room.map],profile.name);
    boardScene.attach(container);
    boardScene.update(room,animated);
  } catch {
    boardScene?.dispose();
    boardScene = undefined;
    webglUnavailable = true;
    container.classList.remove('has-3d');
  }
}
import('/board3d.js').then(module => {
  board3d = module;
  syncBoardScene(null);
  syncPodium();
}).catch(() => { /* Keep the playable 2D board if WebGL assets are unavailable. */ });
function board() {
  const route = routes[room.map];
  const roll = room.roll;
  const animate = roll && roll.serial !== displayedRoll;
  displayedRoll = roll?.serial ?? 0;
  const current = room.players[room.turn];
  return `<main class="room"><div class="room-heading"><div><div class="crumb">${mapNames[room.map]} · ${room.round}/${room.roundCount}판</div><h1>${room.phase === 'finished' ? '경기 종료' : escape(current.name) + '님의 차례'}</h1></div><button data-action="copy">방 코드 <strong>${room.code}</strong> 복사</button></div><div class="dashboard-grid game-grid"><section class="board ${room.map}" data-board-scene aria-label="${mapNames[room.map]} 보드"><div class="track">${route.map(([x,y], index) => `<div class="tile ${index === 11 ? 'finish' : ''}" style="grid-column:${x+1};grid-row:${y+1}"><span>${index === 0 ? '출발' : index === 11 ? '결승' : index+1}</span></div>`).join('')}${room.players.map((player,i) => `<div class="pawn" data-player="${escape(player.name)}" style="--x:${route[player.position][0]};--y:${route[player.position][1]};--offset:${(i % 4 - 1.5)*9}px;--offset-y:${i < 4 ? -5 : 11}px">${mascot(player.avatar)}<small>${escape(player.name)}</small></div>`).join('')}</div></section><aside class="panel dice-panel"><h2>주사위</h2><div class="${animate ? 'rolling' : ''}">${die(roll?.value ?? 1)}</div><p>${roll ? `${escape(roll.name)}님이 <b>${roll.value}</b>을 굴렸어요.` : '결승 칸까지 먼저 달려가요.'}</p>${room.phase === 'finished' ? '<p>시상대를 준비하고 있어요.</p>' : `<button class="primary" data-action="roll" ${current.name === profile.name ? '' : 'disabled'}>주사위 굴리기</button>`}<ul class="people board-players">${room.players.map(player => `<li><span>${mascot(player.avatar)} <b>${escape(player.name)}</b></span><small>${player.position === 11 ? (room.ranking.indexOf(player.name)+1) + '위 · 도착' : (player.position + 1) + '번 칸'}</small></li>`).join('')}</ul>${cameraPanel()}</aside></div></main>`;
}
function syncPodium() {
  podiumScene?.dispose();
  podiumScene = undefined;
  const container = app.querySelector('[data-podium]');
  if (!container || !board3d || webglUnavailable) return;
  try {
    const winners = room.ranking.slice(0,3).map(name => room.players.find(player => player.name === name));
    podiumScene = board3d.createPodiumScene(container,winners);
  } catch { /* Keep the illustrated podium if WebGL is unavailable. */ }
}
function results() {
  const ranks = room.ranking.map(name => room.players.find(player => player.name === name));
  const final = room.round === room.roundCount;
  const title = final ? '최종 순위' : '누적 순위';
  if (rankingOpened) {
    return `<main class="room results-screen"><p class="crumb">${room.round}/${room.roundCount}판 종료</p><h1>${title}</h1>
      <div class="dashboard-grid score-grid">
        <section class="panel"><h2>${room.round}판 순위</h2><ol class="final-ranking">${ranks.map((player,index) => `<li><strong>${index+1}위</strong>${mascot(player.avatar)}<span>${escape(player.name)}</span><b>+${starsByPlace[index] ?? 0} ★</b></li>`).join('')}</ol></section>
        <section class="panel"><h2>${title}</h2><ol class="final-ranking">${room.standings.map(entry => `<li><strong>${entry.place}위</strong>${mascot(room.players.find(player => player.name === entry.name).avatar)}<span>${escape(entry.name)}${entry.name === profile.name ? ' (나)' : ''}</span><b>${entry.stars} ★</b></li>`).join('')}</ol><p class="muted">별이 같으면 1위 횟수로 순위를 정해요.</p></section>
      </div>
      ${final ? '<button class="primary" data-action="home">대기실로 돌아가기</button>' : profile.name === room.host ? '<button class="primary" data-action="next">다음 판 시작</button>' : '<p>방장이 다음 판을 시작하면 이동해요.</p>'}</main>`;
  }
  return `<main class="room results-screen"><div class="crumb">${room.round}/${room.roundCount}판 종료</div><h1>시상식</h1><div class="award-stage" data-podium><div class="podium ${ranks.length === 2 ? 'two-players' : ''}">${[1,0,2].filter(index => ranks[index]).map(index => {
    const player = ranks[index];
    return `<section class="podium-place place-${index+1}">${mascot(player.avatar)}<div class="podium-block">${index+1}위</div></section>`;
  }).join('')}</div></div><div class="award-recipients ${ranks.length === 2 ? 'two-players' : ''}">
  ${[1,0,2].filter(index => ranks[index]).map(index => `<div><strong>${index+1}위 · ${escape(ranks[index].name)}</strong><span>+${starsByPlace[index]} ★</span></div>`).join('')}
  </div><button class="primary" data-action="ranking">확인</button></main>`;
}
function render() {
  if (selectionDialog.open && (room?.phase !== 'lobby' || room.code !== selection?.roomCode)) selectionDialog.close();
  const roundKey = room ? room.code + ':' + room.round : undefined;
  if (activeRound !== roundKey) {
    activeRound = roundKey;
    boardScene?.dispose();
    boardScene = undefined;
    clearTimeout(podiumTimer);
    podiumTimer = resultsRoom = undefined;
    rankingOpened = false;
    displayedRoll = room?.phase === 'finished' ? room.roll?.serial ?? 0 : 0;
  }
  const animated = room?.phase !== 'lobby' && room?.roll?.serial > displayedRoll ? room.roll : null;
  if (room?.phase === 'finished' && resultsRoom !== roundKey && !podiumTimer) {
    const code = roundKey;
    if (animated && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // 마지막 주사위와 이동을 먼저 보여준 뒤 시상대를 연다.
      podiumTimer = setTimeout(() => {
        podiumTimer = undefined;
        if (activeRound !== code) return;
        resultsRoom = code;
        render();
      }, 850 + (animated.to-animated.from)*190);
    } else resultsRoom = code;
  }
  app.innerHTML = header() + (!profile ? auth() : !room ? dashboard() : room.phase === 'lobby' ? lobby() : resultsRoom === roundKey ? results() : board());
  if (localStream) document.querySelector('#camera-preview')?.append(camera);
  syncBoardScene(animated);
  syncPodium();
  if (!animated || app.querySelector('.has-3d')) return;
  const pawn = [...app.querySelectorAll('.pawn')].find(element => element.dataset.player === animated.name);
  const route = routes[room.map];
  const [endX,endY] = route[animated.to];
  const frames = route.slice(animated.from, animated.to + 1).map(([x,y], index) => ({
    transform:`translate(${(x-endX)*100}%, ${(y-endY)*100}%) translateY(${index % 2 ? -12 : 0}px)`
  }));
  frames.push({transform:'none'});
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) pawn?.animate(frames, {duration: 260 + 150 * frames.length, delay:350, fill:'backwards'});
}
function openRoom(next, setup = false) {
  clearTimeout(podiumTimer);
  podiumTimer = resultsRoom = undefined;
  rankingOpened = false;
  room = next;
  step = setup ? 'options' : 'avatar';
  displayedRoll = next.roll?.serial ?? 0;
  localStorage.setItem(roomKey, next.code);
  render();
}
function act(action, value) {
  return api(`rooms/${room.code}/${action}`, value);
}
async function run(work) {
  if (busy) return;
  busy = true;
  revision++;
  try { await work(); } catch (error) { message(error.message); }
  finally { busy = false; }
}
app.addEventListener('submit', event => {
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(event.target));
  run(async () => {
    switch (event.target.id) {
      case 'auth': profile = await api('auth', {...fields, mode:signup ? 'signup' : 'login'}); break;
      case 'friend': profile = await api('friends', fields); break;
      case 'join': return openRoom(await api(`rooms/${fields.code}/join`, {}));
      case 'options':
        room = await act('options', {map:fields.map, limit:Number(fields.limit), roundCount:Number(fields.roundCount), party:fields.party === 'on'});
        step = 'avatar';
        break;
    }
    render();
  });
});
app.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const {action,value} = button.dataset;
  run(async () => {
    switch (action) {
      case 'signup': signup = !signup; break;
      case 'home': if (room?.phase === 'lobby') await act('leave', {}); stopCamera(); room = null; localStorage.removeItem(roomKey); history.replaceState(null,'',panelRoot); break;
      case 'logout': if (room?.phase === 'lobby') await act('leave', {}); await api('logout', {}); stopCamera(); profile = room = null; localStorage.removeItem(roomKey); break;
      case 'ranking': rankingOpened = true; break;
      case 'next': room = await act('next', {round:room.round}); break;
      case 'refresh': profile = await api('profile'); break;
      case 'friend': profile = await api('friends', {target:value}); break;
      case 'create': return openRoom(await api('rooms', {}), true);
      case 'join': return openRoom(await api(`rooms/${value}/join`, {}));
      case 'copy':
        try { await navigator.clipboard.writeText(room.code); message('방 코드를 복사했어요.'); }
        catch { message('방 코드 ' + room.code); }
        return;
      case 'camera':
        if (localStream) stopCamera();
        else {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error('카메라를 사용하려면 HTTPS 또는 localhost로 접속해 주세요.');
          try { localStream = await navigator.mediaDevices.getUserMedia({video:true}); }
          catch { throw new Error('카메라가 연결되어 있고 브라우저 권한이 허용됐는지 확인해 주세요.'); }
          camera.srcObject = localStream;
        }
        break;
      case 'options': step = 'options'; break;
      case 'avatar': return previewSelection(value);
      case 'ready': {
        const self = room.players.find(player => player.name === profile.name);
        if (!self.ready) return previewSelection(self.avatar);
        room = await act('ready', {ready:false});
        break;
      }
      case 'roll': room = await act('roll', {serial:room.roll?.serial ?? 0, round:room.round}); break;
      case 'invite': room = await act('invite', {target:value}); message('친구에게 방 초대를 보냈어요.'); break;
    }
    render();
  });
});
render();
try {
  profile = await api('profile');
  const previous = localStorage.getItem(roomKey);
  if (!inviteCode() && previous) {
    try { openRoom(await api('rooms/' + previous)); }
    catch { localStorage.removeItem(roomKey); }
  }
  render();
} catch { /* 로그인 화면을 유지한다. */ }
setInterval(async () => {
  if (!room || busy) return;
  const id = revision;
  const code = room.code;
  try {
    const next = await api('rooms/' + code);
    if (revision !== id || busy || room?.code !== code || JSON.stringify(room) === JSON.stringify(next)) return;
    if (step === 'options' && room.phase === next.phase && app.querySelector('#options')?.contains(document.activeElement)) return;
    room = next;
    render();
  } catch { /* 다음 조회에서 재연결한다. */ }
}, 900);
