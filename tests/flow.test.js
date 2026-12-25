// 브라우저에서 처음부터 끝까지 눌러 본다.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import { data } from "./fixture.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const SITE = new URL("../site/", import.meta.url);
const TYPES = { html: "text/html", css: "text/css", js: "text/javascript", json: "application/json" };
let browser, server, url;

before(async () => {
  server = createServer(async (req, res) => {
    const file = req.url === "/" ? "index.html" : req.url.slice(1);
    try {
      const body = file === "data.json" ? JSON.stringify(data) : await readFile(new URL(file, SITE));
      res.writeHead(200, { "content-type": `${TYPES[file.split(".").pop()]}; charset=utf-8` }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ready) => server.listen(0, ready));
  url = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => {
  await browser.close();
  server.close();
});

async function open(t, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    reducedMotion: "reduce",
    permissions: ["clipboard-read", "clipboard-write"],
    ...options,
  });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto(url);
  return page;
}

const press = (page, action) => page.click(`[data-a=${action}]`);
const text = (page) => page.locator("#app").innerText();
const overflows = (page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);

async function start(page, theme) {
  await page.waitForSelector("[data-a=start]");
  await page.click(`#t-${theme}`, { force: true });
  await press(page, "start");
  await page.waitForSelector("nav li");
}

/** AI 화면이나 구경 화면에서 번호판 화면까지 */
async function openCapsule(page) {
  await page.waitForSelector("[data-a=cross],[data-a=hint]");
  if (await page.locator("[data-a=cross]").count()) await press(page, "cross");
  await press(page, "hint");
}

for (const theme of ["any", "eat", "cafe", "walk", "short"]) {
  test(`${theme} 테마를 끝까지 하면 지도가 먼저 나온다`, async (t) => {
    const page = await open(t);
    await start(page, theme);
    const count = await page.locator("nav li").count();
    for (let i = 0; i < count; i++) {
      await openCapsule(page);
      assert.equal(await overflows(page), false);
      await press(page, "open");
      assert.match(await text(page), /AI 답변 100개에 없던 이름|물어본 기록이 없어요/);
      await press(page, "good");
    }
    assert.ok(await page.locator("#map > svg").isVisible());
    assert.equal(await page.locator("#map > svg > circle").count(), count);
    assert.ok(await page.locator("#days").isHidden());
    await press(page, "list");
    assert.ok(await page.locator("#days").isVisible());
    assert.match(
      await text(page),
      new RegExp(`${count}승 0패[\\s\\S]+AI가 말한 이름 ${data.said.length}개를 피했어요`),
    );
    assert.equal(await overflows(page), false);
    assert.deepEqual(page.errors, []);
  });
}

test("다시 뽑기는 하루 한 번이고, 새로고침해도 이어진다", async (t) => {
  const page = await open(t);
  await start(page, "eat");
  await openCapsule(page);
  const first = await page.locator("h2").innerText();
  await press(page, "again");
  await openCapsule(page);
  const second = await page.locator("h2").innerText();
  assert.notEqual(first, second);
  assert.ok(await page.locator("[data-a=again]").isDisabled());

  await page.reload();
  await page.waitForSelector("[data-a=open]");
  assert.equal(await page.locator("h2").innerText(), second);

  await press(page, "peek");
  assert.match(await text(page), /영업 확인/);
  await press(page, "open");
  await page.click("text=꽝으로 남기기");
  for (let i = 0; i < 3; i++) {
    await openCapsule(page);
    await press(page, "open");
    await press(page, "good");
  }
  await press(page, "copy");
  await page.waitForSelector("text=복사했어요");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /AI가게\d+ 대신 .+ 꽝/);
  assert.match(copied, /겹친 곳 0곳.+3승 1패/);
  assert.match(copied, /AI가 말한 이름 12개를 피했어요/);
  await press(page, "reset");
  assert.ok(await page.locator("[data-a=start]").isVisible());
});

test("이번 주에 AI에게 들킨 가게를 보여 주고, 없는 주에는 숨긴다", async (t) => {
  const page = await open(t);
  await page.waitForSelector("text=이번 주 2곳");
  assert.ok(await page.locator("#news li").first().isHidden());
  await press(page, "news");
  assert.match(await page.locator("#news").innerText(), /새로들킨집 다 AI[\s\S]+새로들킨카페 가 AI, 라 AI/);
  await page.route("**/data.json", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ ...data, news: [] }) }),
  );
  await page.reload();
  await page.waitForSelector("[data-a=start]");
  assert.equal(await page.locator("#news,[data-a=news]").count(), 0);
});

