// 无人机大秀验证 (烟花 v2.10 第 2 期, 2026-12-04): 设置下拉框与持久化 / 站点与提示 / 真实 F 键触发 / 朝向跟随与朝塔里兜底 / 清场与互斥 / 放完解锁再放 / 4K 截图
// 用法: 起 dev server 后 GAME_URL=http://127.0.0.1:8790 node scripts/verify_fw_show_drone.mjs [输出目录]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const outDir = process.argv[2] ?? "shots/fw_show_drone";
const BASE_URL = process.env.GAME_URL ?? "http://127.0.0.1:8790";
mkdirSync(outDir, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const TOWER = { x: 17.5, z: -30.5 }, FLOOR = 40.0;
const deg = (r) => (r * 180) / Math.PI;
const wrap180 = (d) => (((d % 360) + 540) % 360) - 180;

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("favicon")) errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => { const b = document.getElementById("enter-btn"); return b && !b.disabled; }, { timeout: 180000 });
await page.click("#enter-btn");
await page.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 10000 }).catch(async () => {
  await page.evaluate(() => document.getElementById("enter-btn").click());
  await page.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 });
});
await page.evaluate(() => {
  const S = window.__settings.store;
  S.set("fireworkPeriod", 0); S.set("fireworkSalute", false); S.set("bloomStrength", 0);
});
await page.waitForFunction(() => { const s = window.__game.fireworks.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers === 0; }, null, { timeout: 40000 }).catch(() => {});

const frames = (pg, n) => pg.evaluate((n) => new Promise((r) => { let k = 0; const tick = () => (++k >= n ? r() : requestAnimationFrame(tick)); requestAnimationFrame(tick); }), n);
const standTower = async (pg, azDeg = 90, lookOut = true, pitchDeg = 0) => {
  await pg.evaluate(([TOWER, FLOOR, azDeg, lookOut, pitchDeg]) => {
    const a = (azDeg * Math.PI) / 180, p = window.__game.player;
    p.teleport(TOWER.x + 4.6 * Math.cos(a), TOWER.z + 4.6 * Math.sin(a), FLOOR);
    const vx = lookOut ? Math.cos(a) : -Math.cos(a), vz = lookOut ? Math.sin(a) : -Math.sin(a);
    p.setView(Math.atan2(-vx, -vz), (pitchDeg * Math.PI) / 180);
  }, [TOWER, FLOOR, azDeg, lookOut, pitchDeg]);
  await frames(pg, 6);
};

// ---------------------------------------------------------------------------------------------- A -- 设置与站点
const a1 = await page.evaluate(() => {
  const g = window.__game, S = window.__settings.store;
  const sel = document.querySelector('select[aria-label="大秀曲目"]');
  const opts = sel ? [...sel.options].map((o) => `${o.value}:${o.textContent}`) : [];
  S.set("fireworkShowProgram", "drone");
  const cur = g.fwShows.current() === g.fwShowDrone;
  return { hasShow: !!g.fwShowDrone, cur, val: S.get("fireworkShowProgram"), opts };
});
check("A1 设置「大秀曲目」含「无人机」(id=drone), 选中后分发器指向 fwShowDrone",
  a1.hasShow && a1.cur && a1.val === "drone" && a1.opts.includes("drone:无人机"),
  `选项 ${a1.opts.join(" / ")}, 当前 ${a1.val}`);

// 地面（非环廊）不出提示、不触发；大门口点火台仍固定放和风大秀
const a2 = await page.evaluate(() => {
  const g = window.__game;
  g.player.teleport(0, 60, 0);
  g.player.update(0.016); g.interact.update();
  const groundPrompt = g.fwShows.prompt(), groundTrig = g.fwShows.trigger();
  const gc = window.__park?.gate?.consoles?.find((c) => c.id === "gate");
  let gatePrompt = null;
  if (gc) { g.player.teleport(gc.x, gc.z + 0.8, gc.y ?? 0); g.player.update(0.016); g.interact.update(); gatePrompt = g.fwShows.prompt(); }
  return { groundPrompt, groundTrig, gatePrompt };
});
check("A2 地面不出提示且 trigger 返回 false; 大门口点火台仍固定提示和风大秀 (不受「大秀曲目」选「无人机」影响)",
  a2.groundPrompt === null && a2.groundTrig === false && a2.gatePrompt?.key === "F" && a2.gatePrompt?.label?.includes("和风"),
  `地面 ${JSON.stringify(a2.groundPrompt)} / trig=${a2.groundTrig} | 大门口 ${JSON.stringify(a2.gatePrompt)}`);

