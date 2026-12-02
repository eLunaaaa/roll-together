#!/bin/zsh
# Finder에서 동작 예시와 수집 메뉴를 연다. 카메라는 메뉴의 수집 시작 버튼으로 켠다.
cd -- "$(dirname -- "$0")" || exit 1
if [[ ! -x .venv-gesture/bin/python ]]; then
  print "README의 동작 학습 데이터 수집 환경을 먼저 설치해 주세요."
  read "?Enter를 누르면 닫습니다. "
  exit 1
fi
.venv-gesture/bin/python scripts/prepare-gestures.py
result=$?
if (( result != 0 )); then
  read "?Enter를 누르면 닫습니다. "
fi
exit "$result"
