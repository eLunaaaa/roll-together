#!/bin/zsh
# Finder에서 동작·모델 선택 테스트 메뉴를 연다.
cd -- "$(dirname -- "$0")" || exit 1
if [[ ! -x .venv-gesture/bin/python ]]; then
  print "README의 Python 환경 설치 명령을 먼저 실행해 주세요."
  read "?Enter를 누르면 닫습니다. "
  exit 1
fi
.venv-gesture/bin/python scripts/test-gestures.py
result=$?
if (( result != 0 )); then
  read "?Enter를 누르면 닫습니다. "
fi
exit "$result"
