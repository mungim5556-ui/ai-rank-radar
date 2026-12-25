"""매주 한 번 돌려 site/data.json을 새로 만든다.

  python3 scripts/update.py          진짜 자료. GenRank API 키가 있어야 한다.
  python3 scripts/update.py --fake   지어낸 가게(scripts/fake.py). 키도 인터넷도 필요 없다.

받아 오는 것
  GenRank API v2       을지로 카페·맛집 질문 6개의 이번 주 답변 (환경 변수 GENRANK_API_KEY)
  서울시 인허가 정보   중구·종로구 일반음식점, 휴게음식점. 영업 중인지 확인하는 데 쓴다.
  서울시 문화공간 정보와 게임제공업 인허가 정보   구경할 곳 (scripts/play.py)
미리 만들어 둔 것
  data/base.json       을지로 가게의 위치와 업종, 체인 목록, 백년가게 (scripts/make_base.py)

규칙
  기준점(anchors): 이번 주에 AI 2개 이상이 말했고, 인허가 자료에서 영업 중인 가게
  후보(pool):      기준점에서 260m 안의 같은 업종 가게.
                   상가정보와 인허가 자료에 같은 주소, 같은 이름으로 있고 영업 중인 곳만 쓴다.
                   최근 4주 답변에 나온 가게, 기준점과 주소가 같은 가게, 체인, 술집은 뺀다.
  새로 빠진 곳(news): 후보였을 텐데, 최근 4주 가운데 이번 주에 AI가 처음 말해서 빠진 가게

이름으로 맞추기 때문에(scripts/names.py) 등록된 상호가 간판과 아예 다른 가게는 놓칠 수 있다.

로그는 누구나 볼 수 있으므로 GenRank 답변 내용은 찍지 않는다. 자세히 보려면 --verbose를 붙인다.
"""
import collections, concurrent.futures, csv, http.client, io, json, math, os, pathlib, re, statistics, sys, time, urllib.parse, urllib.request

import play
from names import Said, base, code, equal, norm

ROOT = pathlib.Path(__file__).resolve().parent.parent
QUESTIONS = [f"places-{k}--seoul-jung" for k in
             ("dining-chinese", "dining-japanese", "dining-western", "dining-korean", "dining", "cafes")]
LICENSES = ("OA-18653", "OA-18678", "OA-18652", "OA-18677")  # 중구 일반·휴게, 종로구 일반·휴게
# 이보다 적으면 자료가 잘못된 것으로 보고 멈춘다. 멈추면 지난주 화면이 그대로 남는다.
AT_LEAST = {"meal": 200, "cafe": 50, "sight": 15, "meal_anchors": 6, "cafe_anchors": 3}

CENTER = (37.5663, 126.9919)  # 을지로3가역
NEAR = 260                    # 직선 260m, 걸어서 5분쯤
AREA = 1000
PLAY = 900                    # 구경할 곳은 을지로3가역에서 이 거리까지

# 간판과 등록된 상호가 다른 기준점: 간판 이름 -> (주소, 등록된 상호)
ALIAS = {
    "커피한약방": ("삼일대로12길 16-6", "커피수공업"),
    "호텔수선화": ("충무로7길 17", "수선화"),
    "을지다방": ("을지로 124-1", "을지"),
}
# 간판과 등록된 상호가 다른 백년가게: (등록된 상호, 주소) -> 간판 이름들. 맨 앞 이름을 화면에 쓴다.
SIGN = {("을지", "충무로 49-2"): ("을지OB베어", "을지오비베어")}
SKIP_LICENSE = re.compile(r"호프|소주방|감성주점|룸살롱|키즈|아이스크림|급식")
# 술집이 "경양식"이나 "한식"으로 허가를 받는 일이 많아서 업종만으로는 구별되지 않는다. is_bar를 본다.
BAR = re.compile(r"펍|pub|술집|포차|야장|와이너리|와인|보틀|비어|맥주|맥파이|호프|칵테일|위스키|레코드|주점|주락|이자카야|골뱅이|오뎅|막걸리|사케|아페리티보", re.I)
FOOD = re.compile(r"식당|밥|국|탕|면|찌개|순두부|갈비|고기|한우|돼지|삼겹|냉삼|불고기|정육|쭈꾸미|곱창|닭|만두|우동|라멘|덮밥|돈까스|돈가스|돈카츠|함박|스시|초밥|참치|횟집|회집"
                  r"|파스타|피자|스텍|스테이크|버거|쌀국수|pho|커리|카레|분식|보쌈|족발|한정식|(?:옥|관)(?:\s|$)", re.I)
