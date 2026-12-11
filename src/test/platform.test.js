/**
 * 독립 포트에서 서버를 실행해 HTTP로 계정, 8인 방, 무작위 미니게임, 상점, 수동 왕관 교환과 다음 판의 지갑 유지를 확인한다.
 * 기본은 임시 SQLite를 쓰고, TEST_DATABASE_URL이 있으면 같은 흐름을 PostgreSQL에서 실행한다.
 */
import {courseFor} from '../public/arenas.js';
import assert from 'node:assert/strict';
import {finishGold,items,crownPrice} from '../public/economy.js';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';

/**
 * 테스트용 서버가 출력한 주소를 읽고 종료 함수와 함께 반환한다.
 * @param {string} directory 테스트 서버의 임시 SQLite 디렉터리.
 * @param {boolean} [preload=false] true일 때만 자식 서버의 난수를 테스트용으로 고정한다.
 * @returns {Promise<{port:number,stop:function():Promise<void>}>} 포트와 서버 종료 함수.
 */
async function startServer(directory,preload=false,sequence=false) {
  const server = spawn(process.execPath, [...(preload?['--import','./src/test/fixtures/roll-three.mjs']:[]),'src/server.js'], {
    env: {
      ...process.env, TEST_DRAW_SEQUENCE:sequence?'1':'', PORT:'0', HOST:'127.0.0.1', ROLL_HTTPS:'0', ROLL_DATA_DIR:directory,
      DATABASE_URL:process.env.TEST_DATABASE_URL ?? '',
    },
    stdio:['ignore','pipe','inherit'],
  });
  const exited = once(server, 'exit');
  const output = createInterface({input:server.stdout});
  const listening = once(output, 'line').then(([line]) => JSON.parse(line.slice(line.indexOf('{'))));
  const {port} = await Promise.race([
    listening, exited.then(([code]) => { throw new Error('Test server stopped before listening: ' + code); }),
  ]);
  return {
    port,
    /** @returns {Promise<void>} 서버가 종료하면 반환한다. */
    async stop() {
      server.kill();
      await exited;
    },
  };
}

