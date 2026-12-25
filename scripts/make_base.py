"""큰 파일에서 을지로에 필요한 것만 뽑아 data/base.json을 만든다. 상가정보가 새로 나올 때(분기마다)만 돌린다.

  python3 scripts/make_base.py --shops 서울.csv --old 백년가게.csv

  --shops  소상공인시장진흥공단 상가(상권)정보, 서울 CSV (공공데이터포털 15083033)
  --old    중소벤처기업부 백년가게 지정 현황 CSV, cp949 (공공데이터포털 15132695)

GenRank 데이터는 들어 있지 않다.
"""
import argparse, collections, csv, json, re

from update import CENTER, NEAR, ROOT, meters, norm

AREA = 1000
CHAIN = 5          # 서울에 같은 이름이 이보다 많으면 체인
HEAD = 8           # 앞 네 글자가 같은 음식점이 이보다 많은 동에 있으면 체인
CHAIN_PREFIX = 15  # "투썸플레이스○○점"처럼 지점명이 붙은 이름을 거를 때

# 백년가게는 원본 주소에 오타와 괄호가 섞여 있어 손으로 맞춘다. "저녁"은 맥줏집이라 저녁에만 나온다.
OLD = {
    "을지": ("충무로 49-2", "저녁", "생맥주", "1"),
    "부산복집": ("수표로2길 25", "식사", "복 요리", "1"),
    "은주식당": ("창경궁로8길 32", "식사", "한식", ""),
}
MEAL = {"한식", "중식", "일식", "서양식", "동남아시아", "기타 외국식", "기타 간이"}
SKIP = re.compile(r"구내식당|뷔페|기사식당|출장|도시락|아이스크림|빵|떡|한과|토스트|피자|버거|치킨")
# 구경 업종은 길에서 볼 수 있는 1층 가게만 쓴다. (위층 "서점"은 출판사 사무실인 경우가 많다)
SIGHT = {"서점", "사진기/기타 광학기기 소매업", "문구/회화용품 소매업", "장난감 소매업", "중고 상품 소매업",
         "악기 소매업", "음반/비디오물 소매업", "전기용품/조명장치 소매업", "철물/공구 소매업"}
SIGHT_NAME = re.compile(r"서점|책|북|문구|카메라|완구|토이|장난감|레코드|음반|악기|기타|조명|철물|공구|좌판")


def kind(r):
    if r["small"] == "카페":
        return "cafe"
    if r["big"] == "음식" and r["mid"] in MEAL and not SKIP.search(r["small"]):
        return "meal"
    if r["small"] in SIGHT and r["floor"] in ("", "1") and SIGHT_NAME.search(r["name"]):
        return "sight"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shops", required=True)
    ap.add_argument("--old", required=True)
    a = ap.parse_args()

    count, heads, shops, spots = collections.Counter(), collections.defaultdict(set), [], {}
    for r in csv.DictReader(open(a.shops, encoding="utf-8-sig")):
        k = norm(r["상호명"])
        count[k] += 1
        if r["상권업종대분류명"] == "음식":
            heads[k[:4]].add(r["행정동명"])
        if r["시군구명"] not in ("중구", "종로구") or not r["위도"]:
            continue
        at = (round(float(r["위도"]), 6), round(float(r["경도"]), 6))
        if meters(CENTER, at) > AREA + NEAR:
            continue
        addr = re.sub(r"^서울특별시 \S+ ", "", r["도로명주소"])
        spots.setdefault(addr, at)
        row = dict(name=" ".join(filter(None, [r["상호명"], r["지점명"]])), key=k, full=norm(r["상호명"] + r["지점명"]),
                   big=r["상권업종대분류명"], mid=r["상권업종중분류명"], small=r["상권업종소분류명"], floor=r["층정보"], addr=addr, at=at)
        row["kind"] = kind(row)
        if row["kind"]:
            shops.append(row)

    old = []
    for r in list(csv.reader(open(a.old, encoding="cp949", newline="")))[1:]:
        if r[1] in OLD and "구" in r[2][:9] and OLD[r[1]][0] in r[2]:
            addr, slot, cat, floor = OLD[r[1]]
            old.append([r[1], slot, cat, addr, floor, *[round(v, 5) for v in spots[addr]]])

    fields = ["name", "key", "full", "kind", "small", "floor", "addr", "at"]
    line = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    chains = dict(names=sorted(k for k, n in count.items() if n > CHAIN),
                  heads=sorted(h for h, dong in heads.items() if len(h) == 4 and len(dong) > HEAD),
                  prefixes=sorted(k for k, n in count.items() if n > CHAIN_PREFIX and len(k) >= 3))
    with open(ROOT / "data/base.json", "w") as f:
        f.write('{"fields":' + line(fields) + ',\n"old":' + line(old) + ',\n"chains":' + line(chains) + ',\n"spots":' + line(spots)
                + ',\n"shops":[\n' + ",\n".join(line([r[k] for k in fields]) for r in shops) + "\n]}\n")
    print("가게", len(shops), "주소", len(spots), "백년가게", len(old), {k: len(v) for k, v in chains.items()})


main()
