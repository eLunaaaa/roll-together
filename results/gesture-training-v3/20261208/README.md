# 관절별 동작 재학습 완료 — 2026-12-08

사용자가 재학습을 요청해 v3 고정 관절 프로필 5개를 각각 학습했다. 기존 원본220개는 SHA-256 대조로 보존을 확인했다. PyTorch MPS GPU, seed42, 최대500epoch, 검증 손실로 선택, validation 개선이80epoch 없으면 조기 종료했다. shoulders/left_arm/right_arm은 최대500epoch에서 선택됐으며 수렴이 충분하다는 보장은 없다.

| 프로필 | 학습/검증/평가 구간 수 | 분류기 정확도 | 같은 test의 학습 최빈 클래스 기준 | Macro-F1 |
|---|---|---|---|---|
| shoulders | 48/16/16 | 13/16 (81.2%) | 25.0% | 0.782 |
| left_arm | 26/8/12 | 9/12 (75.0%) | 33.3% | 0.709 |
| right_arm | 38/12/16 | 14/16 (87.5%) | 25.0% | 0.867 |
| upper_body | 39/12/16 | 12/16 (75.0%) | 25.0% | 0.675 |
| hands | 17/5/8 | 7/8 (87.5%) | 50.0% | 0.822 |

모두 학습자료의 최빈 클래스만 예측하는 단순 기준을 넘었다. 이는 최소 비교 기준이며 강한 규칙 모델보다 우수하다는 뜻은 아니다. 어깨 모델은 tilt_left/tilt_right를 각각4/4 맞혔지만 other는1/4였다. upper_body의 교대 채굴은 평가1개뿐이고 other는0/2여서 특히 불확실하다. 대기/기타는 이 실행에서도 별도 라벨로 유지했다.

## 확인한 것

- 내보낸 JSON과 MPS 모델 추론 일치: 학습기 내부에서 검사
- 저장된 test 파일을 다시 추론해 metrics.json 정답 수 재현
- 모델5개에 대해 모든 클래스의 테스트 어댑터 생성/해제 성공
- [데이터 원본 해시](data-manifest.json)220개 불변
- v1/v2 기존 모델을 변경하지 않고 별도 폴더에 저장

TestGestures.command에서 동작을 고르고 `20261208_v3_프로필` 모델을 선택하면 된다. 모델 옆에 프로필 이름이 표시된다. 게임 입력의 좌표 규칙을 새 모델로 자동 교체하지 않았다.

## 결과 경로

[어깨](../../gesture-training/20261208_v3_shoulders/README.md) · [왼팔](../../gesture-training/20261208_v3_left_arm/README.md) · [오른팔](../../gesture-training/20261208_v3_right_arm/README.md) · [상체](../../gesture-training/20261208_v3_upper_body/README.md) · [양손](../../gesture-training/20261208_v3_hands/README.md)

[비교 CSV](../../quantitative/20261208/training-summary.csv) · [비교 그래프](../../quantitative/20261208/training-comparison.png)

## 재현

새 출력 폴더를 지정해 각 프로필을 별도로 실행한다. 기존 결과 폴더는 덮어쓰지 않는다.

```sh
.venv-gesture/bin/python scripts/train-gestures.py --data-dir data/gestures-party --feature-version 3 --joint-profile shoulders --device mps --output-dir /path/to/new-output
```

shoulders를 left_arm/right_arm/upper_body/hands로 바꿔 같은 조건으로 실행했다. 실행 출력은 이 폴더의 프로필별 `.log`다. 모델5개는 서로 다른 문제이며 같은 idle/other 자료를 재사용하므로 test 정답 수를 합쳐 전체 정확도로 제시하지 않는다. 자세 분류기의 실제 사용자/다른 환경 일반화와 연속 웹캠 성능은 미검증이다.