test('friends, eight-player room, ready gate and a complete two-round series', { timeout: 20000 }, async context => {
  const data = await mkdtemp(join(tmpdir(), 'roll-test-'));
  let server;
  context.after(async () => {
    await server?.stop();
    await rm(data, {recursive:true, force:true});
  });
  server = await startServer(data);
  const suffix = Date.now().toString(36);
  const players = Array.from({length:9}, (_, index) => ({name:'p'+suffix+index, cookie:''}));
  const health = await fetch(`http://127.0.0.1:${server.port}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {status:'ok'});

  /**
   * 해당 사용자의 쿠키를 유지하면서 테스트 API에 요청한다.
   * @param {{name:string,cookie:string}} user 요청을 보내는 테스트 계정.
   * @param {string} path /api/ 아래의 경로.
   * @param {object} [data] POST 본문. 없으면 GET을 사용한다.
   * @param {number} [status=200] 기대하는 응답 코드.
   * @returns {Promise<object>} 응답 JSON.
   */
  async function request(user, path, data, status = 200) {
    const response = await fetch(`http://127.0.0.1:${server.port}/api/${path}`, {
      method:data === undefined ? 'GET' : 'POST',
      headers:{cookie:user.cookie, 'Content-Type':'application/json'},
      body:JSON.stringify(data),
    });
    assert.equal(response.status, status, path);
    const cookie = response.headers.get('set-cookie');
    if (cookie) user.cookie = cookie.split(';')[0];
    return response.json();
  }

  for (const user of players) await request(user, 'auth', {name:user.name, password:'test-password', mode:'signup'});
  const [host, guest] = players;
  const members = players.slice(0,8);
  const extra = players[8];
  await Promise.all([
    request(host, 'friends', {target:guest.name}),
    request(guest, 'friends', {target:host.name}),
  ]);
  const links = (await request(host, 'profile')).links;
  assert.equal(links.length, 1);
  assert.equal(links[0].accepted, 1);
  const created = await request(host, 'rooms', {});
  assert.equal(created.roundCount,1,'기본 1판은 약 20분 목표');
  const {code}=created;
  const roomPath = 'rooms/' + code;
  await request(host, roomPath+'/options', {map:'meadow', limit:9}, 400);
  assert.equal((await request(host, roomPath)).groupPractice,true);
  await request(host, roomPath+'/options', {map:'meadow', limit:8, party:true, roundCount:2, groupPractice:false});
  await request(host, roomPath+'/invite', {target:guest.name});
  assert.equal((await request(guest, 'profile')).invites[0].code, code);
  for (const user of members.slice(1)) await request(user, roomPath+'/join', {});
  await request(extra, roomPath+'/join', {}, 400);
  await request(guest, roomPath+'/options', {map:'island', limit:4}, 403);
  await request(host, roomPath+'/ready', {ready:true}, 400);
  await request(host, roomPath+'/avatar', {avatar:'lime'});
  await request(guest, roomPath+'/avatar', {avatar:'lime', ready:true}, 409);
  assert.equal((await request(guest, roomPath)).players[1].ready, false);
  for (const user of members.slice(1)) await request(user, roomPath+'/avatar', {avatar:'random'});
  const roster = await request(host, roomPath);
  assert.equal(new Set(roster.players.map(player => player.avatar)).size, 8);
  assert.equal((await request(host, roomPath+'/avatar', {avatar:'random'})).players[0].avatar, 'lime');
  for (const user of members.slice(0,-1)) assert.equal((await request(user, roomPath+'/ready', {ready:true})).phase, 'lobby');
  await request(host, roomPath+'/ready', {ready:false});
  assert.equal((await request(members.at(-1), roomPath+'/ready', {ready:true})).phase, 'lobby');
  let room = await request(host, roomPath+'/avatar', {avatar:'lime', ready:true});
  assert.equal(room.phase, 'practice');
  assert.equal(room.minigame.kind, 'intro');
  const intro = {round:1,serial:0};
  await request(host,roomPath+'/roll',intro,409);
  await request(host,roomPath+'/miniresult',{...intro,result:'complete'},409);
  await request(host,roomPath+'/miniready',{...intro,serial:1,ready:true},409);
  for (const user of members.slice(0,-1)) assert.equal((await request(user,roomPath+'/miniready',{...intro,ready:true})).phase,'practice');
  await request(host,roomPath+'/miniready',{...intro,ready:false});
  assert.equal((await request(members.at(-1),roomPath+'/miniready',{...intro,ready:true})).phase,'practice');
  room = await request(host,roomPath+'/miniready',{...intro,ready:true});
  assert.equal(room.phase,'game');
  assert.equal(room.roll,null);
  assert.ok(room.players.every(player => player.position === 0));
  await request(host,roomPath+'/miniready',{...intro,ready:true},409);
  await request(guest, roomPath+'/roll', {serial:0}, 409);
  const totals = new Map(members.map(member => [member.name,30]));
  const crowns = new Map(members.map(member => [member.name,0]));
  assert.ok(room.players.every(p=>p.gold===30 && p.crowns===0));
  await request(host,roomPath+'/exchange',{round:1,revision:0,count:1},409);
  const usedItems=new Set();
  for (const round of [1,2]) {
    const finishOrder = [];
    while (room.phase === 'game'||room.phase==='gamble') {
      if(room.phase==='gamble'){
        room=await request(players.find(p=>p.name===room.gamble.name),roomPath+'/gamblecontinue',{round,serial:room.gamble.serial});
        continue;
      }
      const player = players[room.turn];
      assert.ok(room.players[room.turn].position < courseFor(room).finish, 'finished players no longer take turns');
      const serial = room.roll?.serial ?? 0;
      const before=room.players[room.turn];
      const item=before.inventory[0];
      if(item){
        usedItems.add(item);
        const token={round,serial,item};
        const other=members.find(p=>p.name!==player.name);
        await request(other,roomPath+'/useitem',token,409);
        room=await request(player,roomPath+'/useitem',token);
        assert.equal(room.players.find(p=>p.name===player.name).nextItem,item);
        await request(player,roomPath+'/useitem',token,409);
      }
      room = await request(player, roomPath+'/roll', {serial, round});
      totals.set(player.name,totals.get(player.name)+(room.roll.gold??0));
      if(item==='high')assert.ok(room.roll.value>=4&&room.roll.value<=6);
      if(item==='low')assert.ok(room.roll.value>=1&&room.roll.value<=3);
      if(item==='purse')assert.ok(room.roll.gold>=20&&room.roll.gold<=35);
      if(item==='steady')assert.equal(room.roll.total,3);
      if(item==='boost')assert.equal(room.roll.total,room.roll.value+2);
      if(item==='double')assert.ok(room.roll.bonus>=1 && room.roll.bonus<=6);
      if(room.phase==='shop'){
        assert.equal(room.players.find(p=>p.name===player.name).position,room.shop.position);
        const target=room.shop.to;
        const stop=room.shop.position;
        const token={round,serial:room.shop.serial};
        const other=members.find(p=>p.name!==player.name);
        await request(other,roomPath+'/shopcontinue',token,409);
        await request(player,roomPath+'/shopbuy',{...token,item:'steady'},409);
        await request(player,roomPath+'/roll',{round,serial:token.serial},409);
        {
          room=await request(player,roomPath+'/shopenter',token);
          await request(player,roomPath+'/shopbuy',{...token,item:'unknown'},409);
          const purchase=items[members.indexOf(player)%items.length];
          const old=room.players.find(p=>p.name===player.name);
          if(old.gold>=purchase.price&&old.inventory.length<3){
            // 동일 구매를 다시 보내도 한 번만 차감하는지 확인한다.
            room=await request(player,roomPath+'/shopbuy',{...token,item:purchase.id});
            totals.set(player.name,totals.get(player.name)-purchase.price);
            await request(player,roomPath+'/shopbuy',{...token,item:purchase.id},409);
          }
        }
        room=await request(player,roomPath+'/shopcontinue',token);
        assert.equal(room.players.find(p=>p.name===player.name).position,target);
        assert.equal(room.roll.continuation,true);
        assert.equal(room.roll.from,stop);
        await request(player,roomPath+'/shopcontinue',token,409);
      }
      if (room.roll.to === courseFor(room).finish) finishOrder.push(player.name);
      assert.ok(room.roll.value >= 1 && room.roll.value <= 6);
      await request(player, roomPath+'/roll', {serial, round}, 409);
      assert.deepEqual(await request(guest, roomPath), room);
    }
    const remaining = room.players.filter(player => player.position < courseFor(room).finish);
    assert.equal(remaining.length, 1);
    assert.equal(finishOrder.length, 7);
    assert.deepEqual(room.ranking, [...finishOrder, remaining[0].name]);
    assert.equal(room.winner, finishOrder[0]);
    room.ranking.forEach((name,index)=>totals.set(name,totals.get(name)+finishGold[index]));
    for(const entry of room.players){
      assert.equal(entry.gold,totals.get(entry.name));
      assert.equal(entry.crowns,crowns.get(entry.name),'왕관 자동 전환 없음');
    }
    await request(host,roomPath+'/next',{round},409);
    for(const user of members){
      const self=room.players.find(p=>p.name===user.name);
      const count=Math.floor(self.gold/crownPrice);
      let token={round,revision:self.walletRevision};
      await request(user,roomPath+'/exchange',{...token,count:count+1},400);
      await request(user,roomPath+'/exchange',{...token,count:0.5},400);
      // 방장은 첫 판 금화를 남기고 둘째 판에 직접 교환한다.
      if(count && (round===2 || user!==host)){
        // 같은 지갑 버전으로 동시에 교환해도 한 요청만 차감/지급해야 한다.
        const responses=await Promise.all([0,1].map(()=>fetch(`http://127.0.0.1:${server.port}/api/${roomPath}/exchange`,{
          method:'POST',headers:{cookie:user.cookie,'Content-Type':'application/json'},body:JSON.stringify({...token,count}),
        })));
        assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
        room=await responses.find(r=>r.status===200).json();
        await responses.find(r=>r.status===409).json();
        totals.set(user.name,totals.get(user.name)-count*crownPrice);
        crowns.set(user.name,crowns.get(user.name)+count);
        await request(user,roomPath+'/exchange',{...token,count},409);
        token={round,revision:room.players.find(p=>p.name===user.name).walletRevision};
      }
      room=await request(user,roomPath+'/settle',token);
      await request(user,roomPath+'/settle',token,409);
      await request(user,roomPath+'/exchange',{...token,revision:token.revision+1,count:1},409);
    }
    for(const entry of room.standings){
      assert.equal(entry.gold,totals.get(entry.name));assert.equal(entry.crowns,crowns.get(entry.name));
      assert.equal(entry.place,1+room.standings.filter(p=>p.crowns>entry.crowns).length);
    }
    if(round===2)assert.deepEqual(room.seriesWinners,room.standings.filter(p=>p.place===1).map(p=>p.name));
    if (round === 1) {
      await request(guest, roomPath+'/next', {round}, 403);
      room = await request(host, roomPath+'/next', {round});
      assert.equal(room.round,2);
      assert.equal(room.roll,null);
      assert.ok(room.players.every(player => player.position === 0));
      await request(host, roomPath+'/next', {round}, 409);
      await request(players[room.turn], roomPath+'/roll', {round, serial:0}, 409);
    }
  }
  await request(host, roomPath+'/next', {round:2}, 409);
  await server.stop();
  server = await startServer(data);
  assert.deepEqual((await request(host, 'profile')).links, links);
  await request(host, roomPath, undefined, 404);
  await request(host, 'auth', {name:host.name, password:'test-password', mode:'login'});
  assert.equal((await request(host, 'profile')).name, host.name);
  await request(host, 'logout', {});
  await request(host, 'profile', undefined, 401);
  assert.deepEqual([...usedItems].sort(),items.map(i=>i.id).sort());
});

