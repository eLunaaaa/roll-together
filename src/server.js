/**
 * HTTP 서버 진입점. 정적 자산, 계정·친구·초대 API, 로컬 음성 테스트와 게임 방을 제공한다.
 * 계정·세션·친구는 SQLite 또는 PostgreSQL에 저장하고, 진행 중인 방은 프로세스 메모리에서 관리한다.
 * 방 API는 로그인 계정과 방 소속을 확인한 뒤 현재 단계, 판 번호, 차례에 따라 상태를 갱신한다.
 */
import {tickBots} from './bots.js';
import {botProfiles} from './public/bot-profiles.js';
import {startMinigame,validReport,advanceMinigame} from './minigame-round.js';
import {handleGamble} from './public/gambling.js';
import {wallet,rankCrowns,crownPrice,finishGold,items,resolveRoll} from './public/economy.js';
import { transcribe } from './stt.js';
import {beginSelection,advanceSelection} from './public/minigames/selection.js';
import { roundOptions, rollDuration } from './public/series.js';
import {contestGames,createContest,chooseContest,viewContest} from './public/minigames/party-contest.js';
import { boardGames } from './public/minigames/registry.js';
import { arenas, courseFor } from './public/arenas.js';
import { champions, characters, maxPlayers } from './public/characters.js';
import { createServer } from 'node:http';
import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { openDatabase } from './database.js';

const hash = promisify(scrypt);
const db = await openDatabase({
  url: process.env.DATABASE_URL,
  directory: process.env.ROLL_DATA_DIR || '.roll-together',
}).catch(error => {
  console.error('DB initialization failed:', error.code || error.name);
  process.exit(1);
});
const rooms = new Map();
const contests = new WeakMap();
/**
 * 지갑 기본값을 준비하고 서버의 비공개 선택을 숨긴다.
 * @param {object} room 조회할 방.
 * @param {string} name 현재 계정 이름.
 * @returns {object} 해당 계정에 허용한 대결 상태와 공개 게임/경제 상태.
 */
