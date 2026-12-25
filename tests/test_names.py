"""scripts/names.py 시험. AI가 말한 가게가 다른 표기로 뽑기에 섞이지 않는지 본다."""
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "scripts"))
from names import Said, base, code, equal, norm, sound


class Names(unittest.TestCase):
    def test_norm_drops_brackets_and_marks(self):
        self.assertEqual(norm("Cafe 시험 (을지로점)"), "cafe시험")

    def test_base_drops_branch(self):
        for name in ("시험식당을지로점", "시험식당본점", "시험식당을지로지점", "시험식당을지로3가점"):
            self.assertEqual(base(name), "시험식당")

    def test_sound_matches_english_with_korean(self):
        self.assertEqual(sound("Blue Door Coffee"), sound("블루 도어"))
        self.assertEqual(sound("sushi tomo"), sound("스시 토모"))
        self.assertNotEqual(sound("Blue Door Coffee"), sound("블루 문"))

    def test_code_is_the_same_as_the_page(self):
        self.assertEqual(code("Cafe 시험 (을지로점)"), "3a2553ac")  # tests/course.test.js와 같은 값


class Mentioned(unittest.TestCase):
    def test_same_shop_written_differently(self):
        for ai, shop in (("물감커피앤바 을지로점", "물감커피&바"), ("충무로 2층집", "충무로 이층집"), ("Blue Door Coffee", "블루 도어"),
                         ("장흥", "장흥루"), ("미나리집 을지로점", "미나리집 을지로지점"),
                         ("을지로 벌", "벌"), ("언덕길 을지로점", "언덕길 한정식"), ("시험한우정", "시험한우방")):
            self.assertIn(shop, Said([ai]), f"{ai} = {shop}")

    def test_equal_is_stricter(self):
        """화면에 'AI가 말한 가게'라고 적을 때는 비슷한 이름을 넣지 않는다."""
        for a, b in (("물감커피앤바 을지로점", "물감커피&바"), ("충무로 2층집", "충무로 이층집"), ("Blue Door Coffee", "블루 도어")):
            self.assertTrue(equal(a, b), f"{a} = {b}")
        for a, b in (("장흥", "장흥루"), ("시험한우정", "시험한우방"), ("언덕길 을지로점", "언덕길 한정식")):
            self.assertFalse(equal(a, b), f"{a} != {b}")

    def test_different_shops(self):
        said = Said(["을지로 벌", "해뜨는골뱅이", "을지칼국수", "Kona Coffee"])
        for shop in ("달지는골뱅이", "충무칼국수", "벌교식당", "커피광"):
            self.assertNotIn(shop, said, shop)


if __name__ == "__main__":
    unittest.main()
