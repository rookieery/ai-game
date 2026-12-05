// 无人机环验证 (烟花 v2.10, 2026-12-04 第四/五轮定调版):
//   整场只保留「火苗圆环」一种状态 (去掉斜刻度环与内圈白点): 进场方阵 → 顺时针扫开 → 铺满收拢成圆 → 9.9–11.3s 顺时针依次点火 →
//   闭合圆环 (187 簇, 统一半径 0.985R) · 火舌静止不动只随环逆时针转 (0.84°/秒) · 细碎火星沿重力尾平滑下落 (0.10 R/s, 环顶密环底疏, 右侧长尾) → 39.6s 熄灭。
// 用法: 起 dev server 后 GAME_URL=http://127.0.0.1:8790 node scripts/verify_fw_drones.mjs [输出目录]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { TOWER, FLOOR, EYE, TAU, installLib, openPage, closePage, stand, rig, setClip, projClip, frames, grabDiff, grabOn, an, fstat, med } from "./lib_fw_drones.mjs";

const outDir = process.argv[2] ?? "shots/fw_drones";
const ONLY = new Set((process.env.ONLY ?? "A,B,C,D,E,F").split(","));
const D = await import("../src/fx/fw_drones.js");
const cfg = D.DRONE_DEFAULTS, T = cfg.T, N = cfg.ticks;
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const f = (x, n = 3) => (Number.isFinite(x) ? +x.toFixed(n) : String(x));
const inR = (x, lo, hi) => x >= lo && x <= hi;
const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
const wrap = (d) => ((d + 540) % 360) - 180;
const spinAt = (t, spin = cfg.spin) => ((spin * Math.PI) / 180) * Math.max(0, t - T.ignite);
const setS = (pg, k, v) => pg.evaluate(([k, v]) => window.__settings.store.set(k, v), [k, v]);
const stats = (pg) => pg.evaluate(() => window.__game.fwDrones.stats());

const browser = await chromium.launch({ channel: "chrome" });
const { pg: page, errors, settled } = await openPage(browser);
await installLib(page);
const st0 = await stats(page);
console.log(`入园: 实例 ${st0.n} ${JSON.stringify(st0.byRole)} | 烟花两池已空 ${settled}`);

// ---------------------------------------------------------------------------------------------- A -- 接线与编队
if (ONLY.has("A")) {
  const a0 = await page.evaluate(() => {
    const g = window.__game, d = g.fwDrones;
    if (!d) return { has: false };
    const m = d.mesh.material, s = d.stats();
    return { has: true, exports: Object.keys(d), kids: d.group.children.map((o) => `${o.type}:${o.geometry?.isInstancedBufferGeometry ? "inst" : "other"}`),
      inst: d.mesh.geometry.instanceCount, n: s.n, byRole: s.byRole, vis: d.group.visible, active: s.active, drawing: s.drawing,
      blend: [m.blending, m.blendSrc, m.blendDst], dw: m.depthWrite, order: d.mesh.renderOrder, cull: d.mesh.frustumCulled, inScene: g.scene.children.includes(d.group) };
  });
  check("A1 接线: 1 个实例化网格 / 不加灯 / 纯加色 / 层序 -0.6 / 空闲不画",
    a0.has && a0.inScene && a0.kids.length === 1 && a0.kids[0] === "Mesh:inst" && a0.blend.join() === "5,201,201" && !a0.dw && a0.order === -0.6 && !a0.cull && !a0.vis && !a0.active && !a0.drawing,
    `子节点 ${a0.kids?.join(" ")} | 角色 ${JSON.stringify(a0.byRole)}`);
  const form = D.buildFormation(cfg);
  const fl = form.filter((p) => p.role === 11), sp = form.filter((p) => p.role === 3), dots = form.filter((p) => p.role === 0);
  const radii = fl.map((p) => Math.hypot(p.x, p.y));
  const gaps = fl.map((p, i) => wrap(deg(fl[(i + 1) % fl.length].th - p.th)));
  check("A2 闭合圆环 (无刻度环与内圈白点): 只有 role 0/3/11, 187 簇全部在同一半径 0.985R 上且等间距 1.925° (无缺口)",
    a0.byRole[1] === undefined && a0.byRole[2] === undefined && a0.byRole[10] === undefined && fl.length === N && dots.length === 2001 && sp.length > 1500 &&
    radii.every((r) => Math.abs(r - cfg.ringR) < 1e-12) && gaps.every((g) => Math.abs(g - 360 / N) < 1e-6),
    `火舌 ${fl.length} 簇, 半径 ${f(Math.min(...radii), 4)}–${f(Math.max(...radii), 4)}R, 火星槽 ${sp.length}`);
  const lay = await page.evaluate(([TOWER, FLOOR, EYE]) => {
    const d = window.__game.fwDrones;
    const noPlan = d.begin();
    const L = d.plan({ center: Math.PI / 2, tower: TOWER, eye: FLOOR + EYE });
    d.stop();
    return { noPlan, L };
  }, [TOWER, FLOOR, EYE]);
  check("A3 摆位 A: 没摆位 begin 返回 false; D=250m / elev=12° / rho=19.4° / R≈88.04m",
    lay.noPlan === false && lay.L.D === 250 && lay.L.elev === 12 && lay.L.rho === 19.4 && Math.abs(lay.L.R - 88.039) < 0.02,
    `R=${lay.L.R.toFixed(2)}m Hc=${lay.L.Hc.toFixed(2)}m`);
}

