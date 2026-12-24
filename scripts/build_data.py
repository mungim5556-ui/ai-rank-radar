"""을지로 화면 시안에 쓸 data.json을 만든다.

입력 (모두 저장소 밖에 둔다)
  --genrank  GET /api/v2/questions/results 응답 (을지로 카페·맛집 질문 6개)
  --shops    소상공인시장진흥공단 상가(상권)정보, 서울 CSV
  --old      중소벤처기업부 백년가게 지정 현황 CSV (cp949)

규칙
  기준점(anchors): 이번 주에 AI 2개 이상이 말한 가게 중 위치를 찾은 곳
  후보(pool):      기준점에서 260m 안의 같은 업종 가게
                   최근 4주 답변에 나온 가게, 기준점과 주소가 같은 가게, 체인은 뺀다

이름으로 맞추기 때문에 등록된 상호가 간판과 다른 가게는 놓칠 수 있다.
"""
import argparse, collections, csv, json, math, re

CENTER = (37.5663, 126.9919)  # 을지로3가역
NEAR = 260                    # 직선 260m, 걸어서 5분쯤
AREA = 1000
CHAIN = 5                     # 서울에 이보다 많으면 체인
HEAD = 8                      # 앞 네 글자가 같은 음식점이 이보다 많은 동에 있으면 체인
CHAIN_PREFIX = 15             # "투썸플레이스○○점"처럼 지점명이 붙은 이름을 거를 때

# 자동으로 못 찾은 기준점. 주소로 직접 맞췄다.
FIXED = {
    "커피한약방": "삼일대로12길 16-6",
    "호텔수선화": "충무로7길 17",
}
# 백년가게는 원본 주소에 오타와 괄호가 섞여 있어 업종과 함께 손으로 맞춘다.
OLD = {
    "을지": ("충무로 49-2", "저녁"),
    "부산복집": ("수표로2길 25", "식사"),
    "은주식당": ("창경궁로8길 32", "식사"),
}
MEAL = {"한식", "중식", "일식", "서양식", "동남아시아", "기타 외국식", "기타 간이"}
SKIP = re.compile(r"구내식당|뷔페|기사식당|출장|도시락|아이스크림|빵|떡|한과|토스트|피자|버거|치킨")
# 이름으로 거르는 곳: 구내식당 운영사, 노래주점, 사무실
SKIP_NAME = re.compile(r"에프앤에스|푸드시스템|웰스토리|급식|케이터링|구내|공사|본부|노래|단란|유흥|룸싸롱|기획|컴퍼니|플래닝|무역|유통|주식회사|인터내셔널|에프앤비|건설|산업|프라퍼티|코퍼레이션|아카데미|조합")
BRAND = re.compile(r"메가엠지씨|할리스|커피빈|이디야|투썸|컴포즈|테라로사|만랩|스타벅스|빽다방|놀숲|우디|알리바바|아운티제니|카페051")
SIGHT_NAME = re.compile(r"서점|책|북|문구|카메라|완구|토이|장난감|레코드|음반|악기|기타|조명|철물|공구|좌판")
# 구경 업종은 길에서 볼 수 있는 1층 가게만 쓴다. (위층 "서점"은 출판사 사무실인 경우가 많다)
SIGHT = {"서점", "사진기/기타 광학기기 소매업", "문구/회화용품 소매업", "장난감 소매업", "중고 상품 소매업",
         "악기 소매업", "음반/비디오물 소매업", "전기용품/조명장치 소매업", "철물/공구 소매업"}

norm = lambda s: re.sub(r"[^0-9a-z가-힣]", "", re.sub(r"\(.*?\)", "", s).lower())
base = lambda s: re.sub(r"(을지로?)?(\d가)?(역)?(본점|직영점|플래그십|점)$", "", s) or s


def meters(a, b):
    return math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 111000 * math.cos(math.radians(a[0])))


def load_shops(path):
    chains, heads, rows = collections.Counter(), collections.defaultdict(set), []
    for r in csv.DictReader(open(path, encoding="utf-8-sig")):
        chains[norm(r["상호명"])] += 1
        if r["상권업종대분류명"] == "음식":
            heads[norm(r["상호명"])[:4]].add(r["행정동명"])
        if r["시군구명"] not in ("중구", "종로구") or not r["위도"]:
            continue
        at = (float(r["위도"]), float(r["경도"]))
        if meters(CENTER, at) > AREA + NEAR:
            continue
        rows.append(dict(name=" ".join(filter(None, [r["상호명"], r["지점명"]])), key=norm(r["상호명"]),
                         full=norm(r["상호명"] + r["지점명"]), big=r["상권업종대분류명"], mid=r["상권업종중분류명"],
                         small=r["상권업종소분류명"], at=at, floor=r["층정보"],
                         addr=re.sub(r"^서울특별시 \S+ ", "", r["도로명주소"])))
    chains.update({"^" + h: len(dong) for h, dong in heads.items() if len(h) == 4})
    return rows, chains


