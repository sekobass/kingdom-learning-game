import assert from "node:assert/strict";
import { mkdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve, extname } from "node:path";
import { chromium } from "playwright";
import { fresh, key } from "../src/save.js";
import { offer } from "../src/learning.js";

const root = resolve(import.meta.dirname, ".."),
  prefix = "/kingdom-learning-game/";
const mime = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".png": "image/png",
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (!url.pathname.startsWith(prefix)) throw Error("outside prefix");
    const file = resolve(
      root,
      url.pathname.slice(prefix.length) || "index.html",
    );
    if (!file.startsWith(root + "/")) throw Error("invalid path");
    res.setHeader(
      "Content-Type",
      (mime[extname(file)] || "application/octet-stream") + "; charset=utf-8",
    );
    res.end(await readFile(file));
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  const systemChromium = await stat("/usr/bin/chromium").then(
    () => "/usr/bin/chromium",
    () => undefined,
  );
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || systemChromium,
  });
  await mkdir("test-results", { recursive: true });
  const url = `http://127.0.0.1:${server.address().port}${prefix}`;
  const sizes = [
    [1920, 1080],
    [1366, 768],
    [1024, 768],
    [1180, 820],
    [768, 1024],
    [390, 844],
  ];
  const d = fresh();
  d.settings.auto = false;
  d.settings.fixed = 10;
  d.world.seconds = d.learning.next;
  const q = offer(d, () => 0.8);
  d.savedAt = new Date().toISOString();
  const liveSave = fresh();
  liveSave.learning.sinceLive = 2;
  liveSave.world.seconds = 60;
  liveSave.world.resources[0] = 12;
  const liveQuestion = offer(liveSave, () => 0);
  const legacyFixture = await readFile(
    new URL("./fixtures/legacy-v1.json", import.meta.url),
  );
  for (const [width, height] of sizes) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < 1200,
      acceptDownloads: true,
    });
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("favicon.ico"))
        errors.push(msg.text());
    });
    await page.goto(url);
    await page.locator("#title-new").click();
    await page.getByRole("button", { name: "開拓を始める" }).click();
    assert.equal(await page.locator("#kingdom").textContent(), "小さな集落");
    // Advice and failure details must remain readable at every tested viewport.
    await page.locator("#guidance").waitFor();
    assert.match(await page.locator("#guide-next").textContent(), /食料/);
    await page.locator("#advance").click();
    assert.match(await page.locator("#operation-result").textContent(), /人口/);
    assert.match(await page.locator("#operation-result").textContent(), /民家/);
    await page.locator("#guide-next button").click();
    assert.match(await page.locator("#map-hint").textContent(), /畑を建てる/);
    await page.locator('[data-do="cancel-place"]').click();
    await page.locator('[data-do="facility-toggle"][data-kind="farm"]').click();
    assert.ok(
      await page
        .locator("#guidance")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    if ([1920, 1024, 390].includes(width))
      await page
        .locator("#guidance")
        .screenshot({ path: "test-results/guidance-" + width + ".png" });
    assert.equal(
      await page.locator("body").evaluate((e) => e.scrollWidth),
      width,
    );
    // Construction menu is a single-column catalog, with no inner scroll.
    const catalog = page.locator(".building-catalog");
    assert.equal(await catalog.locator(".building-row").count(), 3);
    assert.equal(await catalog.evaluate(el => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length), 1);
    assert.ok(await catalog.evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth));
    assert.equal(await page.locator("#locked-buildings").isVisible(), true);
    assert.equal(await page.locator("#locked-buildings .locked-building").count(), 13);
    assert.match(await page.locator("#locked-buildings").textContent(), /井戸\s*ST2で解放/);
    assert.equal(await page.locator('[data-do="toggle-locked-buildings"]').count(), 0);
    assert.ok(await page.locator("#locked-buildings").evaluate(el=>el.scrollHeight<=el.clientHeight && el.scrollWidth<=el.clientWidth));
    assert.match(await catalog.locator('[data-kind="house"]').textContent(), /[0-9]+\/3軒/);
    assert.equal(await page.locator("body").evaluate(el => el.scrollWidth), width);
    if ([1920,1024,390].includes(width))
      await page.locator(".workshop").screenshot({path:"test-results/build-menu-"+width+".png"});
    const house = page.locator('[data-do="facility-toggle"][data-kind="house"]'),
      map = page.locator("#map");
    assert.equal(await page.locator("#facility").count(),0);
    await house.click();
    assert.equal(await house.getAttribute("aria-expanded"),"true");
    assert.equal(await page.locator('[data-facility="house"] > #facility').count(),1);
    assert.match(await page.locator("#facility").textContent(),/完成後の資源収支/);
    assert.match(await page.locator("#facility").textContent(),/住宅が埋まった場合/);
    assert.ok(await page.locator(".economy-preview").evaluate(el=>el.scrollWidth<=el.clientWidth));
    const farm=page.locator('[data-do="facility-toggle"][data-kind="farm"]');
    await farm.click();
    assert.equal(await house.getAttribute("aria-expanded"),"false");
    assert.equal(await page.locator('[data-facility="farm"] > #facility').count(),1);
    await farm.click();
    assert.equal(await page.locator("#facility").count(),0);
    const locked=page.locator('[data-do="facility-toggle"][data-kind="well"]');
    await locked.click();
    assert.equal(await page.locator('[data-facility="well"] > #facility').count(),1);
    assert.equal(await page.locator('#facility [data-do="place"]').count(),0);
    await locked.click();
    await house.click();
    await page.locator('#facility [data-do="place"]').click();
    assert.match(await page.locator("#map-hint").textContent(),/民家を建てる/);
    await map.scrollIntoViewIfNeeded();
    const box = await map.boundingBox();
    if (width < 1200)
      await page.touchscreen.tap(
        box.x + box.width / 2 + 32,
        box.y + box.height / 2 + 32,
      );
    else {
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
    }
    await page
      .locator("#toast")
      .filter({ hasText: "民家の建設を始めました。" })
      .waitFor();
    assert.equal(await page.locator('[data-facility="house"] #facility [data-do="demolish-preview"]').count(),1);
    assert.equal(await page.locator('#facility-instance option').count(),2);
    const sample = () =>
      map.evaluate((c) => {
        const { a, e, f } = c.getContext("2d").getTransform();
        return { a, e, f };
      });
    await page.locator("#pause").click();
    const beforePan = await sample();
    if (width >= 1200) {
      await map.scrollIntoViewIfNeeded();
      const currentBox = await map.boundingBox();
      await page.mouse.move(
        currentBox.x + currentBox.width / 2,
        currentBox.y + currentBox.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(
        currentBox.x + currentBox.width / 2 + 100,
        currentBox.y + currentBox.height / 2 + 30,
        { steps: 5 },
      );
      await page.mouse.up();
      await page.waitForFunction((old) => {
        const { e, f } = document
          .querySelector("#map")
          .getContext("2d")
          .getTransform();
        return e !== old.e || f !== old.f;
      }, beforePan);
    } else {
      await map.scrollIntoViewIfNeeded();
      const area = await map.boundingBox(),
        x = area.x + area.width / 2,
        y = area.y + area.height / 2;
      const cdp = await context.newCDPSession(page);
      const touch = (type, dist) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints:
            type === "touchEnd"
              ? []
              : [
                  { x: x - dist, y, id: 1 },
                  { x: x + dist, y, id: 2 },
                ],
        });
      const beforePinch = await sample();
      await touch("touchStart", 30);
      await touch("touchMove", 60);
      await touch("touchEnd", 0);
      await page.waitForFunction(
        (old) =>
          document.querySelector("#map").getContext("2d").getTransform().a >
          old.a,
        beforePinch,
      );
      await cdp.detach();
    }
    const before = await sample();
    await page.getByRole("button", { name: "拡大", exact: true }).click();
    await page.waitForFunction(
      (old) =>
        document.querySelector("#map").getContext("2d").getTransform().a >
        old.a,
      before,
    );
    await page.locator("#settings").click();
    await page.getByRole("button", { name: "今すぐ保存" }).click();
    const exportEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: "JSONを書き出す" }).click();
    const exported = await exportEvent;
    assert.equal(
      JSON.parse(await readFile(await exported.path(), "utf8")).world
        .buildings[0].kind,
      "house",
    );
    await page.reload();
    await page.locator("#title-continue").click();
    assert.equal(await page.locator("dialog").evaluate((el) => el.open), false);
    await page.locator("#settings").click();
    await page.locator("#import-file").setInputFiles({
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from("invalid"),
    });
    await page.getByText(/読み込めませんでした/).waitFor();
    assert.equal(
      await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).world.buildings[0].kind,
        key,
      ),
      "house",
    );
    await page.locator("#import-file").setInputFiles({
      name: "test.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(d)),
    });
    await page.getByText("セーブを読み込みました。").waitFor();
    await page.getByRole("button", { name: "閉じる" }).click();
    await page.locator("#request").click();
    assert.equal(await page.locator("#guidance").isVisible(), false);
    const story = page.locator(".story");
    assert.ok((await story.textContent()).includes("もし"));
    assert.ok(await story.evaluate((el) => el.scrollWidth <= el.clientWidth));
    assert.ok(
      await page
        .locator("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    if (width === 390)
      await page.screenshot({ path: "test-results/learning-mobile.png" });
    await page.getByRole("button", { name: "後で読む" }).click();
    await page.locator("#request").click();
    await page.getByRole("button", { name: "ヒントを見る" }).click();
    for (const stage of [1, 2, 3]) {
      if (stage > 1)
        await page.locator(`button[data-stage="${stage}"]`).click();
      const panel = page.locator("#hint-stage");
      await panel
        .getByRole("heading", { name: new RegExp(`第${stage}段階`) })
        .waitFor();
      assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
      assert.ok(
        await page
          .locator("dialog")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      );
      assert.equal(await page.locator("[data-do=answer]").count(), 4);
    }
    await page.getByRole("button", { name: "ヒントを閉じる" }).click();
    assert.equal(await page.locator("#hint-stage").count(), 0);
    await page
      .locator(`[data-do="answer"][data-index="${(q.answer + 1) % 4}"]`)
      .click();
    assert.equal(await page.locator("#hint-stage").count(), 0);
    await page.locator(`[data-do="answer"][data-index="${q.answer}"]`).click();
    await page.getByText("ヒント・再回答で正解", { exact: true }).waitFor();
    await page.getByRole("button", { name: "王国に戻る" }).click();
    await page.locator("#records").click();
    await page.locator('[data-filter="hintOutcome"]').selectOption("3");
    await page
      .getByText("第3段階のヒントで正解", { exact: false })
      .last()
      .waitFor();
    const csvEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: "絞り込み結果をCSV出力" }).click();
    const csv = await readFile(await (await csvEvent).path(), "utf8");
    assert.ok(
      csv.startsWith("\ufeff") &&
        csv.includes("ヒント・再回答で正解") &&
        csv.includes("第3段階のヒントで正解"),
    );
    await page.getByRole("button", { name: "閉じる" }).click();
    await page.locator("#settings").click();
    await page.locator("#import-file").setInputFiles({
      name: "live.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(liveSave)),
    });
    await page.getByText("セーブを読み込みました。").waitFor();
    await page.getByRole("button", { name: "閉じる" }).click();
    await page.getByRole("button", { name: "木材 +8" }).click();
    assert.equal(await page.locator("#gather button:disabled").count(), 4);
    assert.match(await page.locator("#gather-status").textContent(), /あと/);
    await page.locator("#gather-study").click();
    await page.getByText("あなたの王国", { exact: false }).waitFor();
    assert.match(await page.locator(".story").textContent(), /木材が12/);
    assert.ok(
      await page
        .locator(".story")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await page.getByRole("button", { name: "後で読む" }).click();
    await page.reload();
    await page.locator("#title-continue").click();
    await page.locator("#request").click();
    assert.match(await page.locator(".story").textContent(), /木材が12/);
    const choice = page.locator(
      `[data-do="answer"][data-index="${liveQuestion.answer}"]`,
    );
    assert.equal(await choice.textContent(), "28");
    await page.getByRole("button", { name: "ヒントを見る" }).click();
    await page.locator('button[data-stage="2"]').click();
    await page.locator('button[data-stage="3"]').click();
    assert.match(
      await page.locator("#hint-stage").textContent(),
      /□ − 12 ＝ □/,
    );
    if (width === 390) {
      await page.screenshot({ path: "test-results/hints-smartphone.png" });
      await page.getByRole("button", { name: "選択肢", exact: true }).click();
      assert.equal(
        await page.evaluate(() => document.activeElement.id),
        "question-options",
      );
      await page.getByRole("button", { name: "問題文", exact: true }).click();
      assert.equal(
        await page.evaluate(() => document.activeElement.id),
        "question-text",
      );
    }
    await choice.click();
    await page.getByRole("button", { name: "民家の建設を選ぶ" }).click();
    await page.getByText("民家を建てる草原を選択").waitFor();
    if (width === 1920) {
      await page.locator("#settings").click();
      await page.locator("#import-file").setInputFiles({
        name: "legacy.json",
        mimeType: "application/json",
        buffer: legacyFixture,
      });
      await page.getByText("セーブを読み込みました。").waitFor();
      await page.getByRole("button", { name: "閉じる" }).click();
      await page.locator("#request").click();
      assert.match(await page.locator(".story").textContent(), /畑を1つ/);
      await page.getByRole("button", { name: "後で読む" }).click();
      await page.locator("#records").click();
      assert.equal(
        await page.locator('[data-setting="frequency"]').inputValue(),
        "480",
      );
      const intervalOptions = await page
        .locator('[data-setting="frequency"] option')
        .evaluateAll((options) => options.map((o) => o.value));
      assert.deepEqual(intervalOptions, [
        "0",
        "60",
        "120",
        "180",
        "240",
        "300",
        "480",
      ]);
    }
    assert.deepEqual(errors, []);
    console.log(
      `${width}×${height}: 建設、ズーム、JSON、通常・動的依頼、3段階ヒント、CSV、相対パス、画面幅 OK`,
    );
    await context.close();
  }
  for (const [width, height, id, name] of [
    [1366, 768, "r2-1-1-1", "hints-pc"],
    [1024, 768, "r2-1-2-1", "hints-tablet"],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width === 1024,
    });
    const fixture = fresh();
    fixture.world.seconds = 60;
    offer(fixture, () => 0);
    fixture.learning.active.id = id;
    fixture.savedAt = new Date().toISOString();
    await page.addInitScript(
      ({ key, fixture }) => localStorage.setItem(key, JSON.stringify(fixture)),
      { key, fixture },
    );
    await page.goto(url);
    await page.locator("#title-continue").click();
    await page.locator("#request").click();
    await page.getByRole("button", { name: "ヒントを見る" }).click();
    await page.locator('button[data-stage="2"]').click();
    await page
      .getByRole("heading", { name: "第2段階 考え方の可視化" })
      .waitFor();
    await page.screenshot({ path: `test-results/${name}.png` });
    await page.close();
  }
  const titlePage = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await titlePage.clock.install();
  await titlePage.goto(url);
  // Verify text contrast, including the unavailable Continue button.
  const titleContrast = await titlePage
    .locator(".title-panel button")
    .evaluateAll((buttons) => {
      const luminance = (css) => {
        const channels = css
          .match(/\d+(?:\.\d+)?/g)
          .slice(0, 3)
          .map(Number)
          .map((v) => v / 255)
          .map((v) =>
            v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
          );
        return (
          channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
        );
      };
      return buttons.map((button) => {
        const style = getComputedStyle(button);
        const a = luminance(style.color),
          b = luminance(style.backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
    });
  assert.ok(
    titleContrast.every((ratio) => ratio >= 4.5),
    "Title button contrast: " + titleContrast.join(", "),
  );
  await titlePage.screenshot({ path: "test-results/title-mobile.png" });
  assert.equal(await titlePage.locator("#title-continue").isDisabled(), true);
  await titlePage.locator("#title-new").click();
  await titlePage.getByRole("button", { name: "開拓を始める" }).click();
  await titlePage.locator('#gather [data-index="0"]').click();
  assert.equal(await titlePage.locator("#gather button:disabled").count(), 4);
  await titlePage.locator("#return-title").click();
  assert.equal(await titlePage.locator("#game-main").isVisible(), false);
  const storedTitle = await titlePage.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  await titlePage.clock.runFor(12000);
  assert.deepEqual(
    await titlePage.evaluate((k) => JSON.parse(localStorage.getItem(k)), key),
    storedTitle,
  );
  await titlePage.locator("#title-new").click();
  await titlePage.getByRole("button", { name: "キャンセル" }).click();
  await titlePage.locator("#title-continue").click();
  assert.equal(await titlePage.locator("#gather button:disabled").count(), 4);
  await titlePage.clock.runFor(30500);
  assert.equal(await titlePage.locator("#gather button:disabled").count(), 0);
  await titlePage.locator("#return-title").click();
  await titlePage.locator("#title-new").click();
  await titlePage.getByRole("button", { name: "新しく始める" }).click();
  await titlePage.getByRole("button", { name: "開拓を始める" }).click();
  const restarted = await titlePage.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  assert.equal(restarted.world.resources[0], 66);
  assert.equal(restarted.world.cooldown, 0);
  await titlePage.close();
  const autosavePage = await browser.newPage();
  await autosavePage.clock.install();
  await autosavePage.goto(url);
  await autosavePage.locator("#title-new").click();
  await autosavePage.getByRole("button", { name: "開拓を始める" }).click();
  await autosavePage.clock.runFor(10500);
  const stored = await autosavePage.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  assert.ok(stored.savedAt && stored.world.seconds > 0);
  await autosavePage.close();
  console.log("自動保存: 自動保存周期で進行の保存を確認");
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  const s = fresh();
  s.savedAt = new Date().toISOString();
  s.world.stage = 7;
  s.world.pop = 22;
  s.world.happy = 91;
  s.world.activeEvent = { id: "event-1", kind: "merchant" };
  s.world.eventSerial = 1;
  s.world.resources = [145, 109, 162, 74];
  s.world.buildings = [
    ["farm", 9, 9],
    ["farm", 10, 9],
    ["bakery", 10, 10],
    ["house", 11, 10],
    ["house", 11, 6],
    ["house", 13, 6],
    ["house", 14, 6],
    ["house", 15, 6],
    ["wood", 8, 7],
    ["stone", 18, 5],
    ["store", 14, 7],
    ["school", 14, 9],
    ["well", 13, 9],
    ["market", 15, 10],
    ["decor", 11, 9],
    ["castle", 16, 6],
    ["barracks", 17, 7],
    ["wall", 18, 6],
    ["wall", 18, 7],
    ["tower", 19, 7],
  ].map(([kind, x, y]) => ({
    kind,
    x,
    y,
    level: 1,
    remaining: 0,
    upgrading: false,
  }));
  for (const [i, type] of ["歩兵", "弓兵", "槍兵", "騎兵"].entries())
    s.world.army.push({ type, x: 17 + i, y: 8, hp: 24, hit: 0 });
  await page.addInitScript(
    ({ key, s }) => localStorage.setItem(key, JSON.stringify(s)),
    { key, s },
  );
  await page.goto(url);
  await page.locator("#title-continue").click();
  await page.locator("#pause").click();
  await page.screenshot({ path: "test-results/kingdom.png", fullPage: true });
  await page.locator("#mood").click();
  await page.getByRole("heading", { name: "住民満足度" }).waitFor();
  assert.match(await page.locator("dialog").textContent(), /金貨／5秒/);
  await page.screenshot({ path: "test-results/v2-mood.png" });
  await page.getByRole("button", { name: "閉じる" }).click();
  await page.locator("#events").click();
  await page.getByRole("heading", { name: "旅の商人" }).waitFor();
  await page.screenshot({ path: "test-results/v2-event.png" });
  await page.getByRole("button", { name: "商人を迎える" }).click();
  await page.locator('[data-tab="trade"]').click();
  await page.locator("#trade-lots").selectOption("2");
  assert.match(await page.locator("#actions").textContent(), /特別価格/);
  assert.match(
    await page.locator("#actions").textContent(),
    /買う：16個／金貨14/,
  );
  await page.locator("#actions").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/v2-trade.png" });
  await page.close();

  for (const [width, height, happy, file] of [
    [1366, 768, 80, "v2-st1"],
    [1024, 768, 54, "v2-tablet-warning"],
    [390, 844, 49, "v2-gameover"],
  ]) {
    const view = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 1200,
    });
    const fixture = fresh();
    fixture.savedAt = new Date().toISOString();
    fixture.world.happy = happy;
    if (happy < 50)
      fixture.world.collapseReasons = [
        { label: "食料が尽きています", kind: "farm", value: -42 },
      ];
    fixture.settings.frequency = 0;
    await view.addInitScript(
      ({ key, fixture }) => {
        if (!localStorage.getItem(key))
          localStorage.setItem(key, JSON.stringify(fixture));
      },
      { key, fixture },
    );
    await view.goto(url);
    await view.locator("#title-continue").click();
    if (happy < 50) {
      await view
        .getByRole("heading", { name: "王国が崩壊しました", exact: true })
        .waitFor();
      await view.reload();
      await view.locator("#title-continue").click();
      await view
        .getByRole("heading", { name: "王国が崩壊しました", exact: true })
        .waitFor();
      await view.screenshot({ path: `test-results/${file}.png` });
      await view
        .getByRole("button", { name: "このステージの最初からやり直す" })
        .click();
      await view.waitForFunction(() => !document.querySelector("dialog").open);
      assert.match(await view.locator("#mood").textContent(), /80%/);
    } else {
      if (happy === 54)
        assert.match(await view.locator("#mood").textContent(), /危機/);
      assert.equal(
        await view.locator("body").evaluate((el) => el.scrollWidth),
        width,
      );
      await view.screenshot({ path: `test-results/${file}.png` });
    }
    await view.close();
  }
} finally {
  await browser?.close();
  server.close();
}
