/**
 * 방에서 쓰는 여덟 캐릭터의 표시 이름, 외형, GLB와 초상화 경로를 제공한다.
 * 방·연습 링크의 기존 ID는 같은 슬롯을 가리키도록 유지한다.
 */
export const champions = Object.freeze({
  lime:   {name:'Oobi', model:'Oobi', height:.91, color:'#a79ce3', story:'보라색 우주복과 세 개의 눈'},
  blue:   {name:'Oodi', model:'Oodi', height:.91, color:'#ed9cb6', story:'분홍색 우주복과 동그란 외눈'},
  bear:   {name:'Ooli', model:'Ooli', height:.91, color:'#edc354', story:'노란색 우주복과 접힌 눈'},
  peach:  {name:'Oopi', model:'Oopi', height:.91, color:'#80c8bc', story:'민트색 우주복과 둥근 두 눈'},
  octopus:{name:'Oozi', model:'Oozi', height:.91, color:'#c4ac87', story:'모래색 우주복과 검은 바이저'},
  duck:   {name:'Oomi', model:'Oomi', height:.91, color:'#75abec', story:'하늘색 우주복과 동그란 외눈'},
  berry:  {name:'Oona', model:'Oona', height:.91, color:'#e7896a', story:'산호색 우주복과 접힌 눈'},
  cat:    {name:'Ooru', model:'Ooru', height:.91, color:'#a4c879', story:'연두색 우주복과 둥근 두 눈'},
});
export const characters = Object.fromEntries(Object.entries(champions).map(([id, hero]) => [id, hero.name]));
export const maxPlayers = Object.keys(champions).length;

/**
 * 등록된 캐릭터의 초상화 경로를 반환한다.
 * @param {string} id 방에서 사용하는 캐릭터 ID.
 * @returns {string} 서버에 등록된 WebP 경로.
 */
export const portraitUrl = id => '/art/' + champions[id].model + '.webp';