VAGUE = {"한식", "식당", "분식", "일식", "중식", "일식 회/초밥", "김밥/만두/분식"}  # 무엇을 파는지 알기 어려운 업종
# 검색해 보니 술집인 곳 (2026-12-25). 울티모와 더 커튼룸은 무엇을 하는 곳인지 찾지 못해서 뺐다.
BARS = {"을지로 브이", "로바타카미", "코요", "해온", "사랑평화지구", "취향로3가", "토리키조쿠 을지로3가점",
        "오하이요 을지로3가점", "제주침시술소 을지로점", "울티모", "더 커튼룸"}
NOT_BARS = {"도우큐먼트"}  # 피자 가게
# 이름으로 거르는 곳: 구내식당 운영사, 노래주점, 사무실
SKIP_NAME = re.compile(r"에프앤에스|푸드시스템|웰스토리|급식|케이터링|구내|공사|본부|노래|단란|유흥|룸싸롱|기획|컴퍼니|플래닝|무역|유통|주식회사|인터내셔널|에프앤비|건설|산업|프라퍼티|코퍼레이션|아카데미|조합")
BRAND = re.compile(r"메가엠지씨|할리스|커피빈|이디야|투썸|컴포즈|테라로사|만랩|스타벅스|빽다방|놀숲|우디|알리바바|아운티제니|카페051|리틀파파포|북창동순두부|혼술바|스시히바리|배떡|치르치르|하이디라오")
KNOWN = {"한식", "중국식", "일식", "경양식", "분식", "횟집"}

clean = lambda s: re.sub(r"\s+", " ", re.sub(r"\(.*?\)|주식회사", " ", s)).strip()


def meters(a, b):
    return math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 111000 * math.cos(math.radians(a[0])))


def get(url, data=None, headers=None):
    for wait in (3, 10, 30, None):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, headers or {}), timeout=90) as r:
                return r.read()
        except (OSError, http.client.HTTPException) as e:  # 받다가 끊긴 경우도 다시 받는다
            if wait is None or getattr(e, "code", 500) in (400, 401, 403, 404):
                sys.exit(f"받지 못함: {urllib.parse.urlsplit(url).netloc} {e}")
            time.sleep(wait)


def fetch_genrank():
    key = os.environ.get("GENRANK_API_KEY")
    url = "https://www.genrank.com/api/v2/questions/results?language=ko&slugs=" + ",".join(QUESTIONS)
    d = json.loads(get(url, headers={"Authorization": "Bearer " + key} if key else {}))
    if d.get("missing") or len(d["results"]) != len(QUESTIONS):
        sys.exit("GenRank 질문이 빠졌음: " + ", ".join(d.get("missing", [])))
    return d["results"]


def read_answers(gen):
    """GenRank 답변을 정리한다. 질문마다 이번 주 답변(responses)과 최근 4주 집계(cells_4w)가 따로 온다.

    said    최근 4주에 나온 이름들
    before  그 가운데 지난주까지 나온 이름들
    now     이번 주에 나온 이름 -> 그 이름을 말한 AI들
    best    이번 주에 AI 2개 이상이 말한 가게. ai는 [AI 이름, 몇 번째로 말했는지]이고 먼저 말한 순서다.
    """
    said, before, now, best, models, answers = {}, set(), collections.defaultdict(set), {}, {}, 0
    for res in gen:
        cells, week = res["cells_4w"], res["week_start"]
        if week != gen[0]["week_start"] or cells["to_week"] != week or any(x["week_start"] != week for x in res["responses"]):
            sys.exit("GenRank 답변의 주가 서로 다름: " + res["question"]["slug"])
        # 최근 4주 동안 AI마다 몇 번 물었는지
        answers += sum({c["model_id"]: c["trials"] for c in cells["cells"]}.values())
        models.update({m["model_id"]: m["name"] for m in res["models"]})
        # 띄어쓰기만 다르면 한 번만 센다.
        said.update({norm(e["name"]): e["name"] for e in res["entities"]})
        order, this_week, total = collections.defaultdict(dict), collections.Counter(), collections.Counter()
        for c in cells["cells"]:
            total[c["entity_id"]] += c["mentions"]
        for x in res["responses"]:
            this_week.update({e["id"] for e in x["entities"]})
            for e in x["entities"]:
                said[norm(e["name"])] = e["name"]
                now[e["name"]].add(models[x["model_id"]])
                ranks = order[e["name"]]
                ranks[x["model_id"]] = min(e["rank"], ranks.get(x["model_id"], e["rank"]))
        # 4주 동안 나온 횟수가 이번 주에 나온 횟수보다 많으면 지난주까지도 나온 이름이다.
        before |= {e["name"] for e in res["entities"] if total[e["id"]] > this_week[e["id"]]}
        for name, ranks in order.items():
            if len(ranks) >= 2 and len(ranks) > len(best.get(name, {"ai": []})["ai"]):
                best[name] = dict(name=name, ai=[[models[i], n] for i, n in sorted(ranks.items(), key=lambda t: (t[1], models[t[0]]))],
                                  q=res["question"]["text"], kind="cafe" if "cafes" in res["question"]["slug"] else "meal")
    return dict(said=Said(said.values()), before=Said(before), now=now, best=best, answers=answers,
                week=gen[0]["week_start"], models=[models[m["model_id"]] for m in gen[0]["models"]])


