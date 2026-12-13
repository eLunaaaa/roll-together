/**
 * Roll Together 브라우저 진입점. 헤더의 소리 버튼은 공용 음량 패널을 연다. 계정, 대기실, 보드, 단체 미니게임과 순위 화면을 관리한다.
 * 서버 API로 받은 방 상태를 화면에 반영하고, 카메라와 주사위 연출은 각 브라우저에서 처리한다.
 * 금화 지갑·상점 선택·행운 칸 베팅·왕관 교환은 서버 응답으로 갱신한다. 방 설정 폼은 참가자 갱신 중에도 유지한다. 서버의 방 단계가 바뀌면 render가 화면을 전환한다. 입장·설정 동작에는 입력 피드백을 주고, 단체 연습은 참가자별 준비 표시와 카메라를 유지한다.
 */

import {acquireCamera,releaseCamera} from '/minigames/camera-session.js';
import {soundLabel,playCue,soundRoll,soundRoom} from '/minigames/sounds.js';
import {mountRoulette} from '/minigames/roulette.js';
import {botProfiles} from '/bot-profiles.js';
import {maxBet,gambleDuration} from '/gambling.js';
import {crownPrice,finishGold,items} from '/economy.js';
import { roundOptions, rollTiming, movementStart, rollDuration } from '/series.js';
import { arenas, courseFor } from '/arenas.js';
import { champions, characters, portraitUrl, maxPlayers } from '/characters.js';
import { games, getGameGuide } from '/minigames/registry.js';
import { mountControlGuide } from '/control-guide.js';
import { createScreenTransition } from '/screen-transition.js';
const screenTransition = createScreenTransition();
const panelRoot = location.pathname.match(/^\/debug\/[ab]\//)?.[0] ?? '/';
const roomKey = panelRoot === '/' ? 'roll-room' : 'roll-room:' + panelRoot;
const app = document.querySelector('#app');
const notice = document.querySelector('#notice');

let profile, room, step = 'options', signup = false, displayedRoll = 0, toastTimer, revision = 0, busy = false;
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
/**
 * 알림을 표시하고 기존 제거 타이머를 교체한다.
 * @param {string} text 사용자에게 보여 줄 문구.
 */
function message(text) {
  notice.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { notice.textContent = ''; }, 3800);
}
let copyReset;
/**
 * 실제 클립보드 쓰기가 끝나면 같은 버튼의 복사 아이콘을 체크로 바꾼다.
 * @param {HTMLButtonElement} button 클릭된 대기실 코드 버튼.
 * @param {string} code 복사할 여섯 자리 방 코드. 권한이 없으면 직접 복사하도록 문자열을 선택한다.
 * @returns {Promise<void>} 복사 성공·실패를 화면과 보조 기술에 알린 뒤 완료된다.
 */
async function copyRoomCode(button, code) {
  try {
    await navigator.clipboard.writeText(code);
  } catch {
    if (button.isConnected) {
      clearTimeout(copyReset);
      delete button.dataset.copied;
      button.querySelector('small').textContent = '방 코드';
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(button.querySelector('strong'));
      selection.removeAllRanges();
      selection.addRange(range);
    }
    message('자동 복사가 차단됐어요. 방 코드 ' + code + '를 직접 복사해 주세요.');
    return;
  }
  if (!button.isConnected) return;
  clearTimeout(copyReset);
  button.dataset.copied = '';
  button.querySelector('small').textContent = '복사 완료';
  message('방 코드 ' + code + '를 복사했어요.');
  copyReset = setTimeout(() => {
    delete button.dataset.copied;
    button.querySelector('small').textContent = '방 코드';
  }, 1800);
}
/**
 * 현재 브라우저 패널의 API를 호출한다. data가 없으면 GET, 있으면 JSON POST를 보낸다.
 * @param {string} path api/ 뒤에 붙이는 경로.
 * @param {object} [data] POST 요청 본문.
 * @returns {Promise<object>} 응답 JSON. HTTP 오류에서는 서버 메시지로 실패한다.
 */
async function api(path, data) {
  const response = await fetch(panelRoot + 'api/' + path, data === undefined ? {} : {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)});
  const value = await response.json();
  if (!response.ok) throw new Error(value.error);
  return value;
}
const portrait = key => `<img class="portrait" alt="" src="${portraitUrl(key)}" decoding="async">`;
/** @param {object} player 방 참가자. @returns {string} 2D 보드·시상대에서 내 초상화 위에만 표식을 붙인 HTML. */
function playPortrait(player) {
  if (player.name !== profile.name) return portrait(player.avatar);
  return `<span class="marked-portrait">${portrait(player.avatar)}<span class="player-arrow" role="img" aria-label="내 캐릭터"></span></span>`;
}
const die = n => `<span class="die face-${n}" aria-hidden="true">${'<i></i>'.repeat(7)}</span>`;
/**
 * 대표별 초상화와 3D 미리보기 링크를 만든다.
 * @returns {string} 로비와 대시보드에 삽입할 HTML.
 */
function characterStrip() {
  return `<section class="hero-roster" id="roster" aria-label="캐릭터 미리보기">
    <div class="section-heading"><h2>캐릭터</h2></div>
    <div class="portrait-strip">${Object.entries(champions).map(([id,hero]) =>
      `<a class="roster-card tone-${id}" href="/champion?id=${id}" target="_blank" rel="noopener" aria-label="${hero.name} 3D 미리보기">${portrait(id)}<strong>${hero.name}</strong></a>`
    ).join('')}</div></section>`;
}
/**
 * 게임 캐릭터 초상화를 무대 위에 배치한다.
 * @returns {string} 로그인 화면의 장식용 캐릭터와 지원 인원 표시.
 */
function artwork() {
  return `<aside class="entry-stage" aria-label="2~8인 온라인 보드게임">
    <p>2~8인 온라인 보드게임</p>
    <div class="stage-cast" aria-hidden="true">${portrait('blue')}${portrait('lime')}${portrait('peach')}</div>
  </aside>`;
}
/**
 * 로그인 상태와 방 입장 여부에 맞는 상단 메뉴를 만든다.
 * @returns {string} 상단 메뉴 HTML.
 */
function header() {
  return `<header class="site-header"><button class="brand" data-action="home" aria-label="Roll Together 홈"><span class="logo">${die(4)}</span>Roll Together</button>${profile && !room ? '<a class="roster-nav" href="#roster">캐릭터</a>' : ''}${profile ? `<div class="account"><button class="text-button" data-sound popovertarget="sound-settings">${soundLabel()}</button><span>${escape(profile.name)}</span><button class="text-button" data-action="logout">로그아웃</button></div>` : ''}</header>`;
}
/**
 * 현재 로그인·회원가입 모드에 해당하는 폼을 만든다.
 * @returns {string} 로그인 폼과 캐릭터 무대 HTML.
 */
function auth() {
  const title = signup ? '회원가입' : '로그인';
  return `<main class="entry"><div class="landing">
    <section class="auth" aria-labelledby="auth-title">
      <h1 id="auth-title">${title}</h1>
      <form id="auth">
        <label>닉네임<input name="name" required minlength="2" maxlength="16" autocomplete="username"${signup ? ' aria-describedby="name-hint"' : ''}></label>
        ${signup ? '<small class="field-hint" id="name-hint">한글, 영문, 숫자, 밑줄 2~16자</small>' : ''}
        <div class="auth-field"><label for="auth-password">비밀번호</label><span class="password-field"><input id="auth-password" name="password" type="password" required minlength="8" maxlength="128" autocomplete="${signup ? 'new-password' : 'current-password'}"${signup ? ' placeholder="8자 이상"' : ''}><button type="button" data-action="password" aria-pressed="false" aria-label="비밀번호 보기">보기</button></span></div>
        <p id="auth-error" role="alert"></p>
        <button class="primary" type="submit">${signup ? '가입하기' : '로그인'}</button>
      </form>
      <div class="auth-switch">${signup ? '계정이 있나요?' : '처음인가요?'} <button class="text-button" data-action="${signup ? 'signin' : 'signup'}">${signup ? '로그인' : '회원가입'}</button></div>
    </section>
    ${artwork()}
  </div></main>`;
}
/**
 * 프로필에서 친구와 초대를 읽고 방 생성·입장 화면을 만든다.
 * @returns {string} 로그인 후 첫 화면 HTML.
 */
