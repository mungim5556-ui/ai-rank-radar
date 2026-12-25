// 화면과 버튼. 뽑기 규칙은 course.js, 그림은 art.js, 지도는 map.js에 있다.

import { BALL, bigBall, cross, esc, machine, plate } from "./art.js";
import { NAME, THEME, direction, draw, finish, isDone, isToday, minutes, newDay, overlaps, wins } from "./course.js";
import { drawMap } from "./map.js";

const KEY = "gachatoday-4"; // 저장하는 모양이 바뀌면 숫자를 올린다
const app = document.getElementById("app");
let data;
let state;

/* ---------- 화면 조각 ---------- */

const naverMap = (query) => `https://map.naver.com/p/search/${encodeURIComponent(query)}`;
const link = (href, text, more = "") => `<a href="${href}" target="_blank" rel="noopener"${more}>${text}</a>`;
const source = () => `출처 ${link("https://www.genrank.com", "GenRank.com")} ${esc(data.week)} 주`;
const capsule = () => `<div class="roll">${bigBall(BALL[state.color[state.stops.length]])}</div>`;

function floorTip(floor) {
  if (!floor) return "";
  if (!/^\d+$/.test(floor)) return "지하로 내려가세요.<br>";
  return +floor > 1 ? `${floor}층으로 올라가세요.<br>` : "";
}

/** 구경할 곳이 쉬는 날. 자료에 없으면 확인해 보라고 알린다. */
function restDays({ night, off }) {
  if (night || off?.length === 0) return "";
  if (!off) return `<p class="small mid">쉬는 날은 자료에 없어요. 가기 전에 지도에서 확인해 보세요.</p>`;
  const days = off.filter((d) => d < 7).map((d) => "일월화수목금토"[d]);
  const rest = [days.length ? `${days.join("·")}요일` : "", off.includes(7) ? "공휴일" : ""].filter(Boolean);
  return `<p class="small mid">쉬는 날: ${rest.join(", ")}</p>`;
}

/** 비교표에서 가장 긴 낱말이 한 줄에 들어가는 글자 크기 */
const nameSize = (name) =>
  Math.max(14, Math.min(20, Math.floor(123 / Math.max(...name.split(" ").map((w) => w.length)))));

function progress() {
  const items = state.slots.map((slot, i) => {
    const stop = state.stops[i];
    if (stop) return `<li aria-label="${NAME[slot]} ${stop.good ? "대박" : "꽝"}">${stop.good ? "승" : "패"}</li>`;
    if (i === state.stops.length) return `<li class="on" aria-label="지금 캡슐">!</li>`;
    return `<li aria-label="아직 모르는 캡슐">?</li>`;
  });
  return `<nav aria-label="오늘의 캡슐"><ol>${items.join("")}</ol><button class="text" data-a="ask">처음부터</button></nav>`;
}

/** 이번 주에 AI가 처음 말해서 뽑기에서 빠진 가게 */
function news() {
  if (!data.news.length) return "";
  const shops = data.news.map(([name, ai]) => `<li><b>${esc(name)}</b> ${ai.map(esc).join(", ")}</li>`);
  return `<details class="small" id="news"><summary>이번 주 AI에게 들킨 가게 ${data.news.length}곳</summary>
<p>최근 4주 가운데 이번 주에 AI가 처음 말한 가게예요. 그래서 뽑기에서 뺐어요. 옆에 적은 것이 그 가게를 말한 AI예요.</p>
<ul>${shops.join("")}</ul><p>${source()}</p></details>
`;
}

/* ---------- 화면 ---------- */

