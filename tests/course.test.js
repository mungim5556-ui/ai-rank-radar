import assert from "node:assert/strict";
import { test } from "node:test";
import {
  NEAR,
  THEME,
  direction,
  WALK,
  dist,
  draw,
  finish,
  isDone,
  isOpen,
  minutes,
  nameCode,
  newDay,
  overlaps,
  wins,
} from "../site/js/course.js";
import { data } from "./fixture.js";

const RUNS = 300;

/** 2026년 1월. 5일이 월요일이고 8일이 목요일이다. */
const at = (hour, day = 8) => new Date(2026, 0, day, hour);

function playDay(theme, now = at(12)) {
  const day = newDay(theme, data);
  while (!isDone(day)) {
    draw(day, data, now);
    finish(day, true);
  }
  return day;
}

for (const theme of Object.keys(THEME)) {
  test(`${THEME[theme].name}: 빈 캡슐과 겹치는 가게 없이 끝까지 뽑는다`, () => {
    for (let i = 0; i < RUNS; i++) {
      const { stops, slots } = playDay(theme);
      assert.equal(stops.length, slots.length);
      const names = stops.flatMap((s) => [s.pick.name, s.anchor?.name]).filter(Boolean);
      assert.equal(new Set(names).size, names.length);
    }
  });

  test(`${THEME[theme].name}: AI가 추천한 가게에서 방향을 틀고, 그 가게로는 가지 않는다`, () => {
    const told = new Set(data.anchors.map((a) => a.name));
    for (let i = 0; i < RUNS; i++) {
      const { stops } = playDay(theme);
      assert.ok(stops.some((s) => s.anchor));
      for (const { slot, anchor, pick } of stops) {
        assert.equal(anchor === null, slot === "sight");
        assert.ok(!told.has(pick.name));
        if (anchor) assert.ok(dist(anchor.at, pick.at) <= NEAR);
        if (slot === "snack") assert.match(pick.cat, /분식/);
      }
    }
  });
}

test("아무거나: 밥과 카페가 꼭 있고 먹는 캡슐이 연달아 나오지 않는다", () => {
  const orders = new Set();
  for (let i = 0; i < RUNS; i++) {
    const slots = THEME.any.slots();
    orders.add(slots.join());
    assert.ok(slots.includes("meal") && slots.includes("cafe"));
    assert.doesNotMatch(slots.join(), /(meal|snack),(meal|snack)|cafe,cafe|sight,sight/);
  }
  assert.ok(orders.size > 10, "순서가 다양해야 한다");
});

test("구경: 오늘 쉬는 곳은 빼고, 저녁에는 밤에도 여는 곳만 뽑는다", () => {
  const show = { off: [1, 7] };
  assert.equal(isOpen(show, at(12)), true);
  assert.equal(isOpen(show, at(12, 5)), false, "월요일");
  assert.equal(isOpen(show, at(12, 1)), false, "1월 1일");
  assert.equal(isOpen(show, at(17)), false, "저녁");
  assert.equal(isOpen({ off: null }, at(12)), true, "쉬는 날을 모르는 곳");
  assert.equal(isOpen({ night: true }, at(23, 5)), true);
  for (const now of [at(12), at(12, 5), at(20)]) {
    for (let i = 0; i < RUNS; i++) {
      const sights = playDay("walk", now).stops.filter((s) => s.slot === "sight");
      assert.equal(sights.length, 2);
      assert.ok(sights.every((s) => isOpen(s.pick, now)));
    }
  }
});

test("구경: 걸어서 갈 만한 곳에서 뽑고, 하루에 같은 종류가 겹치지 않게 한다", () => {
  for (let i = 0; i < RUNS; i++) {
    const { stops } = playDay("walk");
    assert.ok(dist(data.center, stops[0].pick.at) <= WALK);
    const cats = stops.filter((s) => s.slot === "sight").map((s) => s.pick.cat);
    assert.equal(new Set(cats).size, 2);
  }
});

test("맥줏집은 오후 5시부터 나온다", () => {
  const beer = (hour) =>
    Array.from({ length: RUNS }, () => playDay("eat", at(hour))).some((d) => d.stops.some((s) => s.pick.old));
  assert.equal(beer(16), false);
  assert.equal(beer(17), true);
});

test("거리, 걷는 시간, 방향", () => {
  const north = [data.center[0] + 0.002, data.center[1]];
  const east = [data.center[0], data.center[1] + 0.002];
  assert.equal(Math.round(dist(data.center, north)), 222);
  assert.equal(minutes(data.center, north), 4);
  assert.equal(minutes(data.center, data.center), 1);
  assert.equal(direction(data.center, north), "북");
  assert.equal(direction(data.center, east), "동");
});

test("승패를 센다", () => {
  const day = newDay("short", data);
  for (const good of [true, false]) {
    draw(day, data, at(12));
    finish(day, good);
  }
  assert.equal(wins(day), 1);
});

for (const kind of ["meal", "cafe"]) {
  test(`AI가 추천한 ${kind === "cafe" ? "카페" : "식당"}가 거의 없는 주에도 멈추지 않는다`, () => {
    for (const left of [0, 1, 2]) {
      const same = data.anchors.filter((a) => a.kind === kind).slice(0, left);
      const few = { ...data, anchors: [...data.anchors.filter((a) => a.kind !== kind), ...same] };
      for (const theme of Object.keys(THEME)) {
        for (let i = 0; i < 40; i++) {
          const day = newDay(theme, few);
          draw(day, few, at(12)); // 다시 뽑기까지 쓴 날
          while (!isDone(day)) {
            assert.ok(draw(day, few, at(12)));
            finish(day, true);
          }
          const names = day.stops.map((s) => s.pick.name);
          assert.equal(new Set(names).size, THEME[theme].slots().length);
        }
      }
    }
  });
}

test("뽑을 가게가 떨어지면 거기서 하루를 마친다", () => {
  const two = { ...data, anchors: [], old: [], pool: [], play: data.play.slice(0, 2) };
  const day = newDay("eat", two);
  for (let i = 0; i < 2; i++) {
    assert.ok(draw(day, two, at(12)));
    finish(day, true);
  }
  assert.equal(draw(day, two, at(12)), false);
  assert.ok(isDone(day));
  assert.equal(draw(newDay("any", two), { ...two, play: [] }, at(12)), false);
});

test("AI와 겹친 곳을 실제로 센다", () => {
  assert.equal(nameCode("Cafe 시험 (을지로점)"), "3a2553ac"); // tests/test_names.py와 같은 값
  const day = playDay("short");
  assert.equal(overlaps(day, data), 0);
  day.stops[0].pick.name = data.anchors[3].name;
  assert.equal(overlaps(day, data), 1);
});
