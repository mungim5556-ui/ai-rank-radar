// 뽑기 규칙. 화면과 상관없는 계산만 둔다. 시험은 tests/course.test.js에 있다.

export const NAME = { meal: "밥", snack: "분식", cafe: "카페", sight: "구경" };

/** 기준점에서 이 거리(m) 안에서 뽑는다. 걸어서 5분쯤이다. scripts/update.py의 NEAR와 같다. */
export const NEAR = 260;
/** 구경할 곳은 지금 자리에서 이 거리(m) 안에서 뽑는다. 걸어서 12분쯤이다. */
export const WALK = 600;
/** 날짜가 정해진 공휴일. 설날과 추석처럼 해마다 바뀌는 날은 알지 못한다. */
const HOLIDAYS = ["1-1", "3-1", "5-5", "6-6", "8-15", "10-3", "10-9", "12-25"];

const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
export const shuffle = (list) =>
  list
    .map((v) => [Math.random(), v])
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1]);

const isFood = (slot) => slot === "meal" || slot === "snack";

/** 아무거나: 밥과 카페는 꼭 들어가고, 같은 종류나 먹는 캡슐이 연달아 나오지 않는다. */
function anySlots() {
  const bag = ["meal", "meal", "snack", "cafe", "cafe", "sight", "sight"];
  for (;;) {
    const slots = shuffle(bag).slice(0, 4);
    const repeats = slots.some((s, i) => i && (s === slots[i - 1] || (isFood(s) && isFood(slots[i - 1]))));
    if (slots.includes("meal") && slots.includes("cafe") && !repeats) return slots;
  }
}

export const THEME = {
  any: { name: "아무거나", about: "무엇이 나올지 모르는 네 곳을 추천해줘요.", slots: anySlots },
  eat: {
    name: "먹방",
    about: "식당 두 곳과 분식집, 카페를 추천해줘요.",
    slots: () => ["meal", ...shuffle(["cafe", "snack"]), "meal"],
  },
  cafe: { name: "커피", about: "카페 세 곳을 추천해줘요.", slots: () => ["cafe", "cafe", "cafe"] },
  walk: {
    name: "구경",
    about: "볼거리 두 곳과 카페, 식당을 추천해줘요.",
    slots: () => ["sight", ...shuffle(["sight", "cafe", "meal"])],
  },
  short: { name: "짧게", about: "식당과 카페를 한 곳씩 추천해줘요.", slots: () => shuffle(["meal", "cafe"]) },
};

/* ---------- 거리 ---------- */

/** 위도와 경도를 을지로3가역에서 동쪽, 남쪽으로 몇 m인지로 바꾼다. data.json의 roads와 같은 단위다. */
export const toMeters = ([lat, lon]) => [(lon - 126.9919) * 88000, (37.5663 - lat) * 111000];