// 站上环廊：选「无人机」出「启动无人机表演」提示，选「经典」变回经典
await standTower(page, 90, true, 0);
const a3 = await page.evaluate(() => {
  const g = window.__game, S = window.__settings.store;
  S.set("fireworkShowProgram", "drone"); g.interact.update();
  const pDrone = g.fwShows.prompt(), armedDrone = g.interact.showArmed();
  S.set("fireworkShowProgram", "classic"); g.interact.update();
  const pClassic = g.fwShows.prompt();
  S.set("fireworkShowProgram", "drone"); g.interact.update();
  return { pDrone, armedDrone, pClassic };
});
check("A3 站上缠魂塔环廊: 选「无人机」提示「启动无人机表演」(不报大秀密度) 且 showArmed=true; 选回「经典」提示变回经典",
  a3.pDrone?.key === "F" && a3.pDrone?.label === "启动无人机表演" && a3.armedDrone === true && a3.pClassic?.label?.includes("烟花大秀"),
  `无人机 ${JSON.stringify(a3.pDrone)} | 经典 ${JSON.stringify(a3.pClassic)}`);

// ---------------------------------------------------------------------------------------------- B -- 真实 F 键触发、朝向、互斥
await page.keyboard.press("KeyF");
await page.waitForFunction(() => window.__game.fwShowDrone.state.phase === "running" && window.__game.fwDrones.state.active, null, { timeout: 10000 });
const b1 = await page.evaluate(() => {
  const g = window.__game;
  g.interact.update();
  const phase = g.fwShowDrone.state.phase, lock = g.fireworks.blockReason(), promptDuring = g.fwShows.prompt();
  const reTrig = g.fwShows.trigger();
  const dSt = g.fwDrones.stats(), fwSt = g.fireworks.stats();
  return { phase, lock, promptDuring, reTrig, dSt, fwSt };
});
check("B1 环廊按真实 F 键触发: 进入 running、普通烟花被锁 (blockReason=show)、无人机开始演出 (active=true, drawing=true)、不放烟花壳体、放映中不出提示且再按不重排",
  b1.phase === "running" && b1.lock === "show" && b1.dSt.active && b1.dSt.drawing && b1.fwSt.shells === 0 && b1.promptDuring === null && b1.reTrig === false,
  `phase=${b1.phase} lock=${b1.lock} drawing=${b1.dSt.drawing} shells=${b1.fwSt.shells}`);

// B3 放映中改曲目或去大门口都不会启动第二场
const b3 = await page.evaluate(() => {
  const g = window.__game, S = window.__settings.store;
  S.set("fireworkShowProgram", "classic");
  const curStillDrone = g.fwShows.current() === g.fwShowDrone;
  const classicTrig = g.fwShow.trigger("tower");
  const gc = window.__park?.gate?.consoles?.find((c) => c.id === "gate");
  let gatePrompt = null, gateTrig = false;
  if (gc) { g.player.teleport(gc.x, gc.z + 0.8, gc.y ?? 0); g.player.update(0.016); g.interact.update(); gatePrompt = g.fwShows.prompt(); gateTrig = g.fwShows.trigger(); }
  S.set("fireworkShowProgram", "drone");
  return { curStillDrone, classicTrig, gatePrompt, gateTrig };
});
check("B3 互斥: 放映中改「大秀曲目」不切场、经典大秀点不动; 大门口点火台提示「烟花大秀进行中 · 请稍候」且无键帽、点不动",
  b3.curStillDrone && b3.classicTrig === false && b3.gatePrompt?.key === "" && b3.gatePrompt?.label?.includes("进行中") && b3.gateTrig === false,
  `curStillDrone=${b3.curStillDrone} gate=${JSON.stringify(b3.gatePrompt)}`);

