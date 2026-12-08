"""수집 JSON의 상체 관절 시계열을 분류 특징과 모델 예측으로 변환한다.

학습 스크립트가 호출한다. 영상 좌표를 어깨 중심·어깨 너비로 정규화하고,
실제 시각에 맞춰 보간한 양손 궤적에서 v1 움직임 특징 16개, v2 어깨 경사·충전·방향 특징을 포함한 22개를 계산한다. v3은 고정 관절 프로필의 특징만 계산한다.
"""

import numpy as np
from gesture_joint_profiles import profile_names, extract_profile

PREPROCESSING = {
    "version": 1, "visibility": .55, "minimum_valid_fraction": .5,
    "minimum_valid_samples": 5, "resample_count": 31, "smoothing_window": 3,
    "reversal_step": .03,
}
JOINT_IDS = (11, 12, 13, 14, 15, 16)
FEATURE_NAMES = [
    "left_y_range", "right_y_range", "left_y_std", "right_y_std",
    "left_y_mean_speed", "right_y_mean_speed", "left_y_reversals", "right_y_reversals",
    "vertical_correlation", "mean_vertical_difference", "mean_hand_distance",
    "left_mean_height", "right_mean_height", "left_x_range", "right_x_range",
    "valid_sample_fraction",
]


EXTRA_FEATURE_NAMES = ["shoulder_tilt_mean", "shoulder_tilt_std", "hand_distance_range",
                       "hand_distance_speed", "left_height_change", "right_height_change"]


def feature_names(version=1, profile=None):
    """전처리 버전의 특징 순서를 반환한다. v1 주사위 모델과 호환성을 유지한다."""
    if version == 3:
        return profile_names(profile)
    if version not in (1, 2):
        raise ValueError("지원하지 않는 특징 버전입니다.")
    return FEATURE_NAMES + (EXTRA_FEATURE_NAMES if version == 2 else [])


def extract_features(clip, settings=None):
    """구간 JSON에서 float32 특징 벡터를 반환한다.

    Args:
        clip: samples, duration_seconds가 있는 수집 구간 dict.
        settings: 모델에 저장한 전처리 설정. 생략하면 PREPROCESSING을 쓴다.
    Raises:
        ValueError: 시각·기간이 잘못됐거나 추적된 관절 표본이 부족하다.
    """
    settings = PREPROCESSING if settings is None else settings
    if settings.get("version") == 3:
        return extract_profile(clip, settings)
    duration = float(clip["duration_seconds"])
    samples = clip["samples"]
    if not np.isfinite(duration) or duration <= 0 or not samples:
        raise ValueError("구간 길이와 표본을 확인하세요.")
    times, points = [], []
    previous = -1.0
    for sample in samples:
        timestamp = float(sample["t_ms"])
        if not np.isfinite(timestamp) or timestamp < 0 or timestamp >= duration * 1000:
            raise ValueError("표본 시각이 구간 범위를 벗어났어요.")
        if timestamp <= previous:
            raise ValueError("표본 시각은 증가해야 해요.")
        previous = timestamp
        joints = {joint["id"]: joint for joint in sample["image"]}
        if not all(index in joints for index in JOINT_IDS):
            continue
        xy = np.array([[joints[index]["x"], joints[index]["y"]] for index in JOINT_IDS], dtype=float)
        visibility = np.array([joints[index]["visibility"] for index in JOINT_IDS], dtype=float)
        if not np.isfinite(xy).all() or not np.isfinite(visibility).all():
            continue
        required = [0,1,4,5] if settings.get("version",1)==2 else list(range(6))
        if (visibility[required] < settings["visibility"]).any():
            continue
        if np.linalg.norm(xy[0] - xy[1]) < 1e-4:
            continue
        times.append(timestamp / 1000)
        points.append(xy)
    valid_fraction = len(times) / len(samples)
    if len(times) < settings["minimum_valid_samples"] or valid_fraction < settings["minimum_valid_fraction"]:
        raise ValueError(f"유효 관절 표본 부족 ({len(times)}/{len(samples)})")
    points = np.array(points)
    shoulder_width = np.median(np.linalg.norm(points[:, 0] - points[:, 1], axis=1))
    center = (points[:, 0] + points[:, 1]) / 2
    wrists = (points[:, 4:6] - center[:, None, :]) / shoulder_width
    grid = np.linspace(0, duration, settings["resample_count"])
    sampled = np.empty((len(grid), 2, 2))
    for hand in range(2):
        for axis in range(2):
            sampled[:, hand, axis] = np.interp(grid, times, wrists[:, hand, axis])
    window = settings["smoothing_window"]
    padding = window // 2
    for hand in range(2):
        for axis in range(2):
            values = np.pad(sampled[:, hand, axis], (padding, padding), mode="edge")
            sampled[:, hand, axis] = np.convolve(values, np.ones(window) / window, mode="valid")
    x, height = sampled[:, :, 0], -sampled[:, :, 1]
    ranges = np.ptp(height, axis=0)
    deviations = np.std(height, axis=0)
    speed = np.abs(np.diff(height, axis=0)).sum(axis=0) / duration
    reversals = []
    for hand in range(2):
        steps = np.diff(height[:, hand])
        signs = np.sign(steps[np.abs(steps) >= settings["reversal_step"]])
        reversals.append(np.count_nonzero(np.diff(signs)))
    correlation = 0.0
    if np.all(deviations > 1e-6):
        correlation = float(np.corrcoef(height.T)[0, 1])
    features = [
        *ranges, *deviations, *speed, *reversals, correlation,
        np.abs(height[:, 0] - height[:, 1]).mean(),
        np.linalg.norm(sampled[:, 0] - sampled[:, 1], axis=1).mean(),
        *height.mean(axis=0), *np.ptp(x, axis=0), valid_fraction,
    ]
    if settings.get("version", 1) == 2:
        # 영상 +y는 아래쪽. 오른쪽/왼쪽 어깨 높이 차이의 부호를 보존한다.
        tilt = (points[:, 1, 1] - points[:, 0, 1]) / shoulder_width
        distances = np.linalg.norm(sampled[:, 0] - sampled[:, 1], axis=1)
        features.extend([tilt.mean(), tilt.std(), np.ptp(distances),
                         np.abs(np.diff(distances)).sum()/duration,
                         *(height[-1]-height[0])])
    feature_names(settings.get("version", 1))
    features = np.asarray(features, dtype=np.float32)
    if not np.isfinite(features).all():
        raise ValueError("유한한 특징값을 계산하지 못했어요.")
    return features


def predict_exported(model, features):
    """내보낸 모델 JSON과 특징 행렬로 클래스별 softmax 점수를 반환한다.

    features는 (구간 수, 특징 수) 배열이다. 정규화는 학습 세트 통계를 재사용한다.
    """
    if model["schema_version"] != 1 or model["feature_names"] != feature_names(model["preprocessing"].get("version", 1), model["preprocessing"].get("joint_profile")):
        raise ValueError("모델 스키마와 특징 순서를 확인하세요.")
    standardized = (np.asarray(features) - np.asarray(model["mean"])) / np.asarray(model["scale"])
    logits = standardized @ np.asarray(model["weights"]).T + np.asarray(model["bias"])
    logits -= logits.max(axis=1, keepdims=True)
    probabilities = np.exp(logits)
    return probabilities / probabilities.sum(axis=1, keepdims=True)
