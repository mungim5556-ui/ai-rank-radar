// 새로 만든 site/data.json으로 하루를 여러 번 보내 본다. 배포 직전에 돌린다.
//
//   node scripts/check.js
//
// 하나라도 이상하면 멈춘다. 그러면 새 자료는 올라가지 않고 지난번 화면이 그대로 남는다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NEAR, THEME, dist, draw, finish, isDone, isOpen, newDay, overlaps } from "../site/js/course.js";

const data = JSON.parse(readFileSync(new URL("../site/data.json", import.meta.url)));
const DAYS = 300;

for (const [id, theme] of Object.entries(THEME)) {
  for (const hour of [12, 18]) {
    for (let i = 0; i < DAYS; i++) {
      const day = newDay(id, data);
      const now = new Date(2027, 0, 1 + (i % 28), hour); // 요일마다 쉬는 곳이 다르다
      draw(day, data, now); // 다시 뽑기까지 쓴 날
      while (!isDone(day)) {
        assert.ok(draw(day, data, now), `${theme.name}: 뽑을 가게가 떨어졌다`);
        finish(day, true);
      }
      const shops = day.stops.map((s) => s.pick.name);
      assert.equal(new Set(shops).size, theme.slots().length, `${theme.name}: 캡슐이 모자라거나 겹친다`);
      assert.equal(overlaps(day, data), 0, `${theme.name}: AI가 말한 가게가 나왔다`);
      for (const { anchor, pick } of day.stops) {
        if (anchor) assert.ok(dist(anchor.at, pick.at) <= NEAR + 2, `${theme.name}: 출발점에서 5분보다 멀다`);
        else assert.ok(isOpen(pick, now), `${theme.name}: 오늘 쉬는 곳이 나왔다`);
      }
    }
  }
}
console.log(`${data.week} 주 자료로 ${Object.keys(THEME).length * 2 * DAYS}일을 보냈고 이상이 없다`);
