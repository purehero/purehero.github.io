---
title: "1월 1일 예약이 12월 31일로 보일 때, 자바스크립트 Temporal 쓰는 법"
titleEn: "Keeping check-in dates correct with JavaScript Temporal"
slug: "javascript-temporal-check-in"
date: "2026-12-23"
tags: ["웹", "JavaScript", "하우투", "팁"]
cover: "./assets/covers/javascript-temporal-check-in.svg"
published: true
---

서울 호텔에 1월 1일 체크인하기로 했다. 로스앤젤레스에서 예약증을 열었더니 12월 31일이라고 나온다. 휴대폰에 등록해 둔 입실 시작 알림도 12월 31일에 울린다. 둘 중 고쳐야 하는 건 예약증이다.

호텔이 정한 입실 날짜는 어느 도시에서 예약증을 열어도 같다. 반면 서울에서 1월 1일 오후 3시가 되는 순간, 로스앤젤레스 시계는 아직 전날 밤 10시다. 알림은 정확히 제시간에 울린 셈이다.

12월 14일 나온 [사파리 27.3에 자바스크립트 Temporal 지원이 추가됐다](https://webkit.org/blog/18661/webkit-features-for-safari-27-3/). [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal)도 2026년 12월부터 최신 주요 브라우저에서 이 기능을 쓸 수 있다고 표시한다. 이제 날짜와 시각을 코드에서 따로 표현해 보자.

## 도시를 바꾸면 어느 줄이 움직일까

아래의 ‘내가 보는 도시’를 로스앤젤레스에서 서울로 바꿔 보자. 첫 줄은 오후 4시에서 다음 날 오전 9시로, 마지막 줄은 밤 10시에서 다음 날 오후 3시로 바뀐다. 가운데 예약 날짜는 그대로 남는다.

<iframe class="article-demo" src="./assets/demos/javascript-temporal-check-in.html" title="체크인 날짜와 시간대를 바꿔 보는 예약증 실습" sandbox="allow-scripts" loading="lazy" height="425"></iframe>

[예약증 실습 크게 열기](./assets/demos/javascript-temporal-check-in.html)

이번에는 로스앤젤레스를 선택하고 2027년 7월 1일을 넣어 보자. 입실 시작은 전날 밤 11시다. 1월과 한 시간 차이가 나는 이유는 [로스앤젤레스의 서머타임](https://www.timeanddate.com/time/zone/usa/los-angeles)이다. 두 도시의 시차를 항상 17시간으로 고정하면 여름에 알림이 틀어진다.

## 왜 날짜 하나가 전날 오후 4시로 바뀔까

[HTML 날짜 입력란](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/date)은 기기 언어에 따라 연·월·일 순서를 다르게 보여도 자바스크립트에 `2027-01-01` 같은 값을 돌려준다. 여기에는 호텔 위치도, 입실 시간도 들어 있지 않다. 그런데 아래 한 줄을 지나면 자정이라는 시각이 생긴다.

```js
const value = "2027-01-01"
const parsed = new Date(value)

console.log(parsed.toISOString())
// 2027-01-01T00:00:00.000Z

const inLA = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "America/Los_Angeles",
  dateStyle: "long",
  timeStyle: "short"
})
console.log(inLA.format(parsed))
// 2026년 12월 31일 오후 4:00
```

[자바스크립트 날짜 해석 규칙](https://tc39.es/ecma262/multipage/numbers-and-dates.html#sec-date.parse)에 따르면 표준 형식에서 시차를 생략한 날짜만 주면 UTC 자정으로 해석한다. 여기서 `Z`는 UTC를 뜻한다. 그 순간을 UTC보다 8시간 늦은 로스앤젤레스의 겨울 시계로 읽으면 전날 오후 4시다.

그렇다면 뒤에 `T00:00:00`을 붙이면 어떨까? [Date 문서](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date)를 보면 시각을 포함하면서 시차는 생략한 형식은 실행 환경의 현지 시각으로 읽는다. 서울에서 실행할 때와 로스앤젤레스에서 실행할 때 만들어지는 순간이 달라진다. 기기를 바꾸거나 서버에 저장한 값을 다시 읽으면 같은 문제가 돌아올 수 있다.

## 예약증과 알림에 다른 값을 넣기

체크인 날짜에는 [Temporal.PlainDate](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal/PlainDate)를 쓴다. 달력의 한 칸을 나타내며 시계나 시간대가 붙지 않는다. 2박 예약의 체크아웃 날짜는 이 값에 이틀을 더하면 된다.

```js
const arrival = Temporal.PlainDate.from("2027-01-01")
const departure = arrival.add({ days: 2 })

console.log(arrival.toString())   // 2027-01-01
console.log(departure.toString()) // 2027-01-03
```

`add`가 새 날짜를 반환하기 때문에 체크아웃 날짜를 계산해도 체크인 날짜는 유지된다. 예약증에는 위 두 값을 쓰면 된다. 이제 입실 알림을 만들 때 [호텔 시간대와 입실 시각을 지정한다](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal/PlainDate/toZonedDateTime).

```js
const checkIn = Temporal.PlainDate.from("2027-01-01")
  .toZonedDateTime({
    timeZone: "Asia/Seoul",
    plainTime: "15:00"
  })

const instant = checkIn.toInstant()
console.log(instant.toString())
// 2027-01-01T06:00:00Z

const local = instant.toZonedDateTimeISO("America/Los_Angeles")
console.log(local.toString())
// 2026-12-31T22:00:00-08:00[America/Los_Angeles]
```

`toInstant()`를 호출하면 세계 어디서나 같은 순간을 가리키는 값을 얻는다. 같은 숙박 정보라도 화면과 기능에 맞게 아래처럼 골라 쓰면 된다.

| 어디에 쓰나 | 필요한 값 | 예시 |
| --- | --- | --- |
| 예약증 | 호텔 달력의 날짜 | 2027-01-01 |
| 입실 규정 | 호텔의 현지 시각과 시간대 | 15시, Asia/Seoul |
| 알림 예약 | 입실이 시작되는 순간 | 1월 1일 06시 UTC |
| 여행자 화면 | 그 순간을 현지 시계로 표시 | LA 12월 31일 22시 |

> 입력란에서 받은 날짜를 저장할 때도 의미를 유지하자. 생일, 숙박일처럼 달력의 날짜만 필요하다면 서버와 주고받을 때도 날짜만 담은 문자열을 쓰는 편이 단순하다.

## ‘내일 같은 시간’과 ‘24시간 뒤’를 따로 테스트하기

이번에는 호텔이 로스앤젤레스에 있다고 하자. 2027년 3월 14일에는 새벽 시계가 한 시간 앞으로 간다. 그 전날 오후 3시에 도착한 사람이 다음 날 오후 3시에 다시 오려면 실제로는 23시간만 기다린다.

```js
const start = Temporal.ZonedDateTime.from(
  "2027-03-13T15:00[America/Los_Angeles]"
)
const tomorrow = start.add({ days: 1 })
const after24h = start.add({ hours: 24 })

console.assert(tomorrow.hour === 15)
console.assert(after24h.hour === 16)
console.assert(
  tomorrow.epochMilliseconds - start.epochMilliseconds
    === 23 * 60 * 60 * 1000
)
```

[시간대가 있는 날짜의 덧셈 규칙](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal/ZonedDateTime/add)에 따라 달력에서 하루를 넘기는 계산은 현지 시각을 기준으로 한다. 시간 단위로 더하면 그만큼의 시간이 실제로 흐른다. 매일 같은 시각에 보내는 알림과 발급 후 24시간 동안 유효한 이용권을 각각 테스트할 이유다.

## 아직 지원하지 않는 브라우저라면

오래된 브라우저나 앱 안의 웹 화면에서는 먼저 지원 여부를 확인한다. 아래 함수는 날짜 입력란의 유효성 검사를 통과한 값만 받는다. Temporal이 없어도 예약증에 넣을 원래 날짜는 보존할 수 있다.

```js
function receiptDay(input) {
  if (!input.value || !input.validity.valid) return ""
  if (typeof globalThis.Temporal?.PlainDate?.from !== "function") {
    return input.value
  }
  return Temporal.PlainDate.from(input.value).toString()
}
```

위 실습의 대체 경로는 2026~2028년 [서울의 시차](https://www.timeanddate.com/time/zone/south-korea/seoul)를 이용해 오후 3시에 `+09:00`을 붙인다. 호텔이 한 곳이고 기간도 정해져 있어 가능한 방법이다. 여러 나라의 예약을 다룬다면 호텔별 시간대 이름을 보관하고, 지원하지 않는 기기에는 서버에서 변환한 알림 시각을 내려주는 방법도 있다.

## 참고 자료

- [WebKit의 사파리 27.3 기능 소개](https://webkit.org/blog/18661/webkit-features-for-safari-27-3/) · [애플 릴리스 노트](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes)
- [MDN의 Temporal 지원 현황](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal) · [날짜 입력값](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/date) · [Date의 문자열 해석](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date)
- [PlainDate에서 시간대 지정하기](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal/PlainDate/toZonedDateTime) · [ZonedDateTime의 덧셈](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal/ZonedDateTime/add)
- [로스앤젤레스 시간대 변경일](https://www.timeanddate.com/time/zone/usa/los-angeles) · [서울 시간대](https://www.timeanddate.com/time/zone/south-korea/seoul)
