// 塔顶烟花大秀验证 (2026-11-28 第 2 期; 2026-11-29 随「布局收进一个画面 + 三层叠放」更新 C 段): 触发 / 密度 / 清场与互斥 / 朝向与布局 / 池与帧率 / 截图 / 声音 / 与「普通烟花」开关的关系
//   A 触发与密度 塔底不出提示、按 F 无效; 环廊上出「点燃烟花大秀 · 密度 150%」+ F, 按下即点火 (默认 150% = 186 发);
//                放映中再按不重排; 呼梯点旁让位; 放映中把「大秀密度」拖到 50% 只影响下一场 (面板路径); 放完才能再放, 下一场 50% = 70 发
//   B 清场与互斥 点火时普通弹还在飞 → 等壳体 / 星体 / 余烬全烧完才出第一发大秀弹; 放映中 F 点射 / 到顶礼花 / 排秀全拒且零普通出膛;
//                结束后解锁, 普通烟花恢复、自动秀重新计时
//   C 朝向与布局 环廊四个朝向各放一场 (朝东那场抬头 12.6° 触发): 扇心 = 触发时的朝向; 扇面半角 = 横向半视场 − 8°, 园外的弹连伞的宽度都不出画面;
//                炸点按仰角分下 / 中 / 上三层 (随抬头角度整体上移), 中层 110–170m / 远层 230–366m; 齐放每一波上下叠着放、下层先炸;
//                脚本按炸点时刻排; 园内发射架只用扇面里的; 结构照视频; 实际炸点落在脚本位置和它那一层里
//   D 池与帧率   4K@150% 塔顶整场, 密度拉到最高 200% (232 发) 连放三场: 两池不溢出, 帧间隔 ≤ 空闲 + 8ms; 量 fireworks.update 自身的 CPU 耗时
//   E 截图       C 段的四场 × 6 个时刻 (3.9 / 6 / 9.5 / 14 / 20 / 27 秒, 4K@150%)
//   F 声音       整场录音: 峰值不削波, 齐放段比点火前响
//   G 开关关系   「普通烟花」关着也能放大秀; 放完之后普通烟花仍是关的
// 用法: GAME_URL=http://127.0.0.1:8767 node scripts/verify_fw_show.mjs [输出目录]   (需 dev 服务器在跑; 8765 常是正在玩的实例)
//       ONLY=A,B,C 单段重跑 (E 段依附于 C 段; F 与 G 同一场)
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const outDir = process.argv[2] ?? "shots/fw_show";
const BASE_URL = process.env.GAME_URL ?? "http://127.0.0.1:8767";
const ONLY = new Set((process.env.ONLY ?? "A,B,C,D,E,F,G").split(","));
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
const frames = (pg, ms) => pg.evaluate((ms) => new Promise((resolve) => {
  const dt = [];
  let maxAlive = 0, maxEmb = 0, last = performance.now();
  const t0 = last;
  const slow = [];   // 超过 9ms 的帧: 记下发生在脚本的什么时候、当时两池的状态 (偶发卡顿要能定位)
  const tick = (now) => {
    const d = now - last;
    dt.push(d);
    last = now;
    const s = window.__game.fireworks.stats();
    if (s.alive > maxAlive) maxAlive = s.alive;
    if (s.embers > maxEmb) maxEmb = s.embers;
    if (d > 9) slow.push({ at: +(now - t0).toFixed(0), ms: +d.toFixed(1), showT: +window.__game.fwShow.state.t.toFixed(2), phase: window.__game.fwShow.state.phase, embers: s.embers, alive: s.alive, shells: s.shells });
    if (now - t0 < ms) requestAnimationFrame(tick);
    else resolve({ dt, maxAlive, maxEmb, slow });
  };
  requestAnimationFrame(tick);
}), ms);

const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
async function openPage(ctxOpts, hideHud) {
  const ctx = await browser.newContext(ctxOpts);
  const pg = await ctx.newPage();
  pg.on("console", (m) => { if (m.type() === "error" && !m.text().includes("favicon")) errors.push(m.text()); });
  pg.on("pageerror", (e) => errors.push(String(e)));
  await pg.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => {
    const b = document.getElementById("enter-btn");
    return b && !b.disabled;
  }, { timeout: 120000 });
  await pg.click("#enter-btn");
  await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 }).catch(async () => {
    await pg.evaluate(() => document.getElementById("enter-btn").click());
    await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 });
  });
  await pg.waitForTimeout(1500);
  await pg.evaluate((hideHud) => {
    if (hideHud) {
      const st = document.createElement("style");
      st.textContent = "#hud, #hud *{visibility:hidden !important}";
      document.head.appendChild(st);
    }
    window.__settings.store.set("fireworkPeriod", 0); // 关自动秀, 逐项取证
    const fw = window.__game.fireworks;
    window.__ev = [];   // 爆裂事件
    window.__lv = [];   // 出膛事件
    fw.onBurst = (e) => window.__ev.push({ ...e, perf: performance.now() });
    fw.onLaunch = (e) => window.__lv.push({ ...e, perf: performance.now() });
  }, !!hideHud);
  return pg;
}

const TOWER = { x: 17.5, z: -30.5 };
const FLOOR = 40.0;                      // 环廊地面 (39.92 + 0.08)
const rad = (d) => (d * Math.PI) / 180;
const wrap180 = (deg) => ((deg % 360) + 540) % 360 - 180;
// 站到环廊上离塔轴 4.6m、方位 az (度) 处, 朝 (dx, dz) 看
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
const waitPhase = (pg, list, timeout = 70000) => pg.waitForFunction((list) => list.includes(window.__game.fwShow.state.phase), list, { timeout }).then(() => true).catch(() => false);
const fwState = (pg) => pg.evaluate(() => {
  const g = window.__game, s = g.fwShow.state;
  return { phase: s.phase, t: +s.t.toFixed(2), launched: s.launched, plan: s.plan.length, trig: s.run?.trig ?? 0, why: g.fireworks.blockReason() };
});
const dryStats = () => { const s = window.__game.fireworks.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers === 0; };

