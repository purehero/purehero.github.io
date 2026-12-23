---
title: "12월 AI 성적표, 코딩과 업무 자동화에서 1위가 갈린 이유"
titleEn: "December AI scorecard for coding and workflow automation"
slug: "ai-scorecard-december-2026"
date: "2026-12-23"
tags: ["AI", "데이터 분석", "Claude", "Gemini", "GPT"]
cover: "./assets/covers/ai-scorecard-december-2026.svg"
published: true
---

코드를 고치는 시험에서 가장 높은 점수를 받은 AI에게 매주 월요일 주문 정리까지 맡겨도 될까? 클로드, GPT, 제미나이 다섯 모델을 비교해 보니 코드 수정에서는 클로드 오퍼스 5.6이, 업무를 다섯 번 연속으로 성공시킨 비율에서는 제미나이 4 네온이 앞섰다.

그런데 오퍼스 5.6의 업무 자동화 점수를 찾아보면 한쪽에는 63%, 다른 쪽에는 92%가 적혀 있다. 어느 표를 보느냐에 따라 네온과의 순서도 바뀐다. 이 차이를 이해하려면 시험 이름 옆에 적힌 작은 기호부터 읽어야 한다.

## 다섯 모델의 성적표를 한 장에

[앤트로픽이 12월 21일 공개한 비교표](https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6)의 ‘Latest’ 탭에서 다섯 모델 모두 결과가 있는 네 항목을 골랐다. 아래 수치는 **발표 당시의 공개 결과**다. 이 블로그에서 따로 모델을 실행해 측정한 값은 없다. 시험을 고른 회사가 비교 대상이기도 하니, 각 시험 운영 기관의 채점 방식과 함께 읽어 보자.

| 모델 | 코드 수정 | 터미널 | AA 지수 | 업무 자동화 |
| --- | ---: | ---: | ---: | ---: |
| Claude Opus 5.6 | 57.6% | 73.0% | 65점 | 63.0% |
| Claude Sonnet 5.6 | 52.1% | 67.9% | 59점 | 50.0% |
| GPT-6.3 Astra | 44.1% | 67.3% | 61점 | 45.0% |
| Gemini 4 Neon | 46.2% | 65.2% | 59점 | 71.0% |
| Gemini Helium | 37.0% | 60.0% | 55점 | 52.0% |

[성적표 크게 보기](./assets/demos/ai-scorecard-december-2026.html) · <a href="./assets/data/ai-scorecard-december-2026.csv" download>성적표 CSV 내려받기</a>

아래에서 ‘코드 수정’을 ‘업무 자동화’로 바꿔 보자. 코드 수정에서 3위였던 네온이 첫 줄로 올라온다. 종합 지수를 고르면 소네트 5.6과 네온이 59점으로 공동 3위에 놓인다.

<iframe class="article-demo" src="./assets/demos/ai-scorecard-december-2026.html" title="다섯 AI 모델의 평가 항목별 순위와 점수" sandbox="allow-scripts" loading="lazy" height="465"></iframe>

CSV의 B·C·E열은 57.6%를 숫자 57.6으로 적었다. 스프레드시트에서 그대로 빼면 퍼센트포인트 차이가 나온다. D열은 점수다. 뒤쪽 열에는 추론에 들이는 연산량 설정인 ‘effort’와 출처를 넣었다. 코드 수정 설정이 빈칸이면 발표표의 해당 칸에 별도 표기가 없었다는 뜻이다.

## 네 열이 묻는 질문이 다르다