function publicRoom(room,name) {
  room.players.forEach(wallet);
  advanceSelection(room,Date.now());
  if(room.phase==='roulette')return {...room,draw:{...room.draw,serverNow:Date.now()}};
  const contest=contests.get(room.minigame);
  advanceMinigame(room,contest,Date.now());
  if(!room.minigame)return room;
  return {...room,minigame:{...room.minigame,serverNow:Date.now(),...(contest?{contest:viewContest(contest,name)}:{})}};
}
const avatars = Object.keys(characters);
const maps = Object.keys(arenas);
const week = 7 * 24 * 60 * 60;
const library = new Map(['three.module.js', 'three.core.js'].map(file => [
  '/' + file, new URL('../node_modules/three/build/' + file, import.meta.url),
]));
for (const file of ['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js']) {
  library.set('/three-addons/' + file, new URL('../node_modules/three/examples/jsm/' + file, import.meta.url));
}
const kaykitFiles = new Map(['General', 'MovementBasic', 'Simulation', 'Tools'].map(category => {
  const file = 'Rig_Medium_' + category + '.glb';
  const path = 'assets/animations/kaykit/' + file;
  return ['/' + path, new URL('./' + path, import.meta.url)];
}));
const poseAssets = new Map([
  ['/pose/vision_bundle.mjs', ['../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs', 'text/javascript']],
  ['/pose/pose_landmarker_lite.task', ['./models/pose_landmarker_lite.task', 'application/octet-stream']],
]);
for (const runtime of ['vision_wasm_internal', 'vision_wasm_module_internal']) {
  poseAssets.set('/pose/wasm/' + runtime + '.js', ['../node_modules/@mediapipe/tasks-vision/wasm/' + runtime + '.js', 'text/javascript']);
  poseAssets.set('/pose/wasm/' + runtime + '.wasm', ['../node_modules/@mediapipe/tasks-vision/wasm/' + runtime + '.wasm', 'application/wasm']);
}
const assets = new Map([
  ['/favicon.ico', ['art/die.ico', 'image/x-icon']],
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/stt-test', ['stt-test.html', 'text/html; charset=utf-8']],
  ['/stt/test.js', ['stt-test.js', 'text/javascript; charset=utf-8']],
  ['/pose-test', ['pose-test.html', 'text/html; charset=utf-8']],
  ['/pose/test.js', ['pose-test.js', 'text/javascript; charset=utf-8']],
  ['/board3d.js', ['board3d.js', 'text/javascript; charset=utf-8']],
  ['/erin.js', ['erin.js', 'text/javascript; charset=utf-8']],
  ['/erin-preview', ['erin-preview.html', 'text/html; charset=utf-8']],
  ['/erin-preview.js', ['erin-preview.js', 'text/javascript; charset=utf-8']],
  ['/kenney-preview', ['kenney-preview.html', 'text/html; charset=utf-8']],
  ['/kenney-preview.js', ['kenney-preview.js', 'text/javascript; charset=utf-8']],
  ['/kenney-preview.css', ['kenney-preview.css', 'text/css; charset=utf-8']],
  ['/series.js', ['series.js', 'text/javascript; charset=utf-8']],
  ['/characters.js', ['characters.js', 'text/javascript; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
]);
for (const module of ['bot-profiles', 'gambling', 'economy', 'shop3d', 'champion3d', 'arenas', 'court3d', 'kenney-throw', 'screen-transition', 'control-guide']) {
  assets.set('/' + module + '.js', [module + '.js', 'text/javascript; charset=utf-8']);
}
for (const name of readdirSync(new URL('./public/minigames/',import.meta.url))) {
  if (/^[a-z0-9-]+\.js$/.test(name)) assets.set('/minigames/'+name,['minigames/'+name,'text/javascript']);
}
for (const [route,file,type] of [
  ['/dice-input','dice-input.html','text/html; charset=utf-8'],
  ['/dice-input.js','dice-input.js','text/javascript'],
  ['/dice-view.js','dice-view.js','text/javascript'],
  ['/dice-gesture.js','dice-gesture.js','text/javascript'],
  ['/dice-input-session.js','dice-input-session.js','text/javascript'],
  ['/dice-input.css','dice-input.css','text/css'],
]) assets.set(route,[file,type]);
assets.set('/npc/crow.glb',['../assets/npc/crow/shopkeeper.glb','model/gltf-binary']);
assets.set('/practice',['practice.html','text/html; charset=utf-8']);
assets.set('/practice.js',['practice.js','text/javascript']);
assets.set('/champion', ['kenney-preview.html', 'text/html; charset=utf-8']);
for (const {model} of Object.values(champions)) {
  assets.set('/kenney/' + model + '.glb',
    ['../assets/characters/kenney/game/' + model + '.glb', 'model/gltf-binary']);
  assets.set('/art/' + model + '.webp', ['art/' + model + '.webp', 'image/webp']);
}
for (const file of readdirSync(new URL('./assets/kenney-platformer-kit/',import.meta.url))) {
  if (/^[a-z0-9-]+\.glb$/.test(file)) {
    assets.set('/kenney-kit/'+file, ['../assets/kenney-platformer-kit/'+file, 'model/gltf-binary']);
  }
}
assets.set('/kenney-kit/Textures/colormap.png',
  ['../assets/kenney-platformer-kit/Textures/colormap.png','image/png']);
for (const art of ['court','island','meadow']) {
  assets.set('/art/' + art + '.webp', ['art/' + art + '.webp', 'image/webp']);
}
/**
 * 이동이 끝난 뒤 도착 보상·다음 차례·미니게임 진입을 한 번만 처리한다. 상점 경유 중에는 호출하지 않는다.
 * @param {object} room 현재 방. 종료 시 순위·금화를 갱신하며 그 외에는 다음 차례를 연다.
 * @param {object} player 이동을 완료한 참가자.
 */
function finishMove(room,player){
  const course=courseFor(room);
  room.turns=(room.turns??0)+1;
  if (player.position === course.finish) room.ranking.push(player.name);
  const remaining = room.players.filter(member => member.position < course.finish);
  if (remaining.length === 1) {
    room.ranking.push(remaining[0].name);
    room.phase = 'finished';
    room.winner = room.ranking[0];
    room.ranking.forEach((name,index)=>{
      const member=room.players.find(p=>p.name===name);
      member.gold+=finishGold[index]??15;
      member.walletRevision++;
      member.settlementReady=false;
    });
    rankCrowns(room);
  } else {
    // 결승에 도달한 말을 건너뛰고 다음 차례를 계산한 뒤 단체 연습에 들어간다.
    do {
      room.turn = (room.turn + 1) % room.players.length;
    } while (room.players[room.turn].position === course.finish);
    if(course.gambling.includes(player.position)){
      room.phase='gamble';
      room.gamble={name:player.name,serial:room.roll.serial};
    }else if (room.groupPractice && course.minigames.includes(player.position)) {
      beginSelection(room,player.name,boardGames,randomInt,Date.now()+rollDuration(room.roll));
    }
  }
}
/** 서버 공통 굴림. 인간 API의 권한 검증 또는 봇 스케줄러의 현재 턴 확인 후 호출한다.
 * @param {object} room 방. @param {object} player 현재 참가자. 위치·아이템·상점·다음 턴을 갱신한다.
 */
function rollPlayer(room,player){
      const course=courseFor(room);
      const effect=resolveRoll(player.nextItem,randomInt);
      const usedItem=player.nextItem??null;
      delete player.nextItem;
      player.gold+=effect.gold;
      if(effect.gold)player.walletRevision++;
      const from = player.position;
      player.position = Math.min(course.finish, from + effect.total);
      room.roll = {name:player.name,...effect,item:usedItem,from,to:player.position,serial:(room.roll?.serial??0)+1};
      const stop=course.shops.find(position=>position>from&&position<=player.position);
      if(stop!==undefined){
        room.shop={name:player.name,position:stop,round:room.round,serial:room.roll.serial,to:player.position,entered:false,purchased:false};
        player.position=stop;room.roll.to=stop;room.phase='shop';
      }else finishMove(room,player);
}
/** 상점 경유를 끝내고 기존 주사위의 남은 이동만 이어간다. @param {object} room 방. @param {object} player 방문자. */
function continueShop(room,player){
  const shop=room.shop,from=player.position;
  player.position=shop.to;
  room.roll={...room.roll,from,to:shop.to,serial:room.roll.serial+1,continuation:true};
  delete room.shop;room.phase='game';finishMove(room,player);
}
/** 전원 준비 뒤 첫 연습은 보드로, 종목 연습은 카운트다운/대결 세션으로 전환한다.
 * @param {object} room 방. @param {number} now 서버 Unix ms. 경기 시작과 마감 시각을 갱신한다.
 */
function startPractice(room,now){
  if(room.minigame.kind==='intro'){room.phase='game';delete room.minigame;return;}
  room.phase='minigame';startMinigame(room.minigame,now);
  if(contestGames.includes(room.minigame.game))contests.set(room.minigame,createContest(room.minigame.game,room.minigame.members.map(p=>p.name),room.minigame.startedAt));
}
/**
 * 요청을 중단하고 HTTP 오류 응답에 쓸 메시지를 전달한다.
 * @param {string} message 사용자에게 돌려줄 오류 메시지.
 * @param {number} [status=400] HTTP 상태 코드.
 * @throws {Error} status 속성이 붙은 요청 오류.
 */
function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}
/**
 * 요청 스트림에서 JSON 텍스트를 읽는다.
 * @param {import("node:http").IncomingMessage} req 요청 스트림.
 * @returns {Promise<unknown>} 파싱한 JSON 값. 비어 있으면 빈 객체, 읽은 문자열이 4096자를 초과하면 413 오류.
 */
async function body(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) fail('요청이 너무 큽니다.', 413);
  }
  try { return JSON.parse(raw || '{}'); } catch { fail('요청 형식이 올바르지 않습니다.'); }
}
/**
 * JSON 성공 응답을 쓰고 HTTP 응답을 종료한다.
 * @param {import("node:http").ServerResponse} res 응답 객체.
 * @param {*} value JSON으로 변환할 값.
 * @param {string} [cookie] 함께 보낼 Set-Cookie 값.
 */