const screens = {
  home() {
    const themes = Object.entries(THEME).map(
      ([id, t]) =>
        `<label><input type="radio" name="theme" id="t-${id}" value="${id}"${id === state.theme ? " checked" : ""}>${t.name}</label>`,
    );
    return `<div class="top"><p class="brand sign">가챠투데이</p><p class="small">출처 ${link("https://www.genrank.com", "GenRank.com")}</p></div>
<h1 tabindex="-1">의외성에서<br>나오는 즐거움</h1>
<p>쉬는 날 계획 짜기 귀찮을 때,<br>AI가 말하지 않은 을지로 가게를 뽑아요.<br><b>이름은 도착해야 열려요.</b></p>
<div class="hero" id="hero">${machine()}${data.news.length ? `<button class="sticker" data-a="news">AI에게 들킨 가게<b>이번 주 ${data.news.length}곳</b></button>` : ""}</div>
<fieldset class="theme push" aria-label="오늘의 테마">${themes.join("")}</fieldset>
<p class="small mid" id="about" aria-live="polite">${THEME[state.theme].about}</p>
<button data-a="start">오늘 뽑기</button>
<p class="small mid">을지로3가역에서 시작해요. 지금 을지로가 아니어도 끝까지 눌러 볼 수 있어요.</p>
${news()}<details class="small"><summary>어떻게 뽑나요?</summary><ul>
<li>테마는 고르고 싶을 때만 고르세요. 그냥 뽑으면 아무거나로 시작해요.</li>
<li>AI 6개에게 “을지로 맛집 추천해 줘” 같은 질문을 매주 물어본 기록을 써요. 2개 이상이 말한 가게가 출발점이에요. “2번째로 말함”은 답변에 나온 차례일 뿐, 맛있는 순위가 아니에요.</li>
<li>그 근처 걸어서 5분쯤 되는 곳에서 뽑아요. 최근 4주 AI 답변 ${data.answers}개에 나온 가게 이름 ${data.said.length}개와 체인점은 뺐어요.</li>
<li>아주 가끔 정부가 지정한 백년가게가 나와요. 운이 좋은 날이에요.</li>
<li>식당과 카페는 서울시 인허가 자료(${esc(data.checked)})에서 영업 중인 곳만 남겼어요. 쉬는 날은 알 수 없어요.</li>
<li>구경은 서울시에 등록된 전시 공간과 박물관, 영업 중인 오락실과 가챠샵 같은 ${data.play.length}곳에서 뽑아요. 오늘 쉬는 곳은 빼지만, 전시를 바꾸느라 닫는 날도 있어요.</li>
<li>AI가 말하지 않았다고 한적하거나 맛있다는 뜻은 아니에요. 그건 가 봐야 알아요.</li>
</ul><p>${source()}, 소상공인시장진흥공단 상가정보, 서울시 음식점·게임제공업 인허가 정보와 문화공간 정보, 중소벤처기업부 백년가게.</p></details>`;
  },

  ai() {
    const { anchor } = state.now;
    const silent = data.models.filter((model) => !anchor.ai.some(([name]) => name === model));
    const votes = [
      ...anchor.ai.map(([name, order]) => `<li>${esc(name)}<b>${order}번째로 말함</b></li>`),
      ...silent.map((name) => `<li class="n">${esc(name)}<span>말하지 않음</span></li>`),
    ];
    return `${progress()}
<p class="ask">${esc(anchor.q)}</p>
<div class="reply" id="reply">
<h2 tabindex="-1">AI라면 여기로 보냈어요</h2>
<strong>${esc(anchor.name)}</strong>
<p><b>AI ${data.models.length}개 중 ${anchor.ai.length}개가 말한 곳</b></p>
<ul class="votes">${votes.join("")}</ul>
${cross}</div>
<div class="ball" id="ball"></div>
<div class="push"><button data-a="cross">여긴 안 갈래요</button></div>
<p class="small mid">${source()}</p>`;
  },

  bonus: () => `${progress()}
<h2 tabindex="-1">구경 캡슐이<br>나왔어요</h2>
<p>구경할 곳은 AI에게 물어본 기록이 없어서 바로 열어요.</p>
<div class="ball">${capsule()}</div>
<button data-a="hint" class="push">캡슐 열기</button>`,

  hint() {
    const { anchor, pick, slot } = state.now;
    const title = anchor
      ? `${esc(anchor.name)}에서<br>꺾어서 ${minutes(anchor.at, pick.at)}분, ${NAME[slot]}`
      : `여기서 걸어서<br>${minutes(state.at, pick.at)}분, ${esc(pick.cat)}`;
    const way = `지금 자리에서 ${direction(state.at, pick.at)}쪽${anchor ? `으로 약 ${minutes(state.at, pick.at)}분` : "이에요"}`;
    const far = state.stops.length ? "" : `<p class="small mid">멀리 있다면 도착한 셈 치고 눌러 보세요.</p>`;
    return `${progress()}
<h2 tabindex="-1">${title}</h2>
${plate(pick.addr)}
<p class="way">이 번호판을 찾으면 이름이 열려요.<br>${floorTip(pick.floor)}${way}</p>
${anchor ? "" : restDays(pick)}<div class="push"><button data-a="open">도착했어요</button></div>
${far}
${link(naverMap("서울 " + pick.addr), "지도에서 길 찾기", ' class="btn white"')}
<div class="row">
<button class="text" data-a="again"${state.redo ? "" : " disabled"}>${state.redo ? "다시 뽑기 (오늘 한 번)" : "다시 뽑기를 다 썼어요"}</button>
<button class="text" data-a="peek" id="peek">이름 먼저 보기</button>
</div>`;
  },

  open() {
    const { anchor, pick } = state.now;
    const proof = anchor
      ? `<p class="way">AI라면 ${esc(anchor.name)}에 갔을 거예요</p>
<p class="small mid">최근 4주 AI 답변 ${data.answers}개에 없던 이름이에요.</p>`
      : `<p class="small mid">구경할 곳은 AI에게 물어본 기록이 없어요.${pick.url ? `<br>${link(esc(pick.url), "지금 무엇을 하는지 보기")}` : ""}</p>`;
    return `${progress()}
<h2 tabindex="-1">오늘은 여기예요</h2>
<div class="board pop">
<div class="sign">${esc(pick.name)}</div>
<p>${esc(pick.cat.replace(/ 소매업$| 전문$/, ""))}</p>
${pick.old ? '<span class="old">나라에서 뽑은 백년가게</span>' : ""}</div>
${proof}
<p class="push mid"><b>다녀와서 눌러 주세요</b></p>
<div class="judge"><button data-a="good">대박</button><button data-a="bad">꽝</button></div>
<div class="row">
${link(naverMap("을지로 " + pick.name), "지도에서 보기", ' class="btn text"')}
<button class="text" data-a="${state.redo ? "again" : "bad"}">문 닫았으면 ${state.redo ? "다시 뽑기" : "꽝으로 남기기"}</button>
</div>`;
  },

  done() {
    const rows = state.stops.map(({ anchor, pick, good }, i) => {
      const left = anchor
        ? `<span class="ai no">${esc(anchor.name)}</span>`
        : `<span class="ai">물어본 기록 없음</span>`;
      const mark = `<em class="${good ? "" : "bad"}">${good ? "대박" : "꽝"}</em>`;
      return `${left}<span class="me" data-i="${state.color[i]}" style="font-size:${nameSize(pick.name)}px">${esc(pick.name)}${mark}</span>`;
    });
    const won = wins(state);
    const met = overlaps(state, data);
    const avoided = met
      ? ""
      : `<p class="small mid"><b>최근 4주 AI가 말한 이름 ${data.said.length}개를 피했어요</b></p>`;
    return `<h1 tabindex="-1">의외성에서<br>나오는 즐거움</h1>
<div class="card pop">
<div class="sign">오늘의 가챠투데이</div>
<div class="view"><button data-a="map" aria-pressed="true">지도</button><button data-a="list" aria-pressed="false">비교표</button></div>
<div class="map" id="map">${drawMap(state, data)}</div>
<div class="days" id="days" hidden><b>AI의 하루</b><b>나의 하루</b>${rows.join("")}</div>
<div class="sum">
<p><b>${met}곳</b>AI와 겹친 곳</p><p><b>0분</b>계획한 시간</p><p><b>${won}승 ${state.stops.length - won}패</b>오늘의 뽑기</p>
</div>
${avoided}
<p class="small">을지로 ${THEME[state.theme].name}, ${state.day.replace(/-/g, ". ")}. ${source()}</p>
</div>
<button data-a="copy" class="push">글로 복사하기</button>
<div class="row"><button class="text" data-a="reset">한 번 더 뽑아 보기</button></div>`;
  },
};

