// 시험용 가짜 을지로. 실제 가게나 GenRank 답변은 들어 있지 않다.

import { nameCode } from "../site/js/course.js";

const CENTER = [37.5663, 126.9919];
const at = (east, south) => [CENTER[0] - south / 111000, CENTER[1] + east / 88000];
const grid = [-300, -100, 100, 300].flatMap((x) => [-200, 0, 200].map((y) => [x, y]));

const anchors = grid.map(([x, y], i) => ({
  name: `AI가게${i}`,
  ai: [
    ["나 AI", 1],
    ["가 AI", 3],
  ],
  q: "을지로 맛집 추천해 줘",
  kind: i % 2 ? "cafe" : "meal",
  addr: `가짜로 ${i + 1}`,
  at: at(x, y),
}));

const row = (name, kind, cat, i, [x, y]) => [name, kind, cat, `시험길 ${i + 1}`, String(i % 4), ...at(x, y)];
const pool = grid.flatMap(([x, y], i) => [
  row(`밥집${i}`, "meal", "한식", i, [x + 40, y + 30]),
  row(`분식${i}`, "meal", "김밥/만두/분식", i, [x - 40, y + 60]),
  row(`카페${i}`, "cafe", "카페", i, [x + 70, y - 50]),
]);

/** 전시는 월요일과 공휴일에 쉬고, 오락실은 쉬는 날이 없다. */
const play = grid.map(([x, y], i) => ({
  name: `${i}번째 아주긴이름의구경할곳`,
  cat: i % 2 ? "오락실·뽑기방" : "전시",
  addr: `구경길 ${i + 1}`,
  floor: String(i % 4),
  at: at(x - 80, y - 20),
  ...(i % 2 ? { night: true } : { off: [1, 7], url: "https://example.com" }),
}));

export const data = {
  week: "2026-01-04",
  checked: "2026-01-05",
  answers: 100,
  news: [
    ["새로들킨집", ["다 AI"]],
    ["새로들킨카페", ["가 AI", "라 AI"]],
  ],
  said: anchors.map((a) => nameCode(a.name)),
  models: ["가 AI", "나 AI", "다 AI", "라 AI", "마 AI", "바 AI"],
  center: CENTER,
  anchors,
  old: [["오래된맥주", "저녁", "생맥주", "시험길 99", "1", ...at(10, 10)]],
  pool,
  play,
  roads: [
    ["시험로", [-600, 0, 0, 0, 600, 0]],
    ["청계천로", [-600, -300, 600, -300]],
    ["", [0, -200, 0, 200]],
  ],
};
