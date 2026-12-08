"""관절 좌표 JSON을 읽어 Mac GPU에서 다중 클래스 로지스틱 회귀를 학습한다.

구간별 특징 추출 → 라벨별 시간순 60/20/20 분리 → 학습 데이터로 표준화 →
검증 손실로 모델 선택 → 최종 평가 → 가중치 JSON·평가·그래프 저장을 수행한다.
v3는 --joint-profile로 관절·대상 클래스를 고정한다. 다른 프로필의 입력을 혼합하지 않는다.
실행은 README의 '동작 분류 모델 학습'을 따른다.
"""

import argparse
import csv
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sys
import uuid

try:
    import numpy as np
    import torch
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.font_manager import FontProperties
except ImportError:
    raise SystemExit("학습 의존성을 설치해 주세요. README의 동작 분류 모델 학습을 확인하세요.")

from gesture_features import FEATURE_NAMES, PREPROCESSING, feature_names, extract_features, predict_exported

from gesture_joint_profiles import PROFILES

ROOT = Path(__file__).resolve().parents[1]


def parse_arguments():
    """입력 폴더·학습 장치·최대 epoch 등 실행 옵션을 읽고 입력 범위를 검증한다."""
    parser = argparse.ArgumentParser(description="관절 좌표로 게임 동작 분류기를 학습합니다.")
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data" / "gestures")
    parser.add_argument("--output-dir", type=Path, help="새 결과 폴더. 생략하면 날짜별 폴더를 만듭니다.")
    parser.add_argument("--device", choices=["auto", "mps", "cpu"], default="auto")
    parser.add_argument("--epochs", type=int, default=500)
    parser.add_argument("--learning-rate", type=float, default=.03)
    parser.add_argument("--feature-version", type=int, choices=[1,2,3], default=1)
    parser.add_argument("--joint-profile", choices=list(PROFILES), help="v3 학습/추론에서 고정할 관절과 대상 클래스")
    parser.add_argument("--exclude-label", action="append", default=[], help="학습 불가 라벨을 명시적으로 제외한다. 원본 파일은 보존한다.")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    if args.epochs < 1 or not np.isfinite(args.learning_rate) or args.learning_rate <= 0:
        parser.error("epoch와 학습률은 양수여야 합니다.")
    if (args.feature_version == 3) != bool(args.joint_profile):
        parser.error("v3과 --joint-profile을 함께 지정하세요.")
    return args


def choose_device(requested):
    """auto는 사용 가능한 MPS를 우선한다. 명시한 mps가 불가능하면 원인을 알려준다."""
    available = torch.backends.mps.is_available()
    if requested == "mps" and not available:
        raise ValueError("MPS GPU를 사용할 수 없어요. macOS와 PyTorch 설치를 확인하거나 --device cpu를 사용하세요.")
    return torch.device("mps" if requested != "cpu" and available else "cpu")


def load_dataset(directory, settings=None, excluded=()):
    """라벨 폴더의 clip JSON을 읽고 특징·출처 목록과 제외 이유를 반환한다.

    손상 파일은 원인과 함께 제외한다. 각 라벨은 분리를 위해 유효 구간 5개 이상이 필요하다.
    동일 구간의 프레임은 항상 한 세트에 속한다. settings의 v3 joint_profile이면
    해당 프로필 클래스만 읽으며 모든 대상 클래스에 최소 5개가 있는지 검사한다.
    """
    records, rejected = [], []
    for path in sorted(directory.glob("*/*/clip_*.json")):
        relative = path.relative_to(directory).as_posix()
        try:
            clip = json.loads(path.read_text(encoding="utf-8"))
            label = path.relative_to(directory).parts[0]
            if clip.get("schema_version") != 1 or clip.get("label") != label:
                raise ValueError("스키마 버전 또는 폴더와 라벨이 일치하지 않아요.")
            if settings and settings.get("version")==3 and label not in PROFILES[settings["joint_profile"]]["labels"]:
                continue
            if label in excluded:
                raise ValueError("이번 실행에서 명시적으로 제외한 동작")
            features = extract_features(clip, settings)
            records.append({
                "file": relative, "label": label, "features": features,
                "order": (str(clip["started_at"]), relative),
            })
        except (ValueError, KeyError, TypeError, OSError) as error:
            rejected.append({"file": relative, "reason": str(error)})
    for rejection in rejected:
        print(f"제외: {rejection['file']} · {rejection['reason']}")
    labels = sorted({record["label"] for record in records})
    if len(labels) < 2:
        raise ValueError(f"유효한 라벨이 2개 이상 필요해요. 입력 폴더: {directory} · 제외 구간 {len(rejected)}개")
    expected=PROFILES[settings["joint_profile"]]["labels"] if settings and settings.get("version")==3 else labels
    for label in expected:
        count = sum(record["label"] == label for record in records)
        if count < 5:
            raise ValueError(f"{label}: 유효 구간 {count}개로 분리할 수 없어요. 제외 파일과 관절 추적 상태를 확인하세요.")
    for label in labels:
        ordered = sorted((record for record in records if record["label"] == label), key=lambda record: record["order"])
        train_end = int(len(ordered) * .6)
        validation_end = train_end + max(1, int(len(ordered) * .2))
        for index, record in enumerate(ordered):
            record["split"] = "train" if index < train_end else "validation" if index < validation_end else "test"
    return records, labels, rejected


