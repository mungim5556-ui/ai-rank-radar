# 가챠투데이

> 의외성에서 나오는 즐거움

쉬는 날 계획 짜기 귀찮을 때, AI가 말하지 않은 을지로 가게를 캡슐로 뽑아 하루를 노는 웹앱이다.

**[바로 써 보기](https://mungim5556-ui.github.io/ai-rank-radar/)** | **[54초 시연 영상](https://mungim5556-ui.github.io/ai-rank-radar/demo.mp4)**

| 첫 화면 | AI 추천에 X | 번호판만 보고 찾기 | 도착하면 이름 공개 | 지도로 보기 | 나란히 보기 |
|---|---|---|---|---|---|
| <img src="docs/images/0-home.png" width="140" alt="가챠 기계 옆에 이번 주 AI에게 들킨 가게 11곳이라고 적힌 첫 화면"> | <img src="docs/images/1-ai.png" width="140" alt="AI가 추천한 커피한약방에 빨간 X가 쳐지고 캡슐이 나온 화면"> | <img src="docs/images/2-plate.png" width="140" alt="건물번호판만 보이는 화면"> | <img src="docs/images/3-open.png" width="140" alt="간판처럼 가게 이름이 열린 화면"> | <img src="docs/images/4-map.png" width="140" alt="내가 간 길과 AI가 추천한 가게를 이은 길을 겹친 지도"> | <img src="docs/images/5-list.png" width="140" alt="AI의 하루와 나의 하루를 나란히 놓은 표"> |

1. AI 6개가 추천한 가게를 먼저 보여 준다. 거기로는 가지 않는다.
2. 그 근처 걸어서 5분 안에서, 어떤 AI도 말하지 않은 가게가 캡슐로 나온다.
3. 가게 이름은 숨기고 건물번호판만 보여 준다. 찾아가면 이름이 열린다.
4. 하루가 끝나면 AI가 추천한 가게를 이은 길과 내가 간 길을 을지로 지도에 겹쳐 보여 준다.

왜 이렇게 만들었는지는 [기획서](docs/plan.md)에, 화면에 나오는 숫자를 어떻게 셌는지는 [동네 비교와 가게를 센 방법](docs/numbers.md)에 있다.

## GenRank 데이터를 쓰는 곳

| 쓰는 곳 | GenRank에서 받는 것 |
|---|---|
| 캡슐마다 출발점이 되는 가게 | 이번 주 AI 6개 중 2개 이상이 말한 을지로 식당과 카페 |
| 출발점 화면의 "2번째로 말함" | 이번 주 답변에서 AI마다 그 가게를 말한 차례. 품질 순위가 아니다 |
| 뽑기에서 빼는 가게 | 최근 4주 답변에 한 번이라도 나온 모든 가게 이름 |
| 첫 화면의 "AI에게 들킨 가게" | 최근 4주 가운데 이번 주에 처음 나온 이름. 이 때문에 뽑기에서 새로 빠진 가게를 보여 준다 |
| 마지막 지도의 점선 | AI가 추천한 가게들. 앱이 고른 순서대로 이었다 |

이 데이터가 없으면 어디서 방향을 틀지, 어떤 가게가 "AI가 말하지 않은 곳"인지 알 수 없다.

## 실행

Python 3만 있으면 된다. Node는 시험을 돌릴 때만 쓴다.

먼저 가게 자료 `site/data.json`을 만든다. API 키가 없으면 지어낸 가게로 만들어 처음부터 끝까지 눌러 볼 수 있다.

```bash
python3 scripts/update.py --fake
```

진짜 을지로 가게로 만들려면 GenRank API 키가 필요하다. 이렇게 만든 파일은 저장소에 올리지 않는다.

```bash
GENRANK_API_KEY=발급받은_키 python3 scripts/update.py
```

그다음 웹사이트를 띄운다.

```bash
python3 -m http.server 8000 --directory site
```

http://localhost:8000 을 연다.

## 구조

```
site/              웹사이트. 빌드 없이 그대로 올린다.
  js/course.js     뽑기 규칙, 거리 계산
  js/app.js        화면과 버튼
  js/map.js        마지막 카드의 지도
  js/art.js        뽑기 기계, 캡슐, 번호판 그림
  style.css
scripts/update.py  매주 자료를 받아 site/data.json을 만든다
scripts/play.py    구경할 곳을 고른다
scripts/names.py   AI가 말한 이름과 등록된 상호가 같은 가게인지 비교한다
scripts/fake.py    키 없이 실행하거나 시험할 때 쓰는 지어낸 을지로
scripts/check.js   새 자료로 하루를 수천 번 보내 보고, 이상하면 배포를 멈춘다
scripts/capture.js 위의 화면 사진과 시연 영상을 다시 만든다
scripts/sound.js   시연 영상의 음악과 효과음을 계산해서 만든다. 남의 음원을 쓰지 않는다
scripts/make_base.py  상가정보가 새로 나올 때 data/base.json을 만든다
data/play.json     서울시 자료에 없어서 직접 확인한 구경할 곳
tests/             시험. 가짜 가게를 써서 API 키 없이 돌아간다.
```

자주 고치는 곳

- 테마를 더하거나 순서를 바꾸기: `site/js/course.js`의 `THEME`
- 걷는 거리: `course.js`와 `update.py`의 `NEAR`
- 거르는 가게: `update.py`의 `SKIP_NAME`, `BRAND`. 술집은 `BAR`, `BARS`, 술집으로 잘못 거른 식당은 `NOT_BARS`
- 구경할 곳을 더하거나 빼기: `data/play.json`, `play.py`의 `SKIP`
- 다른 동네로 옮기기: `update.py`의 `CENTER`, `QUESTIONS`, `LICENSES`를 바꾸고 `make_base.py`를 다시 돌린다. 화면 글의 동네 이름과 `course.js`의 기준 좌표도 바꾼다.

## 시험

```bash
npm ci && npx playwright install chromium
```

```bash
npm test
```

```bash
python3 -m unittest discover -s tests
```

테마마다 수백 번 뽑아 빈 캡슐, 겹치는 가게, 너무 먼 거리(식당과 카페 5분, 구경 12분), 쉬는 날인 곳이 없는지 본다. AI가 추천한 가게가 거의 없는 주에도 멈추지 않는지, AI가 말한 가게가 다른 표기로 섞이지 않는지도 본다. 받아 온 자료를 거르는 과정은 지어낸 을지로로 전체를 돌려, 규칙마다 걸러져야 할 가게가 걸러지는지 본다. 브라우저로는 처음부터 끝까지 눌러 본다.

## 배포와 매주 갱신

`.github/workflows/site.yml`이 코드를 올릴 때마다, 그리고 월요일 아침마다 돌아간다.

1. 위의 시험을 모두 돌린다. 하나라도 통과하지 못하면 여기서 끝난다.
2. 자료를 새로 받아 거른다. 자료를 받지 못하거나, 다른 주의 답변이 섞였거나, 가게가 너무 적으면 멈춘다.
3. 새 자료로 테마마다 하루를 수백 번 보내 본다. 뽑을 가게가 떨어지거나 AI가 말한 가게가 나오면 멈춘다.
4. GitHub Pages에 올린다.

중간에 멈추면 지난번에 올린 화면이 그대로 남는다. 저장소 변수 `PUBLISH`가 `true`일 때만 움직인다.

## 알려진 한계

- "AI가 말하지 않은 곳"은 GenRank가 잰 답변에 이름이 없었다는 뜻이다. 한적하거나 맛있다는 보장이 아니다.
- 이름으로 맞춘다. 띄어쓰기, 지점명, 숫자, 영어와 한글 표기 차이는 맞춰 보지만, 등록된 상호가 간판과 아예 다른 가게는 놓칠 수 있다.
- 식당과 카페의 쉬는 날과 영업시간은 알 수 없다. 전시와 박물관은 쉬는 날을 자료로 알 수 있는 곳만 거르고, 지금 하는 전시까지는 모른다. 영업 여부를 확인할 인허가 자료도 없다.
- 술집이 식당으로 허가받은 경우가 많다. 이름과 층으로 거르지만 몇 곳은 남아 있을 수 있다.

## 출처

- AI 답변: [GenRank.com](https://www.genrank.com)
- 가게 위치와 업종: 소상공인시장진흥공단 상가(상권)정보
- 영업 여부: 서울 열린데이터광장 일반음식점·휴게음식점 인허가 정보
- 구경할 곳: 서울 열린데이터광장 문화공간 정보, 청소년게임제공업 인허가 정보. 직접 확인한 곳의 출처는 `data/play.json`에 있다
- 백년가게: 중소벤처기업부 백년가게 지정 현황
- 글꼴: 배달의민족 을지로체, IBM Plex Sans KR

## 라이선스

코드는 [MIT](LICENSE)다. 누구나 쓰고 고치고 나눌 수 있다. 위의 출처에서 받은 자료와 글꼴은 여기에 들지 않고, 각각의 이용 조건을 따른다.