// ---------------------------------------------------------------------------------------------- C -- 完整生命周期与解锁
await standTower(page, 90, true, 0);
const c1 = await page.evaluate(async () => {
  const g = window.__game, d = g.fwDrones, s = g.fwShowDrone;
  const wait = (n) => new Promise((r) => { let k = 0; const t = () => (++k >= n ? r() : requestAnimationFrame(t)); requestAnimationFrame(t); });
  d.setTime(15); await wait(3); const at15 = { phase: s.state.phase, dPhase: d.stats().phase, drawing: d.stats().drawing };
  d.setTime(32); await wait(3); const at32 = { phase: s.state.phase, dPhase: d.stats().phase, drawing: d.stats().drawing };
  d.setTime(40.1); await wait(6); const at40 = { phase: s.state.phase, active: d.state.active, drawing: d.stats().drawing, lock: g.fireworks.blockReason() };
  g.interact.update();
  const promptAfter = g.fwShows.prompt();
  return { at15, at32, at40, promptAfter };
});
check("C1 生命周期: 15s (hold) 与 32s (comets) 保持 running 且在画; 40.1s 熄灭后自动切回 idle、无人机停掉 (active=false, drawing=false)、普通烟花解锁、环廊提示回来",
  c1.at15.phase === "running" && c1.at15.dPhase === "hold" && c1.at15.drawing &&
  c1.at32.phase === "running" && c1.at32.dPhase === "comets" && c1.at32.drawing &&
  c1.at40.phase === "idle" && c1.at40.active === false && c1.at40.drawing === false && c1.at40.lock === "" && c1.promptAfter?.key === "F",
  `15s=${JSON.stringify(c1.at15)} | 32s=${JSON.stringify(c1.at32)} | 40.1s=${JSON.stringify(c1.at40)}`);

// B2 朝向跟随 + 朝塔里兜底 + 普通烟花关着也能放
const dirChecks = [];
await page.evaluate(() => window.__settings.store.set("fireworkRegular", false));
for (const [az, lookOut, wantAz] of [[0, true, 0], [225, true, 225], [315, false, 315]]) {
  await standTower(page, az, lookOut, 0);
  await page.keyboard.press("KeyF");
  await page.waitForFunction(() => window.__game.fwShowDrone.state.phase === "running" && window.__game.fwDrones.state.active, null, { timeout: 10000 });
  const got = await page.evaluate(() => deg = (window.__game.fwDrones.stats().layout.center * 180) / Math.PI);
  dirChecks.push({ az, lookOut, wantAz, got: +got.toFixed(1), err: +Math.abs(wrap180(got - wantAz)).toFixed(2) });
  await page.evaluate(() => window.__game.fwDrones.setTime(40.5));
  await page.waitForFunction(() => window.__game.fwShowDrone.state.phase === "idle", null, { timeout: 5000 });
}
await page.evaluate(() => window.__settings.store.set("fireworkRegular", true));
check("B2 朝向跟随与普通烟花开关解耦: 「普通烟花」关着也能按 F 放; 朝东 / 朝西看时环心方位与视线一致 (≤ 2°); 朝塔里看时自动取径向朝外方向",
  dirChecks.every((x) => x.err <= 2),
  dirChecks.map((x) => `站${x.az}°(${x.lookOut ? "朝外" : "朝里"})→${x.got}°(差${x.err}°)`).join(" | "));

// D 4K 截图
await ctx.close();
const ctx4 = await browser.newContext({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 });
const p4 = await ctx4.newPage();
p4.on("console", (m) => { if (m.type() === "error" && !m.text().includes("favicon")) errors.push(m.text()); });
p4.on("pageerror", (e) => errors.push(String(e)));
await p4.goto(BASE_URL, { waitUntil: "domcontentloaded" });
await p4.waitForFunction(() => { const b = document.getElementById("enter-btn"); return b && !b.disabled; }, { timeout: 180000 });
await p4.click("#enter-btn");
await p4.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 10000 }).catch(async () => {
  await p4.evaluate(() => document.getElementById("enter-btn").click());
  await p4.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 });
});
await p4.evaluate(() => {
  const S = window.__settings.store;
  S.set("fireworkPeriod", 0); S.set("fireworkSalute", false); S.set("bloomStrength", 0);
  S.set("nightBrightness", 10); S.set("fireworkShowProgram", "drone");
});
await p4.waitForFunction(() => { const s = window.__game.fireworks.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers === 0; }, null, { timeout: 40000 }).catch(() => {});
await standTower(p4, 90, true, 2.8);
await p4.keyboard.press("KeyF");
await p4.waitForFunction(() => window.__game.fwShowDrone.state.phase === "running" && window.__game.fwDrones.state.active, null, { timeout: 10000 });
for (const [tag, t] of [["hold_15s", 15], ["comets_32s", 32]]) {
  await p4.evaluate((t) => window.__game.fwDrones.setTime(t), t);
  await frames(p4, 4);
  await p4.screenshot({ path: `${outDir}/D_${tag}.png` });
}
check("D 4K@150% 截图已出 (环廊按真实 F 键触发): 成形后 15s / 换装后 32s", true, outDir);
await ctx4.close();

check("E 全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} 通过${failed ? `, ${failed} 项失败` : ""}`);
process.exit(failed ? 1 : 0);
