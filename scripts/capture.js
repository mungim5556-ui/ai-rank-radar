// 설명서의 화면 사진과 시연 영상을 다시 만든다. 화면을 고쳤거나 자료가 바뀌었을 때 돌린다.
//
//   node scripts/capture.js [씨앗 숫자]
//
// site/data.json(scripts/update.py)과 playwright, ffmpeg이 있어야 한다.
// 같은 씨앗과 같은 자료면 늘 같은 하루가 나온다. 자료가 바뀌면 씨앗을 바꿔 가며 보기 좋은 하루를 고른다.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { soundtrack } from "./sound.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = new URL("../", import.meta.url).pathname;
const SEED = Number(process.argv[2] ?? 27755);
// 구경할 곳은 요일과 시각에 따라 달라져서, 자료를 받은 날 낮으로 고정한다
const { checked } = JSON.parse(readFileSync(new URL("../site/data.json", import.meta.url)));
const NOW = new Date(`${checked}T13:00:00`);
const FPS = 30;
const PHONE = [390, 924];
const TYPES = { html: "text/html", css: "text/css", js: "text/javascript", json: "application/json" };

/* ---------- 영상의 무대: 왼쪽에 설명, 오른쪽에 휴대폰 ---------- */

const STAGE = `<!DOCTYPE html><html lang="ko"><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;600;700&display=swap">
<style>
@font-face{font-family:Euljiro;src:url(https://cdn.jsdelivr.net/npm/@kfonts/bm-euljiro@0.2.1/BMEULJIROTTF.woff2) format("woff2")}
body{margin:0;width:1920px;height:1080px;overflow:hidden;position:relative;font:600 38px/1.45 "IBM Plex Sans KR",sans-serif;word-break:keep-all}
b,h1{font-family:Euljiro;font-weight:400;margin:0}
#brand{position:absolute;left:130px;top:96px;font-size:56px;line-height:1}
#text{position:absolute;left:130px;top:0;bottom:0;width:1080px;display:flex;flex-direction:column;justify-content:center;gap:36px}
h1{font-size:118px;line-height:1.12}
#text p{margin:0}
#from{position:absolute;left:130px;bottom:88px;font-size:30px}
#phone{position:absolute;right:170px;top:47px;width:${PHONE[0]}px;height:${PHONE[1]}px;transform:scale(${986 / PHONE[1]});transform-origin:top right;border-radius:44px;overflow:hidden;box-shadow:0 0 0 12px #1b1730}
iframe{border:0;width:100%;height:100%;display:block}
#tap{position:absolute;width:90px;height:90px;margin:-45px;border-radius:50%;background:#fff;border:6px solid #1b1730;box-sizing:border-box;opacity:0}
</style>
<b id="brand">가챠투데이</b><div id="text"><h1></h1><p></p></div><div id="from">출처 GenRank.com</div>
<div id="phone"><iframe src="/"></iframe></div><div id="tap"></div></html>`;

/** 뽑기 결과를 고정하고, 영상을 찍을 때는 시간을 한 장씩 넘길 수 있게 한다. */
function prepare({ seed, stepped }) {
  let a = seed;
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  if (!stepped || window === window.top) return;
  let timers = [];
  window.setTimeout = (run, ms) => timers.push({ run, ms });
  window.step = (ms) => {
    const due = timers.filter((t) => (t.ms -= ms) <= 0);
    timers = timers.filter((t) => t.ms > 0);
    due.forEach((t) => t.run());
    for (const m of document.getAnimations()) {
      m.pause();
      m.at = (m.at ?? 0) + ms;
      if (m.at >= m.effect.getComputedTiming().endTime) m.finish();
      else m.currentTime = m.at;
    }
  };
}