- **코드 수정 · [FrontierCode 2.0 Main](https://cognition.com/frontiercode)**. 코드 변경 결과를 여러 기준에 따라 채점하고 항목마다 가중치를 준다. 필수 조건을 통과하지 못하면 해당 과제는 0점이다. 57.6%를 보고 버그 100개 중 약 58개를 완전히 고쳤다고 해석하면 곤란하다.
- **터미널 · [Terminal-Bench 4.1](https://www.tbench.ai/)**. 터미널 환경에서 정해진 과제를 해결한 비율이다. 운영 기관의 순위표에는 모델과 함께 작업을 수행한 에이전트와 신뢰구간도 나온다. 같은 모델이라도 어떤 도구로 실행했는지 확인할 만하다.
- **AA 지수 · [Intelligence Index v5.1](https://artificialanalysis.ai/methodology/intelligence-benchmarking)**. 아홉 가지 시험을 종합한다. 여기에는 이미 Terminal-Bench 4.1이 들어간다. FrontierCode와 AutomationBench도 AA가 정한 방식으로 평가해 반영한다.
- **업무 자동화 · [AutomationBench 1.5](https://zapier.com/blog/behind-the-scenes-automationbench-1-5/)**. 여러 업무 앱을 오가며 요청을 끝내는 과제다. 이 표에 실린 값은 같은 과제에 다섯 번 도전해 다섯 번 모두 성공한 경우만 센다.

오퍼스와 소네트의 격차는 코드 수정 5.5%포인트, 터미널 5.1%포인트다. 터미널에서 소네트와 GPT-6.3 아스트라의 차이는 0.6%포인트로 좁아진다. 이 점수 차이만으로 내 프로젝트에서도 소네트가 확실히 앞선다고 말하기는 어렵다.

> 네 열을 더해 평균을 내면 터미널 성적이 두 번 들어간다. 백분율과 종합 지수의 단위도 다르다. 비교할 땐 내 업무에 맞는 열을 하나 고르는 편이 낫다.

## 같은 100개 업무에서 63과 87이 나오는 과정

[재피어의 12월 평가 보고서](https://zapier.com/benchmarks/claude-opus5_6-report)를 펼쳐 보자. 재피어는 AutomationBench 1.5.3에서 업무 100개를 각각 다섯 번씩 실행했다. 오퍼스 5.6의 추론 설정이 Max일 때 결과를 세 방식으로 읽을 수 있다.

| 지표 | 세는 방법 | 결과 |
| --- | --- | ---: |
| `pass@5` | 다섯 번 중 한 번이라도 성공한 업무 | 87개 |
| `pass^5` | 다섯 번 모두 성공한 업무 | 63개 |
| `pass@1` | 전체 500회에서 한 번의 실행이 성공한 비율 | 76.8% |

87개에서 63개를 빼면 **24개**가 남는다. 어떤 때는 되고 어떤 때는 실패한 일들이다. 나머지 13개는 한 번도 끝내지 못했다. 다섯 번 모두 성공한 업무만 비교하면 네온이 71개로 오퍼스보다 8개 많다. 이 결과는 모델마다 가장 잘 나온 설정을 고른 값이다. 같은 비용이나 같은 대기 시간을 보장하지 않는다.

예를 들어 보고서 초안을 편집자가 고른다면 다섯 번 중 한 번 나온 좋은 답도 쓸모가 있다. 매주 같은 규칙으로 주문 수량을 집계하는 프로그램이라면 담당자가 자리를 비운 날에도 제대로 끝나야 한다. 이때는 24개처럼 결과가 오락가락한 업무가 더 신경 쓰인다.

## 그렇다면 92%는 어디서 나왔을까

[아티피셜 애널리시스의 발표](https://artificialanalysis.ai/articles/claude-opus-5-6-and-sonnet-5-6)에서는 오퍼스 5.6이 92%, 네온이 89%다. 시험 이름 끝에 **-AA**가 붙어 있다. [이 기관의 채점 문서](https://artificialanalysis.ai/methodology/intelligence-benchmarking)를 보면 업무마다 세 번 실행하고 실행별 점수를 평균 낸다. 금지 조건을 하나라도 위반하면 0점이다. 그 외에는 요구 사항을 얼마나 달성했는지 부분 점수를 준다.

가상의 업무에 요구 사항이 네 개 있다고 해 보자. 세 번 실행해서 네 개, 세 개, 네 개를 충족했고 금지 조건은 한 번도 어기지 않았다면 100점, 75점, 100점이다. 평균은 약 91.7점이다. 반면 같은 업무에서 한 번이라도 완전한 성공에 실패했다면 재피어의 다섯 번 전부 성공 조건은 이미 충족할 수 없다.

이 계산은 채점 규칙을 설명하는 예다. 두 기관이 쓴 개별 업무와 실행 환경까지 같다고 가정할 수 없고, 63%를 92%로 환산하는 공식도 없다.

## 내 업무로 성적표 한 줄 더 만들기

작은 온라인 상점을 운영한다면 아래처럼 가짜 주문 네 줄로 시작할 수 있다. 고객 정보도 외부 앱 연결도 필요 없다. 비교할 모델마다 새 대화를 열고 같은 입력을 다섯 번 넣어 보자.

```text
주문번호가 같으면 맨 아래 행이 최종 상태다.
결제 완료 주문만 남겨 주문번호를 오름차순으로 출력하고 금액을 합산해 줘.
취소된 주문은 따로 한 줄에 적어 줘. 금액 단위는 원이야.

A12, 결제 완료, 8000
A13, 결제 완료, 12000
A12, 취소, 8000
A14, 결제 완료, 5000
```

정답은 **A13과 A14, 합계 17,000원, 취소 A12**다. 번호·합계·취소 내역을 모두 맞힌 횟수와 가장 오래 걸린 시간을 적는다. 같은 모델이 계속 틀리면 취소 행의 위치를 바꾸거나 중복 주문을 추가해 어떤 규칙에서 실패하는지 살펴본다. 이 작은 실험에서 다섯 번 맞혀도 실제 주문 전체에 대한 신뢰도는 알 수 없다. 대신 어느 단계에 검산을 넣어야 할지 알 수 있다.

모델을 어디서 쓸 수 있는지는 [클로드 5.6 공개와 연말 이용 조건](./p/claude-5-6-holiday-usage.html), [제미나이 헬륨 무료 계정 안내](./p/gemini-helium-free-chat.html)에서 확인할 수 있다.

## 참고 자료

- [앤트로픽의 12월 21일 모델별 비교표와 설정 주석](https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6)
- [코그니션의 FrontierCode 점수와 비용](https://cognition.com/frontiercode) · [Terminal-Bench 공식 순위표](https://www.tbench.ai/)
- [재피어의 모델별 다섯 번 실행 결과](https://zapier.com/benchmarks/claude-opus5_6-report) · [AutomationBench 1.5 설계](https://zapier.com/blog/behind-the-scenes-automationbench-1-5/)
- [아티피셜 애널리시스의 모델 분석](https://artificialanalysis.ai/articles/claude-opus-5-6-and-sonnet-5-6) · [지수 구성과 -AA 채점 규칙](https://artificialanalysis.ai/methodology/intelligence-benchmarking)