function json(res, value, cookie) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(cookie && {'Set-Cookie': cookie}) });
  res.end(JSON.stringify(value));
}
/**
 * 일반 화면과 두 창 디버그의 로그인 세션을 경로별로 나눈다.
 * @param {string} token 세션 토큰. 비어 있으면 만료 처리에 사용한다.
 * @param {number} age 쿠키 수명(초).
 * @param {string} lane 일반 화면은 빈 문자열, 디버그 패널은 a 또는 b.
 * @returns {string} Set-Cookie 헤더 값.
 */
function sessionCookie(token, age, lane) {
  return `rt${lane}=${token}; Path=${lane ? "/debug/" + lane + "/" : "/"}; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.ROLL_HTTPS === '1' ? '; Secure' : ''}`;
}
/**
 * 해당 사용자의 친구 관계와 현재 입장 가능한 초대를 조회한다.
 * @param {string} name 로그인한 계정 이름.
 * @returns {Promise<{name:string, links:object[], invites:object[]}>} 대시보드에 표시할 프로필.
 */
async function profile(name) {
  const links = await db.listFriends(name);
  return {
    name,
    links,
    invites: [...rooms.values()].filter(room => room.phase === 'lobby' && room.invited.includes(name) && !room.players.some(player => player.name === name)).map(({code, host}) => ({code, host})),
  };
}
/**
 * 요청을 경로와 메서드에 따라 분기한다.
 * 정적 자산과 로컬 진단을 먼저 처리하고, 계정·방 요청은 쿠키와 본문을 확인한다.
 * @param {import("node:http").IncomingMessage} req 클라이언트의 요청.
 * @param {import("node:http").ServerResponse} res 성공 JSON, 오류 JSON 또는 정적 자산을 보내는 응답.
 */
