"""scripts/update.py의 시험. 지어낸 가게(scripts/fake.py)를 쓰고 인터넷에 접속하지 않는다."""
import contextlib
import io
import json
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "scripts"))
import update
from fake import Town, answer, licence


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


class Answers(unittest.TestCase):
    def test_order_each_ai_said_it(self):
        heard = update.read_answers([answer({"가 AI": ["첫집", "둘집"], "나 AI": ["둘집"], "다 AI": []})])
        self.assertEqual(heard["best"]["둘집"]["ai"], [["나 AI", 1], ["가 AI", 2]])
        self.assertNotIn("첫집", heard["best"])  # AI 하나만 말한 가게는 출발점이 아니다
        self.assertEqual(heard["answers"], 12)

    def test_newly_said_this_week(self):
        heard = update.read_answers([answer({"가 AI": ["새집 을지로점", "있던집"]}, earlier=["있던집", "옛집"])])
        self.assertEqual(update.newly_said({"새집"}, heard), "새집 을지로점")
        self.assertIsNone(update.newly_said({"있던집"}, heard))
        self.assertIsNone(update.newly_said({"옛집"}, heard))
        self.assertIn("새집식당", heard["said"])  # 비슷하면 뽑기에서는 빼지만
        self.assertIsNone(update.newly_said({"새집식당"}, heard))  # AI가 말했다고 보여 주지는 않는다

    def test_name_from_another_question_is_not_new(self):
        first = answer({"가 AI": ["가게하나"]})
        second = answer({"가 AI": []}, earlier=["가게하나"], slug="places-cafes")
        self.assertIsNone(update.newly_said({"가게하나"}, update.read_answers([first, second])))

    def test_stops_when_weeks_are_mixed(self):
        with self.assertRaises(SystemExit):
            update.read_answers([answer({"가 AI": ["첫집"]}), answer({"가 AI": ["첫집"]}, week="2025-12-28")])
        old = answer({"가 AI": ["첫집"]})
        old["responses"][0]["week_start"] = "2025-12-28"
        with self.assertRaises(SystemExit):
            update.read_answers([old])


def build(town):
    with contextlib.redirect_stdout(io.StringIO()):
        return update.build(town.stock(), town.answers, [town.licences])


class Build(unittest.TestCase):
    """받아 온 자료가 뽑기 후보가 되기까지 전체를 지어낸 동네로 돌려 본다."""

    HERE = "가짜2로 20"  # 기준점에서 가까운 번지

    def pool(self, town):
        return {p[0] for p in build(town)["pool"]}

    def test_each_rule_drops_its_shop(self):
        town = Town()
        town.answers[0]["entities"].append(dict(id="x", name="달빛국수 을지로점"))
        add = lambda name, **more: town.add(name, self.HERE, **more)
        add("멀쩡한집")
        add("달빛 국수")  # AI가 다른 표기로 말한 가게
        add("문닫은집", state="폐업")
        add("한잔하는집", licensed="호프/통닭")
        add("가짜체인")
        add("시험푸드시스템")
        add("책파는커피집")
        town.shops.append(["허가없는집", "허가없는집", "허가없는집", "meal", "한식", "1", self.HERE, town.spots[self.HERE]])
        town.spots["먼길 1"] = [update.CENTER[0] + 0.02, update.CENTER[1]]
        town.add("먼집", "먼길 1")
        added = {s[0] for s in town.shops[-9:]}
        self.assertEqual(self.pool(town) & added, {"멀쩡한집"})

    def test_what_ais_said_never_comes_out(self):
        town = Town()
        data = build(town)
        said = {e["name"] for a in town.answers for e in a["entities"]}
        self.assertFalse(said & {p[0] for p in data["pool"]})
        self.assertFalse(set(data["said"]) & {update.code(p[0]) for p in data["pool"]})
        self.assertEqual([n for n, _ in data["news"]], ["가짜들킨집 1", "가짜들킨집 2", "가짜들킨집 3"])

    def test_candidates_are_within_five_minutes(self):
        data = build(Town())
        for name, kind, _, _, _, *at in data["pool"]:
            near = [a for a in data["anchors"] if kind in ("sight", a["kind"]) and update.meters(a["at"], at) <= update.NEAR + 2]
            self.assertTrue(near, name)

    def test_too_few_shops_keeps_last_week(self):
        """가게가 모자라면 멈추고, 지난주에 만든 파일을 건드리지 않는다."""
        town = Town()
        town.licences = town.licences[:50]
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(update, "ROOT", pathlib.Path(folder)), \
                mock.patch.object(sys, "argv", ["update.py", "--fake"]), contextlib.redirect_stdout(io.StringIO()):
            (pathlib.Path(folder) / "site").mkdir()
            file = pathlib.Path(folder) / "site/data.json"
            update.main()
            before = file.read_text()
            self.assertEqual(json.loads(before)["week"], "2026-01-04")
            with mock.patch("fake.Town", lambda: town), self.assertRaises(SystemExit):
                update.main()
            self.assertEqual(file.read_text(), before)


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
