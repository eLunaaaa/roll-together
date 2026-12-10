/** 서버·렌더러 공용 코스의 연결·상점 간격과 모든 아이템의 경계 효과를 검증한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {courseFor} from '../public/arenas.js';
import {items,resolveRoll} from '../public/economy.js';

test('2~8인 코스는 연결되며 최대 주사위 이동에서도 한 상점만 경유한다',()=>{
  for(let count=2;count<=8;count++){
    const {route,finish,shops,minigames}=courseFor({players:Array(count)});
    assert.equal(route.length,finish+1);
    assert.equal(new Set(route.map(p=>p.join(','))).size,route.length);
    route.slice(1).forEach(([x,y],i)=>assert.equal(Math.abs(x-route[i][0])+Math.abs(y-route[i][1]),1));
    assert.ok(shops.length>=2);
    assert.ok(minigames.every(i=>i>0&&i<finish&&!shops.includes(i)));
    for(let from=0;from<finish;from++)assert.ok(shops.filter(p=>p>from&&p<=from+12).length<=1);
  }
});
test('6종 아이템의 눈금·이동·지급 경계값이 상품 설명과 일치한다',()=>{
  const low=(min)=>min,high=(_,max)=>max-1;
  assert.equal(items.length,6);
  assert.deepEqual(resolveRoll('boost',low),{value:1,bonus:2,total:3,gold:0});
  assert.deepEqual(resolveRoll('double',high),{value:6,bonus:6,total:12,gold:0});
  assert.equal(resolveRoll('steady',high).total,3);
  assert.equal(resolveRoll('high',low).value,4);
  assert.equal(resolveRoll('high',high).value,6);
  assert.equal(resolveRoll('low',low).value,1);
  assert.equal(resolveRoll('low',high).value,3);
  assert.equal(resolveRoll('purse',low).gold,20);
  assert.equal(resolveRoll('purse',high).gold,35);
  assert.equal(resolveRoll(undefined,high).total,6);
});
