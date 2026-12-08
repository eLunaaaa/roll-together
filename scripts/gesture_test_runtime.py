"""테스트 화면과 독립적인 모델 로딩·실시간 관절 판정 모듈.

설정 파일의 모델 종류에 맞는 어댑터를 만들고, 최근 좌표 구간을 학습 때와 같은
특징·정규화로 추론한다. GUI와 카메라 코드는 이 모듈에 포함하지 않는다.
"""

from collections import deque
import json
import math
from pathlib import Path
import numpy as np

from gesture_joint_profiles import PROFILES, JOINT_NAMES
from gesture_features import feature_names, extract_features, predict_exported


def load_model(path):
    """모델 JSON을 읽어 버전·클래스·전처리·행렬 크기와 수치 유효성을 확인한다."""
    model = json.loads(Path(path).read_text(encoding="utf-8"))
    if model.get("schema_version") != 1:
        raise ValueError("지원하지 않는 모델 버전입니다.")
    adapter = TEST_ADAPTERS.get(model.get("feature_extractor"))
    if adapter is None:
        raise ValueError("이 모델의 테스트 어댑터가 등록되지 않았어요.")
    adapter.validate(model)
    return model


class LogisticGestureTest:
    """최근 3초 좌표를 로지스틱 회귀로 판정하는 교체 가능한 테스트 어댑터."""

    @staticmethod
    def validate(model):
        """이 어댑터가 사용할 선형 모델의 전처리와 가중치 형식을 검증한다."""
        if model.get("model_type") != "multinomial_logistic_regression":
            raise ValueError("지원하지 않는 모델 형식입니다.")
        if model.get("feature_names") != feature_names(model.get("preprocessing", {}).get("version", 1), model.get("preprocessing", {}).get("joint_profile")):
            raise ValueError("특징 계산 버전이 일치하지 않습니다.")
        if model.get('preprocessing',{}).get('version')==3:
            profile=PROFILES[model['preprocessing']['joint_profile']]
            if model.get('input_joints')!=profile['joints'] or not set(model['class_names']).issubset(profile['labels']):
                raise ValueError('모델의 관절 프로필과 클래스가 일치하지 않습니다.')
        labels = model["class_names"]
        if len(labels) < 2 or len(set(labels)) != len(labels) or not all(isinstance(label,str) for label in labels):
            raise ValueError("모델의 클래스 이름을 확인하세요.")
        for key, shape in [
            ("weights",(len(labels),len(model["feature_names"]))), ("bias",(len(labels),)),
            ("mean",(len(model["feature_names"]),)), ("scale",(len(model["feature_names"]),)),
        ]:
            array = np.asarray(model[key],dtype=float)
            if array.shape != shape or not np.isfinite(array).all():
                raise ValueError(f"모델의 {key} 크기 또는 값이 잘못됐어요.")
        if (np.asarray(model["scale"]) <= 0).any():
            raise ValueError("정규화 계수는 양수여야 합니다.")

    def __init__(self, model, profile):
        """모델과 목표 클래스·창 길이·판정 임계값을 받아 초기화한다."""
        self.model = model
        self.profile = profile
        self.duration = float(profile["window_seconds"])
        self.threshold = float(profile["threshold"])
        if not math.isfinite(self.duration) or self.duration <= 0 or not 0 <= self.threshold <= 1:
            raise ValueError("테스트 구간 길이와 임계값을 확인하세요.")
        if profile["target_class"] not in model["class_names"]:
            raise ValueError("목표 동작이 모델의 클래스 목록에 없어요.")
        self.reset()

    def reset(self):
        """입력 버퍼와 검출 횟수를 초기화한다."""
        self.samples = deque()
        self.started = None
        self.last = None
        self.last_prediction = -math.inf
        self.last_detection = -math.inf
        self.active = False
        self.count = 0
        self.result = {"message":"3초 동안 동작해 주세요.","scores":{},"predicted":None,"matched":False,"count":0}

    def update(self, sample):
        """관절 표본을 받아 최근 구간의 클래스 점수·목표 검출 여부·누적 횟수를 반환한다.

        sample은 수집기의 camera_time(단조 증가하는 초), image, world, tracked_joints를 사용한다.
        추론은 최대 초당 5회 수행하며, 같은 연속 판정에서는 검출 횟수를 한 번만 증가시킨다.
        """
        now = float(sample["camera_time"])
        if self.last is not None and (now <= self.last or now-self.last > .6):
            previous_count = self.count
            self.reset()
            self.count = previous_count
        self.last = now
        self.started = now if self.started is None else self.started
        self.samples.append(dict(sample))
        while self.samples and self.samples[0]["camera_time"] < now-self.duration:
            self.samples.popleft()
        if now-self.started < self.duration:
            self.result = {**self.result,"message":f"동작 확인 중 {now-self.started:.1f}/{self.duration:g}초","count":self.count}
            return self.result
        if now-self.last_prediction < .2:
            return self.result
        self.last_prediction = now
        # 마지막 표본이 구간 끝에 걸리지 않도록 한 밀리초 뒤를 끝 시각으로 삼는다.
        start = now + .001 - self.duration
        clip = {
            "duration_seconds":self.duration,
            "samples":[{**item,"t_ms":(item["camera_time"]-start)*1000}
                       for item in self.samples if item["camera_time"] >= start],
        }
        try:
            features = extract_features(clip,self.model["preprocessing"])
        except (ValueError,KeyError,TypeError):
            self.active = False
            self.result = {"message":self.tracking_hint(),"scores":{},"predicted":None,"matched":False,"count":self.count}
            return self.result
        probabilities = predict_exported(self.model,features[None,:])[0]
        predicted = self.model["class_names"][int(probabilities.argmax())]
        matched = predicted == self.profile["target_class"] and float(probabilities.max()) >= self.threshold
        if matched and not self.active and now-self.last_detection >= 1.5:
            self.count += 1
            self.last_detection = now
        self.active = matched
        self.result = {
            "message":"목표 동작 감지" if matched else "동작을 확인하고 있어요.",
            "scores":dict(zip(self.model["class_names"],map(float,probabilities))),
            "predicted":predicted,"matched":matched,"count":self.count,
        }
        return self.result

    def tracking_hint(self):
        """모델에 고정한 필수 관절만 오류 안내로 표시한다. 정답 라벨은 참조하지 않는다."""
        settings=self.model['preprocessing']
        if settings.get('version')==3:
            ids=PROFILES[settings['joint_profile']]['joints']
            return ' · '.join(JOINT_NAMES[i] for i in ids)+'이 보이게 해주세요.'
        return '양쪽 어깨와 손목이 보이게 해주세요.' if settings.get('version')==2 else '양쪽 어깨·팔꿈치·손목이 보이게 해주세요.'

    def dispose(self):
        """테스트 종료 시 관절 버퍼를 비운다."""
        self.samples.clear()


# 다른 입력 특징·모델을 지원할 때 이 레지스트리에 새 테스트 어댑터를 등록한다.
TEST_ADAPTERS = {f"gesture_features.extract_features.v{version}": LogisticGestureTest for version in (1,2,3)}


def create_test(model, profile):
    """모델에 기록된 특징 추출기에 맞는 어댑터를 만들어 반환한다."""
    extractor = model.get("feature_extractor")
    if extractor not in TEST_ADAPTERS:
        raise ValueError(f"테스트 어댑터가 준비되지 않았어요: {extractor}")
    return TEST_ADAPTERS[extractor](model,profile)
