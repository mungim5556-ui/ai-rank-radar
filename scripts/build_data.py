"""을지로 화면 시안에 쓸 data.json을 만든다.

입력 (모두 저장소 밖에 둔다)
  --genrank  GET /api/v2/questions/results 응답 (을지로 카페·맛집 질문 6개)
  --shops    소상공인시장진흥공단 상가(상권)정보, 서울 CSV. 위치와 업종에 쓴다.
  --license  서울시 음식점 인허가 정보 CSV (cp949). 영업 중인지 확인하는 데 쓴다.
             중구 OA-18653·OA-18678, 종로구 OA-18652·OA-18677
  --old      중소벤처기업부 백년가게 지정 현황 CSV (cp949)

규칙
  기준점(anchors): 이번 주에 AI 2개 이상이 말했고, 인허가 자료에서 영업 중인 가게
  후보(pool):      기준점에서 260m 안의 같은 업종 가게.
                   상가정보와 인허가 자료에 같은 주소, 같은 이름으로 있고 영업 중인 곳만 쓴다.
                   최근 4주 답변에 나온 가게, 기준점과 주소가 같은 가게, 체인, 술집은 뺀다.

이름으로 맞추기 때문에 등록된 상호가 간판과 다른 가게는 놓칠 수 있다.
구경 가게(문구, 조명 등)는 인허가 업종이 아니어서 영업 여부를 확인하지 못한다.
"""
import argparse, collections, csv, io, json, math, re

CENTER = (37.5663, 126.9919)  # 을지로3가역
NEAR = 260                    # 직선 260m, 걸어서 5분쯤
AREA = 1000
CHAIN = 5                     # 서울에 이보다 많으면 체인
HEAD = 8                      # 앞 네 글자가 같은 음식점이 이보다 많은 동에 있으면 체인
CHAIN_PREFIX = 15             # "투썸플레이스○○점"처럼 지점명이 붙은 이름을 거를 때

# 간판과 등록된 상호가 다른 기준점: 간판 이름 -> (주소, 등록된 상호)
ALIAS = {
    "커피한약방": ("삼일대로12길 16-6", "커피수공업"),
    "호텔수선화": ("충무로7길 17", "수선화"),
    "을지다방": ("을지로 124-1", "을지"),
}
# 백년가게는 원본 주소에 오타와 괄호가 섞여 있어 손으로 맞춘다. "저녁"은 맥줏집이라 저녁에만 나온다.
OLD = {
    "을지": ("충무로 49-2", "저녁"),
    "부산복집": ("수표로2길 25", "식사"),
    "은주식당": ("창경궁로8길 32", "식사"),
}
MEAL = {"한식", "중식", "일식", "서양식", "동남아시아", "기타 외국식", "기타 간이"}
SKIP = re.compile(r"구내식당|뷔페|기사식당|출장|도시락|아이스크림|빵|떡|한과|토스트|피자|버거|치킨")
SKIP_LICENSE = re.compile(r"호프|소주방|감성주점|룸살롱|키즈|아이스크림|급식")
# 이름으로 거르는 곳: 구내식당 운영사, 노래주점, 사무실
SKIP_NAME = re.compile(r"에프앤에스|푸드시스템|웰스토리|급식|케이터링|구내|공사|본부|노래|단란|유흥|룸싸롱|기획|컴퍼니|플래닝|무역|유통|주식회사|인터내셔널|에프앤비|건설|산업|프라퍼티|코퍼레이션|아카데미|조합")
BRAND = re.compile(r"메가엠지씨|할리스|커피빈|이디야|투썸|컴포즈|테라로사|만랩|스타벅스|빽다방|놀숲|우디|알리바바|아운티제니|카페051|리틀파파포|북창동순두부|혼술바|스시히바리|배떡|치르치르")
# 구경 업종은 길에서 볼 수 있는 1층 가게만 쓴다. (위층 "서점"은 출판사 사무실인 경우가 많다)
SIGHT = {"서점", "사진기/기타 광학기기 소매업", "문구/회화용품 소매업", "장난감 소매업", "중고 상품 소매업",
         "악기 소매업", "음반/비디오물 소매업", "전기용품/조명장치 소매업", "철물/공구 소매업"}