test('local debug panels log in separately without enabling normal-route automatic login', { timeout:15000 }, async context => {
  const data = await mkdtemp(join(tmpdir(), 'roll-debug-test-'));
  const server = await startServer(data);
  context.after(async () => {
    await server.stop();
    await rm(data, {recursive:true, force:true});
  });
  const origin = `http://127.0.0.1:${server.port}`;
  const cookies = [];

  for (const [index, lane] of ['a','b'].entries()) {
    const response = await fetch(origin + '/debug/' + lane + '/api/debug-login', {
      method:'POST', headers:{'Content-Type':'application/json', Origin:origin}, body:'{}',
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).name, '플레이어' + (index + 1));
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie.includes('Path=/debug/' + lane + '/'));
    cookies.push(cookie.split(';')[0]);
    const repeat = await fetch(origin + '/debug/' + lane + '/api/debug-login', {
      method:'POST', headers:{'Content-Type':'application/json', Origin:origin, Cookie:cookies[index]}, body:'{}',
    });
    assert.equal(repeat.status, 200);
    assert.equal(repeat.headers.get('set-cookie'), null, 'refresh reuses the debug session');
  }
  const otherPanel = await fetch(origin + '/debug/b/api/profile', {headers:{Cookie:cookies[0]}});
  assert.equal(otherPanel.status, 401);
  const regular = await fetch(origin + '/api/debug-login', {
    method:'POST', headers:{'Content-Type':'application/json', Origin:origin}, body:'{}',
  });
  assert.equal(regular.status, 401);
  const crossSite = await fetch(origin + '/debug/a/api/debug-login', {
    method:'POST', headers:{'Content-Type':'application/json', Origin:'https://example.com'}, body:'{}',
  });
  assert.equal(crossSite.status, 403);
  // HTTP 클라이언트로 Host를 명시해 외부 호스트로 접근하는 요청도 차단되는지 확인한다.
  const remoteStatus = await new Promise((resolve, reject) => {
    const request = httpRequest(origin + '/debug/a/api/debug-login', {
      method:'POST',
      headers:{'Content-Type':'application/json', Host:'example.com', Origin:'http://example.com'},
    }, response => { response.resume(); resolve(response.statusCode); });
    request.on('error', reject);
    request.end('{}');
  });
  assert.equal(remoteStatus, 404);
});