def newly_said(shop, heard):
    """최근 4주 가운데 이번 주에 처음 나온 가게면 AI가 말한 이름을, 아니면 None을 준다. shop은 같은 가게의 여러 표기다.
    뽑기에서 뺄 때는 비슷하기만 해도 빼지만, 여기서는 확실히 같은 이름만 센다."""
    if any(x in heard["before"] for x in shop):
        return None
    return next((name for name in heard["now"] if any(equal(name, x) for x in shop)), None)


def fetch_seoul(code):
    """서울 열린데이터광장의 표 하나를 줄 단위로 받는다."""
    form = dict(srvType="S", infId=code, serviceKind=1, pageNo=1, gridTotalCnt="", ssUserId="SAMPLE_VIEW",
                strWhere="", strOrderby="", filterCol="필터선택", txtFilter="")
    raw = get("https://datafile.seoul.go.kr/bigfile/iot/sheet/csv/download.do", urllib.parse.urlencode(form).encode(),
              {"Referer": "https://data.seoul.go.kr/"}).decode("cp949", "replace")
    rows = list(csv.DictReader(io.StringIO(raw)))
    if not rows or ("휴관일" if code == play.CULTURE else "영업상태명") not in rows[0]:
        sys.exit("서울시 자료 형식이 바뀌었음: " + code)
    return rows


def open_shops(files, spot):
    """영업 중인 가게를 주소별로 모은다. 위치를 아는 주소만 남긴다."""
    out, day = collections.defaultdict(list), ""
    for rows in files:
        for r in rows:
            day = max(day, r["데이터갱신일자"].strip()[:10])
            m = re.search(r"구\s+(\S+(?:로|길))\s*(?:지하\s*)?(\d+(?:-\d+)?)", r["도로명주소"])
            if m and f"{m[1]} {m[2]}" in spot and r["영업상태명"].startswith("영업"):
                a = f"{m[1]} {m[2]}"
                out[a].append(dict(id=r["관리번호"], name=clean(r["사업장명"]), key=norm(r["사업장명"]),
                                   kind=r["업태구분명"], addr=a, at=spot[a], floor=play.floor_of(r["도로명주소"][m.end():])))
    return out, day


def is_bar(name, cat, floor):
    """밥집으로 권하기 어려운 술집인가. 확실하지 않으면 술집으로 본다.

    을지로 술집은 대개 위층에 있고 이름만으로는 무엇을 파는지 알 수 없다. 그래서 경양식이거나
    2층 이상이면 이름에 음식이 드러나는 곳만 남긴다. 멀쩡한 식당도 몇 곳 빠지지만 후보는 넉넉하다.
    """
    if name in BARS or BAR.search(name):
        return True
    unclear = cat == "경양식" or cat in VAGUE and floor.isdigit() and int(floor) > 1
    return unclear and name not in NOT_BARS and not FOOD.search(name)


def same(key, x):
    """이름이 같거나, 지점명과 회사명을 떼면 같은가."""
    b = base(key)
    return x == key or len(b) >= 2 and (base(x) == b or len(b) >= 3 and (b in x or len(x) >= 3 and x in key))


