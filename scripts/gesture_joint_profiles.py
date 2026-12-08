"""동작별 학습/추론에 공통으로 쓰는 고정 관절 프로필과 v3 특징.

정답 라벨로 관절을 고르지 않는다. 실행 전에 프로필을 고정해 같은 관절로
학습·추론한다. 여러 프로필의 점수는 직접 비교하거나 자동 합성하지 않는다.
"""
import numpy as np

PROFILES = {
    'shoulders': {'title':'어깨 기울임','joints':[11,12], 'labels':['tilt_left','tilt_right','idle','other']},
    'left_arm': {'title':'왼팔 올림','joints':[11,12,13], 'labels':['left_raise','idle','other']},
    'right_arm': {'title':'오른팔 올림·내려치기','joints':[11,12,14], 'labels':['right_raise','right_chop','idle','other']},
    'upper_body': {'title':'양팔 자세·교대 채굴','joints':[11,12,13,14], 'labels':['both_raise','arms_spread','alternate_mine','idle','other']},
    'hands': {'title':'양손 모으기·벌리기','joints':[11,12,15,16], 'labels':['snow_charge','idle','other']},
}
JOINT_NAMES={11:'왼쪽 어깨',12:'오른쪽 어깨',13:'왼쪽 팔꿈치',14:'오른쪽 팔꿈치',15:'왼쪽 손목',16:'오른쪽 손목'}


def profile_names(profile):
    """고정 프로필의 특징 순서를 반환한다. 누락 관절을 0으로 채우지 않는다."""
    if profile not in PROFILES:raise ValueError('지원하지 않는 관절 프로필입니다.')
    joints=PROFILES[profile]['joints']
    names=['shoulder_tilt_mean','shoulder_tilt_std','shoulder_tilt_change','valid_sample_fraction']
    for joint in joints[2:]:
        names += [f'joint_{joint}_{stat}' for stat in ('x_mean','height_mean','x_range','height_range','height_std','height_change','height_speed')]
    return names


def extract_profile(clip,settings):
    """프로필의 필수 관절만 검사하고 어깨 중심/폭 정규화 특징을 반환한다.

    settings에는 joint_profile, visibility, 최소 표본/비율, 보간 개수가 필요하다.
    시각 오류·필수 관절 미검출은 ValueError이며 사용하지 않는 관절은 무시한다.
    """
    profile=settings['joint_profile'];ids=PROFILES[profile]['joints']
    duration=float(clip['duration_seconds']);samples=clip['samples']
    if not np.isfinite(duration) or duration<=0 or not samples:raise ValueError('구간 길이/표본 오류')
    times=[];points=[];previous=-1
    for sample in samples:
        timestamp=float(sample['t_ms'])
        if not np.isfinite(timestamp) or not 0<=timestamp<duration*1000 or timestamp<=previous:raise ValueError('표본 시각 오류')
        previous=timestamp
        js={p['id']:p for p in sample['image']}
        if not all(i in js for i in ids):continue
        xy=np.array([[js[i]['x'],js[i]['y']] for i in ids],dtype=float)
        visibility=np.array([js[i]['visibility'] for i in ids],dtype=float)
        if not np.isfinite(xy).all() or not np.isfinite(visibility).all() or (visibility<settings['visibility']).any():continue
        if np.linalg.norm(xy[0]-xy[1])<1e-4:continue
        times.append(timestamp/1000);points.append(xy)
    fraction=len(times)/len(samples)
    if len(times)<settings['minimum_valid_samples'] or fraction<settings['minimum_valid_fraction']:
        raise ValueError(f'필수 관절 표본 부족 ({len(times)}/{len(samples)})')
    points=np.array(points);width=np.median(np.linalg.norm(points[:,0]-points[:,1],axis=1))
    grid=np.linspace(0,duration,settings['resample_count'])
    tilt=np.interp(grid,times,(points[:,1,1]-points[:,0,1])/width)
    result=[tilt.mean(),tilt.std(),tilt[-1]-tilt[0],fraction]
    center=(points[:,0]+points[:,1])/2
    for index in range(2,len(ids)):
        normalized=(points[:,index]-center)/width
        x=np.interp(grid,times,normalized[:,0]);height=np.interp(grid,times,-normalized[:,1])
        result += [x.mean(),height.mean(),np.ptp(x),np.ptp(height),height.std(),height[-1]-height[0],np.abs(np.diff(height)).sum()/duration]
    return np.asarray(result,dtype=np.float32)
