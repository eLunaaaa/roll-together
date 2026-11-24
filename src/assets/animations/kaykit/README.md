# KayKit 공용 캐릭터 모션

Kay Lousberg의 **KayKit Character Animations Free 1.1**에서 Rig_Medium GLB 네 개와 기준 마네킹을 가져왔다. 원본 모션은 CC0 1.0이다. [제작자 배포 페이지](https://kaylousberg.itch.io/kaykit-character-animations) · [동봉 라이선스](License.txt)

| 게임 동작 | 후보 클립 | 파일 |
| --- | --- | --- |
| 기본 대기 | `Idle_A` | `Rig_Medium_General.glb` |
| 주사위 던지기 | `Throw` | `Rig_Medium_General.glb` |
| 아이템 획득 및 카드 사용 | `PickUp`, `Use_Item` | `Rig_Medium_General.glb` |
| 황금열쇠로 문 열기 | `Interact`, `Lockpick` | `Rig_Medium_General.glb`, `Rig_Medium_Tools.glb` |
| 걷기·달리기·점프 | `Walking_A`, `Running_A`, `Jump_Full_Short` | `Rig_Medium_MovementBasic.glb` |
| 우승 환호 | `Cheering` | `Rig_Medium_Simulation.glb` |

`Mannequin_Medium.glb`는 새 캐릭터 뼈대를 맞출 때 쓰는 기준 모델이다. GLB 네 개의 스킨 관절 이름 23개가 일치하고, 마네킹에도 해당 이름의 노드가 모두 있다. 마네킹 스킨은 21개 관절을 사용하므로 손 소품을 붙일 때는 별도의 `handslot.l`, `handslot.r` 노드를 참조한다.

GLB는 [버전을 고정한 GitHub 미러](https://github.com/MightyBubble/Ludots-Assets/blob/fab331eff1cb9c552c60399ea10186ef675cd460/animations/KayKit-Character-Animations-Free-1.1.zip)에서 다운로드한 ZIP에서 추출했다. ZIP의 SHA-256은 `65882f31f905ad2e953819648a59287cdeab8f623908d5ef701971d3758be20f`다.
