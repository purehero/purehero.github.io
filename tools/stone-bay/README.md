# 돌마루 바둑 웹 AI

[게임](../../apps/stone-bay/)의 중급과 고급은 같은 출처에서 내려받은 신경망을 전용 웹 워커에서 실행한다. 기보를 외부로 보내지 않는다. 첫 착수를 기다리는 동안 모델을 준비하며 홈, 초급, 문제 풀이, 온라인 대국에서는 모델을 받지 않는다.

- 초급은 단수, 되따내기, 돌의 연결, 활로와 집을 평가하고 점수가 비슷한 후보에서 한 수를 고른다.
- 중급은 한 수에 최대 6회 국면을 평가하고 약 330ms를 쓴다. 고급은 최대 64회, 약 1,350ms까지 탐색한다. 평가 한 번에 걸리는 시간은 기기에 따라 다르다.
- `features.mjs`가 활로, 패, 축, 집, 최근 수를 입력으로 만든다. `neural.mjs`가 반환한 착수 우선순위와 승패·집 차이 예측을 `search.mjs`가 사용한다. 수를 읽을 때도 실제 대국과 같은 `Board.play`로 합법성을 판정한다.
- 게임에서는 죽은 돌도 직접 잡아야 집으로 인정한다. 신경망이 한 수 쉬기를 추천하면 남은 사석과 공배를 검사한다. 상대가 먼저 쉬었고 현재 계가로 이기면 맞통과한다.
- WebAssembly SIMD나 모듈 워커를 쓸 수 없거나 모델 다운로드에 실패하면 기본 AI로 진행한다. 앱이 이 상태를 표시한다.

## 신경망 출처

David J Wu의 [KataGo 신경망 목록](https://katagotraining.org/networks/) 중 g170에서 가져온 `kata1-b10c128-s1141046784-d204142634`를 사용한다. 이 모델은 [KataGo의 g170 예외 조항](https://katagotraining.org/network_license/)에 따라 [CC0](https://creativecommons.org/publicdomain/zero/1.0/)으로 제공된다.

`pack.py`는 [원본 파일](https://media.katagotraining.org/uploaded/networks/models/kata1/kata1-b10c128-s1141046784-d204142634.txt.gz)의 SHA-256과 신경망 구조를 검사하고 잔차 블록의 3×3 필터를 가중치 32개 단위로 8비트 양자화한다. `infer.c`는 이 모델과 9·13·19줄에 맞춰 작성한 단일 스레드 추론 코드다. 필터를 처음 한 번 변환해 두고 매 수 부동소수점으로 연산한다.

## 배포 파일 다시 만들기

저장소에 완성된 두 파일이 들어 있어 평소에는 빌드할 필요가 없다. 모델이나 추론 코드를 수정하면 저장소 루트에서 실행한다. Python 3과 Zig 0.14.1을 사용한다.

```sh
work="$(mktemp -d)"
python3 -m venv "$work/venv"
py="$work/venv/bin/python"
"$py" -m pip install ziglang==0.14.1
model=kata1-b10c128-s1141046784-d204142634.txt.gz
curl -fsSL "https://media.katagotraining.org/uploaded/networks/models/kata1/$model" -o "$work/$model"
"$py" tools/stone-bay/pack.py "$work/$model"
"$py" -m ziglang cc --target=wasm32-freestanding -std=c11 -O3 -DNDEBUG \
  -Wall -Wextra -Werror -msimd128 -fno-builtin -fno-strict-aliasing -nostdlib \
  -Wl,--no-entry -Wl,--export-memory -Wl,--strip-all tools/stone-bay/infer.c \
  -o apps/stone-bay/assets/infer.wasm
chmod 644 apps/stone-bay/assets/infer.wasm
shasum -a 256 apps/stone-bay/assets/b10c128.bin apps/stone-bay/assets/infer.wasm
```

| 파일 | 바이트 | SHA-256 |
| --- | ---: | --- |
| `b10c128.bin` | 3,717,536 | `3a21a6bfbabfab7475c6fa03948b0b7aa5723decfd8b6fcbc798f34a5b14a912` |
| `infer.wasm` | 14,064 | `9fed272261e46c32b2dea88ac38cbd07f3cf5e149056ff5a484b27f2aee5eb8b` |

## 검증

Node.js 24에서 규칙과 신경망 회귀 테스트를 실행한다. 이전 버전과 비교할 때는 같은 난수 시드로 흑과 백을 바꿔 두 판씩 둔다. 마지막 인수는 대국 쌍의 개수다. 실제 시간제한을 적용하므로 결과는 기기 부하에 따라 달라질 수 있다.

```sh
node --test apps/stone-bay/tests/*.test.mjs
old="$(mktemp -d)/computer.mjs"
git show ca2bad5:apps/stone-bay/computer.mjs > "$old"
node tools/stone-bay/match.mjs "$old" 9 2 8
node tools/stone-bay/match.mjs "$old" 13 2 3
node tools/stone-bay/match.mjs "$old" 19 2 2
node tools/stone-bay/match.mjs "$old" 9 3 3
```
