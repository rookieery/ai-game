// 和风大秀「菊」验证 (烟花 v2.5, 2026-11-30: 搬到园区门口, 从实体发射管出膛): 两个点火台 / 清场与互斥 / 管与弹道 / 池与帧率 / 截图 / 声音
//   A 曲目与点火台  设置「大秀曲目」仍是下拉框; 环廊放选中的那一场; 大门口的点火台固定放这一场 (离它远了不出提示);
//                  放映中再按不重排; 两场不同时放; 放映中调取证接口 preview 不改这一场; 放完两处提示都回来
//   B 清场与互斥  (同一场, 从大门口的点火台触发) 点火时普通弹还在飞 → 等烧完才出第一发; 放映中 F 点射 / 到顶礼花 / 排秀全拒; 时长约 72 秒; 结束后解锁
//   C 管与弹道  排脚本 (preview) + 实放: 密度只缩放墙与喷泉; 每一发都从清单里对得上花型的管出膛, 初速沿管轴、管口不偏;
//                逐发炸在脚本位置 (最高点); 同一根管两发之间留间隔; 芯与巨菊同速同时长、早 0.35 秒; 炸点都在主路中段上空、避开三个设施
//   D 池与帧率  4K@150% 整场, 密度 200% (最坏情况), 站在发射阵里抬头 35°: 在飞弹数 ≤ 亮头槽, 三池不溢出, 墙的时段不掉帧, CPU 耗时;
//                清单灯与碰撞圆已并入; 两座点火台真的走不进去 (真键)
//   E 截图       4K@150%: 大门抬头 20° / 45°、柳架点火近景、塔顶平视
//   F 声音       站在点火台旁整场录音: 峰值不削波, 墙的时段比点火前响
// 用法: GAME_URL=http://127.0.0.1:8767 node scripts/verify_fw_show_jp.mjs [输出目录]   (需 dev 服务器在跑, 且跑过 npm run assets:sync)
//       ONLY=A,B,C,D,E,F 单段重跑 (B 与 C 的实放部分依附于 A 的那一场), 约 16 分钟。帧率那几项对机器上别的负载敏感 (同 verify_fw_show)
//       MUT=oldglb 把门口发射器的 glb 换成 v2.5 的 (合并网格叫 GL_*): D1 (28 个 LK_ 网格, 烟花 v2.7 时是 24 个) 必须挂 —— 烟花 v2.7 (2026-12-01) 改了合并网格的命名, 用它验证这条判据咬得住
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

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
  if (process.env.MUT === "oldglb") {   // 变异测试: 门口发射器的 glb 换成 v2.5 的 (不动仓库 —— 拦下 dev 服务器吐出的那一个请求)
    const r = spawnSync("git", ["show", "39490c3:model/gate_launchers/gate_launchers.glb"], { maxBuffer: 64 << 20 });
    if (r.status !== 0) throw new Error(String(r.stderr));
    await pg.route("**/assets/models/launchers.glb", (rt) => rt.fulfill({ status: 200, contentType: "model/gltf-binary", body: r.stdout }));   // 烟花 v2.8 起发射器全园一份 (launchers.glb)
  }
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
// 站到环廊上离塔轴 4.6m、方位 az (度) 处, 朝 (dx, dz) 看; pitch 弧度 (正 = 抬头)
async function stand(pg, az, dir, pitch = 0.06) {
  await pg.evaluate(([az, dir, pitch, TOWER, FLOOR]) => {
    const p = window.__game.player;
    p.teleport(TOWER.x + 4.6 * Math.cos((az * Math.PI) / 180), TOWER.z + 4.6 * Math.sin((az * Math.PI) / 180), FLOOR);
    p.setView(Math.atan2(-dir[0], -dir[1]), pitch);
  }, [az, dir, pitch, TOWER, FLOOR]);
  await pg.waitForTimeout(700);
}
// 把相机摆到任意位姿 (取证用): pos [x, 高, z], 朝向 yaw (弧度, 同 setView 的口径: atan2(-dx, -dz)), pitch 弧度
const cam = (pg, pos, yaw, pitch) => pg.evaluate(([pos, yaw, pitch]) => {
  const p = window.__game.player;
  p.teleport(pos[0], pos[2], pos[1]);
  p.setView(yaw, pitch);
}, [pos, yaw, pitch]);
const promptOf = (pg) => pg.evaluate(() => {
  const p = document.querySelector(".spirit-prompt");
  const cap = p?.querySelector(".keycap");
  return { text: p?.querySelector(".prompt-text")?.textContent ?? "", shown: p?.classList.contains("show") ?? false,
    key: cap?.textContent ?? "", keyShown: cap ? getComputedStyle(cap.parentElement).display !== "none" : false };
});
const waitPhase = (pg, list, timeout = 100000) => pg.waitForFunction((list) => list.includes(window.__game.fwShowJp.state.phase), list, { timeout }).then(() => true).catch(() => false);
const waitT = (pg, t, timeout = 90000) => pg.waitForFunction((t) => { const s = window.__game.fwShowJp.state; return s.t >= t || s.phase === "idle"; }, t, { timeout }).then(() => true).catch(() => false);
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
// 真的按住 W 走 ms 毫秒, 回来时的位置。参数顺序 (x, z, 脚高 y, 朝向 yaw 弧度, ms); yaw 同 setView 的口径: 面朝 (dx, dz) = atan2(-dx, -dz)
//   圆形的碰撞体会让直着走的人「滑」到一侧绕过去 (控制器贴墙滑动) —— 判「走不进去」要看全程离障碍中心的最近距离 (rec = 记路径)
async function walk(pg, x, z, y, yaw, ms, rec = false) {
  await cam(pg, [x, y, z], yaw, 0);
  await pg.waitForTimeout(500);
  await startPath(pg, rec);
  const p0 = await pg.evaluate(() => { const p = window.__game.player.pos; return [p.x, p.z]; });
  await pg.keyboard.down("KeyW");
  await pg.waitForTimeout(ms);
  await pg.keyboard.up("KeyW");
  await page_wait(pg);
  return pg.evaluate(([p0, rec]) => { const p = window.__game.player.pos; return { x: +p.x.toFixed(3), z: +p.z.toFixed(3), y: +p.y.toFixed(2), moved: +Math.hypot(p.x - p0[0], p.z - p0[1]).toFixed(3), path: rec ? window.__path : [] }; }, [p0, rec]);
}
async function startPath(pg, rec) {
  if (!rec) return;
  await pg.evaluate(() => {
    window.__path = [];
    const tick = () => { const p = window.__game.player.pos; window.__path.push([p.x, p.z, p.y]); if (window.__path.length < 4000 && window.__pathOn) requestAnimationFrame(tick); };
    window.__pathOn = true;
    requestAnimationFrame(tick);
  });
}
const stopPath = (pg) => pg.evaluate(() => { window.__pathOn = false; return window.__path; });
const page_wait = () => new Promise((r) => setTimeout(r, 200));
// 全程离某一点的最近距离
const minD = (path, c) => (path?.length ? Math.min(...path.map((q) => Math.hypot(q[0] - c.x, q[1] - c.z))) : NaN);
// 沿着以 (ax, az) 为心、半径 r 的圆弧走 (环是弧线: 直着走会贴着外侧栏杆滑住) —— 边走边把朝向转到当前位置的切线上; 朝方位减小的一侧
async function walkArc(pg, ax, az, r, a0, y, ms) {
  await cam(pg, [ax + r * Math.cos(a0), y, az + r * Math.sin(a0)], -a0, 0);
  await pg.waitForTimeout(500);
  await startPath(pg, true);
  await pg.keyboard.down("KeyW");
  for (let t = 0; t < ms; t += 120) {
    await pg.waitForTimeout(120);
    await pg.evaluate(([ax, az]) => { const pl = window.__game.player, q = pl.pos; pl.setView(-Math.atan2(q.z - az, q.x - ax), 0); }, [ax, az]);
  }
  await pg.keyboard.up("KeyW");
  await pg.waitForTimeout(200);
  const path = await stopPath(pg);
  return { ...await pg.evaluate(([ax, az]) => { const p = window.__game.player.pos, r = Math.hypot(p.x - ax, p.z - az); return { r: +r.toFixed(2), deg: (Math.atan2(p.z - az, p.x - ax) * 180) / Math.PI, y: +p.y.toFixed(2) }; }, [ax, az]), path };
}

