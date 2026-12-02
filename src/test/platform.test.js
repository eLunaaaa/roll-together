/**
 * 독립 포트에서 서버를 실행해 HTTP로 계정, 8인 방, 단체 미니게임, 상점, 수동 왕관 교환과 다음 판의 지갑 유지를 확인한다.
 * 기본은 임시 SQLite를 쓰고, TEST_DATABASE_URL이 있으면 같은 흐름을 PostgreSQL에서 실행한다.
 */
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
 * @returns {Promise<{port:number,stop:function():Promise<void>}>} 포트와 서버 종료 함수.
 */
async function startServer(directory) {
  const server = spawn(process.execPath, ['src/server.js'], {
    env: {
      ...process.env, PORT:'0', HOST:'127.0.0.1', ROLL_HTTPS:'0', ROLL_DATA_DIR:directory,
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
  const {code} = await request(host, 'rooms', {});
  const roomPath = 'rooms/' + code;
  await request(host, roomPath+'/options', {map:'meadow', limit:9}, 400);
  await request(host, roomPath+'/options', {map:'meadow', limit:8, groupGame:'unknown'}, 400);
  assert.equal((await request(host, roomPath)).groupGame, 'flag-call');
  await request(host, roomPath+'/options', {map:'meadow', limit:8, party:true, roundCount:2, groupGame:'tilt-putt'});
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
  for (const round of [1,2]) {
    const finishOrder = [];
    let groupSessions = 0;
    while (room.phase === 'game') {
      const player = players[room.turn];
      assert.ok(room.players[room.turn].position < 11, 'finished players no longer take turns');
      const serial = room.roll?.serial ?? 0;
      const before=room.players[room.turn];
      const item=round===2?before.inventory[0]:null;
      if(item){
        const token={round,serial,item};
        const other=members.find(p=>p.name!==player.name);
        await request(other,roomPath+'/useitem',token,409);
        room=await request(player,roomPath+'/useitem',token);
        assert.equal(room.players.find(p=>p.name===player.name).nextItem,item);
        await request(player,roomPath+'/useitem',token,409);
      }
      room = await request(player, roomPath+'/roll', {serial, round});
      if(item==='steady')assert.equal(room.roll.total,3);
      if(item==='boost')assert.equal(room.roll.total,room.roll.value+2);
      if(item==='double')assert.ok(room.roll.bonus>=1 && room.roll.bonus<=6);
      if(room.phase==='shop'){
        assert.equal(room.players.find(p=>p.name===player.name).position,4);
        const target=room.shop.to;
        const token={round,serial:room.shop.serial};
        const other=members.find(p=>p.name!==player.name);
        await request(other,roomPath+'/shopcontinue',token,409);
        await request(player,roomPath+'/shopbuy',{...token,item:'steady'},409);
        await request(player,roomPath+'/roll',{round,serial:token.serial},409);
        if(members.indexOf(player)%2===0){
          room=await request(player,roomPath+'/shopenter',token);
          await request(player,roomPath+'/shopbuy',{...token,item:'unknown'},409);
          const purchase=items[[2,1,0,1][members.indexOf(player)/2]];
          const old=room.players.find(p=>p.name===player.name);
          if(old.gold>=purchase.price){
            // 동일 구매를 다시 보내도 한 번만 차감하는지 확인한다.
            room=await request(player,roomPath+'/shopbuy',{...token,item:purchase.id});
            totals.set(player.name,totals.get(player.name)-purchase.price);
            await request(player,roomPath+'/shopbuy',{...token,item:purchase.id},409);
          }
        }
        room=await request(player,roomPath+'/shopcontinue',token);
        assert.equal(room.players.find(p=>p.name===player.name).position,target);
        assert.equal(room.roll.continuation,true);
        assert.equal(room.roll.from,4);
        await request(player,roomPath+'/shopcontinue',token,409);
      }
      if (room.roll.to === 11) finishOrder.push(player.name);
      assert.ok(room.roll.value >= 1 && room.roll.value <= 6);
      await request(player, roomPath+'/roll', {serial, round}, 409);
      assert.deepEqual(await request(guest, roomPath), room);
      if (room.phase === 'practice') {
        groupSessions++;
        assert.equal(room.minigame.game,'tilt-putt');
        const token = {round,serial:room.roll.serial};
        assert.equal(room.turns,8);
        const turn = room.turn;
        await request(host, roomPath+'/miniresult',{...token,result:'complete'},409);
        for (const user of members.slice(0,-1)) assert.equal((await request(user,roomPath+'/miniready',{...token,ready:true})).phase,'practice');
        await request(host,roomPath+'/miniready',{...token,ready:false});
        await request(members.at(-1),roomPath+'/miniready',{...token,ready:true});
        room = await request(host,roomPath+'/miniready',{...token,ready:true});
        assert.equal(room.phase,'minigame');
        await request(host,roomPath+'/miniready',{...token,ready:true},409);
        await request(players[turn],roomPath+'/roll',token,409);
        await request(host,roomPath+'/miniresult',{...token,round:round-1,result:'complete'},409);
        for (const user of members.slice(0,-1)) assert.equal((await request(user,roomPath+'/miniresult',{...token,result:'complete'})).phase,'minigame');
        room = await request(members.at(-1),roomPath+'/miniresult',{...token,result:'skip'});
        for(const user of members.slice(0,-1))totals.set(user.name,totals.get(user.name)+20);
        assert.equal(room.minigame.members.at(-1).gold,0);
        await request(host,roomPath+'/miniresult',{...token,result:'complete'},409);
        assert.equal(room.phase,'game');
        assert.equal(room.turn,turn);
        assert.equal(room.roll.serial,token.serial);
      }
    }
    assert.equal(groupSessions,1);
    const remaining = room.players.filter(player => player.position < 11);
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