function dashboard() {
  const initialCode = inviteCode();
  const friends = profile.links.map(link => {
    const name = link.sender === profile.name ? link.receiver : link.sender;
    return `<li><span><b>${escape(name)}</b><small>${link.accepted ? '친구' : link.receiver === profile.name ? '받은 요청' : '요청 보냄'}</small></span>${!link.accepted && link.receiver === profile.name ? `<button data-action="friend" data-value="${escape(name)}">수락</button>` : ''}</li>`;
  }).join('');
  const invites = profile.invites.map(({host,code}) =>
    `<li><b>${escape(host)}</b><button data-action="join" data-value="${code}">입장</button></li>`
  ).join('');
  return `<main class="dashboard">
    <h1 class="page-title">방</h1>
    <div class="dashboard-grid">
      <section class="panel rooms" aria-label="방 만들기 또는 입장">
        <div class="create-room">
          <button class="primary" data-action="create">방 만들기</button>
          ${portrait('lime')}
        </div>
        <form id="join">
          <label for="room-code">방 코드</label>
          <div class="inline join-controls"><div class="code-entry"><div class="code-slots" aria-hidden="true">${Array.from({length:6}, (_, index) =>
            `<i class="${index < initialCode.length ? 'filled' : ''}"></i>`).join('')}</div><input id="room-code" name="code" required pattern="[a-fA-F0-9]{6}" maxlength="6" aria-describedby="code-hint" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${escape(initialCode)}"></div><button>입장</button></div><small id="code-hint" class="field-hint">친구에게 받은 코드 6자리</small>
        </form>
      </section>
      <section class="panel friends-panel">
        <h2>친구</h2>
        <form id="friend" class="inline"><label class="sr" for="friend-name">친구 닉네임</label><input id="friend-name" name="target" required placeholder="친구 닉네임"><button>추가</button></form>
        ${friends ? `<ul class="people">${friends}</ul>` : ''}
        <div class="invite-heading"><h3>받은 초대</h3><button class="text-button" data-action="refresh">새로고침</button></div>
        ${invites ? `<ul class="people">${invites}</ul>` : '<p class="muted">받은 초대가 없어요.</p>'}
      </section>
    </div>
    ${characterStrip()}
  </main>`;
}
/**
 * URL의 room 쿼리에서 유효한 초대 코드를 읽는다.
 * @returns {string} 16진수 6자리 방 코드 또는 빈 문자열.
 */
function inviteCode() {
  const value = new URLSearchParams(location.search).get('room') || '';
  return /^[a-f0-9]{6}$/i.test(value) ? value : '';
}
let localStream;
const camera = document.createElement('video');
camera.autoplay = true;
camera.muted = true;
camera.playsInline = true;
/**
 * 보유한 로컬 영상 스트림에 맞춰 카메라 버튼 문구를 정한다.
 * @returns {string} 카메라 패널 HTML.
 */
function cameraPanel() {
  return '<section class="camera-panel"><div id="camera-preview"></div><button data-action="camera">' + (localStream ? '카메라 끄기' : '카메라 켜기') + '</button><a href="/pose-test" target="_blank" rel="noopener">동작 인식 테스트</a></section>';
}
/**
 * 카메라 트랙을 종료하고 재사용하는 video 요소에서 스트림을 분리한다.
 */
function stopCamera() {
  localStream?.getTracks().forEach(track => track.stop());
  localStream = undefined;
  camera.srcObject = null;
}
const practiceDialog = document.createElement('dialog');
practiceDialog.className = 'practice-dialog';
practiceDialog.setAttribute('aria-label','미니게임 연습');
document.body.append(practiceDialog);
practiceDialog.addEventListener('close',() => { if (!practiceDialog.open) practiceDialog.replaceChildren(); });
window.addEventListener('message',event => {
  if (event.origin === location.origin && event.source === practiceDialog.querySelector('iframe')?.contentWindow && event.data === 'close-practice') practiceDialog.close();
});
/**
 * 내가 고른 대표로 개인 연습 팝업을 열고 iframe을 생성한다. 선택 전에는 Oobi를 표시한다.
 */
function openPractice() {
  const avatar = room.players.find(p => p.name === profile.name)?.avatar || 'lime';
  practiceDialog.innerHTML = `<form method="dialog"><strong>미니게임 연습</strong><button autofocus>닫기</button></form><iframe title="개인 연습장" allow="camera" src="/practice?id=${avatar}"></iframe>`;
  practiceDialog.showModal();
}
const selectionDialog = document.createElement('dialog');
selectionDialog.className = 'selection-dialog';
selectionDialog.setAttribute('aria-labelledby', 'selection-title');
document.body.append(selectionDialog);
// 주사위 입력은 턴별로 한 번 자동 표시하고 닫을 때 iframe의 카메라를 해제한다.
const diceDialog=document.createElement('dialog');
diceDialog.className='dice-input-dialog';
diceDialog.setAttribute('aria-label','주사위 동작 입력');
document.body.append(diceDialog);
let diceInput, dismissedDiceTurn;

/** 현재 주사위를 입력할 수 있는 내 턴의 식별자를 반환한다. */
function diceTurnKey() {
  if (!room || room.phase!=='game' || presentation || room.players[room.turn]?.name!==profile?.name) return null;
  return [room.code,room.round,room.roll?.serial??0,profile.name].join(':');
}
/** 입력창 종료 시 해당 턴의 자동 열기를 끝내고 카메라 iframe을 제거한다. */
function closeDiceInput() {
  dismissedDiceTurn=diceInput?.key??dismissedDiceTurn;
  diceInput=null;
  if (diceDialog.open) diceDialog.close();
  diceDialog.replaceChildren();
}
diceDialog.addEventListener('close',()=>{ if (!diceDialog.open) closeDiceInput(); });

/** 내 턴이면 1인칭 입력창을 연다. force는 닫은 입력창을 버튼으로 다시 열 때 사용한다. */
function syncDiceInput(force=false) {
  const key=diceTurnKey();
  if (diceInput?.key===key) return;
  if (diceInput) closeDiceInput();
  if (!key || (!force && dismissedDiceTurn===key)) return;
  const self=room.players.find(player=>player.name===profile.name);
  // 아이템을 갖고 있으면 사용 여부를 고를 시간을 주고 '주사위 들기'로 입력창을 연다.
  if(!force && self.inventory.length && !self.nextItem)return;
  diceInput={key,code:room.code,round:room.round,serial:room.roll?.serial??0};
  const frame=document.createElement('iframe');
  frame.title='1인칭 주사위 입력';
  frame.allow='camera';
  const query=new URLSearchParams({map:room.map,avatar:self.avatar,position:String(self.position),players:String(room.players.length),minigames:String(room.groupPractice)});
  frame.src='/dice-input?'+query;
  diceDialog.append(frame);
  diceDialog.showModal();
}
// 현재 입력창에서 온 신호만 받는다. 캡처한 판·일련번호로 요청해 늦은 입력과 중복 굴림을 막는다.
window.addEventListener('message',event=>{
  const frame=diceDialog.querySelector('iframe');
  if (event.origin!==location.origin || event.source!==frame?.contentWindow || !diceInput) return;
  if (event.data?.type==='dice-input-cancel') return closeDiceInput();
  if (event.data?.type!=='dice-input-complete') return;
  if (busy) return frame.contentWindow.postMessage({type:'dice-input-retry'},location.origin);
  const input=diceInput;
  if (input.key!==diceTurnKey()) return closeDiceInput();
  run(async()=>{
    try {
      const next=await api('rooms/'+input.code+'/roll',{serial:input.serial,round:input.round});
      await screenTransition.run(() => {
        closeDiceInput();
        if (room?.code===input.code && room.round===input.round) {
          room=next;
          renderScreen();
          displayedScene=sceneKey();
        }
      });
    } catch (error) {
      closeDiceInput();
      throw error;
    }
  });
});
let selection;
let resultsRoom, activeRound, podiumScene, rankingOpened = false;
let presentation, revealTimer, finishTimer;
/**
 * 이전 주사위의 눈금 공개·연출 종료 타이머를 취소한다. 방이나 판을 바꿀 때도 호출된다.
 */
function resetPresentation() {
  clearTimeout(revealTimer);
  clearTimeout(finishTimer);
  presentation = undefined;
}
/**
 * 서버 주사위 결과를 읽을 수 있는 문장으로 바꾼다.
 * @param {object
 * null} roll 주사위를 굴린 참가자 이름과 눈금(value).
 * @returns {string} 주사위 결과 또는 라운드 시작 안내 HTML.
 */
function rollText(roll) {
  return roll ? `${roll.gold?`금화 +${roll.gold} · `:''}${escape(roll.name)} · <b>${roll.total ?? roll.value}</b>칸${roll.bonus ? ` (${roll.value} + ${roll.bonus})` : ''}` : `결승까지 ${courseFor(room).route.length - 1}칸`;
}
/**
 * 눈금 공개와 화면 전환을 보드 연출 시간에 맞춘다. 연출 중에는 다음 주사위 입력이 잠긴다.
 * @param {object} roll 눈금과 출발·도착 칸을 가진 서버 주사위 기록.
 */