// ---------------------------------------------------------------------------------------------- A -- (B 与 C 的实放部分同这一场)
const page = await openPage({ viewport: { width: 1280, height: 720 } }, false);
const GL = await page.evaluate(() => window.__park?.gate ?? null);
const CS = GL?.consoles?.find((c) => c.id === "gate") ?? { x: -3.2, z: 141, y: 0 };
const TC = GL?.consoles?.find((c) => c.id === "tower") ?? { x: 17.5, z: -26.3, y: 40 };
const atConsole = (pg, d = 1.7) => cam(pg, [CS.x + d, CS.y ?? 0, CS.z], Math.PI / 2, 0.05);   // 站到点火台东侧 d 米, 朝西看操作台
const a0 = await page.evaluate(() => {
  const sel = document.querySelector("select.set-select"), g = window.__game, gl = window.__park?.gate ?? null;
  return { has: !!sel, value: sel?.value ?? "", opts: sel ? [...sel.options].map((o) => o.textContent) : [], store: window.__settings.store.get("fireworkShowProgram"),
    phases: [g.fwShow?.state.phase, g.fwShowJp?.state.phase], cap: g.fwTrails.stats().cap, headMax: g.fireworks.headMax,
    site: gl && { tubes: gl.tubes.length, consoles: gl.consoles.length, lights: gl.lights.length, circles: gl.circles.length }, jpTubes: g.fwShowJp?.state?.tubes?.length ?? 0,
    parkLights: window.__park?.lights?.length ?? 0, band: (window.__park?.circles ?? []).filter((c) => c.y0 > 39 && c.y1 > 41 && c.r <= 0.6 && c.y0 === 39.6).length };
});
check("A1 门口花火阵的清单并进来了: 90 根管 / 两座点火台 (大门里侧 + 环廊) / 5 盏清单灯 / 37 颗碰撞圆 (烟花 v2.7 起金喷泉从 6 根减到 3 根: 环廊上点火台与它行灯柱的两颗带高度带); 和风大秀按清单建好; 设置「大秀曲目」仍是下拉框 [经典, 和风·菊], 默认 经典; 两场都空闲; 条带池 ≥ 65536, 亮头槽 ≥ 256",
  a0.has && a0.value === "classic" && a0.opts.join("/") === "经典/和风·菊" && a0.store === "classic" && a0.phases.join() === "idle,idle" && a0.cap >= 65536 && a0.headMax >= 256 &&
  a0.site?.tubes === 90 && a0.site?.consoles === 2 && a0.site?.lights === 5 && a0.site?.circles === 37 && a0.jpTubes === 90 && a0.parkLights === 10 && a0.band === 2,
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
await page.keyboard.press("KeyO");
await page.waitForTimeout(500);
const p1 = await promptOf(page);
check("A4 环廊上 (曲目选「和风·菊」): 提示变成「点燃和风大秀 · 密度 150%」+ F —— 塔顶是这一场的第二个点火台, 从这里平视门口的发射阵",
  selVisible && p1.shown && p1.text === "点燃和风大秀 · 密度 150%" && p1.key === "F" && p1.keyShown, JSON.stringify(p1));
await setS(page, "fireworkShowProgram", "classic");   // 曲目改回经典: 大门口的点火台照旧放门口这一场
await page.waitForTimeout(300);
await atConsole(page);
await page.waitForTimeout(350);   // 交互提示下一帧才刷新
const pg1 = await promptOf(page);
const atC = await page.evaluate(() => window.__game.fwShows.atGate());
await cam(page, [0, 0, 141], Math.PI, 0.06);   // 主路正中, 离点火台 3.2 米
await page.waitForTimeout(700);
const pg2 = await promptOf(page);
await page.evaluate(() => { const p = window.__game.player; p.teleport(8, 136, 0); p.setView(Math.PI, 0.3); });
await page.waitForTimeout(700);
const pg3 = await promptOf(page);
check("A5 大门口的点火台: 站到旁边 (曲目是「经典」也一样) 出「点燃和风大秀 · 密度 150%」+ F —— 这一座固定放门口这一场; 离开 3.2 米 / 站在草坪上都不出提示",
  atC && pg1.shown && pg1.text === "点燃和风大秀 · 密度 150%" && pg1.key === "F" && pg1.keyShown && !pg2.shown && !pg3.shown, JSON.stringify({ pg1, pg2, pg3 }));
await atConsole(page);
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
await page.waitForTimeout(250);   // 提示下一帧才刷新
const pc0 = await promptOf(page);
check("A6 在点火台旁按 F: 点着的是门口这一场 (先清场 → 放映), 经典大秀仍是 idle; 普通烟花从此被压住; 清场期间点火台旁提示「和风大秀 · 准备中」、不出键帽",
  armed && ["clearing", "running"].includes(s1.phase) && s1.plan > 1000 && s1.classic === "idle" && s1.classicPlan === 0 && s1.why === "show" && Math.abs(s1.k - 1) < 1e-6 &&
  pc0.shown && pc0.text === "和风大秀 · 准备中" && !pc0.keyShown, JSON.stringify({ ...s1, pc0 }));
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
check("A7 放映中 (站在点火台旁) 再按 F / 再调分发器都不重排, 也不出提示 (让画面干净)", again === false && mid.trig === trig0 && mid.plan === s1.plan && mid.prompt === null && !pm.shown, JSON.stringify({ again, mid, pm }));
await setS(page, "fireworkShowProgram", "kiku");      // 放映中改曲目 (点火时选的是经典): 不切场, 只影响环廊上的下一场
await setS(page, "fireworkShowDensity", 50);          // 放映中改密度
await page.waitForTimeout(200);
const sw = await page.evaluate(() => ({ phase: window.__game.fwShowJp.state.phase, classic: window.__game.fwShow.state.phase }));
const cls = await page.evaluate(() => { const C = window.__game.fwShow; const ok = C.trigger(); return { ok, phase: C.state.phase, plan: C.state.plan.length }; });
check("A8 两场不同时放: 门口这场放映中改了曲目也不切场; 这时直接点经典大秀被拒 (它的脚本表仍是空的)",
  sw.phase === "running" && sw.classic === "idle" && cls.ok === false && cls.phase === "idle" && cls.plan === 0, JSON.stringify({ sw, cls }));
await waitT(page, 8);
const rej = await page.evaluate(async () => {
  const fw = window.__game.fireworks, fire = fw.fire(0), sal = fw.salute("tower");
  fw.debugShow();
  await new Promise((r) => setTimeout(r, 450));
  return { fire, sal, pending: fw.stats().pending, why: fw.blockReason(), t: +window.__game.fwShowJp.state.t.toFixed(1) };
});
check("B2 放映中: F 点射 / 到顶礼花 / 排一轮常规秀全被拒 (入列仍是 0)", rej.fire === false && rej.sal === false && rej.pending === 0 && rej.why === "show", JSON.stringify(rej));
// 取证接口 preview (只排脚本不点火) 在放映中被调到: 不能动正在放的这一场 (排脚本会清空发射器表 / 把火星计数归零 / 改写布局 —— 2026-11-29 补的)。
// 此时设置里的密度已被 A8 改成 50%: preview 按当前密度排 → 整场约 396 项 (墙缩到约三分之一, 150% 是 1037); 正在放的这一场仍是点火时排的那 1037 项
await waitT(page, 14.3);   // 13.7–15.0 第一个金喷泉正在喷
const pv = await page.evaluate(async () => {
  const J = window.__game.fwShowJp, st = J.state, lay = st.layout, em = st.emitters.slice(), s0 = st.sparks, r = J.preview({ center: 0, pitch: 0 });
  await new Promise((res) => setTimeout(res, 300));
  return { phase: st.phase, t: +st.t.toFixed(2), sameLayout: st.layout === lay, em0: em.length, em1: st.emitters.length, sameEm: em.length === st.emitters.length && em.every((e, i) => st.emitters[i] === e),
    sparks0: s0, sparks1: st.sparks, preview: r.plan.length, cues: r.plan.filter((c) => c.emit).length, plan: st.plan.length, launched: st.launched };
});
check("A9 取证接口 preview (只排脚本不点火) 在放映中被调到: 正在放的这一场不受影响 —— 发射器表与布局还是原来的, 喷泉照常出火星, 脚本表不变 (仍是点火时排的那一场); 返回的是按当前密度 (50%) 排的完整一场 (375–425 项, 13 个发射器)",
  pv.phase === "running" && pv.sameLayout && pv.em0 >= 9 && pv.sameEm && pv.sparks1 > pv.sparks0 && pv.preview >= 375 && pv.preview <= 425 && pv.cues === 13 && pv.plan > 950,
  JSON.stringify(pv));
await waitPhase(page, ["cooling"], 90000);
await page.waitForTimeout(250);   // 阶段在帧末切换, 交互提示下一帧才刷新
await atConsole(page);
const coolC = await page.evaluate(() => window.__game.fwShows.prompt());
const pc = await promptOf(page);
await stand(page, 90, [0, 1], 0.06);
const coolT = await page.evaluate(() => window.__game.fwShows.prompt());
const pt = await promptOf(page);
check("A10 收尾时两个点火台都只认正在放的这一场: 点火台旁与环廊上都是「和风大秀 · 放映中」, 不出键帽 (曲目已是经典, 但它没在放)",
  coolC?.label === "和风大秀 · 放映中" && coolC.key === "" && pc.shown && pc.text === "和风大秀 · 放映中" && !pc.keyShown &&
  coolT?.label === "和风大秀 · 放映中" && pt.shown && pt.text === "和风大秀 · 放映中" && !pt.keyShown, JSON.stringify({ coolC, pc, coolT, pt }));
await waitPhase(page, ["idle"], 40000);
await page.waitForTimeout(250);   // 提示下一帧才刷新
await atConsole(page);
await page.waitForTimeout(300);
const fin = await page.evaluate(([n0, n1]) => {
  const g = window.__game, J = g.fwShowJp.state;
  return { launched: J.launched, plan: J.plan.length, sparks: J.sparks, why: g.fireworks.blockReason(), burning: g.fwTrails.stats().burning, gate: g.fwShows.prompt(), atGate: g.fwShows.atGate(),
    run: J.run && { first: J.run.first, last: J.run.last, end: J.run.end }, nonShow: window.__lv.slice(n1).filter((e) => !e.show).length, queuedBefore: n1 - n0 };
}, [n0, cl.n1]);
const pe = await promptOf(page);
await stand(page, 90, [0, 1], 0.06);
const pT = await page.evaluate(() => window.__game.fwShows.prompt());   // 环廊: 放映中改成的曲目 → 下一场生效
const pT2 = await promptOf(page);
await setS(page, "fireworkShowProgram", "classic");
await page.waitForTimeout(350);
const pT3 = await page.evaluate(() => window.__game.fwShows.prompt());
const pT4 = await promptOf(page);
check("A11 放完: 两处提示都回来 —— 点火台旁「点燃和风大秀 · 密度 50%」(固定这一场); 环廊上是放映中新选的曲目「点燃和风大秀 · 密度 50%」(改曲目只影响下一场), 改回经典后变「点燃烟花大秀 · 密度 50%」; 这一场按点火那一刻的设置放完 —— 出膛数 = 脚本表项数, 地面喷泉按 150% 出束 (3761 ± 20: 开场 8 个 3218 + 金喷泉 5 个 543, 束数 = 花型频率 × 包络的积分)",
  fin.atGate && fin.gate?.label === "点燃和风大秀 · 密度 50%" && pe.shown && pe.text === "点燃和风大秀 · 密度 50%" && pe.key === "F" && pe.keyShown &&
  pT?.label === "点燃和风大秀 · 密度 50%" && pT2.shown && pT2.text === "点燃和风大秀 · 密度 50%" &&
  pT3?.label === "点燃烟花大秀 · 密度 50%" && pT4.shown && pT4.text === "点燃烟花大秀 · 密度 50%" && fin.launched === fin.plan && fin.plan > 1000 && Math.abs(fin.sparks - 3761) <= 20,
  JSON.stringify({ launched: fin.launched, plan: fin.plan, sparks: fin.sparks, pT2: pT2.text, pT4: pT4.text }));
const span = (fin.run.last - fin.run.first) / 1000, total = (fin.run.end - fin.run.first) / 1000;
check("B3 时长照视频: 第一项 (开场喷泉点火) 到最后一项 (收尾金喷泉点火) 约 70.3 秒 (70.0–70.6), 到回到 idle 约 71.6–76 秒; 收尾时条带池里的星体都已熄 (金瀑布的星体比烟花的星体池活得久)",
  span >= 70.0 && span <= 70.6 && total >= 71.4 && total <= 76 && fin.burning === 0 && fin.nonShow === 0,
  `脚本 ${span.toFixed(2)} 秒, 全程 ${total.toFixed(2)} 秒; idle 时条带星体 ${fin.burning}; 开始放映后普通弹出膛 ${fin.nonShow} 发 (清场期间烧完的按 F 前入列的常规弹 ${fin.queuedBefore} 发)`);
const unlocked = await page.evaluate(() => { const fw = window.__game.fireworks; return { why: fw.blockReason(), fire: fw.fire(0) }; });
check("B4 放完解锁: 普通烟花恢复 (F 点射又能出膛), 两场都回到 idle", fin.why === "" && unlocked.why === "" && unlocked.fire === true, JSON.stringify(unlocked));
await page.waitForTimeout(4000);   // 让刚才那一发点射烧掉, 别混进后面的取证
// ---------------------------------------------------------------------------------------------- C --
if (ONLY.has("C")) {
  // 实放的这一场 (150%): 出膛事件带初速与管号, 爆裂事件带回脚本里的那一发 (aid) —— 逐发核对
  const real = await page.evaluate(() => {
    const g = window.__game, st = g.fwShowJp.state, plan = st.plan, T = Object.fromEntries(window.__park.gate.tubes.map((q) => [q.id, q]));
    const ROLE = { kiku: "kiku", pistil: "pistil", peony2: "peony", kikuG: "peony", ring: "ring", kamuro: "kamuro", yanagi: "yanagi", brush: "brush", srain: "srain", reds: "reds", wflash: "wflash" };
    const shells = plan.filter((c) => !c.emit);
    let badRole = 0, noTube = 0, badV = 0, badB = 0;
    for (const c of shells) {   // 脚本层: 管存在、花型对得上; v 沿管轴且竖直分量 = g·T (最高点炸); 炸点 = 管口 + v·T − ½g·T²
      const t = T[c.tube];
      if (!t) { noTube++; continue; }
      if (t.role !== ROLE[c.recipe]) badRole++;
      const sp = Math.hypot(t.axis[0] * c.v, t.axis[1] * c.v, t.axis[2] * c.v);
      if (Math.abs(t.axis[1] * sp - 7.5 * c.T) > 0.02 * 7.5 * c.T || Math.abs(c.burst[1] - (t.muzzle[1] + 0.5 * 7.5 * c.T * c.T)) > 0.01) badV++;
      if (Math.hypot(c.burst[0] - (t.muzzle[0] + t.axis[0] * c.v * c.T), c.burst[2] - (t.muzzle[2] + t.axis[2] * c.v * c.T)) > 0.01) badB++;
    }
    let ang = 0, mz = 0, n = 0;   // 游戏层: 真出膛的初速方向 / 管口位置
    for (const e of window.__lv) {
      if (!e.show || !e.tid || !T[e.tid]) continue;
      const t = T[e.tid], sp = Math.hypot(e.vx, e.vy, e.vz) || 1, an = Math.hypot(...t.axis) || 1;   // 清单里的轴只留 4 位小数, 不是严格的单位向量: 先归一化再算夹角
      n++;
      ang = Math.max(ang, (Math.acos(Math.min(1, (e.vx * t.axis[0] + e.vy * t.axis[1] + e.vz * t.axis[2]) / (sp * an))) * 180) / Math.PI);
      mz = Math.max(mz, Math.hypot(e.x - t.muzzle[0], e.y - t.muzzle[1], e.z - t.muzzle[2]));
    }
    let bz = 0, nb = 0;   // 游戏层: 真炸点 vs 脚本炸点
    for (const e of window.__ev) {
      if (!e.show || !e.aid?.burst) continue;
      nb++;
      bz = Math.max(bz, Math.hypot(e.x - e.aid.burst[0], e.y - e.aid.burst[1], e.z - e.aid.burst[2]));
    }
    const byT = {};   // 同一根管两发之间 (按出膛时刻)
    for (const c of shells) (byT[c.tube] ??= []).push(c.t);
    let gap = 99;
    for (const a of Object.values(byT)) { a.sort((p, q) => p - q); for (let i = 1; i < a.length; i++) gap = Math.min(gap, a[i] - a[i - 1]); }
    const K = shells.filter((c) => c.recipe === "kiku"), P = shells.filter((c) => c.recipe === "pistil");
    let pistilOk = 0;   // 芯: 与同侧的巨菊同速同时长、早 0.35 秒 (高潮那一对是 0.40 秒: 原时间线 58.6 / 59.0) 出膛、炸得一样高、管相邻
    for (const p of P) {
      const lead = p.tb >= 58 ? 0.4 : 0.35;
      const k = K.find((q) => q.side === p.side && Math.abs(q.t - p.t - lead) < 0.0021), tk = T[k?.tube], tp = T[p.tube];   // 时刻只留 3 位小数
      // 芯的管口比巨菊的低 0.88m (副炮坐得矮): 同速同时长 → 相对各自管口的升高相同, 炸点也只差这 0.88m
      if (k && tk && tp && Math.abs(k.T - p.T) < 1e-9 && Math.abs(k.v - p.v) < 1e-9 && Math.abs((k.burst[1] - tk.muzzle[1]) - (p.burst[1] - tp.muzzle[1])) < 0.01 && Math.abs(k.burst[1] - p.burst[1]) < 1.2 && Math.hypot(tk.muzzle[0] - tp.muzzle[0], tk.muzzle[2] - tp.muzzle[2]) < 1.6) pistilOk++;
    }
    // 炸点的范围与避让 (设施包围盒取实测: 缠魂塔 / 摩天轮 / 过山车; 落在水平外扩 5m 的盒内且不比顶高出 10m 才算撞上)
    const BOX = [[11.9, 23.1, -36.1, -24.9, 50.4], [-22.7, 22.7, -3.4, 3.4, 43.1], [3.2, 93.3, -133.7, 28.3, 24.1]];
    let hit = 0, hmin = 1e9, hmax = 0, zmin = 1e9, zmax = -1e9;
    for (const c of shells) {
      const [x, y, z] = c.burst;
      hmin = Math.min(hmin, y); hmax = Math.max(hmax, y); zmin = Math.min(zmin, z); zmax = Math.max(zmax, z);
      for (const [x0, x1, z0, z1, top] of BOX) if (x >= x0 - 5 && x <= x1 + 5 && z >= z0 - 5 && z <= z1 + 5 && y <= top + 10) hit++;
    }
    return { shells: shells.length, launched: st.launched, noTube, badRole, badV, badB, n, ang, mz, nb, bz, gap, pistilOk, np: P.length, hit, hmin, hmax, zmin, zmax };
  });
  check("C1 实放的这一场: 1024 发全部出手, 每一发都对得上清单里同花型的管; 真出膛的初速沿管轴 (夹角 ≤ 0.01°)、管口不偏 (≤ 1mm); 逐发炸在脚本位置 (≤ 0.05m) —— 脚本里的速度竖直分量 = g·T (最高点炸)",
    real.shells === 1024 && real.launched === 1037 && real.noTube === 0 && real.badRole === 0 && real.badV === 0 && real.badB === 0 &&
    real.n === 1024 && real.ang <= 0.01 && real.mz <= 0.001 && real.nb === 1024 && real.bz <= 0.05,
    `出膛 ${real.launched}/${real.shells}; 管对不上 ${real.noTube}、花型不符 ${real.badRole}; 脚本速度 / 炸点公式不符 ${real.badV} / ${real.badB}; 实际初速与管轴最大夹角 ${real.ang.toExponential(1)}°, 管口最大偏差 ${real.mz.toExponential(1)}m; 炸点 ${real.nb} 发, 最大偏差 ${real.bz.toExponential(1)}m`);
  // 自然范围 (shots/fw_gate/tools/gap_probe.mjs, 200 场): 150% 下最短 1.19 秒 (金椰束偶尔提前复用一根管; 白闪排两排固定 1.28 秒); 200% 密度下约 0.75 秒
  check("C2 同一根管两发之间留间隔 (150% 密度下 ≥ 1 秒): 墙看着是一根一根轮流点火", real.gap >= 1.0, `最短间隔 ${real.gap.toFixed(2)} 秒`);
  check("C3 芯: 与同侧的巨菊同速、同时长, 早 0.35 秒 (高潮那一对 0.40 秒) 从旁边的管出膛 → 同一高度 (只差管口的高差) 先炸, 随后巨菊盖过它", real.pistilOk === real.np && real.np === 7, `${real.pistilOk}/${real.np} 发`);
  check("C4 炸点都在主路中段 (二道门与发射阵之间) 的上空: 高 30–125 米、南北 z 15–90 米; 不落进缠魂塔 / 摩天轮 / 过山车的体积里",
    real.hit === 0 && real.hmin >= 30 && real.hmax <= 125 && real.zmin >= 15 && real.zmax <= 90, `高 ${real.hmin.toFixed(0)}–${real.hmax.toFixed(0)} 米, z ${real.zmin.toFixed(0)}–${real.zmax.toFixed(0)}; 撞上设施 ${real.hit}`);
  // 只排脚本不点火: 四档密度
  const pv = await page.evaluate(() => {
    const J = window.__game.fwShowJp, out = {};
    for (const d of [50, 100, 150, 200]) {
      window.__settings.store.set("fireworkShowDensity", d);
      const r = J.preview(), P = r.plan, sh = P.filter((c) => !c.emit), em = P.filter((c) => c.emit);
      const stream = sh.filter((c) => c.wave >= 6 && c.wave <= 9);
      const by = (id) => sh.filter((c) => c.recipe === id).length;
      out[d] = { cues: P.length, shells: sh.length, emitters: em.length, emOk: em.every((c) => c.emit), fixed: sh.length - stream.length, stream: stream.length, k: r.layout.k,
        kiku: by("kiku"), pistil: by("pistil"), kamuro: by("kamuro"), peony2: by("peony2"), kikuG: by("kikuG"), wflash: by("wflash"), ring: by("ring") };
    }
    window.__settings.store.set("fireworkShowDensity", 150);
    return out;
  });
  const L = Object.values(pv), at = (d) => pv[d];
  const ratioOk = (b, want, tol) => Math.abs(at(b).stream / at(150).stream - want) <= tol;
  check("C5 密度只缩放墙与喷泉 (150% = 视频的密度): 一场 1037 项 (1024 发 + 13 个发射器, 发射器位置都取自清单); 一朵一朵的大弹不随密度变 (每场 巨菊 8 / 芯 7 / 双色牡丹 1 / 金瀑布 9 / 白闪排 16 / 发射器 13 项); 50% 的墙 ≈ 1/3, 200% ≈ 1.33 倍 (± 0.05)",
    at(150).cues === 1037 && at(150).shells === 1024 && L.every((q) => q.emitters === 13 && q.emOk && q.kiku === 8 && q.pistil === 7 && q.peony2 === 1 && q.kikuG === 4 && q.kamuro === 9 && q.wflash === 16 && q.ring === 2 && q.fixed === 38) &&
    [50, 100, 200].every((d) => ratioOk(d, d / 150, d === 200 ? 0.06 : 0.05)),
    `墙 ${[50, 100, 150, 200].map((d) => at(d).stream).join("/")} (50/100/150/200% 的密度); 大弹 ${at(150).fixed} 发不随密度变`);
  const st90 = await page.evaluate(() => {
    const r = window.__game.fwShowJp.preview(), P = r.plan, sh = P.filter((c) => !c.emit), em = P.filter((c) => c.emit), site = window.__park.gate;
    const tb = (id, w) => sh.filter((c) => c.recipe === id && (w === undefined || c.wave === w)).map((c) => c.tb).sort((a, b) => a - b);
    const wall = sh.filter((c) => c.wave >= 6 && c.wave <= 9), silver = wall.filter((c) => c.recipe === "yanagi");
    const fans = em.filter((c) => c.emit.type === "fan"), geysers = em.filter((c) => c.emit.type === "geyser").map((c) => [c.t, +c.emit.x.toFixed(1), +c.emit.z.toFixed(1)]);
    return { fanKinds: fans.slice().sort((a, b) => a.emit.x - b.emit.x).map((c) => c.kind).join(" "), fans: fans.map((c) => [c.t, c.dur, c.rate]).sort(), fansWest: fans.filter((c) => c.emit.x < 0).length, fansEast: fans.filter((c) => c.emit.x > 0).length, fansUnique: new Set(fans.map((c) => c.emit.id)).size,
      pistil1: tb("pistil", 1), kiku1: tb("kiku", 1), pistil2: tb("pistil", 2), kiku2: tb("kiku", 2), peony: tb("peony2"), color: tb("kikuG", 3), big: tb("kiku", 4), mid: tb("kikuG", 4), ramp: tb("yanagi", 5),
      brushRamp: tb("brush", 5).length, redRamp: tb("reds", 5).length, rainRamp: tb("srain", 5).length, rise: tb("kiku", 8), fin: tb("kiku", 9), wflash: tb("wflash"), kam: tb("kamuro"),
      geysers, lastEmitter: Math.max(...em.map((c) => c.t)), firstLaunch: Math.min(...sh.map((c) => c.t)), lastLaunch: Math.max(...P.map((c) => c.t)),
      wallRange: [Math.min(...wall.map((c) => c.tb)), Math.max(...wall.map((c) => c.tb))], brushA: tb("brush", 6).length, brushB: tb("brush", 7).length, silverA: tb("yanagi", 6).length, silverB: tb("yanagi", 7).length,
      inner: silver.filter((c) => Math.abs(Math.atan2(c.burst[0], 140 - c.burst[2])) < 0.5 * rad(42.7)).length / Math.max(1, silver.length), n: silver.length,
      rowW: sh.filter((c) => c.recipe === "wflash").map((c) => c.tube), tubes: site.tubes.length };
    function rad(d) { return (d * Math.PI) / 180; }
  });
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const fanRow = st90.fans.every((f, i) => f[0] === 0 && f[1] === 4 && (f[2] === 72 || f[2] === 150));
  check("C6 结构与时刻照视频 (炸点时刻, 点火起算): 0 秒 8 个地面喷泉排成一行 (主路每侧 4 个, 自西向东橙扇金扇相间, 出束频率 72 / 150) 喷 4 秒 → 5.4 芯 + 5.75 双朵巨菊 → 12.4 / 12.75 单朵 → 17.5 双色牡丹 + 金菊 → 20.0 最大的一朵 → 22.5 中号金菊 → 24 起势 (银柳 → 金椰束 8 → 红星带 5 → 银雨 5) → 24.5–63 墙 → 51.65 / 59 顶上双巨菊 → 白闪排 16 (同一根管两排不重复) → 63 金瀑布 ×9 → 69.5 / 70.3 收尾金喷泉; 第一发出膛在点火后 0.1–0.4 秒",
    st90.fans.length === 8 && fanRow && st90.fanKinds === "fanS fanG fanS fanG fanG fanS fanG fanS" && st90.fansWest === 4 && st90.fansEast === 4 && st90.fansUnique === 8 &&
    eq(st90.pistil1, [5.4, 5.4]) && eq(st90.kiku1, [5.75, 5.75]) && eq(st90.pistil2, [12.4]) && eq(st90.kiku2, [12.75]) && eq(st90.peony, [17.5]) && eq(st90.color, [17.5]) && eq(st90.big, [20]) && eq(st90.mid, [22.5]) &&
    eq(st90.ramp, [24]) && st90.brushRamp === 8 && st90.redRamp === 5 && st90.rainRamp === 5 && eq(st90.rise, [51.65, 51.65]) && eq(st90.fin, [59, 59]) && st90.wflash.length === 16 && st90.kam.length === 9 &&
    st90.kam[0] >= 63 && st90.kam[8] <= 63.13 && eq(st90.geysers.map((q) => q[0]), [13.7, 15, 16.6, 69.5, 70.3]) && st90.lastEmitter === 70.3 && st90.firstLaunch >= 0.09 && st90.firstLaunch <= 0.41 && st90.lastLaunch <= 70.3 &&
    st90.wallRange[0] >= 24.5 && st90.wallRange[0] < 26 && st90.wallRange[1] <= 63.05 && st90.brushA / 12 > (st90.brushB / 12) * 2 && st90.silverB >= st90.silverA &&
    new Set(st90.rowW).size === 8,
    `首发出膛 ${st90.firstLaunch.toFixed(2)}s; 墙的炸点 ${st90.wallRange.map((v) => v.toFixed(2)).join("–")}s; 金瀑布 ${st90.kam.map((v) => v.toFixed(2)).join(" ")}; 金椰束 金多段 ${st90.brushA}/12s vs 银多段 ${st90.brushB}/12s; 金喷泉 ${st90.geysers.map((q) => `(${q[1]},${q[2]})`).join(" ")}`);
  const line = Math.min(0.55, 0.63 - 3.5 * Math.sqrt((0.63 * 0.37) / st90.n));
  check("C7 墙往中间挤: 银柳 (两头窄中间厚地铺) 过半落在从大门看的内侧一半里 (约 63%, 线按发数留 3.5σ)", st90.inner >= line, `内侧一半的占 ${(st90.inner * 100).toFixed(0)}% (线 ${(line * 100).toFixed(0)}%, ${st90.n} 发)`);
  const S0 = await page.evaluate(() => window.__S);
  if (S0) {
    const w0 = S0.dt.filter((d, i) => S0.ts[i] >= 27.5 && S0.ts[i] <= 62.5), fw0 = fstat(w0), fa0 = fstat(S0.dt);
    console.log(`      (720p 这一场) 峰值: 条带 ${S0.peak.strands} (亮头 ${S0.peak.burning}) / 星体 ${S0.peak.stars} / 余烬 ${S0.peak.embers} / 在飞弹 ${S0.peak.shells}; 池溢出 条带 ${S0.over.tr} 星体 ${S0.over.st} 余烬 ${S0.over.em}; ` +
      `帧间隔 全场 avg ${fa0.avg.toFixed(2)} / max ${fa0.max.toFixed(1)}ms, 墙的时段 avg ${fw0.avg.toFixed(2)} / p95 ${fw0.p95.toFixed(2)}ms, >9ms ${w0.filter((d) => d > 9).length}/${w0.length}`);
  }
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------- D --
if (ONLY.has("D")) {
  if (!page.isClosed()) await page.context().close();
  // 真键走碰撞 (720p, 不放烟花): 两座点火台都走不进去; 旁边没有别的东西挡
  const pw = await openPage({ viewport: { width: 1280, height: 720 } }, true);
  const cs = await pw.evaluate(() => ({ g: window.__park.gate.consoles.find((c) => c.id === "gate"), t: window.__park.gate.consoles.find((c) => c.id === "tower") }));
  const posts = await pw.evaluate(() => window.__park.gate.circles.filter((c) => c.r === 0.2));   // 两座点火台各自的行灯柱
  const g1 = await walk(pw, cs.g.x + 1.9, cs.g.z, 0, Math.PI / 2, 1500, true);          // 朝西走向大门点火台
  const g2 = await walk(pw, cs.g.x + 1.9, cs.g.z + 2.4, 0, Math.PI / 2, 1500, true);    // 从它南侧 2.4 米朝西走: 没有东西挡 (对照)
  // 塔顶点火台在环廊上 (半径 3.8m、长椅东侧), 操作面朝外。环廊是 3.34–5.6m 的窄环带: 取证点一律按「到塔轴的半径 + 方位」算
  const AX = [17.5, -30.5];
  const th = await pw.evaluate(([c, AX]) => Math.atan2(c.z - AX[1], c.x - AX[0]), [cs.t, AX]);   // 点火台的方位 (弧度; 90° = 正南)
  const ring = (r, a) => [AX[0] + r * Math.cos(a), AX[1] + r * Math.sin(a), 40];
  const t1 = await walk(pw, ...ring(5.15, th), Math.PI / 2 - th, 1500, true);                     // 从外侧栏杆边朝里 (朝点火台) 走
  const t3 = await walk(pw, ...ring(5.15, rad(35)), Math.PI / 2 - rad(35), 1500, true);           // 对照: 再往东 33° 从外侧朝里走, 一直走到里侧栏杆
  const t2 = await walkArc(pw, AX[0], AX[1], 4.95, th + rad(32), 40, 3600);                        // 沿环路从长椅前走过点火台和它的行灯柱
  const thD = (th * 180) / Math.PI;
  const minT = minD(t1.path, cs.t), minG = minD(g1.path, cs.g), minArc = Math.min(minD(t2.path, cs.t), ...posts.map((q) => minD(t2.path, q)));
  check("D0 两座点火台真的走不进去 (真键), 环廊的环路也没被堵: 大门点火台前停住; 塔顶点火台前 (从外侧朝里走) 挡住后滑向一侧、进不去、只在环廊这一层挡人; 沿环廊从长椅前走过点火台 (方位 " + thD.toFixed(0) + "°) 和行灯柱 (" + (thD - 16.7).toFixed(0) + "°) 照常能过; 两处旁边都照常能走",
    minG >= 0.86 && minG < 1.15 && g2.moved >= 1.2 && Math.min(...posts.map((q) => minD(g2.path, q))) >= 0.5 && minT >= 0.86 && minT < 1.15 && Math.abs(t1.y - 40) < 0.5 &&
    t3.moved > 1.0 && Math.abs(t3.y - 40) < 0.5 && t2.deg < thD - 28 && Math.abs(t2.y - 40) < 0.5 && t2.r > 4.2 && t2.r < 5.6 && minArc >= 0.5,
    `大门: 朝西走 ${g1.moved}m, 全程离点火台中心最近 ${minG.toFixed(2)}m (碰撞圆 0.55 + 玩家半径), 南侧对照走了 ${g2.moved}m; 塔顶: 从外侧朝里走 ${t1.moved}m, 离点火台中心最近 ${minT.toFixed(2)}m (脚高 ${t1.y}), 东边 33° 的对照朝里走了 ${t3.moved}m, 沿环路走到方位 ${t2.deg.toFixed(0)}° 半径 ${t2.r}m, 一路离点火台 / 行灯柱最近 ${minArc.toFixed(2)}m`);
  const models = await pw.evaluate(() => {   // 烟花 v2.7 起合并网格以材质名 LK_* 命名 (门口 24 个; v2.8 起园内 7 座并进同一份资产, 共 28 个); 清单的 asset.meshes 记着建资产时的数目
    const n = { lk: 0, gl: 0, want: window.__park?.gate?.asset?.meshes ?? 0 };
    window.__game.scene.traverse((o) => { if (!o.isMesh) return; if (/^LK_/.test(o.name)) n.lk++; if (/^GL_/.test(o.name)) n.gl++; });
    return n;
  });
  check("D1 发射器模型已加载 (28 个按材质合并的 LK_ 网格 = 门口 24 + 园内三型 4, 数目与清单记的一致; 九种发射器 + 喷泉筒 / 泉筒 / 点火台 / 场地灯柱 + 园内 7 座; 旧版 GL_ 网格一个不剩)",
    models.lk === 28 && models.lk === models.want && models.gl === 0, `${models.lk} 个 LK_ 网格 (清单记 ${models.want}), ${models.gl} 个旧版 GL_ 网格`);
  await pw.context().close();
  // 4K@150% 整场, 密度 200%: 站在发射阵里 (主路 z=131) 抬头 35° —— 画面里条带最多、管口最近的机位
  const p4 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await setS(p4, "bloomStrength", 0);
  await setS(p4, "fireworkShowDensity", 200);   // 最高密度 = 最坏情况
  await setS(p4, "fireworkShowProgram", "kiku");
  await cam(p4, [0, 0, 131], 0, rad(35));
  await p4.waitForTimeout(700);
  let idle = fstat(await idleFrames(p4, 3000));
  for (let k = 0; k < 2 && idle.p95 > 7.35; k++) { await p4.waitForTimeout(5000); idle = fstat(await idleFrames(p4, 3000)); }
  const noisy = idle.p95 > 7.35;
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
  });
  await startSampler(p4);
  await cam(p4, [-3.2 + 1.7, 0, 141], Math.PI / 2, 0.05);   // 到点火台旁点火, 再回到发射阵里看
  await p4.waitForTimeout(500);
  const trig = await p4.evaluate(() => window.__game.fwShows.trigger());
  await cam(p4, [0, 0, 131], 0, rad(35));
  await waitPhase(p4, ["idle"], 120000);
  const S = await p4.evaluate(() => window.__S), cpu = await p4.evaluate(() => window.__cpu);
  const d = await p4.evaluate(() => { const g = window.__game, s = g.fwShowJp.state; return { launched: s.launched, planned: s.plan.length, phase: s.phase, sparks: s.sparks, k: s.layout.k, cap: g.fwTrails.stats().cap, headMax: g.fireworks.headMax }; });
  check("D2 测量环境: 空场帧间隔 p95 ≤ 7.35ms (空场自己在抖 = 机器上有别的负载, 下面的性能读数不可信)", !noisy,
    `空场 avg ${idle.avg.toFixed(2)}ms (p95 ${idle.p95.toFixed(2)}, max ${idle.max.toFixed(1)})${noisy ? " —— 重测 3 次仍在抖, 本段结果不可信, 请稍后重跑" : ""}`);
  check("D3 4K@150% 整场, 密度 200% (最坏情况): 在飞弹数不超过亮头槽 (256), 条带池 / 星体池 / 余烬池都不溢出, 脚本表全部出手",
    trig && d.phase === "idle" && d.launched === d.planned && d.planned >= 1320 && d.planned <= 1390 && S.peak.shells <= d.headMax && S.peak.strands <= d.cap && S.over.tr === 0 && S.over.st === 0 && S.over.em === 0,
    `峰值: 在飞弹 ${S.peak.shells} / 亮头槽 ${d.headMax}, 条带 ${S.peak.strands} (亮头 ${S.peak.burning}) / ${d.cap}, 星体 ${S.peak.stars}, 余烬 ${S.peak.embers}; 出膛 ${d.launched}/${d.planned}, 喷泉出束 ${d.sparks}; 溢出 条带 ${S.over.tr} 星体 ${S.over.st} 余烬 ${S.over.em}`);
  const wall = S.dt.filter((v, i) => S.ts[i] >= 27.5 && S.ts[i] <= 62.5), w = fstat(wall), slowW = wall.filter((v) => v > 9).length;
  check("D4 墙的时段 (脚本 27.5–62.5 秒, 同屏四五万条线) 不掉帧: 帧间隔 avg ≤ 空场 + 0.25ms, 超过 9ms 的帧 ≤ 0.5%",
    !noisy && w.n > 4000 && w.avg <= idle.avg + 0.25 && slowW <= Math.max(4, 0.005 * w.n),
    `墙的时段 avg ${w.avg.toFixed(2)} / p95 ${w.p95.toFixed(2)} / max ${w.max.toFixed(1)}ms, >9ms ${slowW}/${w.n} 帧 | 空场 avg ${idle.avg.toFixed(2)} / p95 ${idle.p95.toFixed(2)}ms; 整场 avg ${fstat(S.dt).avg.toFixed(2)}ms`);
  check(`D5 CPU 耗时: fireworks.update 平均 ≤ 1.5ms/帧 (> 4.5ms 的帧 ≤ 3), fwTrails.update 平均 ≤ 0.3ms/帧 (共 ${cpu.fw.n} 帧)`,
    cpu.fw.n > 8000 && cpu.fw.acc / cpu.fw.n <= 1.5 && cpu.fw.over.length <= 3 && cpu.tr.acc / cpu.tr.n <= 0.3,
    `fireworks.update 平均 ${(cpu.fw.acc / cpu.fw.n).toFixed(3)}ms (最慢一帧 ${cpu.fw.max.toFixed(2)}ms, >4.5ms 的帧 ${cpu.fw.over.length} 个); fwTrails.update 平均 ${(cpu.tr.acc / cpu.tr.n).toFixed(3)}ms (最慢 ${cpu.tr.max.toFixed(2)}ms)`);
  console.log(`      D 整场超过 9ms 的帧: ${S.slow.length}/${S.n} ${S.slow.slice(0, process.env.SLOW === "all" ? 999 : 6).map((q) => `${q.showT}s:${q.ms}`).join("  ") || "无"}`);
  await p4.context().close();
}

