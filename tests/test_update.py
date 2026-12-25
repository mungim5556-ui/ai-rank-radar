"""scripts/update.py의 이름 맞추기와 길 그리기 시험. 인터넷에 접속하지 않는다."""
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "scripts"))
import update


def licence(name, address, state="영업/정상", kind="한식"):
    return {"관리번호": name + address, "사업장명": name, "업태구분명": kind, "영업상태명": state,
            "도로명주소": f"서울특별시 중구 {address}, 1층 (을지로3가)", "데이터갱신일자": "2026-01-05 00:00:00"}


class Names(unittest.TestCase):
    def test_same_shop(self):
        self.assertTrue(update.same("시험식당", "시험식당본점"))
        self.assertFalse(update.same("시험식당", "다른식당"))

    def test_unsorted_category_comes_from_licence(self):
        self.assertEqual(update.category({"small": "백반/한정식"}, {"kind": "중국식"}), "중식")
        self.assertEqual(update.category({"small": "백반/한정식"}, {"kind": "기타"}), "식당")
        self.assertEqual(update.category({"small": "국수/칼국수"}, {"kind": "한식"}), "국수/칼국수")


class Licences(unittest.TestCase):
    def test_keeps_only_open_shops_at_known_addresses(self):
        spot = {"시험로 1": update.CENTER, "시험로 2": update.CENTER}
        shops, day = update.open_shops([[licence("연 가게", "시험로 1"), licence("닫은 가게", "시험로 2", "폐업"),
                                         licence("먼 가게", "다른로 9")]], spot)
        self.assertEqual({a: [x["name"] for x in v] for a, v in shops.items()}, {"시험로 1": ["연 가게"]})
        self.assertEqual(day, "2026-01-05")


def answers(*this_week, earlier=(), week="2026-01-04", slug="places-dining--seoul-jung"):
    """GenRank 응답 모양의 가짜 답변. this_week는 (AI, 이번 주에 말한 순서대로 적은 이름들)이다."""
    names = sorted({n for _, said in this_week for n in said} | set(earlier))
    ais = [ai for ai, _ in this_week]
    cells = [dict(entity_id=n, model_id=ai, trials=4, mentions=(n in said) + (n in earlier)) for ai, said in this_week for n in names]
    return dict(question=dict(slug=slug, text="을지로 맛집 추천해 줘"), week_start=week, models=[dict(model_id=a, name=a + " AI") for a in ais],
                entities=[dict(id=n, name=n) for n in names], cells_4w=dict(to_week=week, cells=cells),
                responses=[dict(model_id=ai, week_start=week, entities=[dict(id=n, name=n, rank=i + 1) for i, n in enumerate(said)])
                           for ai, said in this_week])


class Answers(unittest.TestCase):
    def test_order_each_ai_said_it(self):
        heard = update.read_answers([answers(("가", ["첫집", "둘집"]), ("나", ["둘집"]), ("다", []))])
        self.assertEqual(heard["best"]["둘집"]["ai"], [["나 AI", 1], ["가 AI", 2]])
        self.assertNotIn("첫집", heard["best"])  # AI 하나만 말한 가게는 출발점이 아니다
        self.assertEqual(heard["answers"], 12)

    def test_newly_said_this_week(self):
        heard = update.read_answers([answers(("가", ["새집 을지로점", "있던집"]), earlier=["있던집", "옛집"])])
        self.assertEqual(update.newly_said({"새집"}, heard), "새집 을지로점")
        self.assertIsNone(update.newly_said({"있던집"}, heard))
        self.assertIsNone(update.newly_said({"옛집"}, heard))
        self.assertIn("새집식당", heard["said"])  # 비슷하면 뽑기에서는 빼지만
        self.assertIsNone(update.newly_said({"새집식당"}, heard))  # AI가 말했다고 보여 주지는 않는다

    def test_name_from_another_question_is_not_new(self):
        first = answers(("가", ["가게하나"]))
        second = answers(("가", []), earlier=["가게하나"], slug="places-cafes--seoul-jung")
        self.assertIsNone(update.newly_said({"가게하나"}, update.read_answers([first, second])))

    def test_stops_when_weeks_are_mixed(self):
        with self.assertRaises(SystemExit):
            update.read_answers([answers(("가", ["첫집"])), answers(("가", ["첫집"]), week="2025-12-28")])
        old = answers(("가", ["첫집"]))
        old["responses"][0]["week_start"] = "2025-12-28"
        with self.assertRaises(SystemExit):
            update.read_answers([old])


class CenturyShops(unittest.TestCase):
    def test_signboard_name_is_checked(self):
        """등록된 상호가 짧아도 AI가 간판 이름을 말했으면 뽑지 않는다."""
        (name, address), signs = next(iter(update.SIGN.items()))
        old = [[name, "저녁", "생맥주", address, "1", *update.CENTER], ["시험옥", "식사", "한식", "시험로 1", "1", *update.CENTER]]
        licensed = {address: [{"key": update.norm(name)}], "시험로 1": [{"key": "시험옥"}]}
        names = lambda said: [o[0] for o in update.century_shops(old, update.Said(said), licensed)]
        self.assertEqual(names(["다른가게"]), [signs[0], "시험옥"])
        self.assertEqual(names([signs[1]]), ["시험옥"])
        self.assertEqual(names(["시험옥 본점"]), [signs[0]])


class Roads(unittest.TestCase):
    def setUp(self):
        lat, lon = update.CENTER
        # 번호 1마다 동쪽으로 10m. 홀수는 북쪽 15m, 짝수는 남쪽 15m에 있다.
        self.spots = {f"시험로 {n}": (lat + (15 if n % 2 else -15) / 111000, lon + n * 10 / 88000) for n in range(1, 60)}

    def test_line_runs_down_the_middle(self):
        (name, line), = update.roads(self.spots)
        self.assertEqual(name, "시험로")
        self.assertTrue(all(abs(y) <= 1 for y in line[1::2]), line)
        self.assertEqual(line[0::2], sorted(line[0::2]))

    def test_breaks_where_the_road_is_cut(self):
        far = {f"시험로 {n}": (at[0], at[1] + 1500 / 88000) for n, at in
               ((int(a.split()[1]) + 200, at) for a, at in self.spots.items())}
        self.assertEqual(len(update.roads(self.spots | far)), 2)


if __name__ == "__main__":
    unittest.main()
