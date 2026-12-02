/** 테스트 자식 프로세스 전용: 주사위는 3, 추첨은 첫 정수 구간으로 고정한다. 서비스 코드에는 주입 경로가 없다. */
import crypto from 'node:crypto';
import {syncBuiltinESMExports} from 'node:module';
// 주사위 API의 [1,7)만 3으로 고정한다. 나머지는 유효한 첫 구간을 사용한다.
let draw=0;
crypto.randomInt=(min,max)=>max===undefined?(process.env.TEST_DRAW_SEQUENCE==='1' && min===10000?(draw++%10)*1000:0):min===1&&max===7?3:min;
syncBuiltinESMExports();
