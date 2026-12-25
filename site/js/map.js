// 마지막 카드의 을지로 지도. 길은 data.json의 roads(가게 주소로 만든 길)로 직접 그린다.

import { BALL, esc } from "./art.js";
import { toMeters } from "./course.js";

const W = 320;
const H = 300;
const STREAM = "청계천로"; // 길 가운데로 청계천이 흐르므로 물로 그린다

const crossMark = (x, y, r = 8) =>
  `<path d="M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}" stroke="#e0261b" stroke-width="4.5" stroke-linecap="round"/>`;
const path = (points) => "M" + points.map((p) => p.join(" ")).join("L");

/** 모든 가게가 들어오게 맞춘 뒤, 미터를 그림 좌표로 바꾸는 함수를 돌려준다. */
function fitTo(points) {
  const low = [0, 1].map((j) => Math.min(...points.map((p) => p[j])));
  const high = [0, 1].map((j) => Math.max(...points.map((p) => p[j])));
  const scale = Math.min(0.8, (W - 76) / (high[0] - low[0]), (H - 76) / (high[1] - low[1]));
  return (p) => [W, H].map((size, j) => +(size / 2 + (p[j] - (low[j] + high[j]) / 2) * scale).toFixed(1));
}

/** 붙어 있는 가게는 번호가 겹치지 않을 만큼만 벌린다. 출발점은 움직이지 않는다. */
function spread(points) {
  for (let n = 0; n < 40; n++) {
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const [a, b] = [points[i], points[j]];
        const d = [b[0] - a[0] || 0.1, b[1] - a[1]];
        const length = Math.hypot(...d);
        const gap = (i ? 29 : 23) - length;
        if (gap <= 0) continue;
        const share = i ? 0.5 : 0;
        for (const k of [0, 1]) {
          a[k] -= (d[k] / length) * gap * share;
          b[k] += (d[k] / length) * gap * (1 - share);
        }
      }
    }
  }
  return points.map((p) => p.map((v) => +v.toFixed(1)));
}

/** 이름표 자리를 맡는다. 네모는 [왼쪽, 위, 너비, 높이]다. */
class Board {
  taken = [];

  static overlap(a, b) {
    const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
    const h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
    return Math.max(0, w) * Math.max(0, h);
  }
  add(box) {
    this.taken.push(box);
    return box;
  }
  outside([x, y, w, h]) {
    return Math.max(0, 4 - x) + Math.max(0, x + w - W + 4) + Math.max(0, 4 - y) + Math.max(0, y + h - H + 4);
  }
  cost(box) {
    return this.taken.reduce((sum, t) => sum + Board.overlap(box, t), 0) + 20 * this.outside(box);
  }
}

/** 가게 이름. 번호와 선을 가장 적게 가리는 쪽에 놓는다. */
function shopLabel(board, [x, y], name, size) {
  const text = name.length > 9 ? name.split(" ")[0].slice(0, 9) : name;
  const [w, h] = [text.length * size * 0.9, size + 3];
  const spots = [
    [x + 17, y - h / 2],
    [x - 17 - w, y - h / 2],
    [x - w / 2, y + 16],
    [x - w / 2, y - 16 - h],
    [x + 10, y + 13],
    [x - 10 - w, y + 13],
    [x + 10, y - 13 - h],
    [x - 10 - w, y - 13 - h],
  ].map((p) => [...p, w, h]);
  const best = board.add(spots.sort((a, b) => board.cost(a) - board.cost(b))[0]);
  return `<text x="${(best[0] + w / 2).toFixed(1)}" y="${(best[1] + h - 4).toFixed(1)}" font-size="${size}">${esc(text)}</text>`;
}

/** 길 이름. 빈 자리가 있을 때만 길을 따라 한 번 적는다. */
function roadLabel(board, name, points) {
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    if (Math.abs(angle) > 90) angle -= 180 * Math.sign(angle);
    const w = name.length * 11;
    const box = Math.abs(angle) > 45 ? [x - 7, y - w / 2, 14, w] : [x - w / 2, y - 7, w, 14];
    if (board.cost(box)) continue;
    board.add(box);
    const label = name === STREAM ? "청계천" : name;
    return `<text x="${x}" y="${y + 3.8}" transform="rotate(${angle.toFixed(1)} ${x} ${y})">${label}</text>`;
  }
  return "";
}

