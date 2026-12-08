"""기존 주사위 모델과 실제 게임 규칙을 같은 평가 구간에서 이진 비교한다.

임계값은 validation에서만 고르고 test로 다시 조정하지 않는다. 원본은 읽기 전용이다.
Node에는 임시 JSON으로 좌표를 넘기고 결과에는 좌표를 남기지 않는다. 재학습하지 않는다.
"""
import argparse
import csv
import json
from pathlib import Path
import subprocess
import tempfile
import numpy as np
from gesture_features import extract_features,predict_exported
from gesture_test_runtime import load_model

ROOT=Path(__file__).resolve().parents[1]


def binary_metrics(truth,guess):
    """이진 정답과 예측으로 TP/FP/FN/TN, 비율과 분모를 반환한다."""
    tp=sum(a and b for a,b in zip(truth,guess));fp=sum(not a and b for a,b in zip(truth,guess))
    fn=sum(a and not b for a,b in zip(truth,guess));tn=sum(not a and not b for a,b in zip(truth,guess))
    recall=tp/(tp+fn) if tp+fn else 0;specificity=tn/(tn+fp) if tn+fp else 0
    return {'n':len(truth),'tp':tp,'fp':fp,'fn':fn,'tn':tn,'accuracy':(tp+tn)/len(truth),
            'recall':recall,'false_positive_rate':1-specificity,'balanced_accuracy':(recall+specificity)/2}


def main():
    """기존 모델의 검증/평가 구간을 읽어 검증에서 정한 임계값과 규칙 비교를 저장한다."""
    parser=argparse.ArgumentParser(description='규칙/학습 모델의 동일 구간 비교 — 학습 없음')
    parser.add_argument('--model-dir',type=Path,default=ROOT/'results/gesture-training/20261201_185928_a219755f')
    parser.add_argument('--output-dir',type=Path,required=True)
    args=parser.parse_args()
    model=load_model(args.model_dir/'model.json');index=model['class_names'].index('dice_throw')
    manifest=json.loads((args.model_dir/'split.json').read_text());source=Path(manifest['input_directory'])
    rows=[];raw=[]
    for item in manifest['clips']:
        if item['split'] not in ('validation','test'):continue
        clip=json.loads((source/item['file']).read_text())
        scores=predict_exported(model,extract_features(clip,model['preprocessing'])[None,:])[0]
        rows.append({**item,'truth':item['label']=='dice_throw','dice_probability':float(scores[index])})
        raw.append({'file':item['file'],'clip':clip})
    with tempfile.TemporaryDirectory() as temporary:
        path=Path(temporary)/'input.json';path.write_text(json.dumps(raw))
        result=subprocess.run(['node','scripts/replay-dice-rule.mjs',str(path)],cwd=ROOT,check=True,capture_output=True,text=True)
        rules={r['file']:r for r in json.loads(result.stdout)}
    validation=[r for r in rows if r['split']=='validation'];test=[r for r in rows if r['split']=='test']
    choices=[{'threshold':t,**binary_metrics([r['truth'] for r in validation],[r['dice_probability']>=t for r in validation])} for t in [.5,.6,.7,.8,.9,.95]]
    chosen=max(choices,key=lambda r:(r['balanced_accuracy'],r['threshold']))
    threshold=chosen['threshold']
    for row in rows:
        row['learned_detected']=row['dice_probability']>=threshold
        rule=rules[row['file']];row['rule_detected']=rule['detected'];row['tracked_frames']=rule['tracked'];row['total_frames']=rule['total'];row['low_ready_frames']=rule['lowReadyFrames']
    truth=[r['truth'] for r in test]
    metrics={'scope':'retrospective held-out clip replay; not continuous webcam test',
             'model':str(args.model_dir),'source_split':str(args.model_dir/'split.json'),
             'threshold_selection':'maximize validation balanced accuracy; highest threshold wins ties',
             'threshold':threshold,'validation_choices':choices,
             'test':{method:binary_metrics(truth,[r[key] for r in test]) for method,key in [('rule','rule_detected'),('learned','learned_detected')]},
             'unprocessed_test_clips':0,'rule_definition':'any complete frame within clip; reset per clip',
             'learned_definition':'whole 3-second clip P(dice)>=validation threshold',
             'latency_measured':False}
    args.output_dir.mkdir(parents=True,exist_ok=False)
    (args.output_dir/'metrics.json').write_text(json.dumps(metrics,ensure_ascii=False,indent=2)+'\n')
    with (args.output_dir/'predictions.csv').open('w',newline='') as stream:
        writer=csv.DictWriter(stream,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)
    print(json.dumps(metrics['test'],indent=2));print('validation threshold',threshold)


if __name__=='__main__':main()