def make_split(records, labels, split):
    """분할 이름에 해당하는 특징 행렬과 정수 클래스 정답을 만든다."""
    selected = [record for record in records if record["split"] == split]
    return (
        np.stack([record["features"] for record in selected]),
        np.array([labels.index(record["label"]) for record in selected], dtype=np.int64),
    )


def train_model(x_train, y_train, x_validation, y_validation, class_count, args, device):
    """Linear + CrossEntropyLoss로 로지스틱 회귀를 학습하고 최저 검증 손실 상태를 반환한다.

    은닉층은 없다. MPS에는 float32 입력과 모델을 올린다. 최종 평가 데이터는 받지 않는다.
    """
    torch.manual_seed(args.seed)
    model = torch.nn.Linear(x_train.shape[1], class_count).to(device)
    optimizer = torch.optim.Adam(model.parameters(), lr=args.learning_rate, weight_decay=.001)
    criterion = torch.nn.CrossEntropyLoss()
    train_x = torch.as_tensor(x_train, dtype=torch.float32, device=device)
    train_y = torch.as_tensor(y_train, dtype=torch.long, device=device)
    validation_x = torch.as_tensor(x_validation, dtype=torch.float32, device=device)
    validation_y = torch.as_tensor(y_validation, dtype=torch.long, device=device)
    history, best_state = [], None
    best_loss, best_epoch = float("inf"), 0
    for epoch in range(1, args.epochs + 1):
        model.train()
        optimizer.zero_grad(set_to_none=True)
        loss = criterion(model(train_x), train_y)
        loss.backward()
        optimizer.step()
        model.eval()
        with torch.no_grad():
            train_logits, validation_logits = model(train_x), model(validation_x)
            train_loss = criterion(train_logits, train_y).item()
            validation_loss = criterion(validation_logits, validation_y).item()
            train_accuracy = (train_logits.argmax(1) == train_y).float().mean().item()
            validation_accuracy = (validation_logits.argmax(1) == validation_y).float().mean().item()
        history.append({
            "epoch": epoch, "train_loss": train_loss, "validation_loss": validation_loss,
            "train_accuracy": train_accuracy, "validation_accuracy": validation_accuracy,
        })
        if validation_loss < best_loss - 1e-6:
            best_loss, best_epoch = validation_loss, epoch
            best_state = {name: tensor.detach().cpu().clone() for name, tensor in model.state_dict().items()}
        if epoch == 1 or epoch % 25 == 0:
            print(f"epoch {epoch} · train {train_loss:.4f} · validation {validation_loss:.4f} · accuracy {validation_accuracy:.1%}")
        if epoch - best_epoch >= 80:
            break
    model.load_state_dict(best_state)
    model.eval()
    return model, history, best_epoch


def evaluate(labels, truth, probabilities):
    """정답과 클래스별 점수에서 정답 수·혼동행렬·클래스별 재현율을 계산한다."""
    predicted = probabilities.argmax(axis=1)
    matrix = np.zeros((len(labels), len(labels)), dtype=int)
    for actual, guess in zip(truth, predicted):
        matrix[actual, guess] += 1
    return {
        "count": len(truth), "correct": int((predicted == truth).sum()),
        "accuracy": float((predicted == truth).mean()),
        "confusion_matrix": matrix.tolist(),
        "recall": {label: float(matrix[index, index] / matrix[index].sum()) for index, label in enumerate(labels)},
    }


def write_json(path, value):
    """모델과 결과를 JSON으로 저장한다. NaN 등 유한하지 않은 값은 오류로 처리한다."""
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def save_plots(directory, history, metrics, labels):
    """학습·검증 손실과 최종 평가 혼동행렬을 축·범례가 있는 PNG로 저장한다."""
    figure, axis = plt.subplots(figsize=(7, 4))
    axis.plot([row["epoch"] for row in history], [row["train_loss"] for row in history], label="Train")
    axis.plot([row["epoch"] for row in history], [row["validation_loss"] for row in history], label="Validation")
    axis.set(xlabel="Epoch", ylabel="Cross-entropy loss")
    axis.legend()
    figure.tight_layout()
    figure.savefig(directory / "learning-curve.png", dpi=150)
    plt.close(figure)
    matrix = np.array(metrics["confusion_matrix"])
    figure, axis = plt.subplots(figsize=(6, 5))
    image = axis.imshow(matrix, cmap="Blues", vmin=0)
    ticks = labels
    axis.set(xticks=range(len(labels)), yticks=range(len(labels)), xticklabels=ticks, yticklabels=ticks,
             xlabel="Predicted class", ylabel="Actual class")
    font_candidates = [
        "/System/Library/Fonts/AppleSDGothicNeo.ttc", "C:/Windows/Fonts/malgun.ttf",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    ]
    font_path = next((path for path in font_candidates if Path(path).exists()), None)
    if font_path:
        font = FontProperties(fname=font_path)
        for tick in [*axis.get_xticklabels(), *axis.get_yticklabels()]:
            tick.set_fontproperties(font)
    plt.setp(axis.get_xticklabels(), rotation=20, ha="right")
    for row in range(len(labels)):
        for column in range(len(labels)):
            color = "white" if matrix[row, column] > matrix.max() / 2 else "black"
            axis.text(column, row, str(matrix[row, column]), ha="center", va="center", color=color)
    figure.colorbar(image, ax=axis, label="Clips")
    figure.tight_layout()
    figure.savefig(directory / "confusion-matrix.png", dpi=150)
    plt.close(figure)