// ---------------------------------------------------------------------------------------------- A --
const page = await openPage({ viewport: { width: 1280, height: 720 } }, false);
await page.evaluate(() => window.__settings.store.set("fireworkSalute", false));
if (ONLY.has("A")) {
  // 塔底东草坪: 不出大秀提示, 按 F 无效
  await page.evaluate(() => { const p = window.__game.player; p.teleport(42, -30); p.setView(-Math.PI / 2, 0.3); });
  await page.waitForTimeout(700);
  const base = await promptOf(page);
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(300);
  const b1 = await fwState(page);
  check("A1 塔底不出「烟花大秀」提示, 按 F 无效 (仍 idle、未上锁)", !/烟花大秀/.test(base.text) && b1.phase === "idle" && b1.why === "",
    `提示「${base.text}」 ${JSON.stringify({ phase: b1.phase, why: b1.why })}`);
  // 环廊东侧, 朝塔里 (西) 看: 提示带 F 键帽
  await stand(page, 0, [-1, 0]);
  const pr = await promptOf(page);
  check("A2 环廊上出「点燃烟花大秀 · 密度 150%」+ F 键帽 (默认密度 150%, 提示里报出下一场会用的密度)",
    pr.shown && pr.text === "点燃烟花大秀 · 密度 150%" && pr.key === "F" && pr.keyShown, JSON.stringify(pr));
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(250);
  const s1 = await page.evaluate(() => {
    const g = window.__game, s = g.fwShow.state;
    const offs = s.plan.filter((c) => c.layer !== "near").map((c) => Math.abs(wrap(c.a - s.center)));
    return { phase: s.phase, why: g.fireworks.blockReason(), plan: s.plan.length, trig: s.run.trig, centerDeg: wrap((s.center * 180) / Math.PI), offs,
      half: s.layout.half, fanOff: s.plan.filter((c) => c.layer === "near").length };
    function wrap(d) { return (((d * 180) / Math.PI + 540) % 360) - 180; }
  });
  check("A2b 按 F 即点火: 进入清场、普通烟花上锁 (原因 \"show\"), 脚本已排好 (150% = 186 发; 100% 是 116 发)",
    (s1.phase === "clearing" || s1.phase === "running") && s1.why === "show" && s1.plan === 186, JSON.stringify({ phase: s1.phase, why: s1.why, plan: s1.plan }));
  check("A2c 朝着塔里看时: 扇心取所在位置的径向朝外方向 (东侧站 → 正东 0°), 园外的弹都在扇面里 (16:9 窗口 → ±37.7°)",
    Math.abs(s1.centerDeg) <= 1.5 && s1.offs.length > 40 && s1.offs.every((d) => d <= s1.half + 1.5) && Math.abs(s1.half - 37.7) < 0.3,
    `扇心 ${s1.centerDeg.toFixed(1)}°, 园外 ${s1.offs.length} 发, 离扇心最近 ${Math.min(...s1.offs).toFixed(1)}° / 最远 ${Math.max(...s1.offs).toFixed(1)}° (扇面 ±${s1.half.toFixed(1)}°)`);
  await page.keyboard.press("KeyF");   // 清场中再按: 不重排
  await page.waitForTimeout(200);
  const s2 = await fwState(page);
  check("A2d 清场中再按 F 不重排 (还是同一场)", s2.trig === s1.trig && s2.phase !== "idle", JSON.stringify({ trig: s2.trig === s1.trig, phase: s2.phase }));
  await waitPhase(page, ["running"], 40000);
  // 呼梯点旁: 升降梯的提示优先, F 不点火
  await page.evaluate(() => {
    const g = window.__game, s = g.tower.spotOf("T");
    g.player.teleport(s.x, s.z, 39.92 + 0.08);
  });
  await page.waitForTimeout(700);
  const lift = await promptOf(page);
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(250);
  const s3 = await fwState(page);
  check("A3 塔顶呼梯点旁让位给升降梯提示 (不出大秀提示), 按 F 不重排", /升降梯|轿厢/.test(lift.text) && !/烟花大秀/.test(lift.text) && s3.trig === s1.trig, `提示「${lift.text}」`);
  await stand(page, 0, [1, 0]);
  const during = await promptOf(page);
  check("A4 放映中站在环廊上不出大秀提示 (画面干净)", !during.shown || !/烟花大秀/.test(during.text), JSON.stringify(during));
  // 放映中把「大秀密度」拖到 50% (走面板路径): 只影响下一场, 正在放的这一场脚本不变
  await page.keyboard.press("KeyO");
  await page.waitForTimeout(700);
  await page.evaluate(() => [...document.querySelectorAll(".set-group h3")].find((n) => n.textContent === "烟花")?.scrollIntoView({ block: "start" }));
  await page.evaluate(() => {
    const input = [...document.querySelectorAll(".set-slider")].find((i) => i.getAttribute("aria-label") === "大秀密度");
    input.value = "50";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(300);
  const mid = await page.evaluate(() => ({
    val: window.__settings.store.get("fireworkShowDensity"), density: window.__game.fwShow.state.density, plan: window.__game.fwShow.state.plan.length,
    phase: window.__game.fwShow.state.phase,
    txt: [...document.querySelectorAll(".set-row")].find((r) => r.querySelector('[aria-label="大秀密度"]'))?.querySelector(".set-val")?.textContent,
  }));
  await page.keyboard.press("KeyO");
  await page.waitForTimeout(400);
  check("A4b 放映中把「大秀密度」拖到 50% (面板路径): 显示「50%», 下一场才用 —— 正在放的这一场脚本不变 (仍 186 发)",
    mid.val === 50 && mid.density === 0.5 && mid.plan === 186 && mid.phase === "running" && mid.txt === "50%", JSON.stringify(mid));
  await waitPhase(page, ["cooling"], 60000);
  // 阶段是在一帧的末尾切换的, 交互提示要到下一帧才刷新: 等提示出现再读
  await page.waitForFunction(() => /放映中/.test(document.querySelector(".spirit-prompt .prompt-text")?.textContent ?? ""), null, { timeout: 2000 }).catch(() => {});
  const cool = await promptOf(page);
  check("A5 收尾中 (最后一颗星体还没熄) 提示「烟花大秀 · 放映中」且没有键帽", /放映中/.test(cool.text) && !cool.keyShown, JSON.stringify(cool));
  await waitPhase(page, ["idle"]);
  const idle = await fwState(page);
  check("A6 放完解锁: 回到 idle, 普通烟花放行", idle.phase === "idle" && idle.why === "", JSON.stringify({ phase: idle.phase, why: idle.why }));
  await page.waitForTimeout(400);
  const pr2 = await promptOf(page);
  check("A7 放完后提示回到「点燃烟花大秀 · 密度 50%」(报出下一场的密度), 可以再放", pr2.shown && pr2.text === "点燃烟花大秀 · 密度 50%" && pr2.key === "F", JSON.stringify(pr2));
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(250);
  const s8 = await fwState(page);
  check("A8 密度 50% 时再放: 脚本 70 发 (开头的小波每种花型最少留 1 发, 所以不到 116 的一半)", (s8.phase === "clearing" || s8.phase === "running") && s8.plan === 70,
    JSON.stringify({ phase: s8.phase, plan: s8.plan }));
  await waitPhase(page, ["idle"]);
  // 这一场是在 50% 下放的: 出膛数要等于脚本发数
  const s8b = await page.evaluate(() => ({ launched: window.__game.fwShow.state.launched, planned: window.__game.fwShow.state.run.shells }));
  check("A8b 50% 那一场 70 发全部出膛", s8b.launched === 70 && s8b.planned === 70, JSON.stringify(s8b));
}

// ---------------------------------------------------------------------------------------------- B --
if (ONLY.has("B")) {
  if (!ONLY.has("A")) await page.waitForFunction(dryStats, null, { timeout: 60000 });
  await page.evaluate(() => window.__settings.store.set("fireworkShowDensity", 150));   // A 段留在了 50%, 这里回到默认密度
  await stand(page, 0, [1, 0]);
  // 点火时普通弹还在飞: 一发垂柳 (L4) + 一发塔顶礼花刚入列 (0.02s 后才出膛), 同一时刻点火。
  // 判定不靠抓拍「烧干净但还没出膛」的瞬间 (清场判定与首发出膛在同一帧里): 用时刻戳 ——
  // 垂柳星体炸开后最长活 4s, 所以首发出膛必然不早于「最后一发普通弹炸开 + 4s」; 清场若有漏洞, 首发会落在点火后一帧内。
  // 开礼花开关、放两发、点火放在同一次调用里: 人一直站在环廊上, 开关一开「到顶礼花」导演就会自己补一发, 这样它插不进来
  const tl = await page.evaluate(() => new Promise((resolve) => {
    window.__settings.store.set("fireworkSalute", true);
    window.__ev = []; window.__lv = [];
    const fw = window.__game.fireworks, sh = window.__game.fwShow;
    const out = [];
    const t0 = performance.now();
    const pre = { willow: fw.fire(3), salute: fw.salute("tower") };
    const ok = sh.trigger();
    const iv = setInterval(() => {
      const s = fw.stats();
      out.push({ t: +((performance.now() - t0) / 1000).toFixed(1), pending: s.pending, shells: s.shells, alive: s.alive, embers: s.embers, launched: sh.state.launched });
      if (sh.state.launched > 0 || performance.now() - t0 > 45000) { clearInterval(iv); resolve({ ok, pre, out, first: sh.state.run.first, trig: sh.state.run.trig, inFlight0: fw.stats().shells }); }
    }, 60);
  }));
  const lastPlain = await page.evaluate(() => Math.max(0, ...window.__ev.filter((e) => !e.show).map((e) => e.perf)));
  const plainN = await page.evaluate(() => window.__ev.filter((e) => !e.show).length);
  const waitS = tl.ok ? (tl.first - tl.trig) / 1000 : NaN;
  const burstAfter = (lastPlain - tl.trig) / 1000;
  // 垂柳星体寿命 3–4s 均匀分布, 一发 420 颗里最长的一颗 > 3.9s (全都更短的概率约 1e-20) —— 下界取 3.9s
  check("B1 点火时普通弹还在飞 (垂柳 + 塔顶礼花刚入列): 等它们烧完才出第一发大秀弹 (首发 ≥ 最后一发普通弹炸开 + 3.9s, 且在点火 6.5–14s 后)",
    tl.pre.willow && tl.pre.salute && tl.ok && plainN === 2 && waitS >= 6.5 && waitS <= 14 && tl.first >= lastPlain + 3900,
    `点火后 ${waitS.toFixed(2)}s 首发出膛; 两发普通弹在点火后 ${burstAfter.toFixed(1)}s 内都炸完, 垂柳星体最长再活约 4s (下界 ${(burstAfter + 3.9).toFixed(1)}s)`);
  console.log(`      B1 清场时间线 (秒: 待出膛/在飞/星体/余烬): ${tl.out.filter((_, i) => i % 15 === 0).map((r) => `${r.t}:${r.pending}/${r.shells}/${r.alive}/${r.embers}`).join("  ")}`);
  await page.waitForTimeout(4500);
  const mid = await page.evaluate(() => {
    const fw = window.__game.fireworks, g = window.__game;
    const p0 = fw.stats().pending;
    const fire = fw.fire(0), s1 = fw.salute("wheel"), s2 = fw.salute("coaster");
    fw.debugShow();
    return { phase: g.fwShow.state.phase, fire, s1, s2, pending: fw.stats().pending - p0, why: fw.blockReason(), launched: g.fwShow.state.launched };
  });
  check("B2 放映中普通烟花全拒: F 点射 / 两处到顶礼花 / 排秀都不入列, 原因 \"show\"", mid.phase === "running" && mid.fire === false && mid.s1 === false && mid.s2 === false && mid.pending === 0 && mid.why === "show" && mid.launched > 5,
    JSON.stringify(mid));
  // 自动秀间隔 10s: 放映中不该有普通烟花出膛; 解锁后应在 14s 内恢复
  await page.evaluate(() => window.__settings.store.set("fireworkPeriod", 10));
  const endP = page.waitForFunction(() => window.__game.fwShow.state.phase === "idle", null, { timeout: 70000 }).then(() => performance.now());
  await waitPhase(page, ["idle"]);
  const res = await page.evaluate(() => {
    const g = window.__game;
    const showLv = window.__lv.filter((e) => e.show);
    const first = showLv.length ? showLv[0].perf : Infinity;
    return {
      phase: g.fwShow.state.phase, why: g.fireworks.blockReason(), showLaunches: showLv.length, planned: g.fwShow.state.run.shells,
      plainLaunches: window.__lv.filter((e) => !e.show && e.perf >= first).length,
      plainBursts: window.__ev.filter((e) => !e.show && e.perf >= first).length,
      showBursts: window.__ev.filter((e) => e.show).length,
    };
  });
  const after = await page.evaluate(() => {
    const fw = window.__game.fireworks;
    return { fire: fw.fire(1), salute: fw.salute("tower"), why: fw.blockReason() };
  });
  check("B3 整场: 大秀弹全部出膛 (默认密度 186 发), 期间普通烟花零出膛零爆裂", res.phase === "idle" && res.showLaunches === 186 && res.planned === 186 && res.plainLaunches === 0 && res.plainBursts === 0 && res.showBursts === 186,
    JSON.stringify(res));
  check("B4 放完解锁: F 点射 / 到顶礼花恢复放行", res.why === "" && after.fire === true && after.salute === true, JSON.stringify(after));
  const n0 = await page.evaluate(() => window.__ev.length);
  const resumed = await page.waitForFunction((n0) => window.__ev.slice(n0).some((e) => !e.show), n0, { timeout: 16000 }).then(() => true).catch(() => false);
  check("B5 解锁后自动秀恢复: 间隔 10s 时 16s 内有新一轮普通秀", resumed);
  await page.evaluate(() => window.__settings.store.set("fireworkPeriod", 0));
  await page.waitForFunction(dryStats, null, { timeout: 60000 });
}

// ---------------------------------------------------------------------------------------------- C -- (E 截图依附于此)
if (ONLY.has("C") || ONLY.has("E")) {
  await page.context().close();
  const p4 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await p4.evaluate(() => window.__settings.store.set("fireworkSalute", false));
  // 站位与朝向可以不同: 环廊正西 (135°–165°) 在塔顶南瓜灯打卡点旁、正北 (250°–290°) 在升降梯顶站的呼梯范围里,
  // 那两处按约定让位给 E 提示 (见 A3), 所以测「朝西 / 朝北」时站在同侧的空闲位置上。
  // 朝东那一场抬头 12.6° 触发 (用户惯用的看烟花的视角): 顺带验「三层随抬头角度上移」; 其余三场平视
  const AZS = [[0, 0, "东", 0.22], [90, 90, "南", 0.06], [180, 212, "西", 0.06], [270, 300, "北", 0.06]];
  for (const [az, standAz, name, pitch] of AZS) {
    await stand(p4, standAz, [Math.cos(rad(az)), Math.sin(rad(az))], pitch);
    await p4.evaluate(() => { window.__ev = []; window.__lv = []; });
    await p4.keyboard.press("KeyF");
    await waitPhase(p4, ["running"], 40000);
    const info = await p4.evaluate(() => {
      const s = window.__game.fwShow.state, T = s.tower, L = s.layout, cues = s.plan;
      const near = cues.filter((c) => c.layer === "near"), off = cues.filter((c) => c.layer !== "near");
      const dist = (c) => Math.hypot(c.aim.x - T.x, c.aim.z - T.z);
      const rng = (a, f) => [Math.min(...a.map(f)), Math.max(...a.map(f))];
      const launchers = window.__game.fireworks.getLaunchers();
      // 每一发的方位偏角 / 仰角偏差 (相对它那一层的仰角)
      const absAz = off.map((c) => Math.abs(c.az)), dEl = off.map((c) => Math.abs(c.el - L.tiers[c.tier]));
      // 齐放波里的叠放: 每一波 9 个方位格里, 中层铺满了几格、有几格里叠着 ≥ 2 层
      const stack = cues.filter((c) => c.wave >= 5).reduce((m, c) => ((m[c.wave] ??= []).push(c), m), {});
      const waves = Object.values(stack).map((ws) => {
        const bySlot = {};
        for (const c of ws) if (c.layer !== "near") (bySlot[c.slot] ??= new Set()).add(c.tier);   // 格子号是编排自己记的
        const tiers = [...new Set(ws.filter((c) => c.layer !== "near").map((c) => c.tier))].sort();
        const mean = (t) => { const a = ws.filter((c) => c.layer !== "near" && c.tier === t).map((c) => c.tb); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN; };
        return { n: ws.length, midSlots: Object.values(bySlot).filter((q) => q.has(1)).length, stacked: Object.values(bySlot).filter((q) => q.size >= 2).length, tiers: tiers.join(""),
          dt: +(mean(2) - mean(0)).toFixed(2), dm: +(mean(1) - mean(0)).toFixed(2), near: ws.filter((c) => c.layer === "near").length };
      });
      const tb = off.map((c) => c.tb);
      return {
        centerDeg: wrap(((s.center * 180) / Math.PI)), n: cues.length, pitch: +L.pitch.toFixed(2), half: +L.half.toFixed(2), hfovHalf: +L.hfovHalf.toFixed(2), shift: +L.shift.toFixed(3), tiers: L.tiers.map((v) => +v.toFixed(2)),
        near: near.length, mid: off.filter((c) => c.layer === "mid").length, far: off.filter((c) => c.layer === "far").length, byTier: [0, 1, 2].map((t) => off.filter((c) => c.tier === t).length),
        azMax: Math.max(...absAz), dElMax: Math.max(...dEl),
        midD: rng(off.filter((c) => c.layer === "mid"), dist), farD: rng(off.filter((c) => c.layer === "far"), dist),
        outside: off.every((c) => Math.hypot(c.site.x, c.site.z) >= 164),
        earlyAllPalm: off.filter((c) => c.tb < 7.5).every((c) => c.recipe === "palm") && near.filter((c) => c.tb < 7.5).every((c) => c.recipe === "palm" || c.recipe === null) && off.some((c) => c.tb < 7.5),
        barrageN: cues.filter((c) => c.wave >= 5).length, lastBurst: Math.max(...cues.map((c) => c.tb)), firstBurst: Math.min(...cues.map((c) => c.tb)), firstLaunch: Math.min(...cues.map((c) => c.t)),
        schedOk: off.every((c) => Math.abs(c.t + c.aim.T - c.tb) < 0.02),
        nearInFan: near.every((c) => Math.abs(c.az) <= L.half + 3.01), nearPerWave: Math.max(...Object.values(cues.filter((c) => c.layer === "near").reduce((m, c) => ((m[c.wave] = (m[c.wave] ?? 0) + 1), m), {})).concat([0])),
        nearLids: near.every((c) => c.lid >= 0 && c.lid < launchers.length), waves,
      };
      function wrap(d) { return ((d % 360) + 540) % 360 - 180; }
    });
    let d = Math.abs(wrap180(info.centerDeg - az));
    d = Math.min(d, 360 - d);
    check(`C1 朝${name}看 (站位 ${standAz}°): 扇心 = 触发时的朝向 (${az}°, 偏差 ≤ 6°); 扇面半角 = 横向半视场 − 8° (这个窗口 ${info.hfovHalf.toFixed(1)}° → ±${info.half.toFixed(1)}°); 园外的弹全在扇面里, 连伞的宽度 (±11°) 一起算也不出画面`,
      d <= 6 && Math.abs(info.half - (info.hfovHalf - 8)) < 0.2 && info.azMax <= info.half + 1.5 && info.azMax + 11 <= info.hfovHalf + 0.5 && info.mid + info.far > 100,
      `扇心 ${info.centerDeg.toFixed(1)}°, 园外 ${info.mid + info.far} 发, 最偏 ${info.azMax.toFixed(1)}° (画面边缘在 ${info.hfovHalf.toFixed(1)}°)`);
    const expShift = Math.max(0, Math.min(8, info.pitch - 6));
    const layerOk = info.near >= 0 && info.mid > 0 && info.far > 0 && info.outside && info.earlyAllPalm && info.barrageN >= 80 && info.nearLids && info.schedOk &&
      info.midD[0] >= 110 && info.midD[1] <= 170 && info.farD[0] >= 230 && info.farD[1] <= 366 && info.lastBurst >= 28.5 && info.lastBurst <= 30.6 && info.firstBurst >= 3 && info.firstBurst <= 3.6 && info.firstLaunch >= 0;
    check(`C2 朝${name}: 炸点按仰角分三层 (下 / 中 / 上 = ${info.tiers.map((v) => v.toFixed(1)).join("° / ")}°${info.shift > 0 ? `, 抬头 ${info.pitch}° 触发 → 整体上移 ${info.shift.toFixed(1)}°` : ", 平视不上移"}; 这一场 上 / 中 / 下 = ${info.byTier[2]} / ${info.byTier[1]} / ${info.byTier[0]} 发, 每发离它那一层 ≤ 1.4°); 中层离塔 110–170m / 远层 230–366m; 发射点都在园外; 结构照视频 (开头只有金椰, 齐放段 ≥ 80 发); 脚本按炸点时刻排 (开火 = 炸点 − 飞行时长), 第一发 3.0–3.6 秒炸、末发 28.5–30.6 秒`,
      layerOk && Math.abs(info.shift - expShift) < 0.05 && info.tiers.every((v, i) => Math.abs(v - [4, 15, 26][i] - expShift) < 0.05) && info.byTier.every((v) => v > 0) && info.dElMax <= 1.4,
      `园内 ${info.near} / 中 ${info.mid} / 远 ${info.far}; 中层离塔 ${info.midD.map((v) => v.toFixed(0)).join("–")}m, 远层 ${info.farD.map((v) => v.toFixed(0)).join("–")}m; 炸点仰角最大偏差 ${info.dElMax.toFixed(2)}°; 共 ${info.n} 发, ${info.firstLaunch.toFixed(2)} 秒起出膛, 炸点 ${info.firstBurst.toFixed(2)}–${info.lastBurst.toFixed(2)}s` +
      (layerOk && Math.abs(info.shift - expShift) < 0.05 && info.tiers.every((v, i) => Math.abs(v - [4, 15, 26][i] - expShift) < 0.05) && info.byTier.every((v) => v > 0) && info.dElMax <= 1.4 ? "" :
        ` | 子条件: ${JSON.stringify({ outside: info.outside, earlyAllPalm: info.earlyAllPalm, barrageN: info.barrageN, nearLids: info.nearLids, schedOk: info.schedOk, midD: info.midD, farD: info.farD, firstBurst: info.firstBurst, lastBurst: info.lastBurst, firstLaunch: info.firstLaunch, shift: info.shift, expShift, tiers: info.tiers, byTier: info.byTier, dElMax: info.dElMax })}`));
    const wv = info.waves;
    check(`C2b 朝${name}: 齐放每一波都上下叠着放 (共 ${wv.length} 波, 每波 ${wv.map((q) => q.n).join("/")} 发): 中层铺满 9 个方位格里 ≥ 8 格, 三层都有, ≥ 6 个格子里叠着两层以上; 下层先炸、中层晚约 0.3 秒、上层晚约 0.6 秒`,
      wv.length === 5 && wv.every((q) => q.midSlots >= 8 && q.tiers === "012" && q.stacked >= 6 && q.dt >= 0.4 && q.dt <= 0.8 && q.dm >= 0.15 && q.dm <= 0.45),
      `各波 中层格数 ${wv.map((q) => q.midSlots).join("/")}, 叠放格数 ${wv.map((q) => q.stacked).join("/")}, 上层−下层 ${wv.map((q) => q.dt.toFixed(2)).join("/")} 秒, 中层−下层 ${wv.map((q) => q.dm.toFixed(2)).join("/")} 秒`);
    check(`C2c 朝${name}: 园内发射架只用扇面里的 (离扇心 ≤ 扇面半角 + 3°), 每波最多 2 发 —— 这一场近层 ${info.near} 发`,
      info.nearInFan && info.nearPerWave <= 2, `近层 ${info.near} 发, 每波最多 ${info.nearPerWave} 发`);
    if (ONLY.has("E")) {
      // 脚本时钟比第一个炸点早 2.6 秒起步: 3.9 秒 = 金椰独奏刚全部炸开, 6 秒 = 金椰铺开, 9.5 秒 = 加色那波三层都有 (近层七彩雨帘 / 中层 / 上层)
      for (const t of [3.9, 6, 9.5, 14, 20, 27]) {
        await p4.waitForFunction((t) => window.__game.fwShow.state.t >= t || window.__game.fwShow.state.phase === "cooling", t, { timeout: 60000 }).catch(() => {});
        await p4.screenshot({ path: `${outDir}/E_${name}_t${t}.png` });
      }
    }
    await waitPhase(p4, ["idle"]);
    const real = await p4.evaluate(() => {
      const s = window.__game.fwShow.state, T = s.tower, L = s.layout, cues = s.plan.filter((c) => c.layer !== "near");
      const ev = window.__ev.filter((e) => e.show && e.aimed);
      // 配对: 水平和高程一起看。同一波里上下叠着的两发水平位置几乎重合、只是高度不同 ——
      // 只按「水平最近」配对会认错对象, 把准的落点判成高度偏差
      let worst = 0, worstH = 0, bad = 0, worstEl = 0;
      for (const e of ev) {
        let score = Infinity, best = null, bh = 0, bdh = 0;
        for (const c of cues) {
          const h = Math.hypot(c.aim.x - e.x, c.aim.z - e.z);
          const dh = Math.abs(e.y - c.aim.y) / c.aim.y, tol = Math.max(0.03, 4 / c.aim.y);   // 3%, 近处至少 4m
          const sc = Math.max(h / 1.6, dh / tol);
          if (sc < score) { score = sc; best = c; bh = h; bdh = dh; }
        }
        if (!best) continue;
        worst = Math.max(worst, bh); worstH = Math.max(worstH, bdh);
        // 实际炸点的仰角 (相对环廊眼位) 落在脚本那一发所在的层里
        const el = (Math.atan2(e.y - L.eye, Math.hypot(e.x - T.x, e.z - T.z)) * 180) / Math.PI;
        worstEl = Math.max(worstEl, Math.abs(el - L.tiers[best.tier]));
        if (score > 1) bad++;
      }
      const nearEv = window.__ev.filter((e) => e.show && !e.aimed);
      const La = window.__game.fireworks.getLaunchers();
      return { n: ev.length, worst, worstH, bad, worstEl, nearN: nearEv.length, nearKindOk: nearEv.every((e) => La.some((l) => l.kind === e.kind)), launched: s.launched, planned: s.plan.length };
    });
    check(`C3 朝${name}: 实际炸点落在脚本位置 (定向弹水平 ≤ 1.6m / 高度 ≤ 3%, 配对时水平和高程一起看), 仰角落在它那一层里 (≤ 2.5°), 出膛数 = 脚本发数`,
      real.n >= 100 && real.bad === 0 && real.launched === real.planned && real.worstEl <= 2.5 && (real.nearN > 0 || info.near === 0) && real.nearKindOk,
      `定向弹 ${real.n} 发, 最大水平偏差 ${real.worst.toFixed(2)}m / 高度偏差 ${(real.worstH * 100).toFixed(2)}% / 仰角偏差 ${real.worstEl.toFixed(2)}°, 越界 ${real.bad}; 近层 ${real.nearN} 发; 出膛 ${real.launched}/${real.planned}`);
  }
  await p4.context().close();
}

// ---------------------------------------------------------------------------------------------- D --
if (ONLY.has("D")) {
  if (!page.isClosed()) await page.context().close();
  const p2 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await p2.evaluate(() => { const s = window.__settings.store; s.set("fireworkSalute", false); s.set("fireworkShowDensity", 200); });   // 最高密度 = 最坏情况
  await stand(p2, 0, [1, 0]);
  // 环境健康检查: 空场时帧间隔本该钉在刷新周期上 (144Hz → 6.94ms, p95 7.00)。空场自己在抖说明此刻机器上有别的负载,
  // 接下来的帧率 / CPU 耗时读数不可信 —— 实测过一次空场 p95 7.50 的遍, 长帧 406 帧、update 平均耗时翻倍, 全是干扰
  let idle = fstat((await frames(p2, 3000)).dt);
  for (let k = 0; k < 2 && idle.p95 > 7.35; k++) { await p2.waitForTimeout(5000); idle = fstat((await frames(p2, 3000)).dt); }
  const noisy = idle.p95 > 7.35;
  const before = await p2.evaluate(() => window.__game.fireworks.stats());
  // 帧间隔被屏幕刷新率封顶 (144Hz → 6.94ms), 真实开销看不到: 另外给 fireworks.update 计时, 量它自己每帧花多少 CPU
  await p2.evaluate(() => {
    const fw = window.__game.fireworks, orig = fw.update;
    // 逐帧耗时分布: 偶发的停顿 (几毫秒) 落在哪一帧是随机的, 只拿「最慢一帧」做判据会随机失败;
    // 真正要防的是整体的慢 —— 看平均值, 外加「明显偏慢的帧 (> 4.5ms)」的个数
    window.__cpu = { acc: 0, n: 0, max: 0, maxEmb: 0, over: [] };
    fw.update = (dt, elapsed) => {
      const t0 = performance.now();
      orig(dt, elapsed);
      const d = performance.now() - t0, c = window.__cpu;
      c.acc += d; c.n++;
      if (d > c.max) { c.max = d; c.maxEmb = fw.stats().embers; }
      if (d > 4.5) c.over.push({ ms: +d.toFixed(2), showT: +window.__game.fwShow.state.t.toFixed(1), emb: fw.stats().embers });
    };
  });
  // 连放三场: 每波抽到哪些花型是随机的 (雨帘 / 银冠最吃余烬), 一场不溢出说明不了问题
  const SHOWS = Number(process.env.SHOWS ?? 3);
  const runs = [];
  for (let n = 0; n < SHOWS; n++) {
    const runP = frames(p2, 46000);
    const trig = await p2.evaluate(() => window.__game.fwShow.trigger());
    const run = await runP;
    const st = await p2.evaluate(() => ({ s: window.__game.fireworks.stats(), launched: window.__game.fwShow.state.launched, planned: window.__game.fwShow.state.plan.length, phase: window.__game.fwShow.state.phase }));
    runs.push({ trig, run, st });
    await waitPhase(p2, ["idle"], 30000);
  }
  const cpu = await p2.evaluate(() => window.__cpu);
  const sCap = runs[0].st.s.poolMax, eCap = runs[0].st.s.emberMax;
  const worst = runs.reduce((a, r) => (r.run.maxEmb > a.run.maxEmb ? r : a));
  const allOk = runs.every((r) => r.trig && r.st.s.overflow === before.overflow && r.st.launched === r.st.planned && r.st.planned === 232 && r.st.phase === "idle");
  check(`D1 4K@150% 塔顶整场 × ${SHOWS}, 密度 200% (每场 232 发): 两池都不溢出 (星体池 overflow 不变, 余烬池 emberOverflow = 0), 脚本全部出膛`,
    allOk && worst.st.s.emberOverflow === 0,
    `各场峰值 星体 ${runs.map((r) => r.run.maxAlive).join("/")} / ${sCap}, 余烬 ${runs.map((r) => r.run.maxEmb).join("/")} / ${eCap}; 出膛 ${runs.map((r) => `${r.st.launched}/${r.st.planned}`).join(" ")}; emberOverflow ${worst.st.s.emberOverflow}`);
  const f = fstat(worst.run.dt);
  check("D0 测量环境: 空场帧间隔 p95 ≤ 7.35ms (空场自己在抖 = 机器上有别的负载, 下面的性能读数不可信)", !noisy,
    `空场 avg ${idle.avg.toFixed(2)}ms (p95 ${idle.p95.toFixed(2)}, max ${idle.max.toFixed(1)})${noisy ? " —— 重测 3 次仍在抖, 本段结果不可信, 请稍后重跑" : ""}`);
  check("D2 4K@150% 塔顶整场帧率 (余烬峰值最高的那一场): 平均帧间隔 ≤ 空闲 + 8ms, p95 ≤ 空闲 p95 + 2ms", f.avg <= idle.avg + 8 && f.p95 <= idle.p95 + 2,
    `空闲 avg ${idle.avg.toFixed(2)} (p95 ${idle.p95.toFixed(2)}) → 整场 avg ${f.avg.toFixed(2)}ms ≈ ${(1000 / f.avg).toFixed(0)} fps (p95 ${f.p95.toFixed(2)}, max ${f.max.toFixed(1)}; 共 ${f.n} 帧); 各场 avg ${runs.map((r) => fstat(r.run.dt).avg.toFixed(2)).join("/")}`);
  check(`D3 fireworks.update 自身的 CPU 耗时 (三场共 ${cpu.n} 帧): 平均 ≤ 1.5ms, 且明显偏慢的帧 (> 4.5ms) 不超过 ${SHOWS * 2} 帧`,
    cpu.n > 1000 && cpu.acc / cpu.n <= 1.5 && cpu.over.length <= SHOWS * 2,
    `平均 ${(cpu.acc / cpu.n).toFixed(3)}ms/帧, 最慢一帧 ${cpu.max.toFixed(2)}ms (当时余烬 ${cpu.maxEmb} 颗); > 4.5ms 的帧 ${cpu.over.length} 个${cpu.over.length ? ": " + cpu.over.map((q) => `${q.ms}ms@大秀${q.showT}s(余烬${q.emb})`).join(", ") : ""}; 一帧的预算是 6.94ms`);
  console.log(`      D 超过 9ms 的帧 (三场共 ${runs.reduce((a, r) => a + r.run.slow.length, 0)} 帧 / ${cpu.n} 帧): ${runs.flatMap((r, i) => r.run.slow.map((q) => `第${i + 1}场${q.at}ms处 ${q.ms}ms (大秀 ${q.showT}s ${q.phase}, 余烬 ${q.embers}, 星体 ${q.alive}, 在飞 ${q.shells})`)).join(" | ") || "无"}`);
  await p2.context().close();
}
if (ONLY.has("F") || ONLY.has("G")) {
  if (!page.isClosed()) await page.context().close();
  const p3 = await openPage({ viewport: { width: 1280, height: 720 } }, false);
  await p3.evaluate(() => { const s = window.__settings.store; s.set("fireworkSalute", false); s.set("bgmOn", false); s.set("fireworkRegular", false); s.set("fireworkShowDensity", 200); });   // 最高密度 = 声音最密
  await stand(p3, 90, [0, 1]);
  const pr = await promptOf(p3);
  check("G1 「普通烟花」关着: 环廊上仍出「点燃烟花大秀」+ F", /点燃烟花大秀/.test(pr.text) && pr.key === "F" && pr.keyShown, JSON.stringify(pr));
  // 开录 1.5s 底噪后点火, 录到整场结束
  await p3.evaluate(() => {
    const a = window.__game.audio;
    const dest = a.ctx.createMediaStreamDestination();
    a.master.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 128000 });
    const chunks = [];
    window.__recDone = new Promise((resolve) => {
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        new Blob(chunks, { type: "audio/webm" }).arrayBuffer().then((buf) => {
          const u8 = new Uint8Array(buf);
          let bin = "";
          for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
          resolve(btoa(bin));
        });
      };
    });
    rec.start();
    window.__rec = rec;
    window.__recT0 = performance.now();
    setTimeout(() => window.__game.fwShow.trigger(), 1500);
  });
  // 点火是 1.5s 后才触发的: 先等它离开 idle、出第一发弹, 再等整场放完
  const armed = await p3.waitForFunction(() => window.__game.fwShow.state.phase !== "idle", null, { timeout: 10000 }).then(() => true).catch(() => false);
  const fired = armed && await p3.waitForFunction(() => window.__game.fwShow.state.launched > 0, null, { timeout: 40000 }).then(() => true).catch(() => false);
  const trigT = await p3.evaluate(() => window.__game.fwShow.state.run?.first ?? 0);
  await waitPhase(p3, ["idle"], 90000);
  const webmB64 = await p3.evaluate(() => new Promise((resolve) => { window.__rec.stop(); window.__recDone.then(resolve); }));
  writeFileSync(`${outDir}/show_capture.webm`, Buffer.from(webmB64, "base64"));
  const an = await p3.evaluate(async ([b64, trigT, t0]) => {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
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
    return { dur: buf.length / buf.sampleRate, peak, env, firstS: (trigT - t0) / 1000, launched: window.__game.fwShow.state.launched };
  }, [webmB64, trigT, await p3.evaluate(() => window.__recT0)]);
  const db = (v) => 20 * Math.log10(Math.max(v, 1e-9));
  const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / Math.max(1, a.length));
  // 录音以 rec.start() 为 0 点: 点火前 = 首发出膛之前的全部 0.5s 窗; 齐放段 = 首发出膛后 2–20s
  const b0 = Math.floor(an.firstS * 2);
  const pre = an.env.slice(0, Math.max(1, b0 - 1));
  const barrage = fired && an.firstS > 0.5 ? an.env.slice(b0 + 4, b0 + 40) : [];
  check("F0 「普通烟花」关着也能放大秀 (密度 200%): 点火成功, 232 发全部出膛", fired && an.launched === 232, `出膛 ${an.launched} 发`);
  check("F1 整场录音峰值不削波 (≤ −0.9 dBFS), 且有声 (峰值 > −25 dBFS)", an.peak <= Math.pow(10, -0.9 / 20) && an.peak > Math.pow(10, -25 / 20),
    `峰值 ${db(an.peak).toFixed(2)} dBFS, 录音 ${an.dur.toFixed(1)}s, 出膛 ${an.launched} 发 (录音存为 show_capture.webm)`);
  check("F2 齐放段比点火前响 ≥ 6dB (远处的弹经距离衰减与空气吸声仍听得见)", db(rms(barrage)) - db(rms(pre)) >= 6,
    `点火前 ${db(rms(pre)).toFixed(1)} dBFS → 点火后 2–20s ${db(rms(barrage)).toFixed(1)} dBFS`);
  console.log(`      F 每 0.5s 的电平 (dBFS): ${an.env.map((v) => db(v).toFixed(0)).join(" ")}`);
  const g = await p3.evaluate(() => { const fw = window.__game.fireworks; return { why: fw.blockReason(), fire: fw.fire(0), phase: window.__game.fwShow.state.phase }; });
  check("G2 大秀放完: 「普通烟花」仍是关的 (F 点射被拒), 大秀回到 idle", g.phase === "idle" && g.why === "off" && g.fire === false, JSON.stringify(g));
  await p3.context().close();
}

check("全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} 通过${failed ? `, ${failed} 项失败` : ""}`);
process.exit(failed ? 1 : 0);
