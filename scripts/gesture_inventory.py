"""수집 메뉴의 실제 좌표 파일 현황과 선택 목록을 계산한다.

원본 데이터는 읽기만 한다. 완료 표시는 유효 형식 파일의 목표 개수이며,
추적 품질/분류 정확도 통과를 의미하지 않는다. 임시 파일과 손상 파일은 별도로 센다.
"""
import json
from pathlib import Path


def inventory(directory, labels):
    """루트 경로와 라벨 목록을 받아 {label: {count, invalid}}를 반환한다.

    JSON 라벨, 표본 배열과 표본 수를 검사한다. 읽기 실패는 invalid로 기록하며
    파일을 삭제하거나 다른 라벨 폴더의 자료를 합산하지 않는다.
    """
    result = {}
    for label in labels:
        count, invalid = 0, 0
        for path in (Path(directory) / label).glob("*/clip_*.json"):
            if path.name.endswith(".tmp.json"):
                continue
            try:
                clip = json.loads(path.read_text(encoding="utf-8"))
                valid = (clip.get("label") == label and isinstance(clip.get("samples"), list)
                         and len(clip["samples"]) > 0 and clip.get("sample_count") == len(clip["samples"]))
                if not valid:
                    raise ValueError("좌표 구간 형식 불일치")
                count += 1
            except (OSError, ValueError, TypeError, AttributeError):
                invalid += 1
        result[label] = {"count": count, "invalid": invalid}
    return result


def pending_labels(rows, target):
    """현황과 목표 개수에서 부족한 라벨 집합을 반환한다. 사용자 재수집 선택과 구분한다."""
    return {label for label, row in rows.items() if row["count"] < target}