/** 내가 간 길과, AI가 추천한 가게를 이은 길을 겹쳐 그린다. */
export function drawMap(state, data) {
  const { stops, color } = state;
  const mineAt = [data.center, ...stops.map((s) => s.pick.at)].map(toMeters);
  const aiAt = [data.center, ...stops.filter((s) => s.anchor).map((s) => s.anchor.at)].map(toMeters);
  const place = fitTo([...mineAt, ...aiAt]);
  const mine = spread(mineAt.map(place));
  const ai = aiAt.map(place);

  const inView = ([x, y]) => x > -60 && x < W + 60 && y > -60 && y < H + 60;
  const roads = data.roads
    .map(([name, v]) => [name, Array.from({ length: v.length / 2 }, (_, i) => place([v[2 * i], v[2 * i + 1]]))])
    .filter(([, points]) => points.some(inView));
  const stroke = (test, ink, width) =>
    roads
      .filter(([name]) => test(name))
      .map(([, points]) => `<path d="${path(points)}" stroke="${ink}" stroke-width="${width}"/>`)
      .join("");

  const board = new Board();
  mine.forEach(([x, y]) => board.add([x - 14, y - 14, 28, 28]));
  ai.slice(1).forEach(([x, y]) => board.add([x - 9, y - 9, 18, 18]));
  for (let i = 1; i < mine.length; i++) {
    const [a, b] = [mine[i - 1], mine[i]];
    for (let t = 0.05; t < 1; t += 0.05) {
      board.add([a[0] + (b[0] - a[0]) * t - 4, a[1] + (b[1] - a[1]) * t - 4, 8, 8]);
    }
  }
  const shopNames =
    stops.map((s, i) => shopLabel(board, mine[i + 1], s.pick.name, 17)).join("") +
    shopLabel(board, mine[0], "을지로3가역", 14);
  const named = new Set();
  const roadNames = roads
    .filter(([name]) => name)
    .map(([name, points]) => {
      const label = named.has(name) ? "" : roadLabel(board, name, points);
      if (label) named.add(name);
      return label;
    })
    .join("");

  const balls = stops.map((_, i) => {
    const [x, y] = mine[i + 1];
    const ink = color[i] === 3 ? "#fff" : "#1b1730";
    return `<circle cx="${x}" cy="${y}" r="13" fill="${BALL[color[i]]}" stroke="#1b1730" stroke-width="3"/>
<text x="${x}" y="${y + 6}" font-size="17" text-anchor="middle" fill="${ink}">${i + 1}</text>`;
  });
  const spoken = stops.map((s, i) => `${i + 1}번 ${s.pick.name}`).join(", ");
  const [sx, sy] = mine[0];

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="을지로 지도. 내가 간 길은 을지로3가역에서 ${esc(spoken)}">
<rect width="${W}" height="${H}" fill="#ffdf7a"/>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
${stroke((n) => !n, "#fff3cd", 4)}
${stroke((n) => n === STREAM, "#fff", 19)}
${stroke((n) => n && n !== STREAM, "#fff", 13)}
${stroke((n) => n === STREAM, "#8fd3f2", 11)}
<path d="${path(ai)}" stroke="#5d576f" stroke-width="3" stroke-dasharray="1 7"/>
${ai
  .slice(1)
  .map(([x, y]) => crossMark(x, y))
  .join("")}
<path class="walk" pathLength="1" d="${path(mine)}" stroke="#1b1730" stroke-width="5"/>
</g>
<g font-size="11" fill="#6b5a2a" text-anchor="middle">${roadNames}</g>
<rect x="${sx - 7}" y="${sy - 7}" width="14" height="14" rx="3" fill="#1b1730"/>
${balls.join("")}
<g fill="#1b1730" stroke="#ffdf7a" stroke-width="4" stroke-linejoin="round" paint-order="stroke" text-anchor="middle">${shopNames}</g>
</svg>
<p class="small">
<span><svg viewBox="0 0 26 14" aria-hidden="true"><path d="M2 7h22" stroke="#1b1730" stroke-width="5" stroke-linecap="round"/></svg>내가 간 길</span>
<span><svg viewBox="0 0 26 14" aria-hidden="true"><path d="M1 7h25" stroke="#5d576f" stroke-width="2.5" stroke-dasharray="1 6" stroke-linecap="round"/>${crossMark(13, 7, 5)}</svg>AI가 추천한 가게를 이은 길</span>
</p>`;
}
