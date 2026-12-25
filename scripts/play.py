"""구경할 곳을 고른다. 데이트하거나 친구와 놀 때 들를 만하고, 실제로 운영 중인 것이 자료로 확인되는 곳만 쓴다.

  서울시 문화공간 정보          전시 공간, 박물관. 쉬는 요일과 홈페이지도 여기서 가져온다.
  서울시 청소년게임제공업 인허가  영업 중인 오락실, 인형뽑기방, 가챠샵, 플스방
  data/play.json               위 자료에 없어서 직접 확인한 곳. 확인한 글의 주소와 날짜를 같이 적어 둔다.
"""
import re

CULTURE, GAMES = "OA-15487", "OA-16020"
KIND = {"미술관/갤러리": "전시", "박물관/기념관": "박물관"}
# 분류가 "기타"인 곳에는 강의실이나 대관 시설이 섞여 있어서, 소개글을 읽고 고른 곳만 쓴다.
ALSO = {"남산골한옥마을": "한옥마을", "써드베란다": "전시와 소품"}
# 놀러 가는 곳으로 권하기 어려운 곳: 추모 공간, 수녀원 안, 대관이 없으면 비어 있는 다리 밑
SKIP = re.compile(r"전태일기념관|수녀회|광교갤러리")

WEEK = "일월화수목금토"  # 자바스크립트의 getDay()와 같은 차례
HOLIDAY = 7


def closed(text):
    """휴관일 글을 [쉬는 요일..., 공휴일이면 7]로 바꾼다. 알 수 없으면 None이다."""
    if "연중무휴" in text:
        return []
    days = {HOLIDAY} if re.search(r"공휴일|국경일", text) else set()
    # "공휴일", "1월 1일", "당일"의 일과 월은 요일이 아니다.
    text = re.sub(r"공휴일|국경일|휴무일|휴관일|익일|당일|\d+\s*[월일]", " ", text)
    days |= {WEEK.index(d) for d in re.findall(r"(?<![가-힣])([일월화수목금토])(?=요일|[^가-힣]|$)", text)}
    return sorted(days) or None


def floor_of(text):
    """주소 뒷부분에서 층을 읽는다. 지하는 "지", 모르면 빈 글이다."""
    if re.search(r"지하\s*\d*층|\bB\d", text):
        return "지"
    floor = re.search(r"(\d+)(?:\s*[,~]\s*\d+)?\s*(?:층|F\b)", text)
    return floor[1] if floor else ""


def address(text):
    """(길 이름과 번호, 층). 지하상가나 역 안은 번호판이 없어서 쓰지 않는다."""
    found = list(re.finditer(r"(\S+(?:로|길))\s*(지하\s*)?(\d+(?:-\d+)?)(?![\d가-힣])", text))
    if not found or found[-1][2]:
        return None, ""
    return f"{found[-1][1]} {found[-1][3]}", floor_of(text[found[-1].end():])


def game(name):
    if re.search(r"가챠|gacha", name, re.I):
        return "가챠샵"
    return "플스방" if "플스" in name else "오락실·뽑기방"


def places(culture, games, checked, spots, near):
    """culture와 games는 서울시 자료의 줄, near(위치)는 걸어갈 만한 곳인지 알려 주는 함수다."""
    out = {}

    def add(name, cat, addr, floor, at, **more):
        name = re.sub(r"\s+", " ", re.sub(r"\(.*?\)|주식회사", " ", name)).strip()
        if addr and at and near(at) and name:
            out.setdefault((name, addr), dict(name=name, cat=cat, addr=addr, floor=floor, at=[round(v, 5) for v in at], **more))

    for p in checked:
        add(p["name"], p["cat"], p["addr"], p["floor"], p.get("at") or spots.get(p["addr"]), off=p["off"], url=p["url"])
    for r in culture:
        cat = KIND.get(r["주제분류"]) or ALSO.get(r["문화시설명"].strip())
        at = [re.fullmatch(r"\d+\.\d+", r[k].strip()) for k in ("위도", "경도")]  # 숫자가 깨진 줄이 있다
        if cat and all(at) and not SKIP.search(r["문화시설명"]):
            url = r["홈페이지"].strip()
            if "modoo.at" in url:  # 문을 닫은 홈페이지 서비스
                url = ""
            add(r["문화시설명"], cat, *address(r["주소"]), [float(v[0]) for v in at],
                off=closed(r["휴관일"]), url=url if re.match(r"https?://\S+$", url) else "")
    for r in games:
        if r["영업상태명"].startswith("영업"):
            addr, floor = address(r["도로명주소"])
            add(r["사업장명"], game(r["사업장명"]), addr, floor, spots.get(addr), night=True)
    return list(out.values())