def category(shop, lic):
    """상가정보의 '백반/한정식'은 분류 못 한 가게가 많아 인허가 업태로 바꾼다."""
    if shop["small"] != "백반/한정식":
        return shop["small"]
    return lic["kind"].replace("중국식", "중식") if lic["kind"] in KNOWN else "식당"


def find_anchor(name, licensed):
    if name in ALIAS:
        addr, reg = ALIAS[name]
        return [x for x in licensed.get(addr, []) if x["key"] == norm(reg)]
    k = norm(name)
    rows = [x for v in licensed.values() for x in v if meters(CENTER, x["at"]) <= AREA]
    b = base(re.sub(r"^을지(?=.{3})", "", k))
    for test in (lambda x: x["key"] == k, lambda x: len(b) >= 2 and base(x["key"]) == b,
                 lambda x: len(b) >= 3 and x["key"].startswith(b)):
        hit = [x for x in rows if test(x)]
        if hit:
            return hit
    return []


def century_shops(old, said, licensed):
    """영업 중이고 AI가 말하지 않은 백년가게. 이름은 간판 이름으로 바꾼다."""
    out = []
    for name, *rest in old:
        signs = SIGN.get((name, rest[2]), (name,))
        if not any(x in said for x in signs) and any(x["key"] == norm(name) for x in licensed.get(rest[2], [])):
            out.append([signs[0], *rest])
    return out


