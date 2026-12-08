# v3 upper_body 학습 결과

2026-12-08, MPS GPU, 고정 관절 [11, 12, 13, 14]. 클래스: alternate_mine / arms_spread / both_raise / idle / other.

- 유효 구간: 학습39 / 검증12 / 평가16
- 최종 구간 평가: 12/16 = 75.0%, macro-F1 0.675
- 학습 세트 최빈 클래스 `both_raise`만 예측하는 기준: 같은 평가 구간 4/16 = 25.0%
- epoch 127회 중 검증 손실로 47회 모델 선택
- 라벨별 시간순60/20/20, seed42, 학습률0.03, weight decay0.001. 표준화는 학습 자료만 사용.

[모델](model.json) · [평가](metrics.json) · [분할](split.json) · [예측](predictions.csv) · [학습곡선](learning-curve.png) · [혼동행렬](confusion-matrix.png)

같은 사람/환경에서 수집된 3초 구간의 후향적 평가다. 이미 v2 평가를 살펴본 자료로 v3 전처리를 설계했으므로 완전히 새로운 독립 실험으로 주장하지 않는다. 다른 프로필과 대기/기타 파일이 겹치므로 프로필별 평가를 합산한 전체11종 정확도를 만들지 않는다. 실제 웹캠 연속 인식·게임 연결·반응 지연은 미검증이다.

[전체 학습/테스트 요약](../../gesture-training-v3/20261208/README.md)