let geo = null;
if ([..."BCDEF"].some((k) => ONLY.has(k))) {
  await stand(page, 2.8);
  geo = await rig(page);
}

// ---------------------------------------------------------------------------------------------- B -- 时间线与闭合圆环
if (ONLY.has("B")) {
  const BB = { cx: cfg.block.cx, cy: cfg.block.cy, hx: cfg.block.hx + 0.03, hy: cfg.block.hy + 0.03 };
  const RG = async (t, c0 = 0.6) => { const d = await grabDiff(page, t, geo.clip); const r = await an(page, "regions", BB, 0.62, 1.08, c0, 12); return { ...r, sum: d.sum, max: d.max }; };
  const r05 = await RG(0.5), r6 = await RG(6), r98 = await RG(9.8), r104 = await RG(10.4), r20 = await RG(20), r32 = await RG(32), r40 = await RG(40);
  check("B1 进场 → 依次点火 → 保持 → 熄灭: 0.5s 在方阵内 → 6s 铺满盘心 → 9.8s 收成一圈亮点 → 10.4s 点火中 → 20/32s 稳定燃烧 → 40s 熄灭不画",
    r05.blockFrac >= 0.95 && r6.centerFrac >= 0.25 && r98.centerFrac <= 0.005 && r98.annFrac >= 0.99 &&
    r104.sum > r98.sum && r20.sum > 1.5 * r98.sum && Math.abs(r32.sum - r20.sum) / r20.sum < 0.15 && r40.sum <= 0.02 * r32.sum && (await stats(page)).drawing === false,
    `sum: 9.8s ${(r98.sum / 1e6).toFixed(2)}M → 10.4s ${(r104.sum / 1e6).toFixed(2)}M → 20s ${(r20.sum / 1e6).toFixed(2)}M → 32s ${(r32.sum / 1e6).toFixed(2)}M → 40s ${r40.sum}`);
  await grabDiff(page, 32, geo.clip);
  const sec = await an(page, "sectors", 0.94, 1.04);
  check("B2 闭合圆环 (32s 像素): 24 个 15° 扇区环缘全部亮起 (含右侧 3 点钟位, 最低 ≥ 160), 盘心 (r ≤ 0.60R) 为黑",
    Math.min(...sec) >= 160 && r32.centerFrac <= 0.002,
    `24 扇区最小 ${Math.min(...sec)}, 右侧 0°=${sec[0]} / 345°=${sec[23]}, 盘心占比 ${(r32.centerFrac * 100).toFixed(3)}%`);
}

// ---------------------------------------------------------------------------------------------- C -- 旋转与火舌静止
if (ONLY.has("C")) {
  const GC = [0.96, 1.02, 24, 720];
  await grabDiff(page, 20, geo.clip);
  await page.evaluate((GC) => { window.__gA = window.__an.grid(...GC); }, GC);
  await grabDiff(page, 20.6, geo.clip);
  const rc = await page.evaluate((GC) => window.__an.rotCorr(window.__gA, window.__an.grid(...GC), GC[2], GC[3], -0.8, 0.8, 0.02), GC);
  const want = cfg.spin * 0.6;
  check("C1 整环缓慢逆时针旋转: 20s→20.6s (避开半周期 0.96° 混叠) 旋转相关峰在 +0.50° (±0.2°)",
    Math.abs(rc.phi - want) <= 0.2 && rc.best >= 0.4, `峰 ${rc.phi}° 相关 ${rc.best}`);
  // 关掉转动后, 火舌上半段 (不含底部刚出生的火星) 完全静止
  await page.evaluate(() => window.__game.fwDrones.setTune({ spin: 0 }));
  const clip = await setClip(page, 0, 0.99, 0.35, 0.08), hs = [];
  for (let k = 0; k < N; k++) { const th = (TAU * k) / N + Math.PI / N; if (th > 1.25 && th < 1.89) hs.push([cfg.ringR * Math.cos(th), cfg.ringR * Math.sin(th)]); }
  const W = (await projClip(page, hs)).map(([x, y]) => ({ x: x - 6, y: y - 12, w: 12, h: 10 }));
  const white = [];
  for (let i = 0; i < 12; i++) { await grabOn(page, 32 + i / 60, clip); white.push((await page.evaluate(([W]) => window.__an.windows(window.__im, W, 200, 200), [W])).reduce((a, w) => a + w.white, 0)); }
  await page.evaluate((spin) => window.__game.fwDrones.setTune({ spin }), cfg.spin);
  check("C2 火舌静止不抖 (关掉转动后连续 12 帧): 环顶火舌上半段白像素数稳定 (极差 ≤ 2)",
    Math.max(...white) - Math.min(...white) <= 2 && white[0] > 100, `白像素数 ${white[0]}…${white[11]} (极差 ${Math.max(...white) - Math.min(...white)})`);
}