test('minigame landing selects once, blocks turns and brings every player to practice', {timeout:35000}, async context=>{
  const data=await mkdtemp(join(tmpdir(),'roll-selection-'));
  const server=await startServer(data,true);
  context.after(async()=>{await server.stop();await rm(data,{recursive:true,force:true});});
  const users=[{name:'drawa',cookie:''},{name:'drawb',cookie:''}];
  /** 참가자 쿠키로 API를 호출하고 기대 상태를 검증한다. 입력 생략 시 GET, 반환은 방/계정 JSON. */
  async function api(user,path,body,status=200){
    const response=await fetch(`http://127.0.0.1:${server.port}/api/${path}`,{method:body?'POST':'GET',headers:{cookie:user.cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    assert.equal(response.status,status,path);
    if(response.headers.get('set-cookie'))user.cookie=response.headers.get('set-cookie').split(';')[0];
    return response.json();
  }
  for(const user of users)await api(user,'auth',{name:user.name,password:'test-password',mode:'signup'});
  let room=await api(users[0],'rooms',{});
  const path='rooms/'+room.code;
  await api(users[0],path+'/options',{map:'island',limit:2,roundCount:2});
  await api(users[1],path+'/join',{});
  for(const [i,u] of users.entries())room=await api(u,path+'/avatar',{avatar:i?'blue':'lime',ready:true});
  for(const u of users)room=await api(u,path+'/miniready',{round:1,serial:0,ready:true});
  // 두 참가자가 차례로 4번 칸에 도착한다. 첫 바퀴 조건이 아니라 도착마다 추첨해야 한다.
  for(let visit=0;visit<2;visit++){
    const actor=users[visit];
    const serial=room.roll?.serial??0;
    room=await api(actor,path+'/roll',{round:1,serial});
    assert.equal(room.players[visit].position,3);
    assert.equal(room.phase,'roulette');
    assert.equal(room.draw.trigger,actor.name);
    assert.equal(room.gameHistory.length,visit+1);
    assert.equal(room.draw.options.length,10);
    assert.equal(room.minigame.members.length,2);
    const selection=room.draw.game, token={round:1,serial:room.roll.serial};
    assert.equal(selection,'flag-call'); // 고정 난수는 첫 후보 구간을 선택한다.
    if(visit)assert.ok(room.draw.options[0].probability<room.draw.options[1].probability);
    await api(actor,path+'/roll',{round:1,serial},409);
    await api(users[1-visit],path+'/roll',token,409);
    await api(actor,path+'/miniready',{...token,ready:true},409);
    const other=await api(users[1-visit],path);
    assert.equal(other.draw.game,selection);
    assert.equal(other.draw.stopAt,room.draw.stopAt);
    assert.deepEqual(other.gameHistory,room.gameHistory);
    // 실제 서버 마감 시각까지 기다린다. 다음 POST만으로도 단계가 전환되어야 한다.
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,room.draw.readyAt-Date.now()+25)));
    room=await api(users[0],path+'/miniready',{...token,ready:true});
    assert.equal(room.phase,'practice');
    room=await api(users[1],path+'/miniready',{...token,ready:true});
    assert.equal(room.phase,'minigame');
    await api(users[0],path+'/miniready',{...token,ready:true},409);
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,room.minigame.startedAt-Date.now()+20)));
    room=await api(users[0],path+'/miniresult',{...token,outcome:'complete',score:5,elapsedMs:1});
    assert.equal(room.phase,'minigame');
    room=await api(users[1],path+'/miniresult',{...token,result:'skip'});
    assert.equal(room.phase,'minigame-results');
    for(const u of users)room=await api(u,path+'/miniack',token);
    assert.equal(room.phase,'game');
    assert.equal(room.turn,1-visit);
    assert.equal(room.players[0].gold,30+30*(visit+1));
    assert.equal(room.players[1].gold,30);
    await api(users[0],path+'/miniresult',{...token,result:'complete'},409);
    assert.equal(room.gameHistory.length,visit+1);
  }
  // 출발 4번 → 상점 5번에서 정지 → 원래 도착 7번으로 재개한 후에도 발동한다.
  room=await api(users[0],path+'/roll',{round:1,serial:room.roll.serial});
  assert.equal(room.phase,'shop');
  const token={round:1,serial:room.shop.serial};
  room=await api(users[0],path+'/shopcontinue',token);
  assert.equal(room.phase,'roulette');
  assert.equal(room.players[0].position,6);
  assert.equal(room.gameHistory.length,3);
  await api(users[0],path+'/shopcontinue',token,409);
});

