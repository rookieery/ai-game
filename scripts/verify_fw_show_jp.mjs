// 和风大秀「菊」验证 (烟花 v2.4 第 2 期, 2026-11-29): 曲目与触发 / 清场与互斥 / 脚本与布局 / 池与帧率 / 截图 / 声音
//   A 曲目与触发  设置「大秀曲目」是下拉框 (经典 / 和风·菊, 默认经典), 默认下经典大秀的提示不变; 面板里选「和风·菊」后环廊提示变成「点燃和风大秀」;
//                塔底不出提示、按 F 无效; 环廊上按 F 点着的是和风大秀 (经典那场仍是 idle); 放映中再按不重排、不出提示; 放映中改曲目不切场、
//                提示只认正在放的这一场; 放映中直接点经典大秀被拒 (两场不同时放); 密度只在点火那一刻读; 曲目能持久化;
//                放映中调取证接口 preview 不改正在放的这一场
//   B 清场与互斥  (同一场) 点火时普通弹还在飞 → 等烧完才出第一发; 放映中 F 点射 / 到顶礼花 / 排秀全拒; 时长约 72 秒; 收尾等条带池的星体都熄; 结束后解锁
//   C 脚本与布局  只排脚本不点火 (preview): 四个朝向 × 四档密度 —— 密度只缩放墙与喷泉、大弹不变; 结构与时刻照视频; 全在扇面里、发射点都在园外;
//                银柳往中间挤。实放的那一场 (平视): 扇心 = 触发时的朝向, 各层仰角对得上, 炸点高度 = 眼高 + 距离 × tan(仰角), 实际炸点落在脚本位置
//   D 池与帧率    4K@150% 整场, 密度 200%, 抬头 12.6° 触发: 条带池 / 星体池 / 余烬池都不溢出, 在飞壳体不超过亮头槽, 墙的时段不掉帧, CPU 耗时;
//                抬头时整场跟着上移; 实际炸点落在脚本位置
//   E 截图       4K@150% 整场 12 个时刻 (抬头约 12.6°)
//   F 声音       整场录音: 峰值不削波, 墙的时段比点火前响
// 用法: GAME_URL=http://127.0.0.1:8767 node scripts/verify_fw_show_jp.mjs [输出目录]   (需 dev 服务器在跑)
//       ONLY=A,B,C 单段重跑 (B 与 C 的实放部分依附于 A 的那一场), 约 12 分钟。帧率那几项对机器上别的负载敏感 (同 verify_fw_show):
//       空场帧间隔自己就在抖时会报「测量环境」不可信, 稍后重跑
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const outDir = process.argv[2] ?? "shots/fw_show_jp";
const BASE_URL = process.env.GAME_URL ?? "http://127.0.0.1:8767";
const ONLY = new Set((process.env.ONLY ?? "A,B,C,D,E,F").split(","));
mkdirSync(outDir, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const fstat = (dt) => {
  const s = [...dt].sort((a, b) => a - b);
  return { avg: dt.reduce((a, b) => a + b, 0) / dt.length, p95: s[Math.floor(s.length * 0.95)], max: s[s.length - 1], n: dt.length };
};
const db = (v) => 20 * Math.log10(Math.max(v, 1e-9));
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
async function openPage(ctxOpts, hideHud) {
  const ctx = await browser.newContext(ctxOpts);
  const pg = await ctx.newPage();
  pg.on("console", (m) => { if (m.type() === "error" && !m.text().includes("favicon")) errors.push(m.text()); });
  pg.on("pageerror", (e) => errors.push(String(e)));
  await pg.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => { const b = document.getElementById("enter-btn"); return b && !b.disabled; }, { timeout: 120000 });
  await pg.click("#enter-btn");
  await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 }).catch(async () => {
    await pg.evaluate(() => document.getElementById("enter-btn").click());
    await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 });
  });
  await pg.waitForTimeout(1500);
  await pg.evaluate((hideHud) => {
    window.scrollTo(0, 0);
    if (hideHud) { const st = document.createElement("style"); st.textContent = "#hud, #hud *{visibility:hidden !important}"; document.head.appendChild(st); }
    window.__settings.store.set("fireworkPeriod", 0);   // 关自动秀与到顶礼花, 逐项取证
    window.__settings.store.set("fireworkSalute", false);
    const fw = window.__game.fireworks;
    window.__ev = [];   // 爆裂事件
    window.__lv = [];   // 出膛事件
    fw.onBurst = (e) => window.__ev.push({ ...e });
    fw.onLaunch = (e) => window.__lv.push({ ...e });
  }, !!hideHud);
  return pg;
}
const setS = (pg, k, v) => pg.evaluate(([k, v]) => window.__settings.store.set(k, v), [k, v]);
const TOWER = { x: 17.5, z: -30.5 }, FLOOR = 40.0;   // 环廊地面 (39.92 + 0.08); 眼位 41.65
const rad = (d) => (d * Math.PI) / 180;
const wrap180 = (d) => ((d % 360) + 540) % 360 - 180;
// 站到环廊上离塔轴 4.6m、方位 az (度) 处, 朝 (dx, dz) 看; pitch 弧度 (正 = 抬头)
async function stand(pg, az, dir, pitch = 0.06) {
  await pg.evaluate(([az, dir, pitch, TOWER, FLOOR]) => {
    const p = window.__game.player;
    p.teleport(TOWER.x + 4.6 * Math.cos((az * Math.PI) / 180), TOWER.z + 4.6 * Math.sin((az * Math.PI) / 180), FLOOR);
    p.setView(Math.atan2(-dir[0], -dir[1]), pitch);
  }, [az, dir, pitch, TOWER, FLOOR]);
  await pg.waitForTimeout(700);
}
const promptOf = (pg) => pg.evaluate(() => {
  const p = document.querySelector(".spirit-prompt");
  const cap = p?.querySelector(".keycap");
  return { text: p?.querySelector(".prompt-text")?.textContent ?? "", shown: p?.classList.contains("show") ?? false,
    key: cap?.textContent ?? "", keyShown: cap ? getComputedStyle(cap.parentElement).display !== "none" : false };
});
const waitPhase = (pg, list, timeout = 100000) => pg.waitForFunction((list) => list.includes(window.__game.fwShowJp.state.phase), list, { timeout }).then(() => true).catch(() => false);
const waitT = (pg, t, timeout = 90000) => pg.waitForFunction((t) => { const s = window.__game.fwShowJp.state; return s.t >= t || s.phase === "idle"; }, t, { timeout }).then(() => true).catch(() => false);
const jstate = (pg) => pg.evaluate(() => {
  const g = window.__game, s = g.fwShowJp.state, tr = g.fwTrails.stats(), f = g.fireworks.stats();
  return { phase: s.phase, t: +s.t.toFixed(2), launched: s.launched, plan: s.plan.length, sparks: s.sparks, strands: tr.alive, burning: tr.burning, trOv: tr.overflow,
    stars: f.alive, strobes: f.strobes, embers: f.embers, shells: f.shells, pending: f.pending, why: g.fireworks.blockReason(), classic: g.fwShow.state.phase };
});
// 整场逐帧采样 (留在页面里跑): 帧间隔 + 脚本时刻, 各池峰值, 慢帧 (> 9ms)。看到 idle 才停
const startSampler = (pg) => pg.evaluate(() => {
  const g = window.__game, J = g.fwShowJp;
  const S = { dt: [], ts: [], slow: [], peak: { strands: 0, burning: 0, stars: 0, embers: 0, shells: 0 }, over: { tr: 0, st: 0, em: 0 }, sawRun: false, n: 0 };
  window.__S = S;
  let last = performance.now();
  const t0 = last;
  const tick = (now) => {
    const d = now - last; last = now;
    const st = J.state;
    if (st.phase === "running") S.sawRun = true;
    if ((st.phase === "idle" && S.sawRun) || now - t0 > 130000) { S.done = true; return; }
    S.dt.push(d); S.ts.push(st.t); S.n++;
    if (S.n % 10 === 0) {   // 条带池的 stats 要扫整池, 每 10 帧读一次, 别给主循环添活
      const tr = g.fwTrails.stats(), f = g.fireworks.stats();
      const P = S.peak;
      P.strands = Math.max(P.strands, tr.alive); P.burning = Math.max(P.burning, tr.burning); P.stars = Math.max(P.stars, f.alive);
      P.embers = Math.max(P.embers, f.embers); P.shells = Math.max(P.shells, f.shells);
      S.over = { tr: tr.overflow, st: f.overflow, em: f.emberOverflow };
    }
    if (d > 9) S.slow.push({ at: +(now - t0).toFixed(0), ms: +d.toFixed(1), showT: +st.t.toFixed(2), phase: st.phase });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
// 空场帧间隔 (不带采样器)
const idleFrames = (pg, ms) => pg.evaluate((ms) => new Promise((resolve) => {
  const dt = []; let last = performance.now(); const t0 = last;
  const tick = (now) => { dt.push(now - last); last = now; if (now - t0 < ms) requestAnimationFrame(tick); else resolve(dt); };
  requestAnimationFrame(tick);
}), ms);
// 各层的仰角 (度, 相对环廊眼位) 与 fx/fw_show_jp.js 的 EL 一致
const EL = { kiku: 8.5, double: 8.0, finale: 10.7, pistilBelow: 1.5, silver: [2.5, 6.5], brush: [-5, -3], red: -8, rain: [-3, -2], kamuro: 4, wflash: -4, color: 6, rampYanagi: 5, ring: [-2.5, -0.5], kikuGWall: [-0.5, 1.5] };


// ---------------------------------------------------------------------------------------------- A -- (B 与 C 的实放部分同这一场)
const page = await openPage({ viewport: { width: 1280, height: 720 } }, false);
const a0 = await page.evaluate(() => {
  const sel = document.querySelector("select.set-select"), g = window.__game;
  return { has: !!sel, value: sel?.value ?? "", opts: sel ? [...sel.options].map((o) => o.textContent) : [], store: window.__settings.store.get("fireworkShowProgram"),
    phases: [g.fwShow?.state.phase, g.fwShowJp?.state.phase], cap: g.fwTrails.stats().cap, headMax: g.fireworks.headMax };
});
check("A1 设置「大秀曲目」是下拉框: 选项 = 曲目表 [经典, 和风·菊], 默认 经典; 两场大秀都建好了 (都空闲); 条带池 ≥ 65536, 亮头槽 ≥ 160",
  a0.has && a0.value === "classic" && a0.opts.join("/") === "经典/和风·菊" && a0.store === "classic" && a0.phases.join() === "idle,idle" && a0.cap >= 65536 && a0.headMax >= 160,
  JSON.stringify(a0));
{
  const pp = await openPage({ viewport: { width: 800, height: 450 } }, true);
  await setS(pp, "fireworkShowProgram", "kiku");
  await pp.waitForTimeout(600);   // persistSoon 的 250ms 去抖
  await pp.reload({ waitUntil: "domcontentloaded" });
  await pp.waitForFunction(() => window.__settings !== undefined, { timeout: 60000 });
  const v = await pp.evaluate(() => window.__settings.store.get("fireworkShowProgram"));
  check("A2 曲目能持久化: 选「和风·菊」后刷新页面, 读回来还是它", v === "kiku", String(v));
  await pp.context().close();
}
await stand(page, 90, [0, 1], 0.06);
const p0 = await promptOf(page);
check("A3 默认曲目 (经典): 环廊上的提示与原来一样 —— 「点燃烟花大秀 · 密度 150%」+ F", p0.shown && p0.text === "点燃烟花大秀 · 密度 150%" && p0.key === "F" && p0.keyShown, JSON.stringify(p0));
await page.keyboard.press("KeyO");
await page.waitForTimeout(700);
const selVisible = await page.isVisible("select.set-select");
await page.selectOption("select.set-select", "kiku");
await page.waitForTimeout(250);
await page.keyboard.press("KeyO");
await page.waitForTimeout(500);
const p1 = await promptOf(page);
check("A4 设置面板里把「大秀曲目」选成「和风·菊」(真的下拉框): 环廊提示变成「点燃和风大秀 · 密度 150%」+ F",
  selVisible && p1.shown && p1.text === "点燃和风大秀 · 密度 150%" && p1.key === "F" && p1.keyShown, JSON.stringify(p1));
await page.evaluate(() => { const p = window.__game.player; p.teleport(42, -30); p.setView(-Math.PI / 2, 0.3); });
await page.waitForTimeout(700);
const pb = await promptOf(page);
await page.keyboard.press("KeyF");
await page.waitForTimeout(300);
const tb = await page.evaluate(() => [window.__game.fwShowJp.state.phase, window.__game.fwShow.state.phase].join());
check("A5 塔底: 不出大秀提示, 按 F 无效 (两场都还是 idle)", !pb.shown && tb === "idle,idle", `${JSON.stringify(pb)} → ${tb}`);
await stand(page, 90, [0, 1], 0.06);
await page.evaluate(() => { window.__ev = []; window.__lv = []; window.__game.fireworks.debugShow(); });   // 先排一轮常规秀, 让弹飞着
await page.waitForTimeout(450);
const wet = await page.evaluate(() => { const s = window.__game.fireworks.stats(); return { pending: s.pending, shells: s.shells }; });
const n0 = await page.evaluate(() => window.__lv.length);
await page.evaluate(() => {   // 清场采样: 清场期间弹还没烧干净时, 大秀不能出弹
  const fw = window.__game.fireworks, J = window.__game.fwShowJp;
  window.__cl = { wetLaunched: 0, frames: 0, dryAtRun: null };
  const tick = () => {
    const st = J.state, f = fw.stats(), dry = f.pending === 0 && f.shells === 0 && f.alive === 0 && f.embers === 0;
    if (st.phase === "clearing") { window.__cl.frames++; if (!dry) window.__cl.wetLaunched = Math.max(window.__cl.wetLaunched, st.launched); }
    else if (st.phase === "running" && window.__cl.dryAtRun === null) { window.__cl.dryAtRun = dry; window.__cl.n1 = window.__lv.length; }
    if (window.__cl.dryAtRun === null) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await startSampler(page);
await page.keyboard.press("KeyF");
const armed = await page.waitForFunction(() => window.__game.fwShowJp.state.phase !== "idle", null, { timeout: 8000 }).then(() => true).catch(() => false);
const s1 = await page.evaluate(() => { const g = window.__game, J = g.fwShowJp.state; return { phase: J.phase, plan: J.plan.length, classic: g.fwShow.state.phase, classicPlan: g.fwShow.state.plan.length, why: g.fireworks.blockReason(), k: J.layout?.k }; });
check("A6 环廊上按 F: 点着的是和风大秀 (先清场 → 放映), 经典大秀仍是 idle; 普通烟花从此被压住",
  armed && ["clearing", "running"].includes(s1.phase) && s1.plan > 950 && s1.classic === "idle" && s1.classicPlan === 0 && s1.why === "show" && Math.abs(s1.k - 1) < 1e-6, JSON.stringify(s1));
const ran = await waitPhase(page, ["running"], 40000);
const cl = await page.evaluate(() => window.__cl);
check("B1 清场: 按 F 时常规秀的弹还在飞 (入列 / 在飞 > 0) → 先清场, 弹没烧干净期间大秀一发不出; 开始放映那一刻已烧干净",
  ran && wet.pending + wet.shells > 0 && cl.frames >= 5 && cl.wetLaunched === 0 && cl.dryAtRun === true,
  `按 F 时 入列 ${wet.pending} / 在飞 ${wet.shells}; 清场 ${cl.frames} 帧, 其间出弹 ${cl.wetLaunched}; 开始放映时已烧干净 ${cl.dryAtRun}`);
const trig0 = await page.evaluate(() => window.__game.fwShowJp.state.run.trig);
await page.keyboard.press("KeyF");
const again = await page.evaluate(() => window.__game.fwShows.trigger());
const mid = await page.evaluate(() => { const J = window.__game.fwShowJp.state; return { trig: J.run.trig, plan: J.plan.length, prompt: window.__game.fwShows.prompt() }; });
await page.waitForTimeout(150);   // 提示下一帧才刷新
const pm = await promptOf(page);
check("A7 放映中再按 F / 再调分发器都不重排, 也不出提示 (让画面干净)", again === false && mid.trig === trig0 && mid.plan === s1.plan && mid.prompt === null && !pm.shown, JSON.stringify({ again, mid, pm }));
await setS(page, "fireworkShowProgram", "classic");   // 放映中改曲目
await setS(page, "fireworkShowDensity", 50);          // 放映中改密度
await page.waitForTimeout(200);
const sw = await page.evaluate(() => ({ phase: window.__game.fwShowJp.state.phase, classic: window.__game.fwShow.state.phase }));
const cls = await page.evaluate(() => { const C = window.__game.fwShow; const ok = C.trigger(); return { ok, phase: C.state.phase, plan: C.state.plan.length }; });
check("A8 两场不同时放: 和风放映中把曲目改回「经典」不切场; 这时直接点经典大秀被拒 (它的脚本表仍是空的)",
  sw.phase === "running" && sw.classic === "idle" && cls.ok === false && cls.phase === "idle" && cls.plan === 0, JSON.stringify({ sw, cls }));
await waitT(page, 8);
const rej = await page.evaluate(async () => {
  const fw = window.__game.fireworks, fire = fw.fire(0), sal = fw.salute("tower");
  fw.debugShow();
  await new Promise((r) => setTimeout(r, 450));
  return { fire, sal, pending: fw.stats().pending, why: fw.blockReason(), t: +window.__game.fwShowJp.state.t.toFixed(1) };
});
check("B2 放映中: F 点射 / 到顶礼花 / 排一轮常规秀全被拒 (入列仍是 0)", rej.fire === false && rej.sal === false && rej.pending === 0 && rej.why === "show", JSON.stringify(rej));
// 取证接口 preview (只排脚本不点火) 在放映中被调到: 不能动正在放的这一场 (排脚本会清空发射器表 / 把火星计数归零 / 改写布局 —— 2026-11-29 接手时补的)。
// 此时设置里的密度已被 A8 改成 50%: preview 按当前密度排 → 整场约 396 项 (墙缩到约三分之一, 150% 是 1037); 正在放的这一场仍是点火时排的那 1037 项
await waitT(page, 14.3);   // 13.7–15.0 第一个金喷泉正在喷
const pv = await page.evaluate(async () => {
  const J = window.__game.fwShowJp, st = J.state, lay = st.layout, em = st.emitters.slice(), s0 = st.sparks, r = J.preview({ center: 0, pitch: 0.4 });
  await new Promise((res) => setTimeout(res, 300));
  return { phase: st.phase, t: +st.t.toFixed(2), sameLayout: st.layout === lay, em0: em.length, em1: st.emitters.length, sameEm: em.length === st.emitters.length && em.every((e, i) => st.emitters[i] === e),
    sparks0: s0, sparks1: st.sparks, preview: r.plan.length, cues: r.plan.filter((c) => c.emit).length, plan: st.plan.length, launched: st.launched };
});
check("A11 取证接口 preview (只排脚本不点火) 在放映中被调到: 正在放的这一场不受影响 —— 发射器表与布局还是原来的, 喷泉照常出火星, 脚本表不变 (仍是点火时排的那一场); 返回的是按当前密度 (50%) 排的完整一场 (375–425 项, 13 个发射器)",
  pv.phase === "running" && pv.sameLayout && pv.em0 >= 9 && pv.sameEm && pv.sparks1 > pv.sparks0 && pv.preview >= 375 && pv.preview <= 425 && pv.cues === 13 && pv.plan > 950,
  JSON.stringify(pv));
await waitPhase(page, ["cooling"], 90000);
await page.waitForTimeout(200);   // 阶段在帧末切换, 交互提示下一帧才刷新
const cool = await page.evaluate(() => window.__game.fwShows.prompt());
const pc = await promptOf(page);
check("A9 放映中改了曲目: 收尾时提示仍只认正在放的这一场 (「和风大秀 · 放映中」, 不出键帽)", cool && cool.label === "和风大秀 · 放映中" && cool.key === "" && pc.shown && pc.text === "和风大秀 · 放映中" && !pc.keyShown, JSON.stringify({ cool, pc }));
await waitPhase(page, ["idle"], 40000);
await page.waitForTimeout(250);   // 提示下一帧才刷新
const fin = await page.evaluate(([n0, n1]) => {
  const g = window.__game, J = g.fwShowJp.state;
  return { launched: J.launched, plan: J.plan.length, sparks: J.sparks, why: g.fireworks.blockReason(), burning: g.fwTrails.stats().burning, prompt: g.fwShows.prompt(),
    run: J.run && { first: J.run.first, last: J.run.last, end: J.run.end }, nonShow: window.__lv.slice(n1).filter((e) => !e.show).length, queuedBefore: n1 - n0 };
}, [n0, cl.n1]);
const pe = await promptOf(page);
check("A10 放完: 提示回到新选的曲目与新密度 (「点燃烟花大秀 · 密度 50%」); 这一场按点火那一刻的设置放完 —— 出膛数 = 脚本表项数, 喷泉按 150% 出火星 (2944 ± 15)",
  fin.prompt?.label === "点燃烟花大秀 · 密度 50%" && pe.shown && pe.text === "点燃烟花大秀 · 密度 50%" && fin.launched === fin.plan && fin.plan > 950 && Math.abs(fin.sparks - 2944) <= 15,
  JSON.stringify({ launched: fin.launched, plan: fin.plan, sparks: fin.sparks }));
const span = (fin.run.last - fin.run.first) / 1000, total = (fin.run.end - fin.run.first) / 1000;
check("B3 时长照视频: 第一项 (开场喷泉点火) 到最后一项 (收尾金喷泉点火) 约 70.3 秒 (70.0–70.6), 到回到 idle 约 71.6–76 秒; 收尾时条带池里的星体都已熄 (金瀑布的星体比烟花的星体池活得久)",
  span >= 70.0 && span <= 70.6 && total >= 71.4 && total <= 76 && fin.burning === 0 && fin.nonShow === 0, `脚本 ${span.toFixed(2)} 秒, 全程 ${total.toFixed(2)} 秒; idle 时条带星体 ${fin.burning}; 开始放映后普通弹出膛 ${fin.nonShow} 发 (清场期间烧完的按 F 前入列的常规弹 ${fin.queuedBefore} 发)`);
const unlocked = await page.evaluate(() => { const fw = window.__game.fireworks; return { why: fw.blockReason(), fire: fw.fire(0) }; });
check("B4 放完解锁: 普通烟花恢复 (F 点射又能出膛), 两场都回到 idle", fin.why === "" && unlocked.why === "" && unlocked.fire === true, JSON.stringify(unlocked));

// ---------------------------------------------------------------------------------------------- C --
if (ONLY.has("C")) {
  // 实放的这一场 (环廊南侧朝南, 平视 3.4° 触发 → 不上移): 扇心 / 各层仰角 / 炸点高度 / 铺法 / 实际炸点
  const real = await page.evaluate(() => {
    const g = window.__game, s = g.fwShowJp.state, T = s.tower, L = s.layout, cues = s.plan.filter((c) => !c.emit);
    const ev = window.__ev.filter((e) => e.show && e.aimed);
    // 配对: 水平和高程一起看 (同一时刻墙里的两发可能水平很近、高度不同)
    let worst = 0, worstH = 0, bad = 0;
    for (const e of ev) {
      let score = Infinity, bh = 0, bdh = 0;
      for (const c of cues) {
        const h = Math.hypot(c.aim.x - e.x, c.aim.z - e.z), dh = Math.abs(e.y - c.aim.y) / c.aim.y, tol = Math.max(0.03, 4 / c.aim.y);
        const sc = Math.max(h / 1.6, dh / tol);
        if (sc < score) { score = sc; bh = h; bdh = dh; }
      }
      worst = Math.max(worst, bh); worstH = Math.max(worstH, bdh);
      if (score > 1) bad++;
    }
    const relAz = (q) => (Math.atan2(q.aim.z - T.z, q.aim.x - T.x) * 180) / Math.PI - (s.center * 180) / Math.PI;   // 炸点相对扇心的方位 (未绕回)
    const azErr = Math.max(...cues.map((q) => Math.abs((((relAz(q) + 540) % 360) - 180) - q.az)));
    const hErr = Math.max(...cues.map((c) => Math.abs(c.aim.y - (L.eye + Math.hypot(c.aim.x - T.x, c.aim.z - T.z) * Math.tan((c.el * Math.PI) / 180)))));
    const R = (id, w) => cues.filter((c) => c.recipe === id && (w === undefined || c.wave === w));
    const inR = (arr, lo, hi) => arr.every((c) => c.el >= lo - 1e-6 && c.el <= hi + 1e-6);
    const wall = cues.filter((c) => c.wave >= 6 && c.wave <= 9), silver = wall.filter((c) => c.recipe === "yanagi");
    const evBy = {}; for (const e of ev) evBy[e.recipe] = (evBy[e.recipe] ?? 0) + 1;
    return { n: ev.length, worst, worstH, bad, azErr, hErr, centerOff: Math.abs((((s.center * 180) / Math.PI + 540) % 360) - 180 - 90), shift: L.shift, pitch: L.pitch, span: L.span, hfovHalf: L.hfovHalf,
      launched: s.launched, planned: s.plan.length, maxAz: Math.max(...cues.map((c) => Math.abs(c.az))), outside: cues.every((c) => Math.hypot(c.site.x, c.site.z) >= 164),
      inner: silver.filter((c) => Math.abs(c.az) < L.span / 2).length / Math.max(1, silver.length),
      el: {
        kiku1: inR(R("kiku", 1), 8, 8), kiku2: inR([...R("kiku", 2), ...R("kiku", 4)], 8.5, 8.5), kikuTop: inR([...R("kiku", 8), ...R("kiku", 9)], 10.7, 10.7),
        pistil: R("pistil").every((c) => Math.abs(c.el - ((c.wave === 1 ? 8 : c.wave === 8 || c.wave === 9 ? 10.7 : 8.5) - 1.5)) < 1e-6),
        color: inR([...R("peony2"), ...R("kikuG", 3), ...R("kikuG", 4)], 6, 6), silver: inR(silver, 2.5, 6.5), brush: inR(R("brush"), -5, -3),
        red: inR(R("reds"), -8, -8), rain: inR(R("srain"), -3, -2), kamuro: inR(R("kamuro"), 4, 4), wflash: inR(R("wflash"), -4, -4),
      },
      evBy, wall: wall.length };
  });
  check("C1 实放 (朝南平视): 扇心 = 触发时的朝向 (偏差 ≤ 6°), 每一发的方位都与脚本一致 (≤ 0.5°); 炸点高度 = 眼高 + 距离 × tan(仰角) (≤ 0.05m)",
    real.centerOff <= 6 && real.azErr <= 0.5 && real.hErr <= 0.05, `扇心偏 ${real.centerOff.toFixed(2)}°, 方位最大偏差 ${real.azErr.toFixed(3)}°, 高度最大偏差 ${real.hErr.toFixed(3)}m`);
  const elOk = Object.values(real.el).every(Boolean);
  check("C2 各层的仰角对得上 (相对环廊眼位): 巨菊 +8° / +8.5° (顶上的 +10.7°), 芯比巨菊低 1.5°, 双色牡丹与金菊 +6°, 银柳 +2.5–6.5°, 金椰束 −5 到 −3°, 红星带 −8°, 银雨 −3 到 −2°, 金瀑布 +4°, 白闪排 −4°; 平视不上移",
    elOk && real.shift === 0 && real.pitch < 6, Object.entries(real.el).filter(([, v]) => !v).map(([k]) => k).join(",") || "全部对上" + `; 上移 ${real.shift}°`);
  check("C3 铺法: 整场收在扇面里 (方位 ≤ 横向半视场 − 3°), 发射点都在园外; 银柳往中间挤 (过半落在扇面内侧的一半里); 墙的三层都有 (实放: 银柳 / 金椰束 / 红星带 / 银雨)",
    real.maxAz <= real.span + 1e-6 && real.outside && real.inner >= 0.55 && real.evBy.yanagi >= 450 && real.evBy.brush >= 90 && real.evBy.reds >= 80 && real.evBy.srain >= 180,
    `最偏 ${real.maxAz.toFixed(1)}° (扇面 ±${real.span.toFixed(1)}°), 银柳在内侧一半的占 ${(real.inner * 100).toFixed(0)}%; 实放各层 ${["yanagi", "brush", "reds", "srain"].map((k) => `${k} ${real.evBy[k] ?? 0}`).join(" ")}`);
  check("C4 实际炸点落在脚本位置 (定向弹水平 ≤ 1.6m / 高度 ≤ 3% 且至少 4m —— 配对时水平和高程一起看; 越界 0), 出膛数 = 脚本表项数",
    real.n >= 950 && real.bad === 0 && real.launched === real.planned && real.worst <= 1.6,
    `定向弹 ${real.n} 发, 最大水平偏差 ${real.worst.toFixed(2)}m, 高度偏差最大 ${(real.worstH * 100).toFixed(2)}% (低处配对), 越界 ${real.bad}; 出膛 ${real.launched}/${real.planned}`);
  // 只排脚本不点火: 四个朝向 × 四档密度
  const pv = await page.evaluate(() => {
    const J = window.__game.fwShowJp, out = {};
    for (const az of [0, 90, 180, 270]) for (const d of [50, 100, 150, 200]) {
      window.__settings.store.set("fireworkShowDensity", d);
      const r = J.preview({ center: (az * Math.PI) / 180, pitch: 0 }), P = r.plan, sh = P.filter((c) => !c.emit), em = P.filter((c) => c.emit);
      const stream = sh.filter((c) => c.wave >= 6 && c.wave <= 9), silver = stream.filter((c) => c.recipe === "yanagi");
      const by = (id) => sh.filter((c) => c.recipe === id).length;
      const bucket = {};
      for (const c of silver) { const b = Math.floor(c.tb); bucket[b] = (bucket[b] ?? 0) + 1; }
      out[`${az}_${d}`] = { az, d, cues: P.length, shells: sh.length, emitters: em.length, fixed: sh.length - stream.length, stream: stream.length, kiku: by("kiku"), pistil: by("pistil"),
        kamuro: by("kamuro"), peony2: by("peony2"), wflash: by("wflash"), span: r.layout.span, k: r.layout.k, maxAz: Math.max(...sh.map((c) => Math.abs(c.az))),
        outside: sh.every((c) => Math.hypot(c.site.x, c.site.z) >= 164), inner: silver.filter((c) => Math.abs(c.az) < r.layout.span / 2).length / Math.max(1, silver.length), n: silver.length,
        minBucket: Math.min(...Array.from({ length: 36 }, (_, i) => bucket[27 + i] ?? 0)) };
    }
    window.__settings.store.set("fireworkShowDensity", 150);
    return out;
  });
  const L = Object.values(pv), at = (az, d) => pv[`${az}_${d}`];
  const ratioOk = (a, b, want, tol) => { const s0 = at(a, 150).stream; return Math.abs((at(a, b).stream - 0) / s0 - want) <= tol; };
  check("C5 密度只缩放墙 (150% = 视频的密度): 一朵一朵的大弹不随密度变 (每场 巨菊 8 / 芯 7 / 双色牡丹 1 / 金瀑布 9 / 白闪排 16 / 发射器 13 项); 50% 的墙 ≈ 1/3, 200% ≈ 1.33 倍 (± 0.05); 150% 时墙的发数各朝向相近",
    L.every((q) => q.kiku === 8 && q.pistil === 7 && q.peony2 === 1 && q.kamuro === 9 && q.wflash === 16 && q.emitters === 13) &&
    [0, 90, 180, 270].every((az) => ratioOk(az, 50, 1 / 3, 0.05) && ratioOk(az, 200, 4 / 3, 0.06) && at(az, 150).stream >= 880 && at(az, 150).stream <= 1010),
    [0, 90, 180, 270].map((az) => `朝${az}: ${[50, 100, 150, 200].map((d) => at(az, d).stream).join("/")}`).join(" ") + ` (50/100/150/200% 的墙; 大弹 ${at(90, 150).fixed} 发不随密度变)`);
  // 银柳落在扇面内侧一半的概率: 铺法是方位 ∝ |u|^1.5 → 0.5^(2/3) = 63%。线按发数留 3.5σ: 50% 密度只有约 176 发 (σ = 3.6%), 原来一律 55%
  // 时那条线只有 2.2σ, 四个朝向各摇一次 —— 整份验收约 5% 的概率被它随机挂掉 (2026-11-29 接手时按实测分布改, 自然范围见 shots/fw_show2/tools/dbg_inner.mjs)
  const innerLine = (n) => Math.min(0.55, 0.63 - 3.5 * Math.sqrt((0.63 * 0.37) / n));
  check("C6 四个朝向都铺得下: 整场在扇面里, 发射点都在园外, 银柳过半落在内侧 (约 63%, 线按发数留 3.5σ); 墙的每一秒里都有银柳 (150%: 每秒 ≥ 3 发)",
    L.every((q) => q.maxAz <= q.span + 1e-6 && q.outside && q.inner >= innerLine(q.n)) && [0, 90, 180, 270].every((az) => at(az, 150).minBucket >= 3),
    `最偏 / 扇面: ${[0, 90, 180, 270].map((az) => `${at(az, 150).maxAz.toFixed(1)}/${at(az, 150).span.toFixed(1)}`).join(" ")}; 银柳在内侧一半的占 ${(Math.min(...L.map((q) => q.inner)) * 100).toFixed(0)}–${(Math.max(...L.map((q) => q.inner)) * 100).toFixed(0)}%`);
  const st90 = await page.evaluate(() => {
    const r = window.__game.fwShowJp.preview({ center: Math.PI / 2, pitch: 0 }), sh = r.plan.filter((c) => !c.emit), em = r.plan.filter((c) => c.emit);
    const tb = (id, w) => sh.filter((c) => c.recipe === id && (w === undefined || c.wave === w)).map((c) => c.tb).sort((a, b) => a - b);
    const wall = sh.filter((c) => c.wave >= 6 && c.wave <= 9);
    return { fans: em.filter((c) => c.emit.id === "fan").map((c) => [c.t, c.emit.dur, c.emit.rate, +c.emit.x.toFixed(2)]), geysers: em.filter((c) => c.emit.id === "geyser").map((c) => [c.t, c.emit.dur]),
      pistil1: tb("pistil", 1), kiku1: tb("kiku", 1), pistil2: tb("pistil", 2), kiku2: tb("kiku", 2), peony: tb("peony2"), color: tb("kikuG", 3), big: tb("kiku", 4), mid: tb("kikuG", 4), ramp: tb("yanagi", 5),
      brushRamp: tb("brush", 5).length, redRamp: tb("reds", 5).length, rainRamp: tb("srain", 5).length, rise: tb("kiku", 8), fin: tb("kiku", 9), wflash: tb("wflash"), kam: tb("kamuro"),
      lastEmitter: Math.max(...em.map((c) => c.t)), firstLaunch: Math.min(...sh.map((c) => c.t)), lastLaunch: Math.max(...sh.map((c) => c.t)),
      wallRange: [Math.min(...wall.map((c) => c.tb)), Math.max(...wall.map((c) => c.tb))], brushA: tb("brush", 6).length, brushB: tb("brush", 7).length, silverA: tb("yanagi", 6).length, silverB: tb("yanagi", 7).length };
  });
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  check("C7 结构与时刻照视频 (点火起算): 0 秒 8 个地面喷泉排成一行喷 4 秒 → 5.4 双朵巨菊 (芯先开 0.35 秒) → 12.4 单朵巨菊 → 17.5 双色牡丹 + 金菊 → 20.0 最大的一朵 → 22.5 中号金菊 → 24 起势 (银柳从零涨上来 → 金椰束 8 → 红星带 5 → 银雨 5) → 27–63 墙 → 51.65 顶上叠双巨菊 → 59 高潮双巨菊 + 白闪排 16 → 63 金瀑布 ×9 → 69.5 / 70.3 收尾金喷泉",
    st90.fans.length === 8 && st90.fans.every((f, i) => f[0] === 0 && f[1] === 4 && f[2] === 70 && Math.abs(f[3]) <= 0.5 * (st90.fans[7][3] - st90.fans[6][3]) * 8 + 0.01) &&
      eq(st90.pistil1, [5.4, 5.4]) && eq(st90.kiku1, [5.75, 5.75]) && eq(st90.pistil2, [12.4]) && eq(st90.kiku2, [12.75]) && eq(st90.peony, [17.5]) && eq(st90.color, [17.5]) && eq(st90.big, [20]) && eq(st90.mid, [22.5]) &&
      eq(st90.ramp, [24]) && st90.brushRamp === 8 && st90.redRamp === 5 && st90.rainRamp === 5 && eq(st90.rise, [51.65, 51.65]) && eq(st90.fin, [59, 59]) && st90.wflash.length === 16 && st90.kam.length === 9 &&
      st90.kam[0] >= 63 && st90.kam[8] <= 63.13 && eq(st90.geysers.map((q) => q[0]), [13.7, 15, 16.6, 69.5, 70.3]) && st90.lastEmitter === 70.3 && st90.firstLaunch > 2.1 && st90.firstLaunch < 2.6 && st90.lastLaunch <= 70.3 &&
      st90.wallRange[0] >= 24.5 && st90.wallRange[0] < 26 && st90.wallRange[1] <= 63.05 && st90.brushA / 12 > st90.brushB / 12 * 2 && st90.silverB >= st90.silverA,
    `首发出膛 ${st90.firstLaunch.toFixed(2)}s; 墙的炸点 ${st90.wallRange.map((v) => v.toFixed(2)).join("–")}s; 金瀑布 ${st90.kam.map((v) => v.toFixed(2)).join(" ")}; 金椰束 金多段 ${st90.brushA}/12s vs 银多段 ${st90.brushB}/12s`);
  // 720p 这一场的峰值与帧间隔 (只打印)
  const S0 = await page.evaluate(() => window.__S);
  const w0 = S0.dt.filter((d, i) => S0.ts[i] >= 27.5 && S0.ts[i] <= 62.5), fw0 = fstat(w0), fa0 = fstat(S0.dt);
  console.log(`      (720p 这一场) 峰值: 条带 ${S0.peak.strands} (亮头 ${S0.peak.burning}) / 星体 ${S0.peak.stars} / 余烬 ${S0.peak.embers} / 在飞壳体 ${S0.peak.shells}; 池溢出 条带 ${S0.over.tr} 星体 ${S0.over.st} 余烬 ${S0.over.em}; ` +
    `帧间隔 全场 avg ${fa0.avg.toFixed(2)} / max ${fa0.max.toFixed(1)}ms, 墙的时段 avg ${fw0.avg.toFixed(2)} / p95 ${fw0.p95.toFixed(2)}ms, >9ms ${w0.filter((d) => d > 9).length}/${w0.length}`);
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------- D --
if (ONLY.has("D")) {
  if (!page.isClosed()) await page.context().close();
  const p4 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await setS(p4, "bloomStrength", 0);
  await setS(p4, "fireworkShowDensity", 200);   // 最高密度 = 最坏情况
  await setS(p4, "fireworkShowProgram", "kiku");
  await stand(p4, 0, [1, 0], 0.22);   // 环廊东侧朝东, 抬头 12.6° 触发 (用户惯用的看烟花的视角)
  // 环境健康检查: 空场时帧间隔本该钉在刷新周期上 (144Hz → 6.94ms, p95 7.00)。空场自己在抖说明此刻机器上有别的负载, 下面的读数不可信
  let idle = fstat(await idleFrames(p4, 3000));
  for (let k = 0; k < 2 && idle.p95 > 7.35; k++) { await p4.waitForTimeout(5000); idle = fstat(await idleFrames(p4, 3000)); }
  const noisy = idle.p95 > 7.35;
  // 帧间隔被刷新率封顶, 真实开销看不到: 给 fireworks.update 与 fwTrails.update 计时
  await p4.evaluate(() => {
    const g = window.__game;
    window.__cpu = { fw: { acc: 0, n: 0, max: 0, over: [] }, tr: { acc: 0, n: 0, max: 0 } };
    for (const [key, obj] of [["fw", g.fireworks], ["tr", g.fwTrails]]) {
      const orig = obj.update, c = window.__cpu[key];
      obj.update = (dt, el) => {
        const t0 = performance.now();
        orig(dt, el);
        const d = performance.now() - t0;
        c.acc += d; c.n++;
        if (d > c.max) c.max = d;
        if (key === "fw" && d > 4.5) c.over.push({ ms: +d.toFixed(2), showT: +g.fwShowJp.state.t.toFixed(1) });
      };
    }
    window.__ev = []; window.__lv = [];
  });
  await startSampler(p4);
  const trig = await p4.evaluate(() => window.__game.fwShows.trigger());
  await waitPhase(p4, ["idle"], 120000);
  const S = await p4.evaluate(() => window.__S), cpu = await p4.evaluate(() => window.__cpu);
  const d = await p4.evaluate(() => {
    const g = window.__game, s = g.fwShowJp.state, cues = s.plan.filter((c) => !c.emit), ev = window.__ev.filter((e) => e.show && e.aimed);
    let worst = 0, worstH = 0, bad = 0;
    for (const e of ev) {
      let score = Infinity, bh = 0, bdh = 0;
      for (const c of cues) {
        const h = Math.hypot(c.aim.x - e.x, c.aim.z - e.z), dh = Math.abs(e.y - c.aim.y) / c.aim.y, tol = Math.max(0.03, 4 / c.aim.y);
        const sc = Math.max(h / 1.6, dh / tol);
        if (sc < score) { score = sc; bh = h; bdh = dh; }
      }
      worst = Math.max(worst, bh); worstH = Math.max(worstH, bdh);
      if (score > 1) bad++;
    }
    const wall = cues.filter((c) => c.wave >= 6 && c.wave <= 9);
    const minEl = (arr) => Math.min(...arr.map((c) => c.el));
    return { launched: s.launched, planned: s.plan.length, shift: s.layout.shift, pitch: s.layout.pitch, k: s.layout.k, sparks: s.sparks, phase: s.phase,
      cap: g.fwTrails.stats().cap, headMax: g.fireworks.headMax, n: ev.length, worst, worstH, bad, why: g.fireworks.blockReason(),
      elMin: { kiku: minEl(cues.filter((c) => c.recipe === "kiku" && c.wave === 1)), silver: minEl(wall.filter((c) => c.recipe === "yanagi")), brush: minEl(wall.filter((c) => c.recipe === "brush")),
        red: minEl(wall.filter((c) => c.recipe === "reds")), kamuro: minEl(cues.filter((c) => c.recipe === "kamuro")) } };
  });
  check("D0 测量环境: 空场帧间隔 p95 ≤ 7.35ms (空场自己在抖 = 机器上有别的负载, 下面的性能读数不可信)", !noisy,
    `空场 avg ${idle.avg.toFixed(2)}ms (p95 ${idle.p95.toFixed(2)}, max ${idle.max.toFixed(1)})${noisy ? " —— 重测 3 次仍在抖, 本段结果不可信, 请稍后重跑" : ""}`);
  check("D1 4K@150% 整场, 密度 200% (最坏情况): 条带池 / 星体池 / 余烬池都不溢出, 在飞壳体不超过亮头槽, 脚本表全部出手",
    trig && d.phase === "idle" && d.launched === d.planned && d.planned >= 1320 && d.planned <= 1390 && S.peak.strands <= d.cap && S.over.tr === 0 && S.over.st === 0 && S.over.em === 0 && S.peak.shells <= d.headMax,
    `峰值: 条带 ${S.peak.strands} (亮头 ${S.peak.burning}) / ${d.cap}, 星体 ${S.peak.stars}, 余烬 ${S.peak.embers}, 在飞壳体 ${S.peak.shells} / 亮头槽 ${d.headMax}; 出膛 ${d.launched}/${d.planned}, 喷泉火星 ${d.sparks}; 溢出 条带 ${S.over.tr} 星体 ${S.over.st} 余烬 ${S.over.em}`);
  const wall = S.dt.filter((v, i) => S.ts[i] >= 27.5 && S.ts[i] <= 62.5), w = fstat(wall), slowW = wall.filter((v) => v > 9).length;
  check("D2 墙的时段 (脚本 27.5–62.5 秒, 同屏四五万条线) 不掉帧: 帧间隔 avg ≤ 空场 + 0.25ms, 超过 9ms 的帧 ≤ 0.5%",
    !noisy && w.n > 4000 && w.avg <= idle.avg + 0.25 && slowW <= Math.max(4, 0.005 * w.n),
    `墙的时段 avg ${w.avg.toFixed(2)} / p95 ${w.p95.toFixed(2)} / max ${w.max.toFixed(1)}ms, >9ms ${slowW}/${w.n} 帧 | 空场 avg ${idle.avg.toFixed(2)} / p95 ${idle.p95.toFixed(2)}ms; 整场 avg ${fstat(S.dt).avg.toFixed(2)}ms`);
  check(`D3 CPU 耗时: fireworks.update 平均 ≤ 1.5ms/帧 (明显偏慢的 > 4.5ms 的帧 ≤ 3), fwTrails.update 平均 ≤ 0.3ms/帧 (共 ${cpu.fw.n} 帧)`,
    cpu.fw.n > 8000 && cpu.fw.acc / cpu.fw.n <= 1.5 && cpu.fw.over.length <= 3 && cpu.tr.acc / cpu.tr.n <= 0.3,
    `fireworks.update 平均 ${(cpu.fw.acc / cpu.fw.n).toFixed(3)}ms (最慢一帧 ${cpu.fw.max.toFixed(2)}ms, >4.5ms 的帧 ${cpu.fw.over.length} 个${cpu.fw.over.length ? ": " + cpu.fw.over.map((q) => `${q.ms}ms@${q.showT}s`).join(", ") : ""}); fwTrails.update 平均 ${(cpu.tr.acc / cpu.tr.n).toFixed(3)}ms (最慢 ${cpu.tr.max.toFixed(2)}ms)`);
  console.log(`      D 整场超过 9ms 的帧: ${S.slow.length}/${S.n} ${S.slow.map((q) => `${q.at}ms处 ${q.ms}ms (脚本 ${q.showT}s ${q.phase})`).join(" | ") || "无"}`);
  const base = { kiku: 8, silver: 2.5, brush: -5, red: -8, kamuro: 4 };
  check("D4 抬头 12.6° 触发: 整场跟着上移 (超过 6° 的部分 = 约 6.6°), 各层最低仰角 = 平视的值 + 上移量; 实际炸点落在脚本位置 (水平 ≤ 1.6m / 高度 ≤ 3% 且至少 4m)",
    Math.abs(d.shift - (d.pitch - 6)) < 0.05 && Object.entries(base).every(([k, v]) => Math.abs(d.elMin[k] - (v + d.shift)) < 0.02) && d.n >= 1300 && d.bad === 0 && d.worst <= 1.6,
    `上移 ${d.shift.toFixed(2)}°; 各层最低仰角 ${Object.entries(d.elMin).map(([k, v]) => `${k} ${v.toFixed(2)}°`).join(" ")}; 定向弹 ${d.n} 发, 最大水平偏差 ${d.worst.toFixed(2)}m / 高度偏差 ${(d.worstH * 100).toFixed(2)}%, 越界 ${d.bad}`);
  await p4.context().close();
}

// ---------------------------------------------------------------------------------------------- E --
if (ONLY.has("E")) {
  if (!page.isClosed()) await page.context().close();
  const p5 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await setS(p5, "bloomStrength", 0);   // 用户实机的辉光是 0
  await setS(p5, "fireworkShowProgram", "kiku");   // 密度用默认的 150%
  await stand(p5, 90, [0, 1], 0.22);
  await p5.evaluate(() => window.__game.fwShows.trigger());
  const shots = [];
  for (const t of [2, 7, 14, 18.5, 21, 26, 33, 45, 55, 61, 66, 73]) {
    await waitT(p5, t, 90000);
    const s = await jstate(p5);
    await p5.screenshot({ path: `${outDir}/E_t${String(t).replace(".", "_")}.png` });
    shots.push(`${t}s ${s.phase} 条带${s.strands}`);
  }
  await waitPhase(p5, ["idle"], 40000);
  check("E 截图已出 (4K@150%, 默认密度 150%, 抬头约 12.6° 触发): 2 / 7 / 14 / 18.5 / 21 / 26 / 33 / 45 / 55 / 61 / 66 / 73 秒", shots.length === 12, shots.join(" | "));
  await p5.context().close();
}

// ---------------------------------------------------------------------------------------------- F --
if (ONLY.has("F")) {
  if (!page.isClosed()) await page.context().close();
  const p6 = await openPage({ viewport: { width: 1280, height: 720 } }, false);
  await setS(p6, "bgmOn", false);
  await setS(p6, "fireworkShowDensity", 200);   // 最高密度 = 声音最密
  await setS(p6, "fireworkShowProgram", "kiku");
  await stand(p6, 90, [0, 1], 0.06);
  // 开录 1.5s 底噪后点火, 录到整场结束 (录的是音频总线的输出)
  await p6.evaluate(() => {
    const a = window.__game.audio;
    const dest = a.ctx.createMediaStreamDestination();
    a.master.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 128000 });
    const chunks = [];
    window.__recDone = new Promise((resolve) => {
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        const fr = new FileReader();
        fr.onloadend = () => resolve(String(fr.result).split(",")[1]);
        fr.readAsDataURL(new Blob(chunks, { type: "audio/webm" }));
      };
    });
    window.__rec = rec;
    rec.start();
    window.__recT0 = performance.now();
    setTimeout(() => window.__game.fwShows.trigger(), 1500);
  });
  const fired = await p6.waitForFunction(() => window.__game.fwShowJp.state.launched > 0, null, { timeout: 40000 }).then(() => true).catch(() => false);
  const trigT = await p6.evaluate(() => window.__game.fwShowJp.state.run?.first ?? 0);
  await waitPhase(p6, ["idle"], 100000);
  // 多录 0.3s 尾音再停。page.evaluate 没有超时: 录音器没停 / onstop 不来时 20s 后空手返回, 让下面报失败 (2026-11-29 漏了 window.__rec = rec, 这里挂了一小时)
  const webmB64 = await p6.evaluate(() => new Promise((resolve) => {
    window.__recDone.then(resolve);
    setTimeout(() => { try { window.__rec.stop(); } catch (e) { console.error("rec.stop", String(e)); } }, 300);
    setTimeout(() => resolve(""), 20000);
  }));
  if (!webmB64) throw new Error("录音没有拿到数据 (MediaRecorder 没停下来, 或 onstop 没来)");
  writeFileSync(`${outDir}/show_capture.webm`, Buffer.from(webmB64, "base64"));
  const an = await p6.evaluate(async ([b64, trigT, t0]) => {
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const buf = await window.__game.audio.ctx.decodeAudioData(u8.buffer);
    const L = buf.getChannelData(0), R = buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0);
    let peak = 0;
    for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    const win = Math.round(buf.sampleRate * 0.5), env = [];
    for (let s = 0; s + win <= L.length; s += win) {
      let e = 0;
      for (let i = s; i < s + win; i++) e += (L[i] * L[i] + R[i] * R[i]) / 2;
      env.push(Math.sqrt(e / win));
    }
    const s = window.__game.fwShowJp.state;
    return { dur: buf.length / buf.sampleRate, peak, env, firstS: (trigT - t0) / 1000, launched: s.launched, planned: s.plan.length, phase: s.phase };
  }, [webmB64, trigT, await p6.evaluate(() => window.__recT0)]);
  const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / Math.max(1, a.length));
  // 录音以 rec.start() 为 0 点: 点火前 = 首项出手之前的全部 0.5s 窗; 墙的时段 = 首项出手后 27–60 秒
  const b0 = Math.floor(an.firstS * 2);
  const pre = an.env.slice(0, Math.max(1, b0 - 1));
  const wallS = an.env.slice(b0 + 54, b0 + 120);
  check("F0 整场录音 (和风·菊, 密度 200%): 点火成功, 脚本表全部出手", fired && an.launched === an.planned && an.launched > 1300 && an.phase === "idle", `出膛 ${an.launched}/${an.planned}`);
  check("F1 整场录音峰值不削波 (≤ −0.9 dBFS), 且有声 (峰值 > −25 dBFS)", an.peak <= Math.pow(10, -0.9 / 20) && an.peak > Math.pow(10, -25 / 20),
    `峰值 ${db(an.peak).toFixed(2)} dBFS, 录音 ${an.dur.toFixed(1)}s (存为 show_capture.webm)`);
  check("F2 墙的时段 (点火后 27–60 秒) 比点火前响 ≥ 6dB", db(rms(wallS)) - db(rms(pre)) >= 6, `点火前 ${db(rms(pre)).toFixed(1)} dBFS → 墙 ${db(rms(wallS)).toFixed(1)} dBFS`);
  console.log(`      F 每 0.5s 的电平 (dBFS): ${an.env.map((v) => db(v).toFixed(0)).join(" ")}`);
  await p6.context().close();
}

check("全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} 通过${failed ? `, ${failed} 项失败` : ""}`);
process.exit(failed ? 1 : 0);