// ---------------------------------------------------------------------------------------------- E --
if (ONLY.has("E")) {
  if (!page.isClosed()) await page.context().close();
  const p5 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await setS(p5, "bloomStrength", 0);   // 用户实机的辉光是 0
  await setS(p5, "fireworkShowProgram", "kiku");   // 密度用默认的 150%
  const shots = [];
  const GATE = [0, 1.65, 140];
  const snap = async (name, pos, yaw, pitch) => {
    await cam(p5, pos, yaw, pitch);
    await p5.waitForTimeout(150);
    await p5.screenshot({ path: `${outDir}/${name}.png` });
    shots.push(`${name.replace("E_", "")}`);
  };
  await cam(p5, [-3.2 + 1.7, 0, 141], Math.PI / 2, 0.05);
  await p5.waitForTimeout(500);
  await p5.evaluate(() => window.__game.fwShows.trigger());
  await waitT(p5, 7); await snap("E_gate_7s_p45", GATE, 0, rad(45)); await snap("E_gate_7s_p20", GATE, 0, rad(20));
  await waitT(p5, 14); await snap("E_gate_14s_p20", GATE, 0, rad(20));
  await waitT(p5, 33); await snap("E_rack_33s", [8.3, 1.7, 120.6], -2.3, rad(-4)); await snap("E_gate_33s_p20", GATE, 0, rad(20));
  await waitT(p5, 45); await snap("E_gate_45s_p45", GATE, 0, rad(45));
  await waitT(p5, 61); await snap("E_gate_61s_p20", GATE, 0, rad(20)); await snap("E_gate_61s_p45", GATE, 0, rad(45));
  await waitT(p5, 64.5); await stand(p5, 90, [0, 1], 0.21); await p5.screenshot({ path: `${outDir}/E_tower_64s.png` }); shots.push("tower_64s");
  await waitPhase(p5, ["idle"], 40000);
  check("E 截图已出 (4K@150%, 默认密度 150%, 从点火台触发): 大门 抬头 45° / 20° 在 7 / 14 / 33 / 45 / 61 秒, 柳架点火近景 33 秒, 塔顶平视 64 秒", shots.length === 9, shots.join(" | "));
  await p5.context().close();
}

// ---------------------------------------------------------------------------------------------- F --
if (ONLY.has("F")) {
  if (!page.isClosed()) await page.context().close();
  const p6 = await openPage({ viewport: { width: 1280, height: 720 } }, false);
  await setS(p6, "bgmOn", false);
  await setS(p6, "fireworkShowDensity", 200);   // 最高密度 = 声音最密
  await setS(p6, "fireworkShowProgram", "kiku");
  await cam(p6, [-3.2 + 1.7, 0, 141], Math.PI / 2, 0.05);   // 站在大门点火台旁: 离最近的管十几米, 出膛声最近
  await p6.waitForTimeout(600);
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
  // 多录 0.3s 尾音再停。page.evaluate 没有超时: 录音器没停 / onstop 不来时 20s 后空手返回, 让下面报失败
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
  check("F0 整场录音 (站在点火台旁, 密度 200%): 点火成功, 脚本表全部出手", fired && an.launched === an.planned && an.launched > 1300 && an.phase === "idle", `出膛 ${an.launched}/${an.planned}`);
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
