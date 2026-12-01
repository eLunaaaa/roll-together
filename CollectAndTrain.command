#!/bin/zsh
# Finder에서 실행할 수 있는 수집·학습 진입점. 프로젝트의 설치된 Python 환경을 사용한다.
cd -- "$(dirname -- "$0")" || exit 1
if [[ ! -x .venv-gesture/bin/python ]]; then
  print "README의 동작 분류 모델 학습 설치 명령을 먼저 실행해 주세요."
  read "?Enter를 누르면 닫습니다. "
  exit 1
fi
.venv-gesture/bin/python scripts/collect-and-train.py
result=$?
read "?Enter를 누르면 닫습니다. "
exit "$result"
