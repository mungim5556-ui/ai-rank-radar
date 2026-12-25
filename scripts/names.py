"""가게 이름 비교.

AI가 말한 이름과 등록된 상호는 같은 가게라도 표기가 다를 때가 많다.

  물감커피앤바 을지로점     물감커피&바
  충무로 2층식당            충무로 이층식당
  Blue Door Coffee          블루 도어

AI가 말한 가게를 뽑지 않는 것이 이 앱의 약속이다. 그래서 헷갈리면 뽑기에서 뺀다.
"""
import re

DIGITS = str.maketrans("0123456789", "영일이삼사오육칠팔구")
# 초성, 종성을 소리가 비슷한 것끼리 묶는다. 모음과 소리 없는 ㅇ은 "."이다.
FIRST = "k k n t t l m p p s s . c c c k t p h".split()
LAST = ". k k k n n n t l k m l l l p l m p p s s n c c k t p h".split()
LATIN = [(r"coffee|cafe|restaurant|\bthe\b", " "), (r"ph", "f"), (r"ch|t[sz]", "j"), (r"sh", "s"), (r"th", "t"), (r"ng", "n"),
         (r"ck|qu?", "k"), (r"x", "ks"), (r"c(?=[eiy])", "s"), (r"r(?![aeiouwy])", "")]
LATIN_SOUND = str.maketrans("bdfgjlrvzaeiouwy", "ptpkcllpc.......") | {ord("c"): "k", ord(" "): "."}


def norm(s):
    return re.sub(r"[^0-9a-z가-힣]", "", re.sub(r"\(.*?\)", "", s).lower())


def base(s):
    """지점명을 뗀 이름."""
    return re.sub(r"(을지로?|충무로|종로|명동)?(\d가)?(역)?(본점|직영점|플래그십|지점|점)?$", "", s) or s


def forms(name):
    """이름을 비교할 때 쓰는 모양들. &는 '앤'으로, 숫자는 한글로 읽고, 앞뒤에 붙은 동네와 지점명을 뗀 것도 넣는다."""
    s = norm(name.replace("&", "앤"))
    front = norm(re.sub(r"^\s*(을지로?|충무로|종로|명동|중구)(\s*\d가)?\s+", "", name.replace("&", "앤")))
    return {x.translate(DIGITS) for x in (s, base(s), base(base(s)), front, base(front)) if x}


def sound(name):
    """영어 이름과 한글 이름을 견주려고 자음만 남긴 소리."""
    if re.search(r"[가-힣]", name):
        s = re.sub(r"커피|카페", " ", name)
        out = "".join(FIRST[(c := ord(ch) - 0xAC00) // 588] + "." + LAST[c % 28] if "가" <= ch <= "힣" else "." for ch in s)
    else:
        s = name.lower()
        for a, b in LATIN:
            s = re.sub(a, b, s)
        out = re.sub(r"[^a-z ]", "", s).translate(LATIN_SOUND)
    return re.sub(r"(\w)\1+", r"\1", out).replace(".", "")


def latin(name):
    return bool(re.search(r"[a-z]", name.lower())) and not re.search(r"[가-힣]", name)


def alike(a, b):
    """같은 가게로 볼 만큼 비슷한 이름인가."""
    if a == b:
        return True
    short, long = sorted((a, b), key=len)
    if len(short) <= 2:
        return len(short) == 2 and long.startswith(short)
    if short in long:
        return True
    return len(a) == len(b) >= 5 and sum(x != y for x, y in zip(a, b)) == 1


def equal(a, b):
    """헷갈릴 여지 없이 같은 이름인가. 지점명, 숫자, 영어와 한글 표기만 다른 것은 같다고 본다."""
    return bool(forms(a) & forms(b)) or latin(a) != latin(b) and len(sound(a)) >= 3 and sound(a) == sound(b)


class Said:
    """최근 4주 동안 AI가 말한 가게 이름들."""

    def __init__(self, names):
        self.names = {n for n in names if norm(n)}
        self.forms = {f for n in self.names for f in forms(n)}
        self.sounds = {on: {s for n in self.names if latin(n) == on and len(s := sound(n)) >= 3} for on in (True, False)}

    def __contains__(self, name):
        return any(alike(f, s) for f in forms(name) for s in self.forms) or sound(name) in self.sounds[not latin(name)]


def code(name):
    """이름을 짧은 수로 바꾼 값(FNV-1a). 화면에서 'AI와 겹친 곳'을 셀 때 쓴다.
    AI가 말한 이름 전체를 웹사이트에 싣지 않으려고 이름 대신 이 값을 보낸다. site/js/course.js의 nameCode와 같다."""
    h = 0x811C9DC5
    for c in norm(name):
        h = (h ^ ord(c)) * 0x01000193 & 0xFFFFFFFF
    return format(h, "x")
