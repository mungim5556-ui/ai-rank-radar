// 뽑기 기계, 캡슐, 건물번호판, X 표시 그림

/** 글자를 HTML에 넣어도 안전하게 바꾼다. */
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt()};`);

/** 캡슐 색. style.css의 body[data-c]와 같은 순서다. */
export const BALL = ["#ff6a3c", "#8fd3f2", "#ff9ec4", "#43207a"];

const ball = (x, y, r, c, t = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${t}) scale(${r / 20})"><circle r="20" fill="#fffdf6"/><path d="M-20 0a20 20 0 0 0 40 0z" fill="${c}"/><path d="M4 19.6A20 20 0 0 0 20 0H12Q12 12 4 19.6z" fill="#1b1730" opacity=".16"/><path d="M-20 0h40" stroke="#1b1730" stroke-width="2.4"/><path d="M-13-8a15 15 0 0 1 9-7" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle r="20" fill="none" stroke="#1b1730" stroke-width="2.4"/></g>`;
const PILE_COLORS = ["#e0261b", "#8fd3f2", "#ff9ec4", "#43207a", "#ff6a3c", "#ffc81e"];
const PILE = [
  [84, 196, 24, -20],
  [128, 206, 24, 35],
  [174, 208, 24, -60],
  [220, 200, 24, 15],
  [250, 166, 23, 80],
  [70, 154, 23, 120],
  [106, 162, 24, -75],
  [150, 164, 25, 10],
  [196, 164, 24, 150],
  [232, 124, 23, -30],
  [88, 116, 23, 50],
  [132, 120, 24, -140],
  [178, 120, 25, 70],
  [212, 84, 21, 20],
  [112, 78, 21, -15],
  [158, 76, 22, 100],
];
export const machine = () => `<svg viewBox="0 0 320 400" role="img" aria-label="색색의 캡슐이 든 빨간 뽑기 기계">
<ellipse cx="160" cy="388" rx="140" ry="10" fill="#d99b00"/>
<path d="M58 226h204l22 158H36z" fill="#e0261b"/><path d="M226 226h36l22 158h-46z" fill="#b01510"/><path d="M58 226h204l3 20H55z" fill="#ff6455"/>
<circle cx="160" cy="130" r="124" fill="#fff4cf"/>
${PILE.map((p, i) => ball(p[0], p[1], p[2], PILE_COLORS[(i * 5 + 2) % 6], p[3])).join("")}
<circle cx="160" cy="130" r="124" fill="none" stroke="#1b1730" stroke-width="5"/>
<path d="M66 92a108 108 0 0 1 52-56" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round"/><path d="M58 122l2-9" stroke="#fff" stroke-width="11" stroke-linecap="round"/>
<path d="M104 16h112l-10-18h-92z" fill="#b01510"/><path d="M98 12h124v14H98z" fill="#e0261b" stroke="#1b1730" stroke-width="4"/>
<path d="M58 226h204l22 158H36z" fill="none" stroke="#1b1730" stroke-width="5" stroke-linejoin="round"/>
<circle cx="160" cy="292" r="36" fill="#fff" stroke="#1b1730" stroke-width="4"/>
<g id="knob"><circle cx="160" cy="292" r="26" fill="#d5d2de" stroke="#1b1730" stroke-width="3"/><rect x="127" y="282" width="66" height="20" rx="8" fill="#ffc81e" stroke="#1b1730" stroke-width="4"/></g>
<path d="M112 384v-24a14 14 0 0 1 14-14h68a14 14 0 0 1 14 14v24z" fill="#1b1730"/>
<g id="drop">${ball(160, 372, 19, "#ff9ec4", -20)}</g></svg>`;
export const bigBall = (c) =>
  `<svg viewBox="-24 -24 48 50" aria-hidden="true"><ellipse cy="22" rx="17" ry="3" fill="#1b1730" opacity=".2"/>${ball(0, 0, 20, c, -14)}</svg>`;
export const plate = (a) => {
  const m = a.match(/^(.*?)\s+(지하\s*)?(\d[\d-]*)/) || [, a, "", ""];
  return `<svg class="plate pop" viewBox="0 0 290 210" role="img" aria-label="건물번호판 ${esc(a)}"><path d="M145 6 280 62a8 8 0 0 1 5 8v122a12 12 0 0 1-12 12H17a12 12 0 0 1-12-12V70a8 8 0 0 1 5-8z" fill="#0b4ea2" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><g fill="#fff" text-anchor="middle" font-family="IBM Plex Sans KR,sans-serif" font-weight="700"><text x="145" y="92" font-size="${m[1].length > 8 ? 27 : 32}">${esc(m[1])}</text><text x="145" y="172" font-size="${m[3].length > 5 ? 62 : 78}" letter-spacing="-2">${esc(m[3])}</text></g></svg>`;
};
export const cross = `<svg class="x" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M6 6Q48 25 95 55" stroke-width="7"/><path class="b" pathLength="1" d="M94 5Q55 27 5 54" stroke-width="7"/><path pathLength="1" d="M9 3Q52 23 97 51" stroke-width="1.2"/><path class="b" pathLength="1" d="M96 9Q57 31 9 57" stroke-width="1.2"/></svg>`;
