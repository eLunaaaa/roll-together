/** 두 Chrome 컨텍스트에서 10종의 실제 화면·Pose 이벤트·서버 결과·보드 복귀를 검증한다. 학습과 실제 카메라 촬영은 하지 않는다. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.AUDIT_URL||'http://127.0.0.1:4194';
const output=process.env.AUDIT_OUTPUT||'/tmp/roll-ten-shots';fs.mkdirSync(output,{recursive:true});
/** 쿠키를 보존하며 API를 호출한다. 실패 응답 본문을 검사 오류에 포함한다. */
async function api(u,path,body){
 const r=await fetch(base+'/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Cookie:u.cookie||''},body:body?JSON.stringify(body):undefined});
 assert.equal(r.status,200,await r.clone().text());if(r.headers.get('set-cookie'))u.cookie=r.headers.get('set-cookie').split(';')[0];return r.json();
}
/** iframe의 실제 pose-frame 진입점에 합성 관절을 전달한다. 독립 세션은 입력 순서를 정하는 데만 사용한다. */
async function drive(frame,id,duration){
 return frame.evaluate(async({id,duration})=>{
  const {boardGames}=await import('/minigames/registry.js');
  const model=boardGames.find(g=>g.id===id).create();
    const start=performance.now();
  await new Promise(resolve=>{
   const interval=setInterval(()=>{
    const now=performance.now(),s=model.state;
    let left=-1,right=-1,tilt=0,spread=1;
    if(id==='flag-call'){const next=['l','r','b','r','l'][Math.min(4,s.score)];left=next!=='r'?1:-1;right=next!=='l'?1:-1;}
    if(id==='crystal-mine'&&s.armed){if(s.score%2)right=1;else left=1;}
    if(id==='quick-catch'&&s.biting)right=1;
    if(id==='pose-photo'){if(s.score===0)left=right=1;else if(s.score===1){left=right=0;spread=2.6;}else right=1;}
    if(id==='tilt-putt'){const target=[.22,.78,.5][Math.min(2,s.score)];tilt=Math.abs(s.ball-target)<.025?0:Math.sign(target-s.ball)*.5;}
    if(id==='meteor-run'){const target=s.obstacle<.5?.9:.1;tilt=Math.max(-1,Math.min(1,(target-s.x)*10));}
    if(id==='rhythm-chop')right=s.elapsed%1000<550?1:-1;
    if(['hide-seek','snow-fight'].includes(id))left=right=1;
    const points=Array.from({length:33},()=>({x:.5,y:.5,z:0,visibility:1}));
    points[11]={x:.6,y:.4,z:0,visibility:1};points[12]={x:.4,y:.4+tilt*.2,z:0,visibility:1};
    points[15]={x:.5+spread*.1,y:.4-left*.2,z:0,visibility:1};points[16]={x:.5-spread*.1,y:points[12].y-right*.2,z:0,visibility:1};
    for(const [shoulder,elbow,wrist]of [[11,13,15],[12,14,16]])points[elbow]={x:(points[shoulder].x+points[wrist].x)/2,y:(points[shoulder].y+points[wrist].y)/2,z:0,visibility:1};
    const world=points.map(p=>({x:(p.x-.5)*2,y:(p.y-.5)*2,z:0}));
    const data={points,world,now};model.update(data);document.dispatchEvent(new CustomEvent('pose-frame',{detail:data}));
    if(performance.now()-start>duration){clearInterval(interval);resolve();}
   },50);
  });
  return {score:model.state.score,complete:model.complete};
 },{id,duration});
}
(async()=>{
 const suffix=Date.now().toString(36).slice(-5),users=[{name:'유나'+suffix},{name:'민수'+suffix}];
 for(const u of users)await api(u,'auth',{name:u.name,password:'test-password',mode:'signup'});
 const rounds=[];
 for(let i=0;i<10;i++){
  let room=await api(users[0],'rooms',{}),path='rooms/'+room.code;
  await api(users[1],path+'/join',{});
  for(const [n,u]of users.entries())await api(u,path+'/avatar',{avatar:n?'blue':'lime',ready:true});
  for(const u of users)await api(u,path+'/miniready',{round:1,serial:0,ready:true});
  room=await api(users[0],path+'/roll',{round:1,serial:0});rounds.push({path,room});
 }
 await new Promise(r=>setTimeout(r,Math.max(...rounds.map(e=>e.room.draw.readyAt))-Date.now()+30));
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const errors=[],bad=[],report=[];
 try{
 const pages=[];
 for(const u of users){
  const c=await browser.newContext({viewport:{width:1440,height:1000}}),[name,value]=u.cookie.split('=');await c.addCookies([{name,value,url:base}]);
  const p=await c.newPage();p.on('pageerror',e=>{errors.push(e.message);console.log('PAGEERROR',e.message)});p.on('response',r=>{if(r.status()>=400)bad.push(r.url()+':'+r.status())});
  await p.goto(base);pages.push(p);
 }
 for(const [index,entry]of rounds.entries()){
  const id=entry.room.minigame.game;console.log('START',id);
  for(const p of pages){await p.evaluate(code=>localStorage.setItem('roll-room',code),entry.room.code);await p.reload();await p.locator('#group-practice').waitFor();}
  const frames=pages.map(p=>p.frames().find(f=>f.url().includes('/practice?')));
  for(const f of frames)await f.waitForSelector('#practice-model>canvas:not(.expansion-stage)');
  await Promise.all(frames.map(f=>drive(f,id,1200)));
  assert.equal((await api(users[0],entry.path)).phase,'practice');
  await pages[0].locator('[data-action=miniready]').click();
  assert.equal((await api(users[0],entry.path)).phase,'practice');
  await pages[0].locator('[data-action=miniready]').click();
  await pages[1].locator('[data-action=miniready]').click();
  await pages[0].locator('[data-action=miniready]').click();
  const started=await api(users[0],entry.path);
  await new Promise(r=>setTimeout(r,Math.max(0,started.minigame.startedAt-Date.now()+150)));
  const duration=({'flag-call':6500,'crystal-mine':2200,'quick-catch':8200,'pose-photo':10000,'tilt-putt':6000,'meteor-run':25500,'rhythm-chop':11500,'balance-stack':21500,'hide-seek':8500,'snow-fight':6000})[id];
  const run=Promise.all(frames.map(f=>drive(f,id,duration)));
  await pages[0].waitForTimeout(Math.min(duration-500,2500));
  await pages[0].screenshot({path:output+'/'+String(index+1).padStart(2,'0')+'-'+id+'.png'});
  const drivers=await run;
  try{await pages[0].locator('.mini-scoreboard').waitFor({timeout:6000});}
  catch(error){console.log('FAILSTATE',id,JSON.stringify(await api(users[0],entry.path)),drivers,await frames[0].locator('#challenge-cue').textContent());throw error;}
  await pages[1].locator('.mini-scoreboard').waitFor();
  const result=await api(users[0],entry.path);
  assert.equal(result.phase,'minigame-results');assert.ok(result.minigame.results.every(p=>p.result==='complete'),id);
  assert.ok(result.minigame.results.every(p=>p.gold>0),id);
  for(const p of pages)assert.ok((await p.locator('.mini-scoreboard').textContent()).includes('금화'));
  if(index===0){await pages[0].screenshot({path:output+'/results.png'});await pages[1].reload();await pages[1].locator('.mini-scoreboard').waitFor();}
  if(index===9){await pages[0].setViewportSize({width:390,height:844});await pages[0].emulateMedia({reducedMotion:'reduce'});await pages[0].screenshot({path:output+'/mobile.png',fullPage:true});assert.equal(await pages[0].evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
  await pages[0].locator('[data-action=miniack]').click();assert.equal((await api(users[0],entry.path)).phase,'minigame-results');
  await pages[1].locator('[data-action=miniack]').click();const returned=await api(users[0],entry.path);
  assert.equal(returned.phase,'game');assert.equal(returned.turn,1);assert.deepEqual(returned.players.map(p=>p.position),[3,0]);
  report.push({id,results:result.minigame.results,gold:returned.players.map(p=>p.gold)});console.log('PASS',id);
 }
 assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
 fs.writeFileSync(output+'/report.json',JSON.stringify({report,errors,bad},null,2));console.log('OUTPUT',output);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
