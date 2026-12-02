# Crow_rig 상점 NPC

- 원작: **Crow_rig**
- 제작자: **RazielNozac**
- 배포 페이지: https://blendswap.com/blend/31727
- 배포 페이지에 표시된 라이선스: **CC-BY (Creative Commons Attribution)**. 페이지에는 버전 번호가 명시되지 않았다.
- 확인일: 2026-12-02
- 입력: 사용자가 다운로드한 `Crow_rig.blend`. 원본 사본을 이 폴더에 보존했다.
- 수정: body/beak의 83프레임 포즈를 메시로 평가해 리그 컨트롤러와 배경을 제외했다. Diffuse/Glossy 표면을 원래 색의 glTF 호환 Principled 표면으로 바꿨다. 원본 얼굴·몸 형상은 변경하지 않았다.
- 산출물: `shopkeeper.glb` (2개 메시, 30,166개 정점). 게임에서는 크기와 위치를 맞추고 호흡을 위한 그룹 스케일만 조절한다. 게임용 GLB에는 원본 리그/애니메이션이 없고 원본 blend에는 리그가 남아 있다.
- 가판대: 프로젝트에서 작성한 `src/public/shop3d.js`의 자체 도형.

재생성:

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background src/assets/npc/crow/Crow_rig.blend --python scripts/export-crow.py
```

배포 시 이 출처·제작자·라이선스와 수정 내역을 함께 유지한다. 게임 상점에도 제작자와 원작 링크를 표시한다.
