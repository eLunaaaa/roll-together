/**
 * 랜덤 강의 정량 실험. 서비스 주사위와 같은 crypto.randomInt(1,7) 분포를 측정하고,
 * 실제 추첨 함수를 균등/이력 가중 조건에서 비교한다. 게임 상태와 서비스 난수는 변경하지 않는다.
 * 인자는 새 출력 디렉터리이며 원시 CSV(gzip), 조건, 시리즈별 지표와 요약을 저장한다.
 */
import {randomInt,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {gzipSync} from 'node:zlib';
import {selectionWeights,selectTicket} from '../src/public/minigames/selection.js';
import {boardGames} from '../src/public/minigames/registry.js';

/** @param {number} seed 0이 아닌 uint32 시드. @returns {Function} [0,bound) 정수를 반환하는 실험용 난수. 서비스 RNG와 분리한다. */
export function experimentRandom(seed){
  let state=seed>>>0;if(!state)throw new Error('seed must be nonzero');
  return bound=>{
    if(!Number.isInteger(bound)||bound<1||bound>0xffffffff)throw new Error('invalid bound');
    const limit=Math.floor(0xffffffff/bound)*bound;
    let value;
    do{state^=state<<13;state^=state>>>17;state^=state<<5;value=(state>>>0)-1;}while(value>=limit);
    return value%bound;
  };
}

/** @param {number[]} values 독립 시리즈의 값. @returns {object} 평균·표준편차·평균95% 근사구간. */
function stats(values){
  const n=values.length,mean=values.reduce((a,b)=>a+b,0)/n;
  const sd=Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/(n-1));
  const margin=1.96*sd/Math.sqrt(n);
  return {n,mean,sd,ci95_low:mean-margin,ci95_high:mean+margin};
}

/** @param {string} output 새 경로. 실제 측정·시뮬레이션 결과를 저장한다. */
async function main(output){
  await mkdir(dirname(output),{recursive:true});
  await mkdir(output,{recursive:false});
  const config={node:process.version,source_commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
    selection_source_sha256:createHash('sha256').update(await readFile(new URL('../src/public/minigames/selection.js',import.meta.url))).digest('hex'),
    dice:{generator:'node:crypto.randomInt(1,7)',sizes:[1000,10000,100000],prefix_samples:true},
    selection:{generator:'xorshift32 with rejection sampling',base_seed:42,series:1000,draws_per_series:100,
      candidates:boardGames.map(g=>g.id),paired_seed:true,seed_formula:'uint32(42 + imul(series_index+1,2654435761))',methods:['uniform','weighted'],weights:'production selectionWeights/selectTicket'},
    uncertainty:'normal approximation CI for mean over independent series; paired differences use same series seed'};
  const die=Array.from({length:100000},()=>randomInt(1,7));
  const dice=config.dice.sizes.map(n=>{
    const values=die.slice(0,n),counts=Array(6).fill(0);values.forEach(v=>counts[v-1]++);
    const mean=values.reduce((a,b)=>a+b,0)/n,variance=values.reduce((a,b)=>a+(b-mean)**2,0)/n;
    return {n,counts,mean,variance,mean_error:Math.abs(mean-3.5),variance_error:Math.abs(variance-35/12),max_frequency_error_pp:100*Math.max(...counts.map(c=>Math.abs(c/n-1/6)))};
  });
  await writeFile(output+'/dice.csv.gz',gzipSync('index,value\n'+die.map((v,i)=>`${i+1},${v}`).join('\n')+'\n'));
  const raw=['method,series,step,seed,ticket,total_weight,game'];
  const trials=[];
  for(let trial=0;trial<1000;trial++){
    const seed=(42+Math.imul(trial+1,2654435761))>>>0;
    for(const method of ['uniform','weighted']){
      const rng=experimentRandom(seed),history=[],counts=Object.fromEntries(boardGames.map(g=>[g.id,0]));
      let repeats=0,unique10=0,unique20=0,allAt=null;
      for(let step=1;step<=100;step++){
        const weights=selectionWeights(boardGames,method==='weighted'?history:[]);
        const total=weights.reduce((a,b)=>a+b.weight,0),ticket=rng(total),game=selectTicket(weights,ticket);
        if(history.at(-1)===game)repeats++;
        history.push(game);counts[game]++;
        const unique=new Set(history).size;
        if(step===10)unique10=unique;if(step===20)unique20=unique;
        if(unique===10 && allAt===null)allAt=step;
        raw.push(`${method},${trial},${step},${seed},${ticket},${total},${game}`);
      }
      trials.push({method,series:trial,repeat_rate:repeats/99,unique10,unique20,completed:allAt!==null,
        all_at:allAt,restricted_all_at:allAt??100,counts});
    }
  }
  const metrics=['repeat_rate','unique10','unique20','restricted_all_at'];
  const summary=Object.fromEntries(['uniform','weighted'].map(method=>{
    const rows=trials.filter(t=>t.method===method);
    return [method,{...Object.fromEntries(metrics.map(key=>[key,stats(rows.map(r=>r[key]))])),
      incomplete_series:rows.filter(r=>!r.completed).length,
      counts:Object.fromEntries(boardGames.map(g=>[g.id,rows.reduce((a,r)=>a+r.counts[g.id],0)]))}];
  }));
  const paired=Object.fromEntries(metrics.map(key=>[key,stats(Array.from({length:1000},(_,i)=>trials[i*2+1][key]-trials[i*2][key]))]));
  const fixedHistory=[boardGames[0].id],fixedWeights=selectionWeights(boardGames,fixedHistory);
  const fixedRng=experimentRandom(42),fixedCounts=Object.fromEntries(boardGames.map(g=>[g.id,0]));
  const total=fixedWeights.reduce((a,g)=>a+g.weight,0);
  for(let i=0;i<100000;i++)fixedCounts[selectTicket(fixedWeights,fixedRng(total))]++;
  const fixed=fixedWeights.map(g=>({...g,observed_count:fixedCounts[g.id],observed_probability:fixedCounts[g.id]/100000}));
  const results={dice,selection:summary,paired_weighted_minus_uniform:paired,fixed_history:fixedHistory,fixed,
    theory:{die_mean:3.5,die_population_variance:35/12,uniform_repeat_rate:.1,uniform_unique10:10*(1-.9**10),uniform_unique20:10*(1-.9**20),uniform_coupon_mean:10*Array.from({length:10},(_,i)=>1/(i+1)).reduce((a,b)=>a+b,0)}};
  await Promise.all([
    writeFile(output+'/config.json',JSON.stringify(config,null,2)+'\n'),
    writeFile(output+'/metrics.json',JSON.stringify(results,null,2)+'\n'),
    writeFile(output+'/draws.csv.gz',gzipSync(raw.join('\n')+'\n')),
    writeFile(output+'/trials.csv','method,series,repeat_rate,unique10,unique20,completed,all_at,restricted_all_at\n'+trials.map(t=>[t.method,t.series,t.repeat_rate,t.unique10,t.unique20,t.completed,t.all_at??'',t.restricted_all_at].join(',')).join('\n')+'\n'),
    writeFile(output+'/summary.csv','method,metric,n,mean,sd,ci95_low,ci95_high\n'+Object.entries(summary).flatMap(([m,rows])=>metrics.map(key=>[m,key,...Object.values(rows[key])].join(','))).join('\n')+'\n'),
  ]);
  console.log(JSON.stringify({dice:dice.at(-1),uniform:summary.uniform,weighted:summary.weighted},null,2));
}
if(process.argv[1] && import.meta.url===new URL(process.argv[1],'file://').href)await main(process.argv[2]??'results/random-comparison/20261208');