/* ---------- 움직임 ---------- */

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // 저장이 막힌 브라우저에서는 새로고침하면 처음부터 한다
  }
}

function show(screen, focus = true) {
  state.screen = screen;
  document.body.dataset.s = screen;
  if (screen === "hint" || screen === "open") document.body.dataset.c = state.color[state.stops.length];
  else delete document.body.dataset.c;
  app.className = screen;
  app.innerHTML = screens[screen]();
  save();
  if (focus) {
    scrollTo(0, 0);
    app.querySelector("h1,h2").focus({ preventScroll: true });
  }
}

function nextCapsule() {
  if (!isDone(state) && draw(state, data)) return show(state.now.anchor ? "ai" : "bonus");
  if (state.stops.length) return show("done");
  sorry("뽑을 가게가<br>없어요", "이번 주 자료에 뽑을 가게가 없어요. 다음 주에 다시 와 주세요.");
}

function showCard(id) {
  document.getElementById("map").hidden = id !== "map";
  document.getElementById("days").hidden = id !== "list";
  for (const b of app.querySelectorAll(".view button")) b.setAttribute("aria-pressed", b.dataset.a === id);
}

function shareText() {
  const won = wins(state);
  const met = overlaps(state, data);
  return [
    `오늘의 가챠투데이, 을지로 ${THEME[state.theme].name}`,
    ...state.stops.map((s) => `${s.anchor ? s.anchor.name + " 대신 " : ""}${s.pick.name} ${s.good ? "대박" : "꽝"}`),
    `AI와 겹친 곳 ${met}곳, 계획한 시간 0분, ${won}승 ${state.stops.length - won}패`,
    ...(met ? [] : [`최근 4주 AI가 말한 이름 ${data.said.length}개를 피했어요`]),
    "의외성에서 나오는 즐거움",
  ].join("\n");
}