SIGHT_NAME = re.compile(r"서점|책|북|문구|카메라|완구|토이|장난감|레코드|음반|악기|기타|조명|철물|공구|좌판")
KNOWN = {"한식", "중국식", "일식", "경양식", "분식", "횟집"}

norm = lambda s: re.sub(r"[^0-9a-z가-힣]", "", re.sub(r"\(.*?\)", "", s).lower())
base = lambda s: re.sub(r"(을지로?|충무로|종로|명동)?(\d가)?(역)?(본점|직영점|플래그십|점)?$", "", s) or s
clean = lambda s: re.sub(r"\s+", " ", re.sub(r"\(.*?\)|주식회사", " ", s)).strip()


def meters(a, b):
    return math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 111000 * math.cos(math.radians(a[0])))


def load_shops(path):
    chains, heads, rows = collections.Counter(), collections.defaultdict(set), []
    for r in csv.DictReader(open(path, encoding="utf-8-sig")):
        k = norm(r["상호명"])
        chains[k] += 1
        if r["상권업종대분류명"] == "음식":
            heads[k[:4]].add(r["행정동명"])
        if r["시군구명"] not in ("중구", "종로구") or not r["위도"]:
            continue
        at = (float(r["위도"]), float(r["경도"]))
        if meters(CENTER, at) > AREA + NEAR:
            continue
        rows.append(dict(name=" ".join(filter(None, [r["상호명"], r["지점명"]])), key=k,
                         full=norm(r["상호명"] + r["지점명"]), big=r["상권업종대분류명"], mid=r["상권업종중분류명"],
                         small=r["상권업종소분류명"], at=at, floor=r["층정보"],
                         addr=re.sub(r"^서울특별시 \S+ ", "", r["도로명주소"])))
    chains.update({"^" + h: len(dong) for h, dong in heads.items() if len(h) == 4})
    return rows, chains


def load_license(paths, spot):
    """영업 중인 가게를 주소별로 모은다. 위치를 아는 주소만 남긴다."""
    out, day = collections.defaultdict(list), ""
    for p in paths:
        for r in csv.DictReader(io.StringIO(open(p, "rb").read().decode("cp949", "replace"))):
            day = max(day, r["데이터갱신일자"].strip()[:10])
            m = re.search(r"구\s+(\S+(?:로|길))\s*(?:지하\s*)?(\d+(?:-\d+)?)", r["도로명주소"])
            if m and f"{m[1]} {m[2]}" in spot and r["영업상태명"].startswith("영업"):
                a = f"{m[1]} {m[2]}"
                out[a].append(dict(id=r["관리번호"], name=clean(r["사업장명"]), key=norm(r["사업장명"]),
                                   kind=r["업태구분명"], addr=a, at=spot[a]))
    return out, day


def same(key, x):
    """이름이 같거나, 지점명과 회사명을 떼면 같은가."""
    b = base(key)
    return x == key or len(b) >= 2 and (base(x) == b or len(b) >= 3 and (b in x or len(x) >= 3 and x in key))


def kind(r):
    if r["small"] == "카페":
        return "cafe"
    if r["big"] == "음식" and r["mid"] in MEAL and not SKIP.search(r["small"]):
        return "meal"
    if r["small"] in SIGHT and r["floor"] in ("", "1") and SIGHT_NAME.search(r["name"]):
        return "sight"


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


