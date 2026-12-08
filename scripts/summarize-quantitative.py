"""정량 실험 JSON/CSV를 집계하고 발표용 그래프와 학습 요약을 만든다.

새 학습 없이 기존 모델의 추론 재현과 프로필별 다수 클래스 기준을 확인한다.
가시성 기준에 따른 자료 사용률을 저장하고 matplotlib로 독립 이미지를 만든다.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from gesture_features import PREPROCESSING,extract_features,predict_exported
from gesture_joint_profiles import PROFILES
from gesture_test_runtime import load_model,create_test

ROOT=Path(__file__).resolve().parents[1]
ACCENT='#5942aa';BASE='#a2a6ae'


def write_csv(path,rows):
    """같은 키 순서의 사전 목록을 CSV로 저장한다."""
    with path.open('w',newline='') as stream:
        writer=csv.DictWriter(stream,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)


def save_figure(figure,path):
    """축·단위·범례가 있는 그래프를 독립 PNG로 저장하고 자원을 해제한다."""
    figure.tight_layout();figure.savefig(path,dpi=160);plt.close(figure)


def summarize_training(output):
    """v3 모델 5개의 평가를 재현하고 학습 자료의 최빈 클래스를 같은 test에서 비교한다."""
    summary=[];models=[]
    for name in PROFILES:
        directory=ROOT/f'results/gesture-training/20261208_v3_{name}'
        model=load_model(directory/'model.json');models.append(model)
        metrics=json.loads((directory/'metrics.json').read_text())
        split=json.loads((directory/'split.json').read_text());source=Path(split['input_directory'])
        train=[r for r in split['clips'] if r['split']=='train'];test=[r for r in split['clips'] if r['split']=='test']
        # 기준 클래스는 train의 빈도로만 결정한다. 동률은 이름순으로 고정한다.
        majority=sorted(model['class_names'],key=lambda label:(-sum(r['label']==label for r in train),label))[0]
        expected=[];scores=[]
        for row in test:
            clip=json.loads((source/row['file']).read_text())
            scores.append(predict_exported(model,extract_features(clip,model['preprocessing'])[None,:])[0])
            expected.append(model['class_names'].index(row['label']))
        predicted=np.argmax(scores,axis=1);correct=int((predicted==expected).sum())
        assert correct==metrics['test']['correct']
        for label in model['class_names']:create_test(model,{'target_class':label,'threshold':.8,'window_seconds':3}).dispose()
        matrix=np.array(metrics['test']['confusion_matrix']);diagonal=matrix.diagonal()
        precision=np.divide(diagonal,matrix.sum(axis=0),out=np.zeros(len(matrix)),where=matrix.sum(axis=0)>0)
        recall=diagonal/matrix.sum(axis=1)
        f1=np.divide(2*precision*recall,precision+recall,out=np.zeros(len(matrix)),where=precision+recall>0)
        summary.append({'profile':name,'train':len(train),'validation':metrics['validation_count'],'test':len(test),'correct':correct,
                        'accuracy':correct/len(test),'macro_f1':float(f1.mean()),'majority_label':majority,
                        'majority_correct':sum(r['label']==majority for r in test),'majority_accuracy':sum(r['label']==majority for r in test)/len(test),
                        'best_epoch':metrics['best_epoch'],'epochs_run':metrics['epochs_run']})
    write_csv(output/'training-summary.csv',summary)
    figure,axis=plt.subplots(figsize=(9,4));x=np.arange(len(summary))
    axis.bar(x-.18,[r['majority_accuracy']*100 for r in summary],width=.36,color=BASE,label='Training-majority baseline')
    bars=axis.bar(x+.18,[r['accuracy']*100 for r in summary],width=.36,color=ACCENT,label='v3 logistic regression')
    for bar,row in zip(bars,summary):axis.text(bar.get_x()+bar.get_width()/2,bar.get_height()+1,f"{row['correct']}/{row['test']}",ha='center',fontsize=9)
    axis.set(xticks=x,xticklabels=list(PROFILES),ylabel='Held-out clip accuracy (%)',ylim=(0,110),title='Joint-specific models: same-test baseline comparison')
    axis.legend(fontsize=8);save_figure(figure,output/'training-comparison.png')
    return summary


def sensitivity(output):
    """프로필과 유효 비율을 고정하고 visibility만 바꿔 기존 자료의 통과 수를 센다."""
    rows=[]
    for name,profile in PROFILES.items():
        for label in profile['labels']:
            files=list((ROOT/'data/gestures-party'/label).glob('*/clip_*.json'))
            for visibility in [.4,.55,.7]:
                usable=0
                for path in files:
                    try:extract_features(json.loads(path.read_text()),{**PREPROCESSING,'version':3,'joint_profile':name,'visibility':visibility});usable+=1
                    except (ValueError,KeyError,TypeError):pass
                rows.append({'profile':name,'label':label,'visibility':visibility,'total':len(files),'usable':usable,'rate':usable/len(files)})
    write_csv(output/'visibility-sensitivity.csv',rows)
    figure,axis=plt.subplots(figsize=(8,4))
    for name in PROFILES:
        totals=[]
        for visibility in [.4,.55,.7]:
            items=[r for r in rows if r['profile']==name and r['visibility']==visibility]
            totals.append(100*sum(r['usable'] for r in items)/sum(r['total'] for r in items))
        axis.plot([.4,.55,.7],totals,marker='o',label=name)
    axis.set(xlabel='Required-joint visibility threshold',ylabel='Accepted clips within profile (%)',ylim=(0,105),xticks=[.4,.55,.7],title='Input coverage sensitivity (not classification accuracy)')
    axis.legend(fontsize=8);save_figure(figure,output/'visibility-sensitivity.png')


def plot_random(output):
    """측정한 주사위 빈도와 균등/가중 추첨 지표를 이론선·신뢰구간과 함께 그린다."""
    metrics=json.loads((output/'random/metrics.json').read_text())
    figure,axis=plt.subplots(figsize=(8,4));x=np.arange(1,7)
    for i,row in enumerate(metrics['dice']):axis.bar(x+(i-1)*.24,np.array(row['counts'])/row['n']*100,.24,label=f"N={row['n']:,}")
    axis.axhline(100/6,color='#25232b',linestyle='--',label='Theory: 1/6')
    axis.set(xlabel='Die face',ylabel='Observed proportion (%)',xticks=x,ylim=(0,21),title='crypto.randomInt(1,7): die distribution')
    axis.legend(fontsize=8);save_figure(figure,output/'die-distribution.png')
    figure,axes=plt.subplots(1,3,figsize=(12,4))
    for axis,key,title,unit,scale in zip(axes,['repeat_rate','unique20','restricted_all_at'],['Consecutive repeats','Unique games in first 20 draws','Draws to cover all 10 games'],['Rate (%)','Games (count)','Draws (count)'],[100,1,1]):
        means=[metrics['selection'][m][key]['mean']*scale for m in ['uniform','weighted']]
        errors=[(metrics['selection'][m][key]['ci95_high']-metrics['selection'][m][key]['mean'])*scale for m in ['uniform','weighted']]
        axis.bar(['Uniform','Weighted'],means,yerr=errors,capsize=4,color=[BASE,ACCENT])
        axis.set(title=title,ylabel=unit,ylim=(0,max(means)*1.23))
        for i,v in enumerate(means):axis.text(i,v+max(means)*.04,f'{v:.2f}',ha='center')
    figure.suptitle('1,000 series per method × 100 draws; error bars: mean 95% CI',fontsize=11)
    save_figure(figure,output/'selection-comparison.png')


def plot_rule(output):
    """같은 13개 구간의 규칙/학습 모델 비교를 분모와 함께 그린다."""
    m=json.loads((output/'dice-recognition-diagnostic/metrics.json').read_text())
    figure,axis=plt.subplots(figsize=(7,4));keys=['accuracy','recall','false_positive_rate'];x=np.arange(3)
    for i,(name,title) in enumerate([('rule','Rule'),('learned','Learned')]):
        vals=[100*m['test'][name][k] for k in keys];axis.bar(x+(i-.5)*.36,vals,.36,label=title,color=[BASE,ACCENT][i])
    axis.set(xticks=x,xticklabels=['Accuracy (N=13)','Throw recall (N=4)','False positives (N=9)'],ylabel='Rate (%)',ylim=(0,110),title='Offline dice comparison: low-ready pose missing in 4 throws')
    axis.legend();save_figure(figure,output/'dice-rule-comparison.png')


def plot_coverage(output):
    """같은 원본의 v1/v2/v3 통과 개수 CSV를 동작별 사용률 그래프로 그린다."""
    with (ROOT/'results/evaluation/joint-coverage.csv').open() as stream:rows=list(csv.DictReader(stream))
    labels=['tilt_left','tilt_right','right_chop','alternate_mine']
    selected=[next(r for r in rows if r['label']==label) for label in labels]
    figure,axis=plt.subplots(figsize=(9,4));x=np.arange(len(labels))
    for i,(key,label,color) in enumerate([('v1_all_six','v1: all 6 joints','#d2d3d8'),('v2_shoulders_wrists','v2: shoulders + wrists',BASE),('v3_required_joints','v3: required profile',ACCENT)]):
        values=[100*int(r[key])/int(r['total']) for r in selected]
        bars=axis.bar(x+(i-1)*.24,values,.24,label=label,color=color)
        for bar,r in zip(bars,selected):axis.text(bar.get_x()+bar.get_width()/2,bar.get_height()+1,f"{r[key]}/{r['total']}",ha='center',fontsize=8)
    axis.set(xticks=x,xticklabels=labels,ylabel='Accepted clips (%)',ylim=(0,112),title='Same raw data: required-joint coverage (not accuracy)')
    axis.legend(fontsize=8,loc='upper right');save_figure(figure,output/'joint-coverage-comparison.png')


def main():
    """기존 실험 출력을 검사·집계해 그래프를 저장한다. 학습은 실행하지 않는다."""
    parser=argparse.ArgumentParser();parser.add_argument('--run-dir',type=Path,required=True);args=parser.parse_args()
    plt.rcParams.update({'axes.spines.top':False,'axes.spines.right':False,'font.size':10})
    summary=summarize_training(args.run_dir);sensitivity(args.run_dir);plot_random(args.run_dir);plot_rule(args.run_dir);plot_coverage(args.run_dir)
    print(json.dumps(summary,indent=2))


if __name__=='__main__':main()