function presentRoll(roll) {
  resetPresentation();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = {revealed:reduced || roll.continuation};
  presentation = state;
  soundRoll(roll,reduced);
  if (!reduced && !roll.continuation) revealTimer = setTimeout(() => {
    if (presentation !== state) return;
    state.revealed = true;
    const face = app.querySelector('[data-roll-face]');
    if (face) {
      face.classList.remove('rolling');
      face.innerHTML = die(roll.value);
      app.querySelector('[data-roll-status]').innerHTML = rollText(roll);
    }
  }, rollTiming.toss);
  finishTimer = setTimeout(() => {
    if (presentation !== state) return;
    presentation = undefined;
    render();
  }, reduced ? rollTiming.reveal : rollDuration(roll));
}
/**
 * 다른 플레이어가 이미 고른 대표를 빼고 캐릭터 선택 확인 팝업을 연다.
 * @param {string} value 대표 ID 또는 random.
 */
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
    <div class="selection-stage tone-${key}">
      ${portrait(key)}
    </div>
    <div class="selection-copy">
      <h2 id="selection-title">${name}</h2>
      <a href="/champion?id=${key}" target="_blank" rel="noopener">동작 미리보기</a>
      <p class="selection-error" role="alert"></p>
      <div class="selection-controls">
        <button data-selection="cancel">다시 고르기</button>
        <button class="primary" data-selection="confirm" autofocus>준비 완료</button>
      </div>
    </div>`;
  selectionDialog.showModal();
}
selectionDialog.addEventListener('close', () => {
  if (selectionDialog.open) return;
  if (room?.phase === 'lobby' && selection) {
    app.querySelector(`.avatar[data-value="${selection.value}"]`)?.focus();
  }
  selection = null;
});
// 준비 요청을 이미 보냈다면 서버 결과를 먼저 표시한다. 실패 후에는 다시 선택하거나 닫을 수 있다.
selectionDialog.addEventListener('cancel', event => {
  if (selectionDialog.querySelector('[aria-busy="true"]')) event.preventDefault();
});
selectionDialog.addEventListener('click', event => {
  const button = event.target.closest('[data-selection]');
  if (!button || busy) return;
  if (button.dataset.selection === 'cancel') return selectionDialog.close();
  run(async () => {
    if (selection?.roomCode !== room?.code) return selectionDialog.close();
    button.disabled = true;
    const cancel = selectionDialog.querySelector('[data-selection="cancel"]');
    cancel.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.textContent = '준비 중';
    try {
      room = await act('avatar', {avatar:selection.key, ready:true});
      render();
      if (selectionDialog.open) selectionDialog.close();
      if (room.phase === 'lobby') message('준비 완료');
    } catch (error) {
      selectionDialog.querySelector('.selection-error').textContent = error.message;
      button.disabled = false;
    } finally {
      cancel.disabled = false;
      button.removeAttribute('aria-busy');
      button.textContent = '준비 완료';
    }
  });
});
/**
 * 방 명단·초대·카메라 패널의 내용을 만든다. 봇 선택에는 난이도 이름만 표시한다. 설정 편집 중에도 이 영역은 서버 상태를 따라간다.
 * @returns {string} 대기실 참가자 패널 안에 표시할 HTML.
 */
function lobbyPlayers() {
  const friends = profile.links.filter(link => link.accepted)
    .map(link => link.sender === profile.name ? link.receiver : link.sender)
    .filter(name => !room.players.some(player => player.name === name));
  const readyCount = room.players.filter(player => player.ready).length;
  return `<div class="invite-heading"><h2>참가자</h2><span>${readyCount}/${room.players.length}명 준비</span></div>
        <ul class="people">${room.players.map(player =>
          `<li><span class="member-name">${player.avatar ? portrait(player.avatar) : '<i class="empty-slot" aria-hidden="true">?</i>'}<span><b>${escape(player.name)}</b>${player.bot?`<small>봇 · ${botProfiles[player.difficulty].name}</small>`:player.name === room.host ? '<small>방장</small>' : ''}</span></span><strong class="ready-state ${player.ready ? 'is-ready' : ''}">${player.ready ? '준비 완료' : '대기 중'}</strong>${player.bot&&room.host===profile.name?`<button data-action="removebot" data-value="${escape(player.name)}" aria-label="${escape(player.name)} 삭제">삭제</button>`:''}</li>`
        ).join('')}</ul>
        <p class="muted">${room.players.length < 2 ? '2명부터 시작할 수 있어요.' : '모두 준비하면 시작해요.'}</p>
        ${room.host===profile.name?`<section class="bot-settings"><label>봇 난이도<select id="bot-difficulty">${Object.entries(botProfiles).map(([id,p])=>`<option value="${id}" ${id==='normal'?'selected':''}>${p.name}</option>`).join('')}</select></label><button data-action="addbot" ${room.players.length>=room.limit?'disabled':''}>봇 추가</button><p class="muted">빈자리에 한 명씩 추가해요. 사람과 봇을 합해 최대 8명까지 참가할 수 있어요.</p></section>`:''}
        <button data-action="practice">미니게임 연습</button>
        ${cameraPanel()}
        ${friends.length ? `<h3>친구 초대</h3><ul class="people">${friends.map(name =>
          `<li>${escape(name)}<button data-action="invite" data-value="${escape(name)}" ${room.invited.includes(name) ? 'disabled' : ''}>${room.invited.includes(name) ? '초대함' : '초대'}</button></li>`
        ).join('')}</ul>` : ''}`;
}

/**
 * 서버 방 상태와 현재 설정 단계에 맞춰 경기장 설정 또는 대표 선택 화면을 만든다.
 * @returns {string} 준비 인원과 초대를 포함한 대기실 HTML.
 */
function lobby() {
  const self = room.players.find(player => player.name === profile.name);
  const host = room.host === profile.name;
  const setup = step === 'options' && host;
  return `<main class="room">
    <div class="room-heading">
      <div><p class="crumb">${arenas[room.map].name} · ${room.players.length}/${room.limit}명</p><h1>${setup ? '방 설정' : '캐릭터 선택'}</h1></div>
      <button class="room-pass" data-action="copy" aria-label="방 코드 ${room.code} 복사">
        <span class="pass-info"><small>방 코드</small><strong>${room.code}</strong></span>
        <span class="pass-action" aria-hidden="true"><i class="copy-glyph"></i><i class="check-glyph"></i></span>
      </button>
    </div>
    <div class="dashboard-grid">
      <section class="panel">${setup ? `<form id="options" data-room="${room.code}">
        <fieldset><legend>맵</legend><div class="map-grid">${Object.entries(arenas).map(([key,arena]) =>
          `<label class="map-choice"><input type="radio" name="map" value="${key}" ${room.map === key ? 'checked' : ''}><img class="map-preview" src="/art/${key}.webp" alt=""><strong>${arena.name}</strong>${room.map === key ? '<i class="map-marker" aria-hidden="true"></i>' : ''}</label>`
        ).join('')}</div></fieldset>
        <div class="option-pair">
          <label>최대 인원<select name="limit">${Array.from({length:maxPlayers - 1}, (_, index) => index + 2).map(number =>
            `<option value="${number}" ${number === room.limit ? 'selected' : ''} ${number < room.players.length ? 'disabled' : ''}>${number}명</option>`
          ).join('')}</select></label>
          <div class="round-field"><label for="round-count">판수</label><div class="round-stepper">
            <button type="button" data-round-step="-1" aria-label="판수 줄이기" ${room.roundCount === roundOptions[0] ? 'disabled' : ''}>−</button>
            <select name="roundCount" id="round-count">${roundOptions.map(count =>
            `<option value="${count}" ${count === room.roundCount ? 'selected' : ''}>${count}판</option>`
          ).join('')}</select>
            <button type="button" data-round-step="1" aria-label="판수 늘리기" ${room.roundCount === roundOptions.at(-1) ? 'disabled' : ''}>+</button>
          </div></div>
        </div>
        <label class="toggle"><input type="checkbox" name="groupPractice" value="on" ${room.groupPractice ? 'checked' : ''}>미니게임 칸 사용</label>
        <p class="muted">보라색 게임 칸에 도착하면 전원이 미니게임에 참가해요. 최근 게임은 덜 나오도록 무작위로 골라요.</p>
        <label class="toggle"><input type="checkbox" name="party" value="on" ${room.party ? 'checked' : ''}>파티 미션</label>
        <button class="primary">캐릭터 고르기</button>
      </form>` : `
        <div class="avatars">${Object.entries(characters).map(([key,label]) => {
          const owner = room.players.find(player => player.avatar === key);
          const mine = owner?.name === self.name;
          const ownerTag = owner ? `<small class="owner">${mine ? '내 캐릭터' : escape(owner.name)}</small>` : '';
          return `<button class="avatar tone-${key} ${mine ? 'selected' : ''} ${mine && self.ready ? 'locked' : ''}"
            data-action="avatar" data-value="${key}" aria-pressed="${mine}" ${owner && !mine ? 'disabled' : ''}>
            ${portrait(key)}<strong>${label}</strong>${ownerTag}</button>`;
        }).join('')}<button class="avatar avatar-random" data-action="avatar" data-value="random">${die(5)}<strong>랜덤</strong></button></div>
        <div class="row">${self.avatar ? `<button class="primary" data-action="ready">${self.ready ? '준비 취소' : '준비하기'}</button>` : ''}${host ? '<button data-action="options">방 설정</button>' : ''}</div>`}
      </section>
      <aside class="panel lobby-players">${lobbyPlayers()}</aside>
    </div>
  </main>`;
}
let boardScene, boardCode, board3d, webglUnavailable = false;
/**
 * 보드가 있을 때 3D 캔버스를 연결하고, 보드를 떠나면 GPU 자원을 해제한다.
 * @param {object
 * null} animated 새로 재생할 서버 주사위 기록 또는 null.
 */
function syncBoardScene(animated) {
  const container = app.querySelector('[data-board-scene]');
  if (!container || boardCode !== room.code) {
    boardScene?.dispose();
    boardScene = undefined;
    boardCode = room?.code;
  }
  if (!container || !board3d || webglUnavailable) return;
  try {
    boardScene ??= board3d.createBoardScene(room.map,profile.name,room.groupPractice,courseFor(room));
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
/**
 * 방의 턴과 주사위 상태를 표시하며 WebGL 없이도 쓸 수 있는 타일과 말을 만든다.
 * @returns {string} 보드 화면 HTML.
 */
function board() {
  const route = courseFor(room).route;
  const roll = room.roll;
  const tossing = presentation && !presentation.revealed;
  displayedRoll = roll?.serial ?? 0;
  const current = room.players[room.turn];
  const title = room.phase==='gamble'&&!presentation?'행운의 한 판':room.phase==='shop'&&!presentation ? '까마귀 상점' : room.phase==='roulette'&&!presentation ? '미니게임!' : presentation ? escape(roll.name) + '님의 주사위'
    : current.name === profile.name ? '내 차례' : escape(current.name) + '님 차례';
  const tiles = route.map(([x,y],i) => {
    const finish = i === route.length-1;
    return `<div class="tile ${finish ? 'finish' : courseFor(room).minigames.includes(i)&&room.groupPractice ? 'minigame-tile' : ''}" style="grid-column:${x+1};grid-row:${y+1}"><span>${i === 0 ? '출발' : finish ? '결승' : courseFor(room).shops.includes(i) ? '상점' : courseFor(room).gambling.includes(i)?'행운': courseFor(room).minigames.includes(i)&&room.groupPractice ? '게임' : i+1}</span></div>`;
  });
  const pawns = room.players.map((player,i) => {
    const [x,y] = route[player.position];
    return `<div class="pawn" data-player="${escape(player.name)}" style="--x:${x};--y:${y};--offset:${(i % 4 - 1.5)*9}px;--offset-y:${i < 4 ? -5 : 11}px">${playPortrait(player)}<small>${escape(player.name)}</small></div>`;
  });
  const standings = room.players.map(player => {
    const position = presentation && roll.name === player.name ? roll.from : player.position;
    const place = position === route.length-1 ? (room.ranking.indexOf(player.name)+1)+'위 · 도착' : (position+1)+'번 칸';
    return `<li><span>${portrait(player.avatar)} <b>${escape(player.name)}</b></span><small>${place}<br><span class="gold-icon" aria-label="금화"></span> ${player.gold} · 👑 ${player.crowns}</small></li>`;
  });
  return `<main class="room">
    <div class="room-heading game-heading"><div><p class="crumb">${arenas[room.map].name} · ${room.round}/${room.roundCount}판 · 결승 ${courseFor(room).finish}칸 · ${room.groupPractice?'약 20분':'보드만 플레이'}</p><h1>${title}</h1></div></div>
    <div class="dashboard-grid game-grid"><section class="board ${room.map}" data-board-scene aria-label="${arenas[room.map].name} 보드">
      <div class="track" style="--columns:10;--rows:${Math.max(...route.map(p=>p[1]))+1}">${tiles.join('')}${pawns.join('')}</div></section>
    <aside class="panel dice-panel" aria-label="주사위와 참가자">${room.phase==='gamble'&&!presentation?gamblePanel():''}
      ${room.phase==='shop'&&!presentation?economyPanel():''}<div class="roll-controls">
        <div data-roll-face class="${tossing ? 'rolling' : ''}" style="--toss:${rollTiming.toss}ms">${die(tossing ? 5 : roll?.value ?? 1)}</div>
        <p data-roll-status role="status">${tossing ? '굴리는 중…' : rollText(roll)}</p>
        <button class="primary" data-action="roll" ${current.name === profile.name && !presentation && room.phase === 'game' ? '' : 'disabled'}>${presentation ? '이동 중' : current.name === profile.name ? '주사위 들기' : '상대 차례'}</button>
      </div>
      ${room.phase==='shop'&&!presentation?'':economyPanel()}<ul class="people board-players">${standings.join('')}</ul>${cameraPanel()}</aside></div></main>`;
}
/**
 * 서버 행운 칸을 표시한다. 참가자는 베팅액/종류를 고르고 다른 사람은 같은 추첨 연출을 본다.
 * @returns {string} 원금 포함 배당과 한도, 금화 부족 상태를 명시한 HTML.
 */
function gamblePanel(){
  const g=room.gamble,actor=room.players.find(p=>p.name===g.name),mine=g.name===profile.name;
  const result=g.result,limit=Math.min(maxBet,actor.gold);
  const labels={gold:'금색',purple:'보라색',low:'1·2·3',high:'4·5·6'};
  const delay=result?-Math.min(gambleDuration,Math.max(0,Date.now()-g.startAt)):0;
  const animation=result?g.mode==='roulette'?`<div class="bet-wheel-wrap"><span class="bet-pointer">▼</span><div class="bet-wheel" style="--angle:${1440-result.outcome*45}deg;--delay:${delay}ms">${Array.from({length:8},(_,i)=>`<span style="--sector:${i*45}deg">${i%2?'보라':'금색'}</span>`).join('')}</div></div>`:`<div class="bet-die" style="--delay:${delay}ms">${die(result.outcome)}</div>`:'';
  return `<section class="gamble-panel" aria-label="행운의 한 판"><h2>행운의 한 판</h2><p>${escape(g.name)} · 금화 ${actor.gold}</p><p>최대 ${maxBet}금화 · 당첨 확률 50%</p><p class="muted">당첨 2배 반환(원금 포함), 실패 0개.<br>10개를 걸면 당첨 시 +10개, 실패 시 −10개예요.</p>
    ${result?`${animation}<div class="bet-result" style="--delay:${delay}ms"><strong>${result.win?'당첨!':'아쉬워요'} 금화 ${result.net>0?'+':''}${result.net}</strong><p>${labels[g.choice]} 선택 · ${g.stake}개 베팅 → ${result.payout}개 반환</p>${mine?'<button class="primary" data-action="gamblecontinue">확인하고 계속</button>':'<p>참가자의 확인을 기다리는 중</p>'}</div>`:mine?`<div id="gamble-form" data-visit="${room.code}:${room.round}:${g.serial}"><label>도전 방식<select name="choice"><option value="roulette:gold">룰렛 · 금색 4칸</option><option value="roulette:purple">룰렛 · 보라색 4칸</option><option value="dice:low">주사위 · 1·2·3</option><option value="dice:high">주사위 · 4·5·6</option></select></label><label>걸 금화<input name="stake" type="number" min="1" max="${limit}" step="1" value="${Math.min(10,limit)}" ${limit<1?'disabled':''}></label><button class="primary" data-action="gamblebet" ${limit<1?'disabled':''}>금화 걸고 시작</button></div>${limit<1?'<p>걸 수 있는 금화가 없어요.</p>':''}<button data-action="gamblecontinue">이번에는 넘기기</button>`:'<p>베팅을 고르는 중이에요.</p>'}</section>`;
}
/**
 * 보드의 금화·아이템과 상점 방문 UI를 만든다. 구매·사용·통과는 서버 검증 이후에만 반영한다.
 * @returns {string} 내 지갑과 현재 방문자의 상점 선택 HTML.
 */
function economyPanel(){
  const self=room.players.find(p=>p.name===profile.name);
  const shop=room.shop;
  const reward=room.minigame?.members.find(p=>p.name===self.name)?.gold;
  const canUse=room.phase==='game' && room.players[room.turn]===self && !presentation && !self.nextItem;
  const inventory=self.inventory.map(id=>items.find(item=>item.id===id));
  const walletMarkup=`<section class="wallet-panel"><h3>내 주머니 <span><span class="gold-icon" aria-label="금화"></span> ${self.gold} · 👑 ${self.crowns}</span></h3>
    <p class="muted">${self.nextItem?`${items.find(i=>i.id===self.nextItem).name} 준비됨`:'아이템은 내 차례에 주사위를 들기 전에 써요.'}</p>
    ${reward!==undefined?`<p class="reward-note">이번 미니게임 +${reward} 금화</p>`:''}<div class="inventory">${inventory.length?inventory.map(item=>`<button data-action="useitem" data-value="${item.id}" title="${item.description}" ${canUse?'':'disabled'}>${item.name}</button>`).join(''):'<span class="muted">아이템이 없어요 · 최대 3개</span>'}</div></section>`;
  const shopMarkup=`${room.phase==='shop' && !presentation ? `<section class="shop-panel" aria-label="까마귀 상점"><h2>까마귀 상점</h2><p>${shop.name===profile.name?'잠깐 들렀다 갈까요?':escape(shop.name)+'님이 상점을 보는 중이에요.'}</p><p class="muted">남은 이동 ${shop.to-shop.position}칸 · 내 금화 <span class="gold-icon" aria-label="금화"></span> ${self.gold}</p>
      ${shop.name===profile.name?shop.entered?`<p class="muted">상품 ${items.length}종 · 아래로 내려 더 보기</p><div class="shop-items">${items.map(item=>`<button data-action="shopbuy" data-value="${item.id}" ${shop.purchased||self.gold<item.price||self.inventory.length>=3?'disabled':''}><strong>${item.name}<b><span class="gold-icon" aria-label="금화"></span> ${item.price}</b></strong><small>${item.description}</small></button>`).join('')}</div><p class="muted">${shop.purchased?'구매 완료! 다음 차례부터 쓸 수 있어요.':'한 번 들를 때 하나를 살 수 있어요.'}</p><button class="primary" data-action="shopcontinue">${shop.to===shop.position?'차례 마치기':'남은 길 이동하기'}</button>`:`<div class="economy-actions"><button class="primary" data-action="shopenter">상점 들르기</button><button data-action="shopcontinue">그냥 지나가기</button></div>`:''}<small class="asset-credit"><a href="https://blendswap.com/blend/31727" target="_blank" rel="noopener noreferrer">Crow_rig · RazielNozac · CC-BY</a></small></section>`:''}`;
  return shopMarkup+walletMarkup;
}
/**
 * 순위 화면에서 3D 시상대를 연결한다. WebGL 초기화에 실패하면 기존 HTML 시상대를 사용한다.
 */
function syncPodium() {
  podiumScene?.dispose();
  podiumScene = undefined;
  const container = app.querySelector('[data-podium]');
  if (!container || !board3d || webglUnavailable) return;
  try {
    const winners = room.ranking.slice(0,3).map(name => room.players.find(player => player.name === name));
    podiumScene = board3d.createPodiumScene(container,winners,profile.name);
  } catch { /* Keep the illustrated podium if WebGL is unavailable. */ }
}
/**
 * 판 종료 직후에는 시상대를, 확인 뒤에는 수동 왕관 교환과 누적 순위를 만든다.
 * 전원 교환 완료 후 다음 판을 허용하고 마지막 판의 우승자를 표시한다.
 * @returns {string} 게임 결과 화면 HTML.
 */
function results() {
  const ranks = room.ranking.map(name => room.players.find(player => player.name === name));
  const final = room.round === room.roundCount;
  const settled=room.players.every(p=>p.settlementReady);
  const self=room.players.find(p=>p.name===profile.name);
  const title = final && settled ? '최종 순위' : '왕관 교환';
  if (rankingOpened) {
    return `<main class="room results-screen"><p class="crumb">${room.round}/${room.roundCount}판 종료</p><h1>${title}</h1>
      ${final && settled ? `<p class="champion-announcement">${room.standings.filter(entry => entry.place === 1).map(entry => escape(entry.name)).join(' · ')} · ${room.standings.filter(entry => entry.place === 1).length > 1 ? '공동 우승' : '우승'}</p>` : ''}
      <section class="panel exchange-panel"><h2><span>내 금화 <span class="gold-icon" aria-label="금화"></span> ${self.gold}</span><span>왕관 👑 ${self.crowns}</span></h2>
      <p>금화 ${crownPrice}개로 왕관 1개를 살 수 있어요.${final?' 마지막 교환이에요. 남은 금화는 최종 순위에 반영되지 않아요.':' 남긴 금화와 아이템은 다음 판에도 쓸 수 있어요.'}</p>
      ${!self.settlementReady ? `<div class="economy-actions"><button data-action="exchange" data-value="1" ${self.gold<crownPrice?'disabled':''}>왕관 1개 교환</button><button data-action="exchange" data-value="${Math.floor(self.gold/crownPrice)}" ${self.gold<crownPrice?'disabled':''}>모두 교환 (${Math.floor(self.gold/crownPrice)}개)</button><button class="primary" data-action="settle">${final?(self.gold>=crownPrice?'금화 남기고 교환 마치기':'교환 마치기'):'이대로 준비 완료'}</button></div>`:`<p class="muted">${settled?'모두 교환을 마쳤어요.':'교환을 마쳤어요. 다른 친구들을 기다리는 중이에요.'}</p>`}
      <p class="muted">${room.players.filter(p=>p.settlementReady).length}/${room.players.length}명 완료 · 왕관 수가 같으면 공동 순위예요.</p></section>
      <div class="dashboard-grid score-grid">
        <section class="panel"><h2>${room.round}판 도착 순위</h2><ol class="final-ranking">${ranks.map((player,index) => `<li><strong>${index+1}위</strong>${portrait(player.avatar)}<span>${escape(player.name)}</span><b>+${finishGold[index] ?? 15} <span class="gold-icon" aria-label="금화"></span></b></li>`).join('')}</ol></section>
        <section class="panel"><h2>${settled?'누적 순위':'교환 중 순위'}</h2><ol class="final-ranking">${room.standings.map(entry => `<li><strong>${entry.place}위</strong>${portrait(room.players.find(player => player.name === entry.name).avatar)}<span>${escape(entry.name)}${entry.name === profile.name ? ' (나)' : ''}<small><span class="gold-icon" aria-label="금화"></span> ${entry.gold}</small></span><b>${entry.crowns} 👑</b></li>`).join('')}</ol></section>
      </div>
      ${final ? `<button class="primary" data-action="home" ${settled?'':'disabled'}>나가기</button>` : profile.name === room.host ? `<button class="primary" data-action="next" ${settled?'':'disabled'}>다음 판 시작</button>` : '<p>모두 준비되면 방장이 다음 판을 시작해요.</p>'}</main>`;
  }
  return `<main class="room results-screen"><div class="crumb">${room.round}/${room.roundCount}판 종료</div><h1>이번 판 순위</h1><div class="award-stage" data-podium><div class="podium ${ranks.length === 2 ? 'two-players' : ''}">${[1,0,2].filter(index => ranks[index]).map(index => {
    const player = ranks[index];
    return `<section class="podium-place place-${index+1}">${playPortrait(player)}<div class="podium-block">${index+1}위</div></section>`;
  }).join('')}</div></div><div class="award-recipients ${ranks.length === 2 ? 'two-players' : ''}">
  ${[1,0,2].filter(index => ranks[index]).map(index => `<div><strong>${index+1}위 · ${escape(ranks[index].name)}</strong><span>+${finishGold[index]} <span class="gold-icon" aria-label="금화"></span></span></div>`).join('')}
  </div><button class="primary" data-action="ranking">왕관 교환 · 전체 순위</button></main>`;
}
/**
 * 같은 단체 미니게임의 연습과 본게임에서 iframe을 재사용할 때 쓰는 식별자를 만든다.
 * @returns {string} 방 코드·판 번호·주사위 일련번호의 조합.
 */
function groupKey() { return [room.code,room.round,room.minigame.serial].join('-'); }
/**
 * 현재 단체 미니게임의 내 플레이 화면을 찾는다.
 * @returns {HTMLIFrameElement
 * null} 현재 iframe 또는 null.
 */
function groupFrame() { return app.querySelector('#group-practice iframe'); }
let controlGuide, roulette;
/**
 * 보드와 3D 캔버스를 유지한 채 자동 추첨 모달을 연다.
 * 같은 추첨의 폴링은 시각만 갱신하며, 새로고침 복귀 시에는 배경 보드를 먼저 만든다.
 */
function updateRoulette(){
  const key=groupKey();
  if(roulette?.key!==key){
    roulette?.dispose();controlGuide?.dispose();controlGuide=undefined;
    // 보드 장면 객체는 재사용한다. 연출 종료 시 배경의 주사위/차례 UI만 최신 상태로 맞춘다.
    app.innerHTML=header()+board();
    if(localStream)app.querySelector('#camera-preview')?.append(camera);
    syncBoardScene(null);
    const dialog=document.createElement('dialog');
    dialog.className='roulette-dialog';
    dialog.setAttribute('aria-labelledby','roulette-title');
    dialog.setAttribute('tabindex','-1');
    // 서버가 자동으로 다음 단계로 보내므로 Esc로 결과 연출만 건너뛰지 못하게 한다.
    dialog.addEventListener('cancel',event=>event.preventDefault());
    document.body.append(dialog);
    const reel=mountRoulette(dialog,room.draw,room.players.length,playCue);
    dialog.showModal();
    roulette={key,update:reel.update,
      /** 단계가 바뀌면 타이머·모달을 함께 해제해 배경 입력 잠금이 남지 않게 한다. */
      dispose(){reel.dispose();dialog.close();dialog.remove();},
    };
  }else roulette.update(room.draw);
}
/**
 * 참가 인원이 고정된 단체 종목에서 이름별 행을 한 번 만들고 서버가 보낸 상태만 반영한다.
 * @param {HTMLUListElement} list 해당 연습 종목의 참가자 목록. 새 종목에서는 빈 요소를 받는다.
 * @param {boolean} practice 준비 상태를 표시하면 true, 경기 결과를 표시하면 false.
 */
function updatePracticeRoster(list, practice) {
  if (!list.children.length) {
    list.innerHTML = room.players.map(player => `<li data-name="${escape(player.name)}">
      <span class="member-name">${portrait(player.avatar)}<strong>${escape(player.name)}${player.name === profile.name ? ' (나)' : ''}</strong></span>
      <small><svg class="ready-tick" aria-hidden="true" viewBox="0 0 16 16"><path pathLength="1" d="M3 8l3 3 7-7"/></svg><span></span></small></li>`).join('');
  }
  for (const row of list.children) {
    const member = room.minigame.members.find(entry => entry.name === row.dataset.name);
    if (!member) continue;
    row.classList.toggle('is-ready', practice && member.ready);
    const label = practice ? (member.ready ? '준비 완료' : '연습 중')
      : ({complete:'완료',timeout:'시간 종료',skip:'건너뜀'}[member.result] || '도전 중');
    const status = row.querySelector('small span');
    if (status.textContent !== label) status.textContent = label;
  }
}
/**
 * 단체 미니게임의 단계, 참가자별 준비·결과, 내 버튼 상태를 서버 상태와 맞춘다.
 * 같은 미니게임에서는 명단만 갱신하고 iframe을 유지해 카메라와 모델이 다시 로드되지 않게 한다.
 */
function updateGroup() {
  const {minigame} = room;
  const key = groupKey();
  const practice = room.phase === 'practice';
  const results=room.phase==='minigame-results';
  const intro = minigame.kind === 'intro';
  const guide = getGameGuide(minigame.game);
  const self = minigame.members.find(player => player.name === profile.name);
  if (app.querySelector('#group-practice')?.dataset.key !== key) {
    controlGuide?.dispose();
    const avatar = room.players.find(p => p.name === profile.name).avatar;
    const peers = room.players.filter(p => p.name !== profile.name).map(p => p.avatar).join(',');
    const query = new URLSearchParams(intro ? {practice:'1',avatar,map:room.map,position:'0',minigames:String(room.groupPractice)} : {id:avatar,game:minigame.game,peers});
    const src = (intro ? '/dice-input?' : '/practice?') + escape(query.toString());
    app.innerHTML = header() + `<main class="room game-guide" id="group-practice" data-key="${key}">
      <div class="guide-heading"><div><p class="guide-kicker"></p><h1>${escape(guide?.title ?? '미니게임')}</h1></div></div>
      <div class="group-layout"><section class="guide-play"><div class="guide-viewport"><iframe title="내 캐릭터 플레이 화면" allow="camera" src="${src}"></iframe><span class="practice-ribbon">연습 중</span></div>
      <div class="guide-description"><p>${escape(guide?.description ?? '')}</p><small>연습 기록은 점수에 반영되지 않아요.</small></div></section>
      <aside class="guide-sidebar"><section class="guide-instructions"><h2>조작 방법</h2><div class="control-guide"></div><ol>${(guide?.steps ?? []).map(text=>`<li>${escape(text)}</li>`).join('')}</ol></section>
      <div class="group-actions" aria-live="polite"></div><section class="guide-players"><h2>참가자 <span class="ready-count"></span></h2><ul class="people"></ul></section></aside></div></main>`;
    if (guide?.demo) controlGuide=mountControlGuide(app.querySelector('.control-guide'),guide.demo);
    syncBoardScene(null);
  }
  const guideRoot = app.querySelector('#group-practice');
  sendGroupState();
  if(minigame.contest)groupFrame().contentWindow.postMessage({type:'contest-state',contest:minigame.contest},location.origin);
  if (guideRoot.dataset.phase !== room.phase) {
    guideRoot.dataset.phase = room.phase;
    sendGroupState();
  }
  guideRoot.querySelector('.guide-kicker').textContent = room.round + '판 · ' +
    (intro ? '보드 시작 전 연습' : practice ? '미니게임 연습' : results ? '미니게임 결과' : '미니게임 진행 중');
  guideRoot.querySelector('.practice-ribbon').hidden = !practice;
  guideRoot.querySelector('.guide-description small').hidden = !practice;
  guideRoot.querySelector('.ready-count').textContent = practice ? `${minigame.members.filter(p=>p.ready).length}/${minigame.members.length}` : '';
  updatePracticeRoster(guideRoot.querySelector('.guide-players ul'), practice);
  const actions = guideRoot.querySelector('.group-actions');
  if (practice) {
    if (!actions.querySelector('[data-action="miniready"]')) {
      actions.innerHTML = '<button class="primary" data-action="miniready" aria-pressed="false"></button><p></p>';
    }
    const button = actions.querySelector('button');
    button.classList.toggle('is-ready', self.ready);
    button.setAttribute('aria-pressed', String(self.ready));
    button.textContent = self.ready ? '준비 취소' : '준비 완료';
    actions.querySelector('p').textContent = self.ready ? '다른 참가자를 기다리고 있어요.' :
      intro ? '모두 준비하면 첫 주사위를 던져요.' : '모두 준비하면 미니게임이 시작돼요.';
    return;
  }
  if(results){
    let scoreboard=guideRoot.querySelector('.mini-scoreboard');
    if(!scoreboard){
      scoreboard=document.createElement('section');scoreboard.className='mini-scoreboard';
      scoreboard.setAttribute('aria-label','미니게임 순위와 금화');
      scoreboard.innerHTML=`<h2>이번 게임 결과</h2><p>금화가 지갑에 들어왔어요.</p><ol>${minigame.results.map(entry=>{
        const player=room.players.find(p=>p.name===entry.name);
        return `<li class="${entry.name===profile.name?'is-me':''}"><b>${entry.place}위</b>${portrait(player.avatar)}<span><strong>${escape(entry.name)}${entry.name===profile.name?' (나)':''}</strong><small>${entry.result==='skip'?'건너뜀':entry.score+'점'+(entry.result==='complete'&&!minigame.contest?' · '+(entry.elapsedMs/1000).toFixed(2)+'초':entry.result==='timeout'?' · 시간 종료':'')}</small></span><strong class="mini-gold">+${entry.gold} <span class="gold-icon" aria-label="금화"></span></strong></li>`;
      }).join('')}</ol>`;
      guideRoot.querySelector('.guide-viewport').append(scoreboard);
    }
    actions.innerHTML=`<button class="primary" data-action="miniack" ${self.ack?'disabled':''}>${self.ack?'확인 완료':'보드로 돌아가기'}</button><p>${self.ack?'친구가 결과를 확인하고 있어요.':'모두 확인하면 이어서 주사위를 던져요.'}</p>`;
    return;
  }
  actions.innerHTML = self.result ? '<p>기록 완료! 친구들이 마칠 때까지 기다려 주세요.</p>'
    : '<p>목표를 달성하거나 시간이 끝나면 기록이 자동으로 저장돼요.</p><button data-action="miniresult" data-value="skip">이번 게임 건너뛰기</button>';
}
/** 현재 단계·서버 시계·경기 토큰을 iframe에 전달한다. 조회마다 시계를 보정하되 판정은 초기화하지 않는다. */
function sendGroupState(){
  if(!room?.minigame)return;
  groupFrame()?.contentWindow.postMessage({type:'group-phase',phase:room.phase,round:room.round,
    serial:room.minigame.serial,place:room.minigame.results?.find(p=>p.name===profile.name)?.place,startedAt:room.minigame.startedAt,deadline:room.minigame.deadline,serverNow:room.minigame.serverNow},location.origin);
}
let submittingMini=false;
// 현재 단체 iframe의 출처와 경기 토큰을 확인한다. 기록은 자동 제출하고 중복/이전 경기 메시지를 무시한다.
window.addEventListener('message',async event => {
  const frame = groupFrame();
  if (!frame || event.origin !== location.origin || event.source !== frame.contentWindow) return;
  // 현재 경기 iframe이 보낸 소리만 허용하고 입력 판정과 분리한다.
  if(event.data?.type==='game-cue' && ['count','start','point','timeout'].includes(event.data.cue)
    && event.data.round===room.round && event.data.serial===room.minigame?.serial && room.phase==='minigame'){
    playCue(event.data.cue);
    return;
  }
  if (event.data === 'group-loaded') {
    sendGroupState();
    if(room.minigame.contest)frame.contentWindow.postMessage({type:'contest-state',contest:room.minigame.contest},location.origin);
  }
  if(event.data?.type==='contest-action' && room.phase==='minigame'){
    try {
      room=await act('miniaction',{...event.data.input,round:room.round,serial:room.minigame.serial});
      render();
    }catch(error){
      frame.contentWindow.postMessage({type:'contest-retry'},location.origin);
      message(error.message);
    }
  }
  if(event.data?.type==='group-result' && room.phase==='minigame' && !submittingMini){
    const mini=room.minigame,input=event.data;
    if(input.round!==room.round||input.serial!==mini.serial||mini.members.find(p=>p.name===profile.name)?.result)return;
    submittingMini=true;
    try{
      const updated=await act('miniresult',input);
      if(room?.minigame?.serial===mini.serial){room=updated;render();}
    }catch(error){message(error.message);}
    finally{submittingMini=false;}
  }
});
let displayedScene, screenChanging = false, renderPending = false;
/**
 * 현재 보이는 큰 장면을 구분한다. 같은 장면의 준비 상태 갱신에는 전환을 재생하지 않는다.
 * @returns {string} 로그인·대시보드 또는 방 코드·판·단계를 조합한 장면 식별자.
 */
function sceneKey() {
  if (!profile) return 'auth';
  if (!room) return 'dashboard';
  const moving = presentation || (activeRound === room.code+':'+room.round && (room.roll?.serial ?? 0) > displayedRoll);
  return [room.code,room.round,moving || room.phase==='roulette' ? 'game' : room.phase].join(':');
}
/**
 * 장면이 달라질 때 원형 전환을 한 번 실행한다. 폴링 중 새 상태가 오면 가린 시점의 최신 상태를 그린다.
 * @returns {void} 같은 장면은 즉시 갱신하며, 비동기 전환 중에는 중복 DOM 교체를 보류한다.
 */
function render() {
  if (screenChanging) {
    renderPending = true;
    return;
  }
  const key=sceneKey();
  if (displayedScene !== undefined && displayedScene !== key) {
    screenChanging=true;
    screenTransition.run(() => {
      renderPending = false;
      renderScreen();
      displayedScene=sceneKey();
    }).catch(error=>message(error.message)).finally(() => {
      screenChanging = false;
      if (renderPending) render();
    });
    return;
  }
  renderScreen();
  displayedScene=sceneKey();
}
/**
 * 현재 서버 단계와 주사위 연출을 실제 DOM에 반영하고 장면별 3D 자원을 연결한다.
 * 새 주사위 기록이면 이동부터 재생하고, 연출 종료 후 단체 연습이나 시상대로 넘어간다.
 */
function renderScreen() {
  // 이전 미니게임의 serverNow가 매 조회마다 바뀌어도 작성 중인 베팅 입력을 교체하지 않는다.
  // 서버 결과가 생기거나 방문 일련번호가 바뀌면 아래의 정상 렌더로 전환한다.
  const betForm=app.querySelector('#gamble-form');
  if(!presentation&&room?.phase==='gamble'&&!room.gamble.result&&betForm?.dataset.visit===`${room.code}:${room.round}:${room.gamble.serial}`)return;
  const settings = app.querySelector('#options');
  if (settings && room?.phase === 'lobby' && settings.dataset.room === room.code &&
      step === 'options' && profile?.name === room.host) {
    // 본인이 고른 맵·판수와 키보드 초점을 보존한다. 정원은 실제 참가 인원보다 작아질 수 없다.
    const limit = settings.elements.limit;
    for (const option of limit.options) option.disabled = Number(option.value) < room.players.length;
    if (Number(limit.value) < room.players.length) limit.value = String(room.players.length);
    app.querySelector('.room-heading .crumb').textContent = arenas[room.map].name + ' · ' + room.players.length + '/' + room.limit + '명';
    app.querySelector('.lobby-players').innerHTML = lobbyPlayers();
    if (localStream) app.querySelector('#camera-preview').append(camera);
    return;
  }
  if (practiceDialog.open && room?.phase !== 'lobby') practiceDialog.close();
  if (selectionDialog.open && (room?.phase !== 'lobby' || room.code !== selection?.roomCode)) selectionDialog.close();
  const roundKey = room ? room.code + ':' + room.round : undefined;
  if (activeRound !== roundKey) {
    activeRound = roundKey;
    boardScene?.dispose();
    boardScene = undefined;
    resetPresentation();
    resultsRoom = undefined;
    rankingOpened = false;
    displayedRoll = room?.roll?.serial ?? 0;
  }
  const animated = room?.phase !== 'lobby' && room?.roll?.serial > displayedRoll ? room.roll : null;
  if (animated) presentRoll(animated);
  if (room?.phase === 'finished' && !presentation) resultsRoom = roundKey;
  if(!presentation)soundRoom(room,profile?.name);
  if (!diceTurnKey()) closeDiceInput();
  if (localStream && !presentation && ['practice','minigame','minigame-results','finished'].includes(room?.phase)) stopCamera();
  if(!presentation && room?.phase==='roulette'){updateRoulette();return;}
  roulette?.dispose();roulette=undefined;
  if (!presentation && ['practice','minigame','minigame-results'].includes(room?.phase)) {
    updateGroup();
    return;
  }
  controlGuide?.dispose();
  controlGuide=undefined;
  app.innerHTML = header() + (!profile ? auth() : !room ? dashboard() : room.phase === 'lobby' ? lobby() : resultsRoom === roundKey ? results() : board());
  if (localStream) document.querySelector('#camera-preview')?.append(camera);
  syncBoardScene(animated);
  syncPodium();
  syncDiceInput();
  if (!animated || app.querySelector('.has-3d')) return;
  const pawn = [...app.querySelectorAll('.pawn')].find(element => element.dataset.player === animated.name);
  const route = courseFor(room).route;
  const [endX,endY] = route[animated.to];
  const frames = route.slice(animated.from, animated.to + 1).map(([x,y], index) => ({
    transform:`translate(${(x-endX)*100}%, ${(y-endY)*100}%) translateY(${index % 2 && index < animated.to-animated.from ? -12 : 0}px)`
  }));

  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) pawn?.animate(frames, {duration: rollTiming.step*(animated.to-animated.from), delay:animated.continuation?0:movementStart, fill:'backwards'});
}
/**
 * 서버 응답으로 현재 방을 전환하고 새로고침 복귀용 방 코드를 저장한다.
 * @param {object} next 입장 또는 생성 API가 반환한 방 상태.
 * @param {boolean} [setup=false] 경기장 설정부터 표시할지 여부.
 */
function openRoom(next, setup = false) {
  resetPresentation();
  resultsRoom = undefined;
  rankingOpened = false;
  room = next;
  step = setup ? 'options' : 'avatar';
  displayedRoll = next.roll?.serial ?? 0;
  localStorage.setItem(roomKey, next.code);
  render();
}
/**
 * 현재 방의 상태 변경 API를 호출한다.
 * @param {string} action 방 코드 뒤에 붙이는 API 동작 이름.
 * @param {object} value JSON 본문.
 * @returns {Promise<object>} 서버가 반환한 JSON.
 */
function act(action, value) {
  return api(`rooms/${room.code}/${action}`, value);
}
/**
 * 한 브라우저에서 상태 변경 요청이 겹치지 않도록 실행을 조정한다.
 * @param {() => Promise<void>} work 실행할 비동기 작업. 실패 메시지는 폼이나 알림에 표시한다.
 * @returns {Promise<void>} 요청 처리와 입력 잠금 해제가 끝나면 완료된다.
 */
async function run(work) {
  if (busy) return;
  busy = true;
  revision++;
  try { await work(); } catch (error) {
    const field = app.querySelector('#auth-error');
    if (field) field.textContent = error.message; else message(error.message);
  }
  finally { busy = false; }
}
// 여섯 칸은 진행 표시만 담당한다. 입력·붙여넣기·삭제·선택은 한 개의 실제 입력란이 처리한다.
app.addEventListener('input', event => {
  if (event.target.id !== 'room-code') return;
  const slots = event.target.parentElement.querySelectorAll('.code-slots i');
  slots.forEach((slot, index) => slot.classList.toggle('filled', index < event.target.value.length));
});

/**
 * 선택선은 선택된 라디오 카드에 붙인다. 이전 위치와 새 위치의 차이를 이동 거리로 쓴다.
 * @param {HTMLInputElement} input 바뀐 맵 라디오. 모션 줄이기 설정이면 바로 새 위치를 표시한다.
 */
function moveMapMarker(input) {
  const marker = input.closest('.map-grid').querySelector('.map-marker');
  if (!marker) return;
  const previous = marker.getBoundingClientRect();
  marker.getAnimations().forEach(animation => animation.cancel());
  input.closest('label').append(marker);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const next = marker.getBoundingClientRect();
  marker.animate([
    {transform:`translate(${previous.x-next.x}px, ${previous.y-next.y}px)`},
    {transform:'translate(0, 0)'}
  ], {duration:260, easing:'cubic-bezier(.2,.85,.25,1.08)'});
}

// 드롭다운·키보드·증감 버튼이 하나의 select 값을 공유하므로 저장하는 판수가 일치한다.
app.addEventListener('change', event => {
  const field = event.target;
  if (field.matches('#options input[name=map]')) moveMapMarker(field);
  if (field.id !== 'round-count') return;
  for (const button of field.parentElement.querySelectorAll('[data-round-step]')) {
    const next = field.selectedIndex + Number(button.dataset.roundStep);
    button.disabled = next < 0 || next >= field.length;
  }
});

app.addEventListener('click', event => {
  const button = event.target.closest('[data-round-step]');
  if (!button || button.disabled) return;
  const field = button.parentElement.querySelector('select');
  const direction = Number(button.dataset.roundStep);
  field.selectedIndex += direction;
  field.dispatchEvent(new Event('change', {bubbles:true}));
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    field.getAnimations().forEach(animation => animation.cancel());
    field.animate([{transform:`translateY(${direction * 5}px)`, opacity:.6}, {transform:'none', opacity:1}], {duration:160});
  }
});
// 폼마다 요청 본문을 구성해 서버에 저장하고, 성공 응답으로 화면을 갱신한다.
app.addEventListener('submit', event => {
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(event.target));
  run(async () => {
    switch (event.target.id) {
      case 'auth': profile = await api('auth', {...fields, mode:signup ? 'signup' : 'login'}); break;
      case 'friend': profile = await api('friends', fields); break;
      case 'join': return openRoom(await api(`rooms/${fields.code.toUpperCase()}/join`, {}));
      case 'options':
        room = await act('options', {map:fields.map, limit:Number(fields.limit), roundCount:Number(fields.roundCount), party:fields.party === 'on', groupPractice:fields.groupPractice === 'on'});
        step = 'avatar';
        break;
    }
    render();
  });
});
// 버튼의 data-action을 읽는다. 클릭한 시점에 허용되는 동작은 서버에서 다시 검증한다.
app.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const {action,value} = button.dataset;
  run(async () => {
    switch (action) {
      case 'practice': return openPractice();
      case 'password': {
        const input = button.previousElementSibling;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        button.textContent = show ? '숨기기' : '보기';
        button.setAttribute('aria-pressed',String(show));
        button.setAttribute('aria-label', show ? '비밀번호 숨기기' : '비밀번호 보기');
        return;
      }
      case 'signup':
      case 'signin': {
        const name = app.querySelector('#auth [name=name]')?.value ?? '';
        if (signup === (action === 'signup')) return;
        signup = action === 'signup';
        render();
        const input = app.querySelector('#auth [name=name]');
        input.value = name;
        input.focus();
        return;
      }
      case 'home': releaseCamera(); if (room?.phase === 'lobby') await act('leave', {}); stopCamera(); room = null; localStorage.removeItem(roomKey); history.replaceState(null,'',panelRoot); break;
      case 'logout': releaseCamera(); if (room?.phase === 'lobby') await act('leave', {}); await api('logout', {}); stopCamera(); profile = room = null; localStorage.removeItem(roomKey); break;
      case 'ranking': rankingOpened = true; break;
      case 'exchange':
      case 'settle': {
        const self=room.players.find(p=>p.name===profile.name);
        room=await act(action,{round:room.round,revision:self.walletRevision,count:Number(value)});
        break;
      }
      case 'addbot': {
        const difficulty=app.querySelector('#bot-difficulty').value;
        const options=app.querySelector('#options');
        // 설정 저장 버튼 전에도 화면에서 고른 정원을 적용해 보이는 한도와 실제 추가 한도가 같게 한다.
        if(options){const fields=Object.fromEntries(new FormData(options));room=await act('options',{map:fields.map,limit:Number(fields.limit),roundCount:Number(fields.roundCount),party:fields.party==='on',groupPractice:fields.groupPractice==='on'});}
        room=await act(action,{difficulty});break;
      }
      case 'removebot':
        room=await act(action,{target:value});break;
      case 'gamblebet': {
        const form=app.querySelector('#gamble-form');
        const [mode,choice]=form.querySelector('[name=choice]').value.split(':');
        room=await act(action,{round:room.round,serial:room.gamble.serial,mode,choice,stake:Number(form.querySelector('[name=stake]').value)});
        break;
      }
      case 'gamblecontinue':
        room=await act(action,{round:room.round,serial:room.gamble.serial});break;
      case 'shopenter':
      case 'shopbuy':
      case 'shopcontinue':
      case 'useitem':
        room=await act(action,{round:room.round,serial:room.roll?.serial??0,item:value});
        break;
      case 'next': room = await act('next', {round:room.round}); break;
      case 'refresh': profile = await api('profile'); break;
      case 'friend': profile = await api('friends', {target:value}); break;
      case 'create': return openRoom(await api('rooms', {}), true);
      case 'join': return openRoom(await api(`rooms/${value}/join`, {}));
      case 'copy': return copyRoomCode(button, room.code);
      case 'camera':
        if (localStream) {stopCamera();releaseCamera();}
        else {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error('카메라를 사용하려면 HTTPS 또는 localhost로 접속해 주세요.');
          try { localStream = await acquireCamera({audio:false,video:true}); }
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
      case 'miniack':
      case 'miniready':
      case 'miniresult': {
        const self = room.minigame.members.find(p => p.name === profile.name);
        room = await act(action,{round:room.round,serial:room.minigame.serial,ready:!self.ready,result:value});
        break;
      }
      case 'roll': syncDiceInput(true); return;
      case 'invite': room = await act('invite', {target:value}); message('친구에게 방 초대를 보냈어요.'); break;
    }
    render();
  });
});
render();
try {
  // 로컬 디버그는 패널별 고정 계정으로 로그인하고, 일반 화면은 기존 세션을 조회한다.
  profile = await (panelRoot === '/' ? api('profile') : api('debug-login', {}));
  const previous = localStorage.getItem(roomKey);
  if (!inviteCode() && previous) {
    try { openRoom(await api('rooms/' + previous)); }
    catch { localStorage.removeItem(roomKey); }
  }
  render();
} catch (error) {
  if (panelRoot !== '/') message('자동 로그인 실패 · ' + error.message);
}
// 900ms마다 방의 최신 상태를 읽는다. 조회 도중 내 요청으로 상태가 바뀌면 오래된 응답은 반영하지 않는다.
let polling = false;
setInterval(async () => {
  if (!room || busy || polling) return;
  polling = true;
  const id = revision;
  const code = room.code;
  try {
    const next = await api('rooms/' + code);
    if (revision !== id || busy || room?.code !== code || JSON.stringify(room) === JSON.stringify(next)) return;
    room = next;
    render();
  } catch { /* 다음 조회에서 재연결한다. */ }
  finally { polling = false; }
}, 900);