def main():
    ap = argparse.ArgumentParser()
    for f in ("genrank", "shops", "old", "out"):
        ap.add_argument("--" + f, required=True)
    ap.add_argument("--license", required=True, nargs="+")
    a = ap.parse_args()
    rows, chains = load_shops(a.shops)
    licensed, day = load_license(a.license, {r["addr"]: r["at"] for r in rows})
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
        hit = find_anchor(t["name"], licensed)
        if not hit or max(meters(p["at"], q["at"]) for p in hit for q in hit) > 80:
            lost.append((t["name"], len(t["ai"]), [x["addr"] for x in hit]))
        else:
            anchors.append(dict(t, addr=hit[0]["addr"], at=[round(v, 5) for v in hit[0]["at"]]))

    def mentioned(key):
        return bool({key, base(key)} & said_base) or any(len(s) >= 3 and (s in key or (len(key) >= 3 and key in s)) for s in said)

    def chain(key):
        return chains[key] > CHAIN or chains["^" + key[:4]] > HEAD or key.startswith(prefixes) or bool(BRAND.search(key))

    alias = {norm(reg) for _, reg in ALIAS.values()}  # 같은 상호로 다른 주소에 있으면 이전한 가게일 수 있다
    pool, dropped, seen = [], collections.Counter(), set()
    for r in rows:
        k = kind(r)
        if not k or SKIP_NAME.search(r["name"]) or (r["key"], r["addr"]) in old_names or (r["key"], r["addr"]) in seen:
            continue
        near = [x for x in anchors if meters(x["at"], r["at"]) <= NEAR and (k == "sight" or x["kind"] == k)]
        if not near:
            continue
        seen.add((r["key"], r["addr"]))
        name, cat = r["name"], r["small"]
        keys = {r["key"], r["full"]}
        if k != "sight":
            lic = sorted((x for x in licensed.get(r["addr"], []) if same(r["full"], x["key"]) or same(r["key"], x["key"])),
                         key=lambda x: x["key"] not in keys)
            if not lic:
                dropped["영업 확인 안 됨"] += 1
                continue
            lic = lic[0]
            if lic["id"] in seen:
                continue
            seen.add(lic["id"])
            keys.add(lic["key"])
            if SKIP_LICENSE.search(lic["kind"]):
                dropped["술집 등"] += 1
                continue
            # "지하철다방"이 "지하철"로 등록된 경우처럼 다방은 간판 이름을 쓴다.
            if k == "meal" and re.search(r"카페|커피|다방", r["name"] + lic["name"]):
                dropped["식당으로 등록된 카페"] += 1
                continue
            name, cat = r["name"] if r["key"].endswith("다방") else lic["name"], category(r, lic)
        if any(chain(x) for x in keys):
            dropped["체인"] += 1
        elif any(mentioned(x) for x in keys) or k == "cafe" and keys & alias or r["addr"] in {x["addr"] for x in anchors if x["kind"] == k}:
            dropped["AI가 말함"] += 1
        else:
            pool.append([name, k, cat, r["addr"], r["floor"], round(r["at"][0], 5), round(r["at"][1], 5)])

    old = []
    for r in list(csv.reader(open(a.old, encoding="cp949", newline="")))[1:]:
        if r[1] in OLD and "구" in r[2][:9]:
            addr, slot = OLD[r[1]]
            lic = [x for x in licensed.get(addr, []) if x["key"] == norm(r[1])]
            if lic and addr in r[2] and norm(r[1]) not in said_base:
                shop = next((x for x in rows if x["addr"] == addr and x["key"] == norm(r[1])), None)
                old.append([r[1], slot, category(shop, lic[0]) if shop else lic[0]["kind"], addr, shop["floor"] if shop else "",
                            *[round(v, 5) for v in lic[0]["at"]]])

    json.dump(dict(week=gen[0]["week_start"], checked=day, models=[models[m["model_id"]] for m in gen[0]["models"]], center=CENTER,
                   anchors=anchors, old=old, pool=pool), open(a.out, "w"), ensure_ascii=False, separators=(",", ":"))
    print("인허가 기준일", day)
    print("기준점", len(anchors), [(x["name"], x["kind"], len(x["ai"]), x["addr"]) for x in anchors])
    print("기준점에서 빠짐", lost)
    print("AI가 말한 이름", len(said), "뺀 가게", dict(dropped))
    print("후보", dict(collections.Counter(p[1] for p in pool)))
    print("업종", collections.Counter(p[2] for p in pool).most_common())
    print("백년가게", old)


main()
