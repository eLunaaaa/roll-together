# 정량 검증 자료

2026-12-08 갱신. 실험 계획 전체는 [EvaluationPlan.md](../../EvaluationPlan.md)를 따른다.

## 관절 조건 비교 CSV

[joint-coverage.csv](joint-coverage.csv)는 기존 `data/gestures-party` 원본을 같은 품질 임계값으로 읽어 v1/v2/v3 `extract_features`가 받아들이는 구간 수를 비교한 실제 검사 결과다. 새 학습·모델 추론·정확도 측정은 수행하지 않았다.

- `total`: 해당 라벨의 저장 파일 수
- `v1_all_six`: 6관절 공통 조건 통과 수
- `v2_shoulders_wrists`: 어깨+양손목 조건 통과 수
- `v3_required_joints`: 행의 고정 프로필에 필요한 관절만 검사한 통과 수
- `change_vs_v2_count`: v3−v2 구간 수
- `change_vs_v2_pp`: 100×(v3−v2)/total, 단위 %p

품질 기준은 visibility0.55, 유효 표본 비율0.5/최소5개다. v3는 동작군별 관절과 특징 자체도 바뀌므로 이 표는 “필수 관절 정책에 따른 자료 사용 가능성” 비교이며 정확도 비교가 아니다.

코드 기준: 직전 커밋 `0c0143b`, [공통 전처리](../../scripts/gesture_features.py), [v3 고정 프로필](../../scripts/gesture_joint_profiles.py). 원본 자료는 커밋하지 않는다. CSV는 각 프로필의 대상 라벨에 대해 같은 파일에 전처리 버전1/2/3을 각각 적용해 성공 수를 세어 생성했다. v3 파일별 제외 원인은 [준비 보고서](../gesture-preparation/20261208_131107/preflight.json)에 있다.

대기/기타는 여러 프로필에 반복 등장하므로 모든 행의 수를 합산해 고유 자료 수로 쓰지 않는다. 입력 형식의 완료 체크와 학습용 품질 통과 수도 구분한다. CSV를 바탕으로 한 비교 그래프는 아직 만들지 않았다.