def roads(spots):
    """지도에 그릴 길. 건물번호는 길을 따라 커지므로 번호 순서로 이으면 길 모양이 된다.
    홀수와 짝수는 길 양쪽이라 둘의 가운데를 잡는다. 을지로3가역에서 동쪽, 남쪽으로 몇 m인지로 적는다."""
    by = collections.defaultdict(lambda: collections.defaultdict(lambda: ([], [])))
    for addr, at in spots.items():
        m = re.fullmatch(r"(\S+(?:로|길)) (\d+)(?:-\d+)?", addr)
        if m:
            n = int(m[2])
            xy = (at[1] - CENTER[1]) * 88000, (CENTER[0] - at[0]) * 111000
            by[m[1]][n // (6 if m[1].endswith("길") else 10)][n % 2].append(xy)
    out = []
    for name, bins in sorted(by.items()):
        alley, parts = name.endswith("길"), [[]]
        for k in sorted(bins):
            side = [[statistics.median(p[j] for p in s) for j in (0, 1)] for s in bins[k] if s]
            if len(side) < 2 and not alley:
                continue
            p = [statistics.mean(q[j] for q in side) for j in (0, 1)]
            if parts[-1] and math.dist(parts[-1][-1], p) > (130 if alley else 650):
                parts.append([])
            parts[-1].append(p)
        for q in parts:
            if len(q) > 1:
                mid = [[(a[j] + 2 * b[j] + c[j]) / 4 for j in (0, 1)] for a, b, c in zip(q, q[1:], q[2:])]
                out.append(["" if alley else name, [round(v) for p in (q[0], *mid, q[-1]) for v in p]])
    return out


def build(stock, gen, files, culture, games, checked, verbose=False):
    """받아 온 자료를 걸러 data.json에 담을 내용을 만든다. 가게가 너무 적으면 멈춘다.

    culture, games, checked는 구경할 곳의 자료다(scripts/play.py).
    """
    rows = [dict(zip(stock["fields"], r)) for r in stock["shops"]]
    names, heads, prefixes = (set(stock["chains"][k]) for k in ("names", "heads", "prefixes"))
    prefixes = tuple(prefixes)
    old_names = {(o[0], o[3]) for o in stock["old"]}
    licensed, day = open_shops(files, {a: tuple(at) for a, at in stock["spots"].items()})

    heard = read_answers(gen)
    said = heard["said"]

    anchors, lost = [], []
    for t in heard["best"].values():
        hit = find_anchor(t["name"], licensed)
        if not hit or max(meters(p["at"], q["at"]) for p in hit for q in hit) > 80:
            lost.append((t["name"], len(t["ai"]), [x["addr"] for x in hit]))
        else:
            anchors.append(dict(t, addr=hit[0]["addr"], at=[round(v, 5) for v in hit[0]["at"]]))

    def chain(key):
        return key in names or key[:4] in heads or key.startswith(prefixes) or bool(BRAND.search(key))

    alias = {norm(reg) for _, reg in ALIAS.values()}  # 같은 상호로 다른 주소에 있으면 이전한 가게일 수 있다
    pool, news, dropped, seen, around = [], {}, collections.Counter(), set(), 0
    for r in rows:
        k = r["kind"]
        if not any(meters(x["at"], r["at"]) <= NEAR and x["kind"] == k for x in anchors):
            continue
        around += 1
        if SKIP_NAME.search(r["name"]):
            dropped["식당이 아닌 이름"] += 1
            continue
        if (r["name"], r["addr"]) in old_names or (r["key"], r["addr"]) in seen:
            dropped["겹치는 등록"] += 1
            continue
        seen.add((r["key"], r["addr"]))
        keys, written = {r["key"], r["full"]}, {r["name"], r["key"]}
        lic = sorted((x for x in licensed.get(r["addr"], []) if same(r["full"], x["key"]) or same(r["key"], x["key"])),
                     key=lambda x: x["key"] not in keys)
        if not lic:
            dropped["영업 확인 안 됨"] += 1
            continue
        lic = lic[0]
        if lic["id"] in seen:
            dropped["겹치는 등록"] += 1
            continue
        seen.add(lic["id"])
        keys.add(lic["key"])
        written.add(lic["name"])
        if SKIP_LICENSE.search(lic["kind"]):
            dropped["술집 등"] += 1
            continue
        # "지하철다방"이 "지하철"로 등록된 경우처럼 다방은 간판 이름을 쓴다.
        if k == "meal" and re.search(r"카페|커피|다방|찻집", r["name"] + lic["name"]):
            dropped["식당으로 등록된 카페"] += 1
            continue
        name, cat = r["name"] if r["key"].endswith("다방") else lic["name"], category(r, lic)
        floor = r["floor"] or lic["floor"]
        if k == "meal" and (is_bar(name, cat, floor) or BAR.search(r["name"])):
            dropped["술집 등"] += 1
            continue
        if any(chain(x) for x in keys):
            dropped["체인"] += 1
        elif any(x in said for x in written) or k == "cafe" and keys & alias or r["addr"] in {x["addr"] for x in anchors if x["kind"] == k}:
            dropped["AI가 말함"] += 1
            new = newly_said(written, heard)
            if new:
                news.setdefault(new, [name, sorted(heard["now"][new])])
        else:
            pool.append([name, k, cat, r["addr"], floor, round(r["at"][0], 5), round(r["at"][1], 5)])

    old = century_shops(stock["old"], said, licensed)
    told = set(map(code, said.names))
    sights = [p for p in play.places(culture, games, checked, stock["spots"], lambda at: meters(CENTER, at) <= PLAY)
              if code(p["name"]) not in told]

    count = collections.Counter([p[1] for p in pool] + ["sight"] * len(sights) + [a["kind"] + "_anchors" for a in anchors])
    print("GenRank", heard["week"], "주, 인허가", day, "기준")
    print("기준점 근처 가게", around, "후보", dict(count), "백년가게", len(old), "뺀 가게", dict(dropped), "그중 이번 주에 새로", len(news), "위치를 못 찾은 기준점", len(lost))
    if verbose:
        print("기준점", [(x["name"], len(x["ai"]), x["addr"]) for x in anchors], "\n못 찾음", lost)
    short = [k for k, n in AT_LEAST.items() if count.get(k, 0) < n]
    if short:
        sys.exit("가게가 너무 적어서 멈춤: " + ", ".join(short))
    return dict(week=heard["week"], checked=day, models=heard["models"], center=CENTER,
                answers=heard["answers"], said=sorted(told), news=sorted(news.values()),
                anchors=anchors, old=old, pool=pool, play=sights, roads=roads(stock["spots"]))


def main():
    if "--fake" in sys.argv:
        from fake import Town
        town = Town()
        inputs = town.stock(), town.answers, [town.licences], town.culture, town.games, town.checked
    else:
        with concurrent.futures.ThreadPoolExecutor(5) as ex:
            gen = ex.submit(fetch_genrank)
            *files, culture, games = ex.map(fetch_seoul, [*LICENSES, play.CULTURE, play.GAMES])
            stock, checked = (json.load(open(ROOT / "data" / f)) for f in ("base.json", "play.json"))
            inputs = stock, gen.result(), files, culture, games, checked
    data = build(*inputs, verbose="--verbose" in sys.argv)
    with open(ROOT / "site/data.json", "w") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
