/**
 * Python 비교 실험이 넘긴 좌표 구간 목록을 실제 JS DiceGesture에 재생한다.
 * 입력 파일은 [{file,clip}] JSON, stdout은 구간별 1회 이상 검출/추적 프레임 수다.
 * 매 구간 reset하며 표본 t_ms를 원래 간격대로 전달한다. 카메라/게임 서버를 열지 않는다.
 */
import {readFile} from 'node:fs/promises';
import {DiceGesture} from '../src/public/dice-gesture.js';
const clips=JSON.parse(await readFile(process.argv[2],'utf8'));
const results=clips.map(({file,clip})=>{
  const recognizer=new DiceGesture();let detected=false,tracked=0,lowReadyFrames=0,firstDetectionMs=null;
  for(const sample of clip.samples){
    const points=[];for(const joint of sample.image)points[joint.id]=joint;
    const result=recognizer.update({points,now:sample.t_ms});
    tracked+=Number(result.tracked);
    if(result.tracked){
      const width=Math.hypot(points[11].x-points[12].x,points[11].y-points[12].y);
      if(width>=.02 && [11,12].every((shoulder,i)=>(points[shoulder].y-points[15+i].y)/width<=-.5))lowReadyFrames++;
    }
    if(result.complete){detected=true;firstDetectionMs??=sample.t_ms;}
  }
  recognizer.dispose();
  return {file,detected,tracked,lowReadyFrames,total:clip.samples.length,firstDetectionMs};
});
process.stdout.write(JSON.stringify(results));
