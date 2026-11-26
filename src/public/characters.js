/**
 * 여덟 대표의 이름, 신장, 설명과 GLB 파일명을 제공한다. 기존 방의 대표 ID를 모델 이름과 연결한다.
 */
// Keep the room protocol IDs stable across game art revisions.
export const champions = Object.freeze({
  lime:   {name:'에린', model:'Erin', role:'엘프 궁수', height:1.82, story:'숲을 대표해 엘프의 실력을 증명하러 왔다.'},
  blue:   {name:'레오', model:'Leo', role:'인간 용사', height:1.93, story:'모두가 기억하는 전설의 영웅이 되는 것이 꿈이다.'},
  bear:   {name:'브록', model:'Brock', role:'오크 전사', height:2.08, story:'가장 강한 자가 왕이 되어야 한다고 믿는다.'},
  peach:  {name:'도르', model:'Dor', role:'드워프 장인', height:1.42, story:'왕국에서 밀려난 가문의 명예를 되찾으려 한다.'},
  octopus:{name:'루비', model:'Ruby', role:'드래곤 왕자', height:1.33, story:'왕좌에 걸맞은 드래곤 왕자임을 증명하러 왔다.'},
  duck:   {name:'핀', model:'Finn', role:'고블린 발명가', height:1.35, story:'왕이 되면 온 성을 자신이 만든 장치로 채울 생각이다.'},
  berry:  {name:'미라', model:'Mira', role:'악마족 마녀', height:1.67, story:'왕실 도서관 깊숙이 잠든 마법책을 읽고 싶다.'},
  cat:    {name:'본', model:'Bon', role:'언데드 도적', height:1.85, story:'왕좌 아래 숨겨졌다는 전설의 보물을 노린다.'},
});
export const characters = Object.fromEntries(Object.entries(champions).map(([id, hero]) => [id, hero.name]));
export const maxPlayers = Object.keys(champions).length;
/**
 * 등록된 대표의 초상화 경로를 만든다.
 * @param {string} id 대표 ID.
 * @returns {string} 서버에서 제공하는 WebP URL.
 */
export const portraitUrl = id => '/art/' + champions[id].model + '.webp';