function serve() {
  const server = createServer((req, res) => {
    const file = req.url === "/" ? "index.html" : req.url.slice(1);
    try {
      const body = file === "stage.html" ? STAGE : readFileSync(join(ROOT, "site", file));
      res.writeHead(200, { "content-type": `${TYPES[file.split(".").pop()]}; charset=utf-8` }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((ready) => server.listen(0, () => ready(server)));
}

/* ---------- 화면 사진 ---------- */

async function photos(browser, url) {
  mkdirSync(join(ROOT, "docs/images"), { recursive: true });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(prepare, { seed: SEED, stepped: false });
  await page.goto(url);
  const press = (action) => page.click(`[data-a=${action}]`);
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(ROOT, `docs/images/${name}.png`) });
  };
  await shot("0-home");
  await press("start");
  await press("cross");
  await shot("1-ai");
  await press("hint");
  await shot("2-plate");
  await press("open");
  await shot("3-open");
  await press("good");
  for (let i = 1; await page.locator("nav").count(); i++) {
    if (await page.locator("[data-a=cross]").count()) await press("cross");
    await press("hint");
    await press("open");
    await press("good"); // 가 보지 않은 가게에 꽝을 줄 수는 없다
  }
  await page.setViewportSize({ width: 390, height: PHONE[1] });
  await shot("4-map");
  await press("list");
  await shot("5-list");
  await page.close();
}

/* ---------- 영상 ---------- */

async function film(browser, url) {
  const dir = mkdtempSync(join(tmpdir(), "capture-"));
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(prepare, { seed: SEED, stepped: true });
  await page.goto(url + "stage.html");
  const app = page.frames().find((f) => f !== page.mainFrame());
  await app.waitForSelector("[data-a=start]");
  await Promise.all([page.evaluate(() => document.fonts.ready), app.evaluate(() => document.fonts.ready)]);

  const list = [];
  const cues = []; // 소리를 넣을 자리: [이름, 초]
  let total = 0;
  const frame = async (seconds) => {
    // 무대 바탕은 휴대폰 화면 색을 따라간다
    const [bg, fg] = await app.evaluate(() => {
      const s = getComputedStyle(document.body);
      return [s.backgroundColor, s.color];
    });
    await page.evaluate(([b, f]) => Object.assign(document.body.style, { background: b, color: f }), [bg, fg]);
    const file = join(dir, `${String(list.length).padStart(4, "0")}.jpg`);
    await page.screenshot({ path: file, type: "jpeg", quality: 95 });
    list.push(`file '${file}'\nduration ${seconds.toFixed(4)}`);
    total += seconds;
  };
  const play = async (seconds) => {
    for (let i = 0; i < Math.round(seconds * FPS); i++) {
      await app.evaluate((ms) => window.step(ms), 1000 / FPS);
      await frame(1 / FPS);
    }
  };
  const say = (title, text = "") =>
    page.evaluate(
      ([t, p]) => {
        document.querySelector("h1").innerHTML = t;
        document.querySelector("#text p").innerHTML = p;
      },
      [title, text],
    );
  /** 누르는 자리를 보여 주고 누른다. 설명과 소리는 누른 순간에 맞춘다. */
  const press = async (action, animation = 0, title = null, text = "") => {
    const box = await app.locator(`[data-a=${action}]`).first().boundingBox();
    for (let i = 1; i <= 7; i++) {
      await page.evaluate(
        ([x, y, t]) => {
          const s = document.getElementById("tap").style;
          Object.assign(s, {
            left: `${x}px`,
            top: `${y}px`,
            opacity: 0.85 * (1 - t / 2),
            transform: `scale(${1.3 - t / 2})`,
          });
        },
        [box.x + box.width / 2, box.y + box.height / 2, i / 7],
      );
      await frame(1 / FPS);
    }
    await page.evaluate(() => (document.getElementById("tap").style.opacity = 0));
    await app.evaluate((a) => document.querySelector(`[data-a=${a}]`).click(), action);
    cues.push([action === "map" ? "walk" : action, total]);
    if (title) await say(title, text);
    if (animation) await play(animation);
  };

  await say("쉬는 날,<br>계획 짜기<br>귀찮을 때", "을지로에서 뭐 하고 놀지 뽑아요.");
  await frame(3);
  await press("start", 1.05);
  cues.push(["ai", total]);
  await say("AI가 추천한<br>가게를<br>먼저 보여줘요", "AI 6개에게 매주 물어본 GenRank 기록이에요.");
  await play(0.5);
  await frame(3);
  await press("cross", 1.3, "거긴<br>안 갈래요", "대신 그 근처에서 캡슐을 뽑아요.");
  await frame(1.8);
  await press("hint", 0.5, "번호판만 보고<br>찾아가요", "가게 이름은 아직 몰라요.");
  await frame(3);
  await press("open", 0.5, "도착하면<br>이름이 열려요", "최근 4주 AI 답변에 없던 이름이에요.");
  await frame(3.2);
  await say("대박 아니면 꽝", "가 본 다음에 남겨요.");
  await frame(1.6);

  for (let i = 1; i < 4; i++) {
    await press("good", 0.45, "다음에 뭐가<br>나올지는<br>몰라요", "그래서 재밌어요.");
    if (await app.locator("[data-a=cross]").count()) {
      cues.push(["ai", total - 0.15]); // 대박 소리와 겹치지 않게 조금 늦춘다
      await frame(0.9);
      await press("cross", 1.2);
      await frame(0.3);
    } else {
      await play(0.8);
      await frame(1.2);
    }
    await press("hint", 0.45);
    await frame(0.9);
    await press("open", 0.45);
    await frame(1);
  }

  cues.push(["walk", total + 7 / FPS]);
  await press(
    "good",
    2.2,
    "하루가 끝나면<br>지도로 봐요",
    "굵은 선은 내가 간 길,<br>점선은 AI가 추천한 가게를 이은 길이에요.",
  );
  await frame(3.4);
  await press("list", 0, "AI의 하루와<br>나의 하루", "AI와 겹친 곳은 0곳이에요.");
  await frame(3.2);
  await press("map", 2.2, "의외성에서<br>나오는 즐거움", "mungim5556-ui.github.io/ai-rank-radar");
  await frame(2.2);
  list.push(list.at(-1).split("\n")[0]); // 마지막 장의 길이가 지켜지려면 한 번 더 적어야 한다
  await page.close();

  writeFileSync(join(dir, "list.txt"), list.join("\n"));
  writeFileSync(join(dir, "sound.wav"), soundtrack(cues, total));
  const out = join(ROOT, "site/demo.mp4");
  const args = `-y -loglevel error -f concat -safe 0 -i ${dir}/list.txt -i ${dir}/sound.wav -vf fps=${FPS},format=yuv420p -c:v libx264 -preset medium -crf 20 -c:a aac -b:a 160k -movflags +faststart`;
  const run = spawnSync("ffmpeg", [...args.split(" "), out], { stdio: "inherit" });
  if (run.status !== 0) throw new Error("ffmpeg이 영상을 만들지 못했다");
  rmSync(dir, { recursive: true });
  console.log(`site/demo.mp4 ${total.toFixed(1)}초, ${list.length - 1}장`);
}

const server = await serve();
const browser = await chromium.launch();
const url = `http://localhost:${server.address().port}/`;
await Promise.all([photos(browser, url), film(browser, url)]);
await browser.close();
server.close();