test('10종 모두 두 계정이 연습·준비·본게임·순위 보상·확인·보드 복귀를 진행한다', {timeout:30000},async context=>{
  const data=await mkdtemp(join(tmpdir(),'roll-ten-'));
  const server=await startServer(data,true,true);
  context.after(async()=>{await server.stop();await rm(data,{recursive:true,force:true});});
  const users=[{name:'auditA'},{name:'auditB'}];
  /** @param {object} user 쿠키 계정. @param {string} path API 상대 경로. @param {object} body POST 입력. @param {number} status 예상 HTTP 코드. @returns {Promise<object>} JSON 응답. */
  async function api(user,path,body,status=200){
    const response=await fetch(`http://127.0.0.1:${server.port}/api/${path}`,{method:body===undefined?'GET':'POST',headers:{cookie:user.cookie??'','Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal(response.status,status,path+': '+(response.status===status?'':await response.text()));
    if(response.headers.get('set-cookie'))user.cookie=response.headers.get('set-cookie').split(';')[0];
    return response.json();
  }
  for(const u of users)await api(u,'auth',{name:u.name,password:'audit-password',mode:'signup'});
  const rounds=[];
  for(let index=0;index<10;index++){
    let room=await api(users[0],'rooms',{});const path='rooms/'+room.code;
    await api(users[1],path+'/join',{});
    await api(users[0],path+'/avatar',{avatar:'lime',ready:true});
    await api(users[1],path+'/avatar',{avatar:'berry',ready:true});
    for(const u of users)await api(u,path+'/miniready',{round:1,serial:0,ready:true});
    room=await api(users[0],path+'/roll',{round:1,serial:0});
    rounds.push({path,room,token:{round:1,serial:room.minigame.serial}});
  }
  assert.equal(new Set(rounds.map(r=>r.room.minigame.game)).size,10);
  await new Promise(resolve=>setTimeout(resolve,Math.max(...rounds.map(r=>r.room.draw.readyAt))-Date.now()+25));
  for(const entry of rounds){
    const {path,token}=entry;
    let room=await api(users[0],path+'/miniready',{...token,ready:true});assert.equal(room.phase,'practice');
    room=await api(users[0],path+'/miniready',{...token,ready:false});
    room=await api(users[1],path+'/miniready',{...token,ready:true});assert.equal(room.phase,'practice');
    entry.room=await api(users[0],path+'/miniready',{...token,ready:true});
    await api(users[0],path+'/miniresult',{...token,outcome:'complete',score:1,elapsedMs:0},409);
  }
  await new Promise(resolve=>setTimeout(resolve,Math.max(...rounds.map(r=>r.room.minigame.startedAt))-Date.now()+1100));
  const {roundRules}=await import('../public/minigames/round-rules.js');
  for(const {path,token,room:started} of rounds){
    const game=started.minigame.game;let room;
    if(roundRules[game].goal){
      const input={...token,outcome:'complete',score:roundRules[game].goal,elapsedMs:500};
      room=await api(users[0],path+'/miniresult',input);assert.equal(room.phase,'minigame');
      const retry=await api(users[0],path+'/miniresult',{...input,elapsedMs:100});
      assert.equal(retry.minigame.members[0].elapsedMs,500);
      room=await api(users[1],path+'/miniresult',{...input,elapsedMs:1000});
    }else{
      for(let version=0;version<4;version++){
        for(const [index,u] of users.entries())room=await api(u,path+'/miniaction',{...token,version,lane:index,power:1});
      }
    }
    assert.equal(room.phase,'minigame-results',game);
    assert.equal(room.minigame.results.length,2);
    for(const p of room.players){const award=room.minigame.results.find(r=>r.name===p.name).gold;assert.equal(p.gold,30+award);}
    const balances=room.players.map(p=>p.gold);
    await api(users[0],path+'/roll',{round:1,serial:room.roll.serial},409);
    room=await api(users[0],path+'/miniack',token);assert.equal(room.phase,'minigame-results');
    room=await api(users[0],path+'/miniack',token);assert.deepEqual(room.players.map(p=>p.gold),balances);
    room=await api(users[1],path+'/miniack',token);assert.equal(room.phase,'game');assert.equal(room.turn,1);
    await api(users[1],path+'/miniack',token,409);
  }
});

test('긴 코스의 구매·사용·중복 요청·잔액을 검증하고 2인이 완주한다', {timeout:20000},async context=>{
  const data=await mkdtemp(join(tmpdir(),'roll-items-'));
  const server=await startServer(data,true);
  context.after(async()=>{await server.stop();await rm(data,{recursive:true,force:true});});
  const users=[{name:'shopperA',cookie:''},{name:'shopperB',cookie:''}];
  /** 계정 쿠키로 실제 서버 API를 호출하며 반환 상태와 HTTP 실패 코드를 검증한다. */
  async function api(user,path,body,status=200){
    const response=await fetch(`http://127.0.0.1:${server.port}/api/${path}`,{method:body?'POST':'GET',headers:{cookie:user.cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    assert.equal(response.status,status,path);
    if(response.headers.get('set-cookie'))user.cookie=response.headers.get('set-cookie').split(';')[0];
    return response.json();
  }
  for(const user of users)await api(user,'auth',{name:user.name,password:'test-password',mode:'signup'});
  let room=await api(users[0],'rooms',{});
  const path='rooms/'+room.code;
  await api(users[0],path+'/options',{map:'island',limit:2,roundCount:1,groupPractice:false});
  await api(users[1],path+'/join',{});
  for(const u of users)room=await api(u,path+'/avatar',{avatar:'random',ready:true});
  for(const u of users)room=await api(u,path+'/miniready',{round:1,serial:0,ready:true});
  const bought=new Set(),used=new Set();
  let turns=0;
  while(room.phase==='game'||room.phase==='gamble'){
    if(room.phase==='gamble'){room=await api(users.find(p=>p.name===room.gamble.name),path+'/gamblecontinue',{round:1,serial:room.gamble.serial});continue;}
    assert.ok(++turns<200);
    const user=users[room.turn],self=room.players[room.turn];
    const serial=room.roll?.serial??0,token={round:1,serial};
    const item=self.inventory[0];
    if(item){
      room=await api(user,path+'/useitem',{...token,item});
      await api(user,path+'/useitem',{...token,item},409);
    }
    const gold=room.players.find(p=>p.name===user.name).gold;
    room=await api(user,path+'/roll',token);
    if(item){
      used.add(item);assert.equal(room.roll.item,item);
      assert.equal(room.players.find(p=>p.name===user.name).nextItem,undefined);
      if(item==='purse')assert.ok(room.roll.gold>=20&&room.roll.gold<=35);
      if(item==='high')assert.ok(room.roll.value>=4&&room.roll.value<=6);
      if(item==='low')assert.ok(room.roll.value>=1&&room.roll.value<=3);
      if(item==='steady')assert.equal(room.roll.total,3);
      if(item==='boost')assert.equal(room.roll.total,room.roll.value+2);
      if(item==='double')assert.ok(room.roll.bonus>=1&&room.roll.bonus<=6);
      if(room.phase!=='finished')assert.equal(room.players.find(p=>p.name===user.name).gold,gold+room.roll.gold);
      await api(user,path+'/roll',token,409);
    }
    if(room.phase==='shop'){
      const visit={round:1,serial:room.shop.serial};
      room=await api(user,path+'/shopenter',visit);
      const current=room.players.find(p=>p.name===user.name);
      // 먼저 주머니로 자금을 확보한다. 다음 방문마다 아직 확인하지 않은 상품을 산다.
      const purchase=room.shop.to<courseFor(room).finish-6?[items.find(i=>i.id==='purse'),...items].find(i=>!bought.has(i.id)&&current.gold>=i.price):null;
      if(purchase){
        room=await api(user,path+'/shopbuy',{...visit,item:purchase.id});bought.add(purchase.id);
        assert.equal(room.players.find(p=>p.name===user.name).gold,current.gold-purchase.price);
        await api(user,path+'/shopbuy',{...visit,item:purchase.id},409);
      }
      room=await api(user,path+'/shopcontinue',visit);
    }
  }
  assert.equal(room.phase,'finished');
  // 초기 자금만으로는 6종 전부 살 수 없다. 부족한 상품은 아래 단위 테스트와 8인 회귀가 보완한다.
  assert.ok(bought.size>=3);assert.deepEqual(used,bought);
});

test('행운 칸에서 두 참가자의 룰렛·주사위 베팅을 정산하고 보드로 복귀한다',{timeout:10000},async context=>{
  const data=await mkdtemp(join(tmpdir(),'roll-gamble-')),server=await startServer(data,true);
  context.after(async()=>{await server.stop();await rm(data,{recursive:true,force:true});});
  const users=[{name:'luckA',cookie:''},{name:'luckB',cookie:''}];
  /** 실제 HTTP·계정 쿠키로 베팅 권한과 응답을 검증한다. body가 없으면 조회한다. */
  async function api(user,path,body,status=200){
    const response=await fetch(`http://127.0.0.1:${server.port}/api/${path}`,{method:body?'POST':'GET',headers:{cookie:user.cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    assert.equal(response.status,status,path);if(response.headers.get('set-cookie'))user.cookie=response.headers.get('set-cookie').split(';')[0];return response.json();
  }
  for(const u of users)await api(u,'auth',{name:u.name,password:'test-password',mode:'signup'});
  let room=await api(users[0],'rooms',{});const path='rooms/'+room.code;
  await api(users[0],path+'/options',{map:'island',limit:2,roundCount:1,groupPractice:false});
  await api(users[1],path+'/join',{});
  for(const u of users)room=await api(u,path+'/avatar',{avatar:'random',ready:true});
  for(const u of users)room=await api(u,path+'/miniready',{round:1,serial:0,ready:true});
  for(let visit=0;visit<2;visit++){
    while(room.phase!=='gamble'){
      const actor=users[room.turn];room=await api(actor,path+'/roll',{round:1,serial:room.roll?.serial??0});
      if(room.phase==='shop')room=await api(actor,path+'/shopcontinue',{round:1,serial:room.shop.serial});
    }
    const actor=users[visit],other=users[1-visit];assert.equal(room.gamble.name,actor.name);
    assert.equal(room.players[visit].position,12);
    const token={round:1,serial:room.gamble.serial},bet={...token,mode:visit?'dice':'roulette',choice:visit?'high':'gold',stake:10};
    await api(other,path+'/gamblebet',bet,409);
    await api(actor,path+'/gamblebet',{...bet,stake:31},409);
    await api(other,path+'/roll',{round:1,serial:room.roll.serial},409);
    room=await api(actor,path+'/gamblebet',bet);
    assert.equal(room.players[visit].gold,visit?20:40);
    assert.equal(room.gamble.result.win,!visit);
    await api(actor,path+'/gamblebet',bet,409);
    assert.deepEqual((await api(other,path)).gamble,room.gamble);
    room=await api(actor,path+'/gamblecontinue',token);
    assert.equal(room.phase,'game');assert.equal(room.turn,1-visit);
    await api(actor,path+'/gamblecontinue',token,409);
  }
});

test('방장만 봇을 추가/삭제하며 사람 1명과 봇이 준비 후 실제 턴을 진행한다',{timeout:15000},async context=>{
  const data=await mkdtemp(join(tmpdir(),'roll-bots-')),server=await startServer(data,true);
  context.after(async()=>{await server.stop();await rm(data,{recursive:true,force:true});});
  const users=[{name:'botHost',cookie:''},{name:'botGuest',cookie:''}];
  /** 쿠키를 유지하며 봇 설정의 HTTP 상태와 서버 스냅샷을 확인한다. */
  async function api(user,path,body,status=200){
    const response=await fetch(`http://127.0.0.1:${server.port}/api/${path}`,{method:body?'POST':'GET',headers:{cookie:user.cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    assert.equal(response.status,status,path);if(response.headers.get('set-cookie'))user.cookie=response.headers.get('set-cookie').split(';')[0];return response.json();
  }
  for(const u of users)await api(u,'auth',{name:u.name,password:'test-password',mode:'signup'});
  let room=await api(users[0],'rooms',{});const path='rooms/'+room.code;
  await api(users[0],path+'/options',{map:'island',limit:8,roundCount:1,groupPractice:false});
  await api(users[1],path+'/join',{});
  await api(users[1],path+'/addbot',{difficulty:'easy'},403);
  await api(users[0],path+'/addbot',{difficulty:'unknown'},400);
  for(let i=0;i<6;i++)room=await api(users[0],path+'/addbot',{difficulty:['easy','normal','hard'][i%3]});
  assert.equal(room.players.length,8);assert.equal(new Set(room.players.filter(p=>p.bot).map(p=>p.avatar)).size,6);
  await api(users[0],path+'/addbot',{difficulty:'normal'},400);
  await api(users[0],path+'/removebot',{target:users[1].name},400);
  for(const bot of room.players.filter(p=>p.bot).slice(1))room=await api(users[0],path+'/removebot',{target:bot.name});
  await api(users[1],path+'/leave',{});
  room=await api(users[0],path+'/avatar',{avatar:'random',ready:true});assert.equal(room.phase,'practice');
  await api(users[0],path+'/addbot',{difficulty:'easy'},409);
  await new Promise(r=>setTimeout(r,1500));room=await api(users[0],path);assert.equal(room.phase,'practice');assert.equal(room.minigame.members.find(p=>p.name!==users[0].name).ready,true);
  room=await api(users[0],path+'/miniready',{round:1,serial:0,ready:true});assert.equal(room.phase,'game');
  room=await api(users[0],path+'/roll',{round:1,serial:0});
  const serial=room.roll.serial;
  const end=Date.now()+8000;
  while(Date.now()<end){await new Promise(r=>setTimeout(r,200));room=await api(users[0],path);if(room.roll.serial>serial)break;}
  assert.ok(room.roll.serial>serial);assert.ok(room.players.find(p=>p.name===room.roll.name).bot);assert.equal(room.turn,0);
});