test("AI마다 몇 번째로 말했는지 보여 주고, 버튼이 한 화면에 들어온다", async (t) => {
  for (const [width, height] of [
    [360, 640],
    [390, 844],
    [1280, 720],
  ]) {
    const page = await open(t, { viewport: { width, height } });
    await start(page, "eat");
    const rows = await page.locator(".votes li").allInnerTexts();
    assert.deepEqual(
      rows.slice(0, 3).map((row) => row.replace(/\s+/g, " ")),
      ["나 AI 1번째로 말함", "가 AI 3번째로 말함", "다 AI 말하지 않음"],
    );
    assert.equal(rows.length, data.models.length);
    for (const action of ["cross", "hint"]) {
      await page.evaluate(() => document.fonts.ready);
      const box = await page.locator(`[data-a=${action}]`).boundingBox();
      assert.ok(box.y + box.height <= height, `${width}x${height} 버튼 끝 ${Math.round(box.y + box.height)}px`);
      if (action === "cross") await press(page, "cross");
    }
  }
});

test("구경할 곳은 쉬는 날과 홈페이지를 알려 주고, 저녁에는 전시가 나오지 않는다", async (t) => {
  const page = await open(t);
  for (const [now, kind] of [
    ["2026-01-08T13:00:00", "전시"], // 전시만 남긴 목요일 낮
    ["2026-01-08T19:00:00", "오락실·뽑기방"],
  ]) {
    const night = kind !== "전시";
    const body = JSON.stringify({ ...data, play: data.play.filter((p) => night || p.cat === kind) });
    await page.route("**/data.json", (route) => route.fulfill({ contentType: "application/json", body }));
    await page.clock.setFixedTime(new Date(now));
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await start(page, "walk");
    await openCapsule(page);
    assert.match(await page.locator("h2").innerText(), new RegExp(kind));
    assert.equal(/쉬는 날: 월요일, 공휴일/.test(await text(page)), !night);
    const box = await page.locator("[data-a=open]").boundingBox();
    assert.ok(box.y + box.height <= 640, `버튼 끝 ${Math.round(box.y + box.height)}px`);
    await press(page, "open");
    assert.equal(await page.locator('a[href="https://example.com"]').count(), night ? 0 : 1);
    await page.unroute("**/data.json");
  }
});

test("처음부터를 누르면 한 번 더 묻는다", async (t) => {
  const page = await open(t, { viewport: { width: 320, height: 568 } });
  await start(page, "eat");
  await openCapsule(page);
  const title = await page.locator("h2").innerText();
  await press(page, "ask");
  assert.match(await text(page), /오늘 뽑은 것을 지울까요/);
  assert.equal(await overflows(page), false);
  await press(page, "keep");
  assert.equal(await page.locator("h2").innerText(), title);
  assert.equal(await page.locator("nav li").count(), 4);
  await press(page, "ask");
  await press(page, "reset");
  await page.waitForSelector("[data-a=start]");
});

for (const [width, height] of [
  [360, 640],
  [390, 844],
  [1280, 720],
  [1366, 625],
]) {
  test(`${width}x${height}: 첫 화면에 시작 버튼과 출처가 다 보인다`, async (t) => {
    const page = await open(t, { viewport: { width, height } });
    const button = page.locator("[data-a=start]");
    await button.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const box = await button.boundingBox();
    assert.ok(box.y + box.height <= height, `버튼 끝 ${Math.round(box.y + box.height)}px`);
    const source = await page.locator(".top a").boundingBox();
    assert.ok(source.y >= 0 && source.x + source.width <= width, "출처가 첫 화면에 보여야 한다");
    assert.equal(await overflows(page), false);
  });
}

test("자료를 받지 못하거나 비어 있으면 까닭에 맞게 알려 준다", async (t) => {
  const page = await open(t);
  await page.route("**/data.json", (route) => route.abort());
  await page.reload();
  await page.waitForSelector("text=인터넷 연결을 확인");
  await page.unroute("**/data.json");
  await page.route("**/data.json", (route) => route.fulfill({ status: 404, body: "" }));
  await page.reload();
  await page.waitForSelector("text=인터넷 문제는 아니니");
  await page.unroute("**/data.json");
  const empty = JSON.stringify({ ...data, anchors: [], old: [], pool: [], play: [] });
  await page.route("**/data.json", (route) => route.fulfill({ contentType: "application/json", body: empty }));
  await page.reload();
  await press(page, "start");
  await page.waitForSelector("text=이번 주 자료에 뽑을 가게가 없어요");
});

test("자바스크립트가 없어도 무슨 앱인지 읽을 수 있다", async (t) => {
  const page = await open(t, { javaScriptEnabled: false });
  assert.match(await page.locator("body").innerText(), /계획 짜기 귀찮을 때[\s\S]+번호판만 보고 찾아가면/);
});