// ---------------------------------------------------------------------------------------------- D -- 设置与亮度
if (ONLY.has("D")) {
  const sums = [];
  for (const v of [100, 200, 0]) {
    await setS(page, "fireworkBright", v);
    const b = (await stats(page)).bright, d = await grabDiff(page, 32, geo.clip);
    sums.push([v, b, d.sum]);
  }
  await setS(page, "fireworkBright", 100);
  check("D1 跟着设置「烟花亮度」: 100% ×1 / 200% ×2 (差值和更高) / 0% 全灭",
    sums[0][1] === 1 && sums[1][1] === 2 && sums[2][1] === 0 && sums[1][2] > sums[0][2] && sums[2][2] <= 0.02 * sums[0][2],
    sums.map(([v, b, s]) => `${v}%:${(s / 1e6).toFixed(2)}M`).join(" | "));
}

// ---------------------------------------------------------------------------------------------- E -- 4K@150% 性能与 draw call
if (ONLY.has("E")) {
  const tg = (kind) => page.evaluate((kind) => new Promise((resolve) => {
    const g = window.__game, d = g.fwDrones, info = g.renderer.info;
    window.__dCpu = 0; window.__dN = 0;
    if (!window.__dWrap) { const orig = d.update; window.__dWrap = true; d.update = (a) => { const s = performance.now(); orig(a); window.__dCpu += performance.now() - s; window.__dN++; }; }
    info.autoReset = false;
    d.begin();
    if (kind === "off40") d.setTime(40); else { d.setTime(20); d.resume(); }
    const rec = { on: { dt: [] }, off: { dt: [] }, slow: 0, jumpCalls: [], jumpTris: [] };
    let state = true, lastSeg = 0, segFrames = 0, last = performance.now(), prev = null;
    const t0 = last, SEG = 300, WARM = 300;
    d.show(true);
    const tick = (now) => {
      const dd = now - last; last = now; const el = now - t0; segFrames++;
      if (el > WARM && segFrames > 3) {
        (state ? rec.on : rec.off).dt.push(dd);
        if (state && dd > 9) rec.slow++;
        if (prev && prev.state !== state) { const sg = state ? 1 : -1; rec.jumpCalls.push(sg * (info.render.calls - prev.calls)); rec.jumpTris.push(sg * (info.render.triangles - prev.tris)); }
        prev = { state, calls: info.render.calls, tris: info.render.triangles };
      }
      info.reset();
      if (el - lastSeg >= SEG) { lastSeg = el; segFrames = 0; if (el > WARM) { state = !state; d.show(state); } }
      if (el < WARM + 14 * SEG) requestAnimationFrame(tick);
      else { info.autoReset = true; resolve({ ...rec, cpu: window.__dCpu / Math.max(1, window.__dN) }); }
    };
    requestAnimationFrame(tick);
  }), kind);
  const b = await tg("burn"), o40 = await tg("off40");
  const off = fstat(b.off.dt), on = fstat(b.on.dt), n = (await stats(page)).n;
  const envOk = off.p95 <= 7.35 && off.max <= 12;
  check("E0 测量环境: 空场 4K@150% 帧间隔平稳 (p95 ≤ 7.35ms, max ≤ 12ms)", envOk, `空场 avg ${off.avg.toFixed(2)} / p95 ${off.p95.toFixed(2)} / max ${off.max.toFixed(1)}ms`);
  check("E1 4K@150% 不掉帧 + 只多 1 个 draw call + CPU ≤ 0.05ms + 熄灭后 0 draw call",
    envOk && on.avg <= off.avg + 0.25 && b.slow <= Math.max(3, 0.005 * on.n) && Math.abs(med(b.jumpCalls) - 1) <= 0.001 && Math.abs(med(b.jumpTris) - 2 * n) <= 2 && b.cpu <= 0.05 && med(o40.jumpCalls) === 0,
    `开着 avg ${on.avg.toFixed(2)}ms, >9ms ${b.slow}/${on.n} | draw call 差 ${f(med(b.jumpCalls), 2)} | 三角面差 ${f(med(b.jumpTris), 0)}/${2 * n} | CPU ${b.cpu.toFixed(4)}ms | 40s 差 ${f(med(o40.jumpCalls), 2)}`);
}

// ---------------------------------------------------------------------------------------------- F -- 截图
if (ONLY.has("F")) {
  for (const [name, t] of [["ignite_10.4", 10.4], ["burn_32", 32]]) {
    await page.evaluate((t) => { const d = window.__game.fwDrones; if (!d.stats().active) d.begin(); d.setTime(t); }, t);
    await frames(page, 3);
    await page.screenshot({ path: `${outDir}/F_${name}.png` });
  }
  check("F 4K@150% 截图已出", true, outDir);
}

check("全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
await closePage(page);
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} 通过${failed ? `, ${failed} 项失败` : ""}`);
process.exit(failed ? 1 : 0);