const actions = {
  start(button) {
    button.disabled = true;
    document.getElementById("hero").classList.add("go");
    setTimeout(nextCapsule, matchMedia("(prefers-reduced-motion:reduce)").matches ? 50 : 1050);
  },
  news() {
    const box = document.getElementById("news");
    box.open = true;
    box.scrollIntoView();
    box.querySelector("summary").focus({ preventScroll: true });
  },
  cross(button) {
    document.getElementById("reply").classList.add("crossed");
    document.getElementById("ball").innerHTML = capsule();
    button.dataset.a = "hint";
    button.textContent = "캡슐 열기";
  },
  hint: () => show("hint"),
  open: () => show("open"),
  peek(button) {
    const { name } = state.now.pick;
    button.outerHTML = link(naverMap("을지로 " + name), `${esc(name)}, 영업 확인`, ' class="btn text"');
  },
  again() {
    state.redo--;
    nextCapsule();
  },
  good() {
    finish(state, true);
    nextCapsule();
  },
  bad() {
    finish(state, false);
    nextCapsule();
  },
  map: () => showCard("map"),
  list: () => showCard("list"),
  copy(button) {
    navigator.clipboard.writeText(shareText()).then(
      () => (button.textContent = "복사했어요"),
      () => (button.textContent = "복사가 막혀 있어요. 화면을 캡처해 주세요"),
    );
  },
  /** 잘못 눌러 오늘 뽑은 것이 사라지지 않게 한 번 더 묻는다. */
  ask() {
    const nav = app.querySelector("nav");
    const before = nav.innerHTML;
    nav.innerHTML = `<b role="alert">오늘 뽑은 것을 지울까요?</b><span class="row"><button class="text" data-a="reset">지우기</button><button class="text" data-a="keep">계속하기</button></span>`;
    actions.keep = () => {
      nav.innerHTML = before;
      nav.querySelector("button").focus();
    };
    nav.querySelector("[data-a=keep]").focus();
  },
  reset() {
    state = newDay(state.theme, data);
    show("home");
  },
};

app.addEventListener("click", (e) => {
  const button = e.target.closest("[data-a]");
  if (button && !button.disabled) actions[button.dataset.a](button);
});
app.addEventListener("change", (e) => {
  if (e.target.name !== "theme") return;
  state = newDay(e.target.value, data);
  save();
  document.getElementById("about").textContent = THEME[state.theme].about;
});

/** 오늘 하던 것이 있으면 이어서 한다. */
function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (isToday(saved) && screens[saved.screen]) return saved;
  } catch {
    // 저장된 값이 없거나 깨졌으면 새로 시작한다
  }
  return newDay("any", data);
}

function sorry(title, text) {
  app.innerHTML = `<p class="brand sign">가챠투데이</p><h1>${title}</h1><p>${text}</p>`;
}

async function main() {
  const title = "가게를 불러오지<br>못했어요";
  let res;
  try {
    res = await fetch("data.json", { cache: "no-cache" });
  } catch {
    return sorry(title, "인터넷 연결을 확인하고 새로고침해 주세요.");
  }
  try {
    if (!res.ok) throw new Error(`data.json ${res.status}`);
    data = await res.json();
  } catch (e) {
    console.error(e); // 직접 실행했다면 scripts/update.py로 data.json을 먼저 만들어야 한다
    return sorry(title, "가게 자료에 문제가 있어요. 인터넷 문제는 아니니 잠시 뒤에 다시 와 주세요.");
  }
  state = restore();
  show(state.screen, false);
}
main();