const server = createServer(async (req, res) => {
  try {
    let path = new URL(req.url, 'http://localhost').pathname;
    const debug = path === '/debug' || path.startsWith('/debug/');
    if (debug && (
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
      !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host || '')
    )) fail('로컬 디버그 화면이에요.', 404);
    if (req.method === 'GET' && path === '/healthz') {
      await db.ping().catch(() => fail('DB 연결을 확인할 수 없어요.', 503));
      return json(res, {status:'ok'});
    }
    if (req.method === 'GET' && (path === '/debug' || path === '/debug/')) {
      const source = await readFile(new URL('./public/debug.html', import.meta.url));
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store'});
      return res.end(source);
    }
    const panel = /^\/debug\/([ab])(\/.*)$/.exec(path);
    const lane = panel?.[1] ?? '';
    if (panel) path = panel[2];
    else if (debug) fail('디버그 패널을 찾을 수 없어요.', 404);
    if (req.method === 'POST' && path === '/stt/transcribe') {
      const host = req.headers.host || '';
      if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
          !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host) ||
          req.headers.origin !== 'http://' + host) fail('로컬 페이지에서만 마이크 테스트를 사용할 수 있어요.', 403);
      return json(res, await transcribe(req));
    }
    if (req.method === 'GET' && poseAssets.has(path)) {
      const [file, type] = poseAssets.get(path);
      const source = await readFile(new URL(file, import.meta.url)).catch(error => {
        if (error.code === 'ENOENT') fail('MediaPipe 파일을 설치해 주세요.', 404);
        throw error;
      });
      res.writeHead(200, {'Content-Type':type, 'X-Content-Type-Options':'nosniff'});
      return res.end(source);
    }
    if (req.method === 'GET' && kaykitFiles.has(path)) {
      const source = await readFile(kaykitFiles.get(path));
      res.writeHead(200, {'Content-Type':'model/gltf-binary','X-Content-Type-Options':'nosniff'});
      return res.end(source);
    }
    if (req.method === 'GET' && library.has(path)) {
      const source = await readFile(library.get(path));
      res.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8','X-Content-Type-Options':'nosniff'});
      return res.end(source);
    }
    if (req.method === 'GET' && assets.has(path)) {
      const [file, type] = assets.get(path);
      const source = await readFile(new URL('./public/' + file, import.meta.url));
      res.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
      return res.end(source);
    }
    const token = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(`rt${lane}=`))?.split('=')[1] || '';
    const name = token ? await db.getSession(token, Date.now()) : undefined;
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) fail('JSON 요청이 필요합니다.', 415);
    const input = req.method === 'POST' ? await body(req) : {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail('요청 형식이 올바르지 않습니다.');
    // 디버그 패널만 고정 계정 세션을 만든다. 일반 API에서는 같은 경로를 허용하지 않는다.
    if (req.method === 'POST' && path === '/api/debug-login' && lane) {
      if (req.headers.origin !== 'http://' + req.headers.host &&
          req.headers.origin !== 'https://' + req.headers.host) fail('디버그 화면에서 다시 시도해 주세요.', 403);
      const user = lane === 'a' ? '플레이어1' : '플레이어2';
      if (name === user) return json(res, await profile(user));
      if (!await db.getAccount(user)) {
        const salt = randomBytes(16).toString('hex');
        const key = await hash(randomBytes(32).toString('hex'), salt, 64);
        await db.createAccount(user, salt, key.toString('hex'));
      }
      const fresh = randomBytes(32).toString('hex');
      const now = Date.now();
      await db.createSession(token, fresh, user, now, now + week * 1000);
      return json(res, await profile(user), sessionCookie(fresh, week, lane));
    }
    if (req.method === 'POST' && path === '/api/auth') {
      const user = String(input.name ?? '').trim();
      const password = typeof input.password === 'string' ? input.password : '';
      if (!/^[\p{L}\p{N}_]{2,16}$/u.test(user) || password.length < 8 || password.length > 128) fail('닉네임은 한글·영문·숫자·밑줄 2~16자, 비밀번호는 8~128자로 입력해 주세요.');
      if (input.mode === 'signup') {
        const salt = randomBytes(16).toString('hex');
        const key = await hash(password, salt, 64);
        if (!await db.createAccount(user, salt, key.toString('hex'))) fail('이미 사용 중인 닉네임이에요.', 409);
      } else {
        const account = await db.getAccount(user);
        const key = await hash(password, account?.salt || 'missing-account', 64);
        if (!account || !timingSafeEqual(key, Buffer.from(account.password, 'hex'))) fail('닉네임이나 비밀번호를 확인해 주세요.', 401);
      }
      const fresh = randomBytes(32).toString('hex');
      const now = Date.now();
      await db.createSession(token, fresh, user, now, now + week * 1000);
      return json(res, await profile(user), sessionCookie(fresh, week, lane));
    }
    if (!name) fail('로그인이 필요해요.', 401);
    if (req.method === 'GET' && path === '/api/profile') return json(res, await profile(name));
    if (req.method === 'POST' && path === '/api/logout') {
      await db.deleteSession(token);
      return json(res, {}, sessionCookie('', 0, lane));
    }
    if (req.method === 'POST' && path === '/api/friends') {
      const target = String(input.target ?? '').trim();
      if (target === name || !await db.requestFriend(name, target)) fail('친구 닉네임을 확인해 주세요.');
      return json(res, await profile(name));
    }
    if (req.method === 'POST' && path === '/api/rooms') {
      let code;
      do { code = randomBytes(3).toString('hex').toUpperCase(); } while (rooms.has(code));
      const room = {code, host:name, map:'island', limit:maxPlayers, party:false, groupPractice:true, gameHistory:[], phase:'lobby', players:[{name, avatar:null, ready:false, position:0}], invited:[], turn:0, roll:null, ranking:[], round:1, roundCount:1, standings:[]};
      rooms.set(code, room);
      return json(res, publicRoom(room,name));
    }
    const match = /^\/api\/rooms\/([a-f0-9]{6})(?:\/([a-z]+))?$/i.exec(path);
    if (!match) fail('요청한 페이지를 찾을 수 없어요.', 404);
    const room = rooms.get(match[1].toUpperCase());
    if (!room) fail('해당 코드를 가진 방이 없어요.', 404);
    const action = match[2];
    const player = room.players.find(player => player.name === name);
    if (req.method === 'POST' && action === 'join') {
      if (!player) {
        if (room.phase !== 'lobby' || room.players.length >= room.limit) fail('이미 시작했거나 인원이 가득 찬 방이에요.');
        room.players.push({name, avatar:null, ready:false, position:0});
      }
      return json(res, publicRoom(room,name));
    }
    if (!player) fail('먼저 방에 입장해 주세요.', 403);
    if (req.method === 'GET' && !action) return json(res, publicRoom(room,name));
    if (req.method !== 'POST') fail('허용되지 않는 요청이에요.', 405);
    advanceSelection(room,Date.now());
    advanceMinigame(room,contests.get(room.minigame),Date.now());
    if (action === 'leave') {
      if (room.phase === 'lobby') {
        room.players = room.players.filter(member => member !== player);
        room.players.forEach(member => { member.ready = !!member.bot; });
        if (!room.players.some(p=>!p.bot)) rooms.delete(room.code);
        else if (room.host === name) room.host = room.players.find(p=>!p.bot).name;
      }
      return json(res, {});
    }
    // 상점 거래는 방문자·판·이동 일련번호를 확인한다. 구매부터 통과까지 다음 턴을 열지 않는다.
    if(['gamblebet','gamblecontinue'].includes(action)){
      handleGamble(room,name,action,input,randomInt,Date.now());
    }else if(['shopenter','shopbuy','shopcontinue'].includes(action)){
      const shop=room.shop;
      if(room.phase!=='shop'||!shop||shop.name!==name||input.round!==room.round||input.serial!==shop.serial)fail('현재 상점 차례가 아니에요.',409);
      if(action==='shopenter'){
        shop.entered=true;
      }else if(action==='shopbuy'){
        const item=items.find(item=>item.id===input.item);
        if(!shop.entered||shop.purchased||!item||player.gold<item.price||player.inventory.length>=3)fail('구매 조건을 확인해 주세요.',409);
        player.gold-=item.price;player.inventory.push(item.id);player.walletRevision++;shop.purchased=true;
      }else{
        continueShop(room,player);
      }
    }else if(action==='useitem'){
      if(room.phase!=='game'||room.players[room.turn]!==player||input.round!==room.round||
         input.serial!==(room.roll?.serial??0)||player.nextItem||!player.inventory.includes(input.item)||!items.some(item=>item.id===input.item))fail('지금 사용할 수 없어요.',409);
      player.inventory.splice(player.inventory.indexOf(input.item),1);player.nextItem=input.item;player.walletRevision++;
    }else if(action==='exchange'||action==='settle'){
      // 지갑 버전으로 연속 클릭·재전송을 거절한다. 준비 완료 뒤에는 교환을 잠근다.
      if(room.phase!=='finished'||input.round!==room.round||player.settlementReady||
         input.revision!==player.walletRevision)fail('정산 화면을 다시 확인해 주세요.',409);
      if(action==='exchange'){
        if(!Number.isInteger(input.count)||input.count<1||input.count>Math.floor(player.gold/crownPrice))fail('교환할 금화가 부족해요.');
        player.gold-=input.count*crownPrice;player.crowns+=input.count;
      }else player.settlementReady=true;
      player.walletRevision++;rankCrowns(room);
      if(room.round===room.roundCount && room.players.every(p=>p.settlementReady)){
        room.seriesWinners=room.standings.filter(p=>p.place===1).map(p=>p.name);
      }
    }else if (action === 'miniaction') {
      const contest=contests.get(room.minigame);
      if(room.phase!=='minigame' || !contest || Date.now()<room.minigame.startedAt || input.round!==room.round ||
         input.serial!==room.minigame.serial) fail('이미 바뀐 미니게임 단계예요.',409);
      if(!chooseContest(contest,name,input,Date.now())) fail('이미 선택했거나 선택 시간이 끝났어요.',409);
    } else if(action==='miniack'){
      const mini=room.minigame;
      if(room.phase!=='minigame-results'||input.round!==room.round||input.serial!==mini?.serial)fail('이미 바뀐 결과 화면이에요.',409);
      mini.members.find(p=>p.name===name).ack=true;
      if(mini.members.every(p=>p.ack))room.phase='game';
    } else if (action === 'miniready' || action === 'miniresult') {
      const mini = room.minigame;
      const practice = action === 'miniready';
      if (!mini || room.phase !== (practice ? 'practice' : 'minigame') || input.round !== room.round || input.serial !== mini.serial) fail('이미 바뀐 미니게임 단계예요.',409);
      const member = mini.members.find(entry => entry.name === name);
      if (practice) {
        if (typeof input.ready !== 'boolean') fail('준비 상태를 확인해 주세요.');
        member.ready = input.ready;
        if (mini.members.every(entry => entry.ready)) {
          startPractice(room,Date.now());
        }
      } else {
        // 최초 결과만 보존한다. 서버 대결 점수는 클라이언트 제출로 바꿀 수 없다.
        if(!member.result){
          if(input.result==='skip')Object.assign(member,{result:'skip',score:0,elapsedMs:0});
          else {
            if(!validReport(mini,input,Date.now()))fail('기록이나 경기 종료 시간을 확인해 주세요.',409);
            Object.assign(member,{result:input.outcome,score:input.score,elapsedMs:input.elapsedMs});
          }
        }
        advanceMinigame(room,contests.get(mini),Date.now());
      }
    } else if (action === 'next') {
      if (room.host !== name) fail('방장만 다음 판을 시작할 수 있어요.', 403);
      if (room.phase !== 'finished' || room.round >= room.roundCount || input.round !== room.round) fail('다음 판을 시작할 수 없어요.', 409);
      if(!room.players.every(p=>p.settlementReady))fail('모두 왕관 교환을 마쳐야 해요.',409);
      delete room.minigame;
      delete room.draw;
      room.turns=0;
      room.round++;
      room.phase = 'game';
      room.ranking = [];
      room.roll = null;
      room.winner = null;
      room.turn = (room.round - 1) % room.players.length;
      room.players.forEach(member => { member.position = 0; });
    } else if (action === 'roll') {
      // 차례와 직전 일련번호가 모두 맞아야 새 주사위를 계산한다. 중복 요청은 이전 일련번호를 보내므로 거절된다.
      if (room.phase !== 'game' || room.players[room.turn] !== player || (input.round ?? 1) !== room.round || input.serial !== (room.roll?.serial ?? 0)) fail('현재 주사위를 굴릴 수 없어요.', 409);
      rollPlayer(room,player);
    } else {
      if (room.phase !== 'lobby') fail('이미 게임이 시작됐어요.', 409);
      if(action==='addbot'||action==='removebot'){
        if(room.host!==name)fail('방장만 봇을 설정할 수 있어요.',403);
        if(action==='addbot'){
          if(!Object.hasOwn(botProfiles,input.difficulty)||room.players.length>=room.limit)fail('난이도 또는 빈자리를 확인해 주세요.');
          const avatar=avatars.find(id=>!room.players.some(p=>p.avatar===id));
          if(!avatar)fail('사용 가능한 캐릭터가 없어요.');
          let index=1;while(room.players.some(p=>p.name===`봇 · ${index}`))index++;
          room.players.push({name:`봇 · ${index}`,bot:true,difficulty:input.difficulty,avatar,ready:true,position:0});
        }else{
          const target=room.players.find(p=>p.name===input.target&&p.bot);
          if(!target)fail('삭제할 봇을 확인해 주세요.');
          room.players=room.players.filter(p=>p!==target);
        }
        room.players.forEach(p=>{p.ready=!!p.bot;});
      }else if (action === 'options') {
        if (room.host !== name) fail('방장만 옵션을 바꿀 수 있어요.', 403);
        if (!maps.includes(input.map) || (!Number.isInteger(input.limit) || input.limit < 2 || input.limit > maxPlayers) || input.limit < room.players.length) fail('맵 또는 정원을 확인해 주세요.');
        if (input.groupPractice !== undefined && typeof input.groupPractice !== 'boolean') fail('단체 미니게임 옵션을 확인해 주세요.');
        const roundCount = input.roundCount ?? room.roundCount;
        if (!roundOptions.includes(roundCount)) fail('판수는 1~5판에서 골라 주세요.');
        Object.assign(room, {map:input.map, limit:input.limit, party:input.party === true, groupPractice:input.groupPractice ?? room.groupPractice, roundCount});
        room.players.forEach(member => { member.ready = !!member.bot; });
      } else if (action === 'avatar') {
        const available = avatars.filter(avatar => !room.players.some(member => member !== player && member.avatar === avatar));
        const alternatives = available.filter(avatar => avatar !== player.avatar);
        const pool = alternatives.length ? alternatives : available;
        const selected = input.avatar === 'random' && pool.length ? pool[randomInt(pool.length)] : input.avatar;
        if (!available.includes(selected)) fail('다른 캐릭터를 골라 주세요.', 409);
        player.avatar = selected;
        player.ready = input.ready === true;
      } else if (action === 'ready') {
        if (!player.avatar) fail('캐릭터를 먼저 골라 주세요.');
        player.ready = input.ready === true;
      } else if (action === 'invite') {
        const links = await db.listFriends(name);
        if (rooms.get(room.code) !== room || room.phase !== 'lobby' || !room.players.includes(player)) fail('대기실에 다시 들어와 주세요.', 409);
        const friend = links.some(link => link.accepted && [link.sender,link.receiver].includes(input.target));
        if (!friend || input.target === name) fail('등록된 친구만 초대할 수 있어요.');
        if (!room.invited.includes(input.target)) room.invited.push(input.target);
      } else fail('알 수 없는 작업이에요.', 404);
      // 대표 선택이나 준비 변경 후 전원 준비 여부를 서버에서 다시 확인한다.
      if (room.players.length >= 2 && room.players.every(member => member.ready)) {
        room.phase = 'practice';
        room.minigame = {game:'dice-throw',kind:'intro',serial:0,
          members:room.players.map(({name}) => ({name,ready:false,result:null}))};
      }
    }
    json(res, publicRoom(room,name));
  } catch (error) {
    const status = error.status || 500;
    if (status === 500) console.error(error);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({error: error.status ? error.message : '서버에서 처리하지 못했어요.'}));
  }
});
// 브라우저 폴링 유무와 관계없이 서버가 봇을 진행한다. 실제 좌표/사람 입력은 생성하지 않는다.
const botTimer=setInterval(()=>{
  const now=Date.now();
  for(const room of rooms.values()){
    if(!room.players.some(p=>p.bot))continue;
    advanceSelection(room,now);
    tickBots(room,now,()=>randomInt(0,1000000)/1000000,{
      roll:rollPlayer,continueShop,start:startPractice,contest:current=>contests.get(current.minigame),
    });
    advanceMinigame(room,contests.get(room.minigame),now);
  }
},100);
botTimer.unref();
server.listen(Number(process.env.PORT || 4173), process.env.HOST || '127.0.0.1', () => console.log('Roll Together · ' + JSON.stringify(server.address())));

// 컨테이너나 로컬 서버를 종료할 때 새 요청을 받지 않고 진행 중인 응답 뒤 DB 연결을 닫는다.
process.once('SIGTERM', () => {
  clearInterval(botTimer);
  server.close(() => {
    Promise.resolve().then(() => db.close()).catch(error => {
      console.error('DB close failed:', error.code || error.name);
      process.exitCode = 1;
    });
  });
});
