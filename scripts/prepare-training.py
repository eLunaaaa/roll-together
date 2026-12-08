"""관절 프로필별 기존 데이터 품질만 검사하고, 나중에 사용할 학습 계획 JSON을 저장한다.

학습기·PyTorch를 호출하지 않으며 가중치·정확도·모델을 생성하지 않는다. 원본 좌표는 읽기만 한다.
"""
import argparse
from datetime import datetime,timezone,timedelta
import json
import shlex
from pathlib import Path
from gesture_features import PREPROCESSING,extract_features,feature_names
from gesture_joint_profiles import PROFILES

ROOT=Path(__file__).resolve().parents[1]


def inspect_profiles(directory):
    """고정 프로필의 대상 라벨별 사용 가능/제외 개수와 이유를 반환한다. 학습은 하지 않는다."""
    profiles={}
    for name,profile in PROFILES.items():
        settings={**PREPROCESSING,'version':3,'joint_profile':name}
        rows={label:{'total':0,'usable':0,'rejected':[]} for label in profile['labels']}
        for label,row in rows.items():
            for path in sorted((directory/label).glob('*/clip_*.json')):
                if path.name.endswith('.tmp.json'):continue
                row['total']+=1
                try:
                    clip=json.loads(path.read_text(encoding='utf-8'))
                    if clip.get('schema_version')!=1 or clip.get('label')!=label:raise ValueError('라벨/스키마 불일치')
                    extract_features(clip,settings);row['usable']+=1
                except (ValueError,KeyError,TypeError,OSError) as error:
                    row['rejected'].append({'file':str(path.relative_to(directory)),'reason':str(error)})
        profiles[name]={'joints':profile['joints'],'feature_names':feature_names(3,name),'labels':rows,
                        'ready':all(row['usable']>=5 for row in rows.values()),
                        'future_command':f'.venv-gesture/bin/python scripts/train-gestures.py --data-dir {shlex.quote(str(directory))} --feature-version 3 --joint-profile {name} --device mps'}
    return profiles


def main():
    """경로 입력을 받아 품질 검사 JSON만 새 폴더에 저장한다. 학습 실행 경로는 없다."""
    parser=argparse.ArgumentParser(description='관절별 학습 준비 검사 — 학습 실행 없음')
    parser.add_argument('--data-dir',type=Path,default=ROOT/'data/gestures-party')
    parser.add_argument('--output-dir',type=Path)
    args=parser.parse_args()
    if not args.data_dir.is_dir():parser.error('좌표 데이터 폴더를 찾을 수 없어요.')
    stamp=datetime.now(timezone(timedelta(hours=9))).strftime('%Y%m%d_%H%M%S')
    output=args.output_dir or ROOT/'results/gesture-preparation'/stamp
    profiles=inspect_profiles(args.data_dir)
    output.mkdir(parents=True,exist_ok=False)
    report={'training_executed':False,'input_directory':str(args.data_dir.resolve()),'profiles':profiles}
    (output/'preflight.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    for name,profile in profiles.items():
        print(name,'준비 가능' if profile['ready'] else '자료 부족', {label:row['usable'] for label,row in profile['labels'].items()})
    print('학습 실행 없음 · 검사 결과:',output)


if __name__=='__main__':main()