def main():
    """데이터를 분리하고 GPU에서 학습한 뒤 브라우저용 JSON·평가·그래프를 저장한다."""
    args = parse_arguments()
    device = choose_device(args.device)
    print(f"학습 장치: {device} · PyTorch {torch.__version__}")
    settings = {**PREPROCESSING, "version": args.feature_version, **({"joint_profile":args.joint_profile} if args.joint_profile else {})}
    names = feature_names(args.feature_version, args.joint_profile)
    records, labels, rejected = load_dataset(args.data_dir, settings, args.exclude_label)
    train_x, train_y = make_split(records, labels, "train")
    validation_x, validation_y = make_split(records, labels, "validation")
    test_x, test_y = make_split(records, labels, "test")
    mean = train_x.mean(axis=0)
    scale = train_x.std(axis=0)
    scale[scale < 1e-6] = 1
    print(f"클래스: {labels} · 학습 {len(train_y)} / 검증 {len(validation_y)} / 평가 {len(test_y)} · 제외 {len(rejected)}")
    model, history, best_epoch = train_model(
        (train_x - mean) / scale, train_y, (validation_x - mean) / scale,
        validation_y, len(labels), args, device,
    )
    exported = {
        "schema_version": 1, "model_type": "multinomial_logistic_regression",
        "feature_extractor": f"gesture_features.extract_features.v{args.feature_version}",
        "input_coordinates": "image_xy",
        "input_joints": PROFILES[args.joint_profile]["joints"] if args.joint_profile else [11, 12, 13, 14, 15, 16],
        "class_names": labels, "feature_names": names, "preprocessing": settings,
        "mean": mean.tolist(), "scale": scale.tolist(),
        "weights": model.weight.detach().cpu().tolist(), "bias": model.bias.detach().cpu().tolist(),
        "training_device": str(device), "best_epoch": best_epoch,
    }
    test_probabilities = predict_exported(exported, test_x)
    with torch.no_grad():
        torch_probabilities = model(torch.as_tensor((test_x - mean) / scale, dtype=torch.float32, device=device)).softmax(1).cpu().numpy()
    if not np.allclose(test_probabilities, torch_probabilities, atol=2e-4, rtol=2e-4):
        raise RuntimeError("내보낸 모델과 PyTorch 추론 결과가 일치하지 않아요.")
    metrics = {
        "scope": "single-developer fixed-camera demo",
        "excluded_labels": args.exclude_label, "feature_version": args.feature_version,
        "device": str(device), "torch_version": torch.__version__, "seed": args.seed,
        "best_epoch": best_epoch, "epochs_run": len(history),
        "learning_rate": args.learning_rate, "weight_decay": .001,
        "class_names": labels, "train_count": len(train_y), "validation_count": len(validation_y),
        "validation": evaluate(labels, validation_y, predict_exported(exported, validation_x)),
        "test": evaluate(labels, test_y, test_probabilities),
        "rejected": rejected,
    }
    stamp = datetime.now(timezone(timedelta(hours=9))).strftime("%Y%m%d_%H%M%S")
    output = args.output_dir or ROOT / "results" / "gesture-training" / (stamp + "_" + uuid.uuid4().hex[:8])
    output.mkdir(parents=True, exist_ok=False)
    write_json(output / "model.json", exported)
    write_json(output / "metrics.json", metrics)
    manifest = [{key: record[key] for key in ("file", "label", "split")} for record in records]
    write_json(output / "split.json", {"input_directory": str(args.data_dir.resolve()), "clips": manifest})
    with (output / "history.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(history[0]))
        writer.writeheader()
        writer.writerows(history)
    with (output / "predictions.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream)
        writer.writerow(["file", "actual", "predicted", *["score_" + label for label in labels]])
        selected = [record for record in records if record["split"] == "test"]
        for record, scores in zip(selected, test_probabilities):
            writer.writerow([record["file"], record["label"], labels[int(scores.argmax())], *scores.tolist()])
    save_plots(output, history, metrics["test"], labels)
    torch.save({"state_dict": model.cpu().state_dict(), "model": exported}, output / "checkpoint.pt")
    test = metrics["test"]
    print(f"최종 평가: {test['correct']}/{test['count']} ({test['accuracy']:.1%})")
    print(f"결과 저장: {output}")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, RuntimeError) as error:
        print(f"학습 오류: {error}", file=sys.stderr)
        sys.exit(1)
