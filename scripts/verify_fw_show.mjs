// 塔顶烟花大秀验证 (2026-11-28 第 2 期): 触发 / 密度 / 清场与互斥 / 朝向与纵深 / 池与帧率 / 截图 / 声音 / 与「普通烟花」开关的关系
//   A 触发与密度 塔底不出提示、按 F 无效; 环廊上出「点燃烟花大秀 · 密度 150%」+ F, 按下即点火 (默认 150% = 187 发);
//                放映中再按不重排; 呼梯点旁让位; 放映中把「大秀密度」拖到 50% 只影响下一场 (面板路径); 放完才能再放, 下一场 50% = 71 发
//   B 清场与互斥 点火时普通弹还在飞 → 等壳体 / 星体 / 余烬全烧完才出第一发大秀弹; 放映中 F 点射 / 到顶礼花 / 排秀全拒且零普通出膛;
//                结束后解锁, 普通烟花恢复、自动秀重新计时
//   C 朝向与纵深 环廊四个朝向各放一场: 扇心 = 触发时朝外看的方向; 园外的弹都落在扇面里; 近 / 中 / 远三层齐全且距离炸高在范围内,
//                发射点都在园外; 结构照视频; 实际炸点落在脚本位置
//   D 池与帧率   4K@150% 塔顶整场, 密度拉到最高 200% (232 发) 连放三场: 两池不溢出, 帧间隔 ≤ 空闲 + 8ms; 量 fireworks.update 自身的 CPU 耗时
//   E 截图       C 段的四场 × 6 个时刻 (4K@150%)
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
      fanOff: s.plan.filter((c) => c.layer === "near").length };
    function wrap(d) { return (((d * 180) / Math.PI + 540) % 360) - 180; }
  });
  check("A2b 按 F 即点火: 进入清场、普通烟花上锁 (原因 \"show\"), 脚本已排好 (150% = 187 发; 100% 是 116 发)",
    (s1.phase === "clearing" || s1.phase === "running") && s1.why === "show" && s1.plan === 187, JSON.stringify({ phase: s1.phase, why: s1.why, plan: s1.plan }));
  check("A2c 朝着塔里看时: 扇心取所在位置的径向朝外方向 (东侧站 → 正东 0°), 园外的弹都在 ±86° 内",
    Math.abs(s1.centerDeg) <= 1.5 && s1.offs.length > 40 && s1.offs.every((d) => d <= 86),
    `扇心 ${s1.centerDeg.toFixed(1)}°, 园外 ${s1.offs.length} 发, 离扇心最近 ${Math.min(...s1.offs).toFixed(1)}° / 最远 ${Math.max(...s1.offs).toFixed(1)}°`);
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
  check("A4b 放映中把「大秀密度」拖到 50% (面板路径): 显示「50%», 下一场才用 —— 正在放的这一场脚本不变 (仍 187 发)",
    mid.val === 50 && mid.density === 0.5 && mid.plan === 187 && mid.phase === "running" && mid.txt === "50%", JSON.stringify(mid));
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
  check("A8 密度 50% 时再放: 脚本 71 发 (开头的小波每种花型最少留 1 发, 所以不到 116 的一半)", (s8.phase === "clearing" || s8.phase === "running") && s8.plan === 71,
    JSON.stringify({ phase: s8.phase, plan: s8.plan }));
  await waitPhase(page, ["idle"]);
  // 这一场是在 50% 下放的: 出膛数要等于脚本发数
  const s8b = await page.evaluate(() => ({ launched: window.__game.fwShow.state.launched, planned: window.__game.fwShow.state.run.shells }));
  check("A8b 50% 那一场 71 发全部出膛", s8b.launched === 71 && s8b.planned === 71, JSON.stringify(s8b));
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
  check("B3 整场: 大秀弹全部出膛 (默认密度 187 发), 期间普通烟花零出膛零爆裂", res.phase === "idle" && res.showLaunches === 187 && res.planned === 187 && res.plainLaunches === 0 && res.plainBursts === 0 && res.showBursts === 187,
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
  // 那两处按约定让位给 E 提示 (见 A3), 所以测「朝西 / 朝北」时站在同侧的空闲位置上
  const AZS = [[0, 0, "东"], [90, 90, "南"], [180, 212, "西"], [270, 300, "北"]];
  for (const [az, standAz, name] of AZS) {
    await stand(p4, standAz, [Math.cos(rad(az)), Math.sin(rad(az))]);
    await p4.evaluate(() => { window.__ev = []; window.__lv = []; });
    await p4.keyboard.press("KeyF");
    await waitPhase(p4, ["running"], 40000);
    const info = await p4.evaluate(() => {
      const s = window.__game.fwShow.state, T = s.tower;
      const cues = s.plan;
      const near = cues.filter((c) => c.layer === "near"), mid = cues.filter((c) => c.layer === "mid"), far = cues.filter((c) => c.layer === "far");
      const dist = (c) => Math.hypot(c.aim.x - T.x, c.aim.z - T.z);
      const offs = [...mid, ...far].map((c) => Math.abs((((c.a - s.center) * 180) / Math.PI + 540) % 360 - 180));
      const rng = (a, f) => [Math.min(...a.map(f)), Math.max(...a.map(f))];
      return {
        centerDeg: (((s.center * 180) / Math.PI) % 360 + 540) % 360 - 180, n: cues.length, last: cues[cues.length - 1].t,
        near: near.length, mid: mid.length, far: far.length, fanMax: Math.max(...offs),
        midD: rng(mid, dist), midH: rng(mid, (c) => c.aim.y), farD: rng(far, dist), farH: rng(far, (c) => c.aim.y),
        outside: [...mid, ...far].every((c) => Math.hypot(c.site.x, c.site.z) >= 164),
        // 近层的弹有一半用发射架自己的型号 (recipe = null), 只要求园外的弹是金椰
        earlyAllPalm: cues.filter((c) => c.t < 5 && c.layer !== "near").every((c) => c.recipe === "palm") &&
          cues.filter((c) => c.t < 5 && c.layer === "near").every((c) => c.recipe === "palm" || c.recipe === null),
        lateN: cues.filter((c) => c.t >= 10.8).length,
        nearLids: near.every((c) => c.lid >= 0 && c.lid < 7),
      };
    });
    let d = Math.abs(wrap180(info.centerDeg - az));
    d = Math.min(d, 360 - d);
    check(`C1 朝${name}看 (站位 ${standAz}°): 扇心 = 触发时的朝向 (${az}°, 偏差 ≤ 6°), 园外的弹都在扇心 ±86° 内`,
      d <= 6 && info.fanMax <= 86 && info.mid + info.far > 40, `扇心 ${info.centerDeg.toFixed(1)}°, 园外 ${info.mid + info.far} 发, 最偏 ${info.fanMax.toFixed(1)}°`);
    const layerOk = info.near > 0 && info.mid > 0 && info.far > 0 && info.outside && info.earlyAllPalm && info.lateN >= 80 && info.nearLids &&
      info.midD[0] >= 110 && info.midD[1] <= 170 && info.farD[0] >= 230 && info.farD[1] <= 366 &&
      info.midH[0] >= 58 && info.midH[1] <= 97 && info.farH[0] >= 88 && info.farH[1] <= 162 && info.last >= 25 && info.last <= 27.5;
    check(`C2 朝${name}: 三层齐全, 中层离塔 110–170m 高 58–97m / 远层 230–366m 高 88–162m, 园外的发射点都在园外, 结构照视频 (前 5 秒只有金椰, 齐放段 ≥ 80 发), 末发 25–27.5s`,
      layerOk, `近 ${info.near} / 中 ${info.mid} / 远 ${info.far}; 中层离塔 ${info.midD.map((v) => v.toFixed(0)).join("–")}m 高 ${info.midH.map((v) => v.toFixed(0)).join("–")}m; 远层离塔 ${info.farD.map((v) => v.toFixed(0)).join("–")}m 高 ${info.farH.map((v) => v.toFixed(0)).join("–")}m; 共 ${info.n} 发, 末发 ${info.last}s`);
    if (ONLY.has("E")) {
      for (const t of [2, 5, 9, 14, 20, 27]) {
        await p4.waitForFunction((t) => window.__game.fwShow.state.t >= t || window.__game.fwShow.state.phase === "cooling", t, { timeout: 60000 }).catch(() => {});
        await p4.screenshot({ path: `${outDir}/E_${name}_t${t}.png` });
      }
    }
    await waitPhase(p4, ["idle"]);
    const real = await p4.evaluate(() => {
      const s = window.__game.fwShow.state, cues = s.plan.filter((c) => c.layer !== "near");
      const ev = window.__ev.filter((e) => e.show && e.aimed);
      // 配对: 水平和高程一起看。150% 密度下一波 30 发上下, 不同波次里常有两发水平位置几乎重合、只是高度不同 ——
      // 只按「水平最近」配对会认错对象 (实测相距 0.7m、高度 91m 对 70m 的一对), 把准的落点判成 30% 的高度偏差
      let worst = 0, worstH = 0, bad = 0;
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
        if (score > 1) bad++;
      }
      const nearEv = window.__ev.filter((e) => e.show && !e.aimed);
      const L = window.__game.fireworks.getLaunchers();
      return { n: ev.length, worst, worstH, bad, nearN: nearEv.length, nearKindOk: nearEv.every((e) => L.some((l) => l.kind === e.kind)), launched: s.launched, planned: s.plan.length };
    });
    check(`C3 朝${name}: 实际炸点落在脚本位置 (定向弹水平 ≤ 1.6m / 高度 ≤ 3%, 配对时水平和高程一起看), 出膛数 = 脚本发数`,
      real.n >= 40 && real.bad === 0 && real.launched === real.planned && real.nearN > 0 && real.nearKindOk,
      `定向弹 ${real.n} 发, 最大水平偏差 ${real.worst.toFixed(2)}m / 高度偏差 ${(real.worstH * 100).toFixed(2)}%, 越界 ${real.bad}; 近层 ${real.nearN} 发; 出膛 ${real.launched}/${real.planned}`);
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
