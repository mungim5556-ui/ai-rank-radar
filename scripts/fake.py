"""지어낸 을지로. 가게, 주소, AI 답변이 모두 가짜다.

API 키 없이 실행해 볼 때(python3 scripts/update.py --fake)와 시험할 때 쓴다.
모양은 진짜 자료와 같아서 update.py의 거르는 규칙을 똑같이 거친다.
"""
import math

CENTER = (37.5663, 126.9919)  # 을지로3가역
WEEK, DAY = "2026-01-04", "2026-01-05"
AI = [f"가짜 AI {i}" for i in range(1, 7)]
QUESTIONS = {
    "places-dining": "을지로 맛집 추천해 줘",
    "places-dining-chinese": "을지로 중식 맛집 추천해 줘",
    "places-cafes": "을지로 카페 추천해 줘",
}
SMALL = {"meal": "국수/칼국수", "cafe": "카페"}


def at(east, south):
    """을지로3가역에서 동쪽, 남쪽으로 몇 m 떨어진 자리"""
    return [round(CENTER[0] - south / 111000, 6), round(CENTER[1] + east / 111000 / math.cos(math.radians(CENTER[0])), 6)]


def licence(name, addr, state="영업/정상", kind="한식"):
    """서울시 인허가 자료의 한 줄"""
    return {"관리번호": name + addr, "사업장명": name, "업태구분명": kind, "영업상태명": state,
            "도로명주소": f"서울특별시 중구 {addr}, 1층 (가짜동)", "데이터갱신일자": DAY + " 00:00:00"}


def culture(name, addr, at, rest="매주 월요일", kind="미술관/갤러리", url="https://example.com"):
    """서울시 문화공간 정보의 한 줄"""
    return {"주제분류": kind, "문화시설명": name, "주소": f"서울특별시 중구 {addr}, 2층", "위도": str(at[0]), "경도": str(at[1]),
            "홈페이지": url, "휴관일": rest}


def answer(said, earlier=(), slug="places-dining", week=WEEK):
    """GenRank 응답 하나. said는 {AI: [이번 주에 말한 순서대로 적은 이름]}, earlier는 지난주까지 나온 이름이다."""
    names = sorted({n for v in said.values() for n in v} | set(earlier))
    return dict(
        question=dict(slug=slug + "--seoul-jung", text=QUESTIONS[slug]), week_start=week,
        models=[dict(model_id=a, name=a) for a in said], entities=[dict(id=n, name=n) for n in names],
        cells_4w=dict(to_week=week, cells=[dict(entity_id=n, model_id=a, trials=4, mentions=(n in v) + (n in earlier))
                                           for a, v in said.items() for n in names]),
        responses=[dict(model_id=a, week_start=week, entities=[dict(id=n, name=n, rank=i) for i, n in enumerate(v, 1)])
                   for a, v in said.items()])


class Town:
    """길 여섯 개에 번지가 40개씩 있는 동네. 동서로 난 길이 1~3로, 남북으로 난 길이 4~6로다."""

    def __init__(self):
        self.spots, self.shops, self.licences = {}, [], []
        self.culture, self.games, self.checked = [], [], []
        self.old, self.chains = [], dict(names=["가짜체인"], heads=[], prefixes=[])
        for road, off in enumerate((-300, 0, 300), 1):
            for n in range(1, 41):
                along, side = n * 20 - 410, off + (8 if n % 2 else -8)
                self.spots[f"가짜{road}로 {n}"] = at(along, side)
                self.spots[f"가짜{road + 3}로 {n}"] = at(side, along)

        liked = {"meal": [], "cafe": []}  # AI들이 말하는 가게
        for i, addr in enumerate(self.spots):
            if i % 7 == 3:
                kind = "cafe" if i % 3 == 0 else "meal"
                name = f"{'가짜다방' if kind == 'cafe' else '가짜맛집'} {len(liked[kind]) + 1}"
                liked[kind].append(name)
                self.add(name, addr, kind)
            self.add(f"가짜식당 {i + 1}", addr)
            if i % 4 == 0:
                self.add(f"가짜분식 {i + 1}", addr, small="김밥/만두/분식")
            if i % 2:
                self.add(f"가짜카페 {i + 1}", addr, "cafe")
            if i % 24 == 5:
                self.culture.append(culture(f"가짜전시장 {i + 1}", addr, self.spots[addr]))
            if i % 24 == 17:
                self.games.append(licence(f"가짜오락실 {i + 1}", addr))
        for i, addr in enumerate(list(self.spots)[1:200:70], 1):
            self.add(f"가짜들킨집 {i}", addr)

        meal, cafe = liked["meal"], liked["cafe"]
        new = [f"가짜들킨집 {i}" for i in (1, 2, 3)]
        # AI마다 조금씩 다르게, 다른 순서로 말한다. 새로 들킨 집은 AI 하나만 말한다.
        pick = lambda names, a: [n for i, n in enumerate(names[a:] + names[:a]) if (i + a) % 3]
        self.answers = [
            answer({x: pick(meal[:14], a) + new[a:a + 1] for a, x in enumerate(AI)}, meal[:14]),
            answer({x: pick(meal[14:], a) for a, x in enumerate(AI)}, meal[14:] + ["가짜로 어딘가의 집"], "places-dining-chinese"),
            answer({x: pick(cafe, a) for a, x in enumerate(AI)}, cafe, "places-cafes")]

    def add(self, name, addr, kind="meal", small=None, state="영업/정상", licensed="한식"):
        """가게 하나를 상가정보와 인허가 자료에 넣는다."""
        key = name.replace(" ", "")
        self.shops.append([name, key, key, kind, small or SMALL[kind], "1", addr, self.spots[addr]])
        self.licences.append(licence(name, addr, state, licensed))

    def stock(self):
        """data/base.json과 같은 모양"""
        return dict(fields=["name", "key", "full", "kind", "small", "floor", "addr", "at"], old=self.old,
                    chains=self.chains, spots=self.spots, shops=self.shops)