export function dist(a, b) {
  const [p, q] = [toMeters(a), toMeters(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
}

/** 걷는 시간(분). 골목을 돌아가는 만큼 1.3배로 잡고, 1분에 67m를 걷는다. */
export const minutes = (a, b) => Math.max(1, Math.round((dist(a, b) * 1.3) / 67));

export function direction(a, b) {
  const [p, q] = [toMeters(a), toMeters(b)];
  const turn = Math.round((Math.atan2(q[0] - p[0], p[1] - q[1]) * 4) / Math.PI);
  return ["북", "북동", "동", "남동", "남", "남서", "서", "북서"][(turn + 8) % 8];
}

/* ---------- 하루 ---------- */

const today = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
export const isToday = (state) => state?.day === today();

/** 새 하루. 저장했다가 이어서 할 수 있게 값만 담는다. */
export const newDay = (theme, data) => ({
  day: today(),
  theme,
  slots: THEME[theme].slots(),
  color: shuffle([0, 1, 2, 3]),
  stops: [], // 다녀온 곳: { slot, anchor, pick, good }
  used: [], // 오늘 이미 나온 이름
  redo: 1, // 남은 다시 뽑기
  at: data.center,
  now: null, // 지금 캡슐: { slot, anchor, pick }
  screen: "home",
});

const toShop = ([name, , cat, addr, floor, lat, lon]) => ({ name, cat, addr, floor, at: [lat, lon] });

/** 구경할 곳이 지금 열려 있을 만한가. 전시와 박물관은 저녁 6시쯤 닫아서 오후 5시까지만 뽑는다. */
export function isOpen(place, now) {
  if (place.night) return true;
  const holiday = HOLIDAYS.includes(`${now.getMonth() + 1}-${now.getDate()}`);
  return now.getHours() < 17 && !(place.off ?? []).some((d) => (d === 7 ? holiday : d === now.getDay()));
}

const nearest = (from, list) => [...list].sort((a, b) => dist(from, a.at) - dist(from, b.at)).slice(0, 5);

/** 이 종류의 캡슐에 넣을 { anchor, pick }. 뽑을 가게가 없으면 null이다. */
function pickFor(slot, state, data, now, reuseAnchor) {
  const unused = (shop) => !state.used.includes(shop.name);

  if (slot === "sight") {
    // GenRank의 동네 데이터에 구경할 만한 업종이 없어서, 지금 자리에서 걸어갈 만한 곳 중에 뽑는다.
    const open = data.play.filter((p) => unused(p) && isOpen(p, now));
    const close = open.filter((p) => dist(state.at, p.at) <= WALK);
    const list = close.length ? close : nearest(state.at, open);
    // 오늘 이미 전시를 봤으면 다른 종류를 먼저 고른다.
    const fresh = list.filter((p) => !state.stops.some((s) => s.pick.cat === p.cat));
    const pick = pickOne(fresh.length ? fresh : list);
    return pick ? { anchor: null, pick } : null;
  }

  const kind = slot === "cafe" ? "cafe" : "meal";
  let shops = data.pool.filter((p) => p[1] === kind && (slot !== "snack" || p[2].includes("분식"))).map(toShop);
  if (slot === "meal") {
    // 백년가게도 같은 통에 섞는다. 맥줏집인 곳은 오후 5시부터 나온다.
    const open = data.old.filter((p) => p[1] === "식사" || now.getHours() >= 17);
    shops.push(...open.map((p) => ({ ...toShop(p), old: true })));
  }
  shops = shops.filter(unused);
  const around = (a) => shops.filter((s) => dist(s.at, a.at) <= NEAR);
  // AI가 추천한 가게를 먼저 고르고, 그 근처에서 방향을 튼다.
  const anchors = data.anchors.filter((a) => a.kind === kind && (reuseAnchor || unused(a)) && around(a).length);
  if (!anchors.length) return null;
  const anchor = pickOne(nearest(state.at, anchors));
  return { anchor, pick: pickOne(around(anchor)) };
}

/**
 * 다음 캡슐을 뽑아 state.now에 넣는다. 더 뽑을 곳이 없으면 false를 돌려준다.
 * AI가 추천한 가게가 적은 주에는 같은 출발점을 한 번 더 쓰고, 그래도 없으면 다른 종류의 캡슐로 바꾼다.
 */
export function draw(state, data, now = new Date()) {
  const wanted = state.slots[state.stops.length];
  const others = Object.keys(NAME).filter((slot) => slot !== wanted);
  for (const slot of [wanted, ...others]) {
    for (const reuseAnchor of [false, true]) {
      const found = pickFor(slot, state, data, now, reuseAnchor);
      if (!found) continue;
      state.slots[state.stops.length] = slot;
      state.now = { slot, ...found };
      state.used.push(found.pick.name);
      if (found.anchor) state.used.push(found.anchor.name);
      return true;
    }
  }
  state.slots.length = state.stops.length; // 뽑을 곳이 없으면 하루를 여기서 마친다
  state.now = null;
  return false;
}

/** 지금 캡슐에 대박이나 꽝을 남기고 그 자리로 옮긴다. */
export function finish(state, good) {
  state.stops.push({ ...state.now, good });
  state.at = state.now.pick.at;
}

export const isDone = (state) => state.stops.length === state.slots.length;
export const wins = (state) => state.stops.filter((s) => s.good).length;

/** 이름을 짧은 수로 바꾼 값(FNV-1a). scripts/names.py의 code와 같다. */
export function nameCode(name) {
  let h = 0x811c9dc5;
  for (const c of name
    .replace(/\(.*?\)/g, "")
    .toLowerCase()
    .replace(/[^0-9a-z가-힣]/g, "")) {
    h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  }
  return h.toString(16);
}

/** 오늘 다녀온 곳 가운데 AI가 말한 이름이 몇 곳인지 센다. data.said는 최근 4주 답변에 나온 이름들의 nameCode다. */
export const overlaps = (state, data) => state.stops.filter((s) => data.said.includes(nameCode(s.pick.name))).length;