def find(name, rows):
    k = norm(name)
    b = base(re.sub(r"을지로$", "", k)) or k
    for test in (lambda r: k in (r["key"], r["full"]),
                 lambda r: len(b) >= 2 and b in (r["key"], base(r["full"])),
                 lambda r: len(b) >= 4 and r["key"].startswith(b)):
        hit = [r for r in rows if test(r)]
        if hit:
            return hit
    return []


def kind(r):
    if r["small"] == "카페":
        return "cafe"
    if r["big"] == "음식" and r["mid"] in MEAL and not SKIP.search(r["small"]):
        return "meal"
    if r["small"] in SIGHT and r["floor"] in ("", "1") and SIGHT_NAME.search(r["name"]):
        return "sight"


def main():
    ap = argparse.ArgumentParser()
    for f in ("genrank", "shops", "old", "out"):
        ap.add_argument("--" + f, required=True)
    a = ap.parse_args()
    rows, chains = load_shops(a.shops)
    gen = json.load(open(a.genrank))["results"]

    prefixes = tuple(k for k, n in chains.items() if n > CHAIN_PREFIX and len(k) >= 3)
    old_names = {(norm(n), addr) for n, (addr, _) in OLD.items()}

    said, best, models = set(), {}, {}
    for res in gen:
        models.update({m["model_id"]: m["name"] for m in res["models"]})
        said |= {norm(e["name"]) for e in res["entities"]}
        by = collections.defaultdict(set)
        for x in res["responses"]:
            for e in x["entities"]:
                said.add(norm(e["name"]))
                by[e["name"]].add(x["model_id"])
        for name, ids in by.items():
            if len(ids) >= 2 and len(ids) > len(best.get(name, {"ai": []})["ai"]):
                best[name] = dict(name=name, ai=sorted(models[i] for i in ids), q=res["question"]["text"],
                                  kind="cafe" if "cafes" in res["question"]["slug"] else "meal")
    said_base = said | {base(s) for s in said if len(base(s)) >= 2}

    anchors, lost = [], []
    for t in best.values():
        if t["name"] in FIXED:
            hit = [r for r in rows if r["addr"].startswith(FIXED[t["name"]])]
        else:
            hit = [r for r in find(t["name"], rows) if r["big"] == "음식"]
        hit = [r for r in hit if meters(CENTER, r["at"]) <= AREA]
        spots = {r["at"] for r in hit}
        if not hit or max(meters(p, q) for p in spots for q in spots) > 80:
            lost.append((t["name"], len(t["ai"]), len(hit)))
            continue
        anchors.append(dict(t, addr=hit[0]["addr"], at=[round(v, 5) for v in hit[0]["at"]]))

    def mentioned(r):
        ks = {r["key"], r["full"], base(r["full"])}
        return bool(ks & said_base) or any(len(s) >= 3 and (s in r["full"] or (len(r["key"]) >= 3 and r["key"] in s)) for s in said)

    pool, dropped, seen = [], collections.Counter(), set()
    for r in rows:
        k = kind(r)
        if not k or SKIP_NAME.search(r["name"]) or (r["key"], r["addr"]) in old_names:
            continue
        near = [x for x in anchors if meters(x["at"], r["at"]) <= NEAR and (k == "sight" or x["kind"] == ("cafe" if k == "cafe" else "meal"))]
        if not near or (r["key"], r["addr"]) in seen:
            continue
        seen.add((r["key"], r["addr"]))
        if chains[r["key"]] > CHAIN or chains["^" + r["key"][:4]] > HEAD or r["key"].startswith(prefixes) or BRAND.search(r["name"]):
            dropped["체인"] += 1
        elif mentioned(r) or r["addr"] in {x["addr"] for x in anchors if x["kind"] == k}:
            dropped["AI가 말함"] += 1
        else:
            pool.append([r["name"], k, r["small"], r["addr"], r["floor"], round(r["at"][0], 5), round(r["at"][1], 5)])

    old = []
    for r in list(csv.reader(open(a.old, encoding="cp949", newline="")))[1:]:
        if r[1] in OLD and "구" in r[2][:9]:
            addr, slot = OLD[r[1]]
            spot = [x for x in rows if x["addr"] == addr]
            same = [x for x in spot if x["key"] == norm(r[1])]
            if spot and addr in r[2] and norm(r[1]) not in said_base:
                s = (same or spot)[0]
                old.append([r[1], slot, s["small"] if same else "", addr, s["floor"] if same else "", *[round(v, 5) for v in s["at"]]])

    json.dump(dict(week=gen[0]["week_start"], models=[models[m["model_id"]] for m in gen[0]["models"]], center=CENTER,
                   anchors=anchors, old=old, pool=pool), open(a.out, "w"), ensure_ascii=False, separators=(",", ":"))
    print("기준점", len(anchors), [(x["name"], x["kind"], len(x["ai"]), x["addr"]) for x in anchors])
    print("못 찾음", lost)
    print("AI가 말한 이름", len(said), "뺀 가게", dict(dropped))
    print("후보", collections.Counter(p[1] for p in pool))
    print("소분류", collections.Counter((p[1], p[2]) for p in pool))
    print("백년가게", old)


main()
