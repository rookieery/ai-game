// 无人机环验证 (烟花 v2.10 第 1 期, 2026-12-04; 画面是 2026-12-03 第 0 期沙盒三轮定调的结果): 接线与编队 / 成形后的画面 / 时间线 / 转动 / 换装态 / 变色与设置 / 4K 开销 / 截图
//   A 接线与编队   main.js 建了实例、空闲时整组不画 (1 个实例化网格、纯加色、不加灯) / 实例数与角色计数 / 编队几何 (数值: 刻度共轴、内圈都在环带里、彗星头朝上尾朝下) /
//                 进场编排 (方阵 → 顺时针出发次序) / 摆位 (离塔轴 250m、半径 88m、环心高出眼位 53m, 竖直面正对塔; 没摆位不亮)
//   B 成形后 (像素) 环缘刻度 187 根、间距 1.925°, 外面是黑的 / 刻度倾角 33° 朝逆时针、不随环的转动变 (12 / 15 / 30 秒各量一遍) / 亮划长短宽窄 / 内圈三环与黑的盘心 /
//                 彩珠逐颗取色 (八成有彩色) 、亮划是奶白 / 亮点都在环缘带里、各方位均匀 / 时钟定格的两张一模一样
//   C 时间线 (像素) 进场: 方阵按网格次序点亮 → 顺时针沿环扫开 → 铺满盘面 → 收到位 / 点火: 亮划外梢钉住、向里长 / 31.08 秒一瞬换装 / 39.6 秒起熄灭、熄完不再画
//   D 转动 (像素)   成形后 12→30 秒画面逆时针转 15.1° (内圈点形的旋转相关); 关掉转动时 0°; 换装后也在转
//   E 换装态 (像素) 重力规则 (用户 2026-12-03: 任何方位火苗尾都朝下): 12 个方位 × 2 个时刻, 火苗体压在中心上、火星尾的重心在下方 0.04R 以外、与竖直夹角 ≤ 35° /
//                 火苗逐帧在跳、成形后的亮划不跳
//   F 变色与设置   彩珠约 10 次/秒变色 (调成 0 时不变) / 跟着「烟花亮度」/ 换窗口大小对应的视角不变 / 默认夜色 (100%) 下每个方向的环缘都读得出
//   G 4K@150%      开着不掉帧、只多 1 个 draw call、update 的 CPU 耗时
//   H 截图
// 像素判据: 夜色调到 10%、辉光 0 (与沙盒定调的板子同一底子), 按住天穹时钟, 拍「有 − 无」差值图 (只留无人机自己的光); 相机在环心下方 12° 往上看,
//   环在画面里是「上短下长」的椭圆, 一律经环平面 → 画面的投影取样 (lib_fw_drones.mjs), 不按正圆。夜色 100% 的可读性单列一项 (F5)。
// 用法: 起 dev server 后 GAME_URL=http://127.0.0.1:8765 node scripts/verify_fw_drones.mjs [输出目录]      ONLY=A,…,H 单段, 全跑约 5 分钟
// 变异 (验证判据咬得住; 都不改仓库里的文件, 只用 page.route 拦下 dev 服务器吐出的模块改几处; 配合 ONLY):
//   MUT=notilt (刻度不倾斜 → B3) | cw (顺时针转 → D2) | nospin (不转 → D2) | tailup (尾巴朝上 → E1) | fewticks (150 根 → B2) | noswitch (不换装 → C5) |
//   noflick (火苗不跳 → E2) | thinbar (亮划宽度 1 → B4 / F3) | twk0 (彩珠不变色 → F1) | noinner (没有内圈 → B5) | midgrow (亮划从中间长, 外梢不钉住 → C4) |
//   ccw (进场逆时针扫 → C2) | noslider (不跟「烟花亮度」→ F2) | oldshift (亮划生长时位移翻倍 —— 沙盒带过来的 bug → C4)
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { BASE_URL, TOWER, FLOOR, EYE, TAU, installLib, openPage, closePage, stand, rig, setClip, projClip, shot, frames, grabDiff, grabOn, an, fstat, med, q } from "./lib_fw_drones.mjs";

const outDir = process.argv[2] ?? "shots/fw_drones";
const ONLY = new Set((process.env.ONLY ?? "A,B,C,D,E,F,G,H").split(","));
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
const allIn = (arr, lo, hi) => arr.every((x) => inR(x, lo, hi));
const pct = (a, b) => a / Math.max(1e-9, b);

// ---- 与模块同一套的编队数学 (Node 侧算期望位置; 环平面坐标, u 右 / v 上, 环半径 R 为单位) ----
const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
const wrap = (d) => ((d + 540) % 360) - 180;
const spinAt = (t, spin = cfg.spin) => ((spin * Math.PI) / 180) * Math.max(0, t - T.ignite);
const cometDirDeg = (th) => {   // 与顶点着色器里的 cometDirDeg 同式
  const a = (((deg(th) - 15) % 360) + 360) % 360, u = a / 30, i0 = Math.floor(u) % 12, i1 = (i0 + 1) % 12, fr = u - Math.floor(u);
  return D.COMET_DIR[i0] + (D.COMET_DIR[i1] - D.COMET_DIR[i0]) * (0.5 - 0.5 * Math.cos(Math.PI * fr));
};
const rot = ([x, y], sp) => [x * Math.cos(sp) - y * Math.sin(sp), x * Math.sin(sp) + y * Math.cos(sp)];
// 第 k 簇彗星在时刻 t: 中心、画面方位、尾巴朝向 (度; 270 = 竖直向下)。sep = 与相邻彗星的尾轴在横向隔多远 (靠得近的方位窗口要开窄)
const cometAt = (k, t, spin = cfg.spin) => {
  const th0 = (TAU * k) / N + Math.PI / N, rc = th0 > Math.PI * 1.11 && th0 < Math.PI * 1.89 ? 0.95 : 0.975, th = th0 + spinAt(t, spin), meas = cometDirDeg(th), pt = 270 + (meas - 90) * cfg.leanTail;
  return { u: rc * Math.cos(th), v: rc * Math.sin(th), th: ((deg(th) % 360) + 360) % 360, pt, rc, sep: ((TAU * rc) / N) * Math.abs(Math.sin(rad(pt - deg(th) - 90))) };
};
const AZ = [15, 45, 75, 105, 135, 165, 195, 225, 255, 285, 315, 345];   // 朝向表的 12 档中心
const cometList = (t, spin = cfg.spin) => AZ.map((phi) => {
  let best = null;
  for (let k = 0; k < N; k++) { const c = cometAt(k, t, spin), d = Math.abs(wrap(c.th - phi)); if (!best || d < best.d) best = { d, c }; }
  return { phi, u: best.c.u, v: best.c.v, pt: best.c.pt, half: Math.min(0.014, 0.42 * best.c.sep) };
});
// 第 k 根刻度的第 m 颗彩珠在时刻 t 的位置
const beadAt = (k, m, t, spin = cfg.spin) => {
  const th0 = (TAU * k) / N, ax = th0 + rad(cfg.tilt), s = cfg.bright * cfg.beadStep + (m + 0.6) * cfg.tailStep;
  return rot([cfg.tipR * Math.cos(th0) - Math.cos(ax) * s, cfg.tipR * Math.sin(th0) - Math.sin(ax) * s], spinAt(t, spin));
};
const setS = (pg, k, v) => pg.evaluate(([k, v]) => window.__settings.store.set(k, v), [k, v]);
const stats = (pg) => pg.evaluate(() => window.__game.fwDrones.stats());

// 变异: [原文, 替换] 逐对替换 dev 服务器吐出的 fw_drones.js (见文件头的用法)
const MUTS = {
  notilt: [["tilt: 33,", "tilt: 0,"]],
  cw: [["spin: 0.84,", "spin: -0.84,"]],
  nospin: [["spin: 0.84,", "spin: 0,"]],
  tailup: [["pt = radians(270.0 + (meas - 90.0) * uLeanT);", "pt = radians(90.0 + (meas - 90.0) * uLeanT);"]],
  fewticks: [["ticks: 187,", "ticks: 150,"]],
  noswitch: [["switch: 31.08,", "switch: 99,"]],
  noflick: [["flick: 15, spark: 14,", "flick: 0, spark: 0,"], ["floor(vTime * 5.0)", "0.0"], ["floor(vTime * 6.0)", "0.0"]],
  thinbar: [["barW: 3.9,", "barW: 1.0,"]],
  twk0: [["twinkle: 10,", "twinkle: 0,"]],
  noinner: [["rings: [0.910, 0.815, 0.712],", "rings: [],"]],
  midgrow: [["vec2 qr = vLocal + vec2(shape > 0.5 ? shiftPx : 0.0, 0.0);", "vec2 qr = vLocal + vec2(shape > 0.5 ? 0.5 * shiftPx : 0.0, 0.0);"]],
  ccw: [["const dcwOf = (p, th0) => ((th0 - p.th) % TAU + TAU) % TAU;", "const dcwOf = (p, th0) => ((p.th - th0) % TAU + TAU) % TAU;"]],
  noslider: [["uni.uBright.value = Math.min(2, Math.max(0, (s.fireworkBright ?? 100) / 100)); }", "uni.uBright.value = 1; }"]],
  oldshift: [["float x = vLocal.x, y = vLocal.y, hl = vForm.w;", "float x = vLocal.x - vForm.z, y = vLocal.y, hl = vForm.w;"]],
};
if (process.env.MUT && !MUTS[process.env.MUT]) throw new Error(`没有这个变异: ${process.env.MUT}`);

const mutate = process.env.MUT ? MUTS[process.env.MUT] : null;
const browser = await chromium.launch({ channel: "chrome" });
const { pg: page, errors, settled } = await openPage(browser, {}, { mutate });
await installLib(page);
const st0 = await stats(page);
console.log(`入园: 实例 ${st0.n} ${JSON.stringify(st0.byRole)} | 烟花两池已空 ${settled}`);

// ---------------------------------------------------------------------------------------------- A --
if (ONLY.has("A")) {
  const a0 = await page.evaluate(() => {
    const g = window.__game, d = g.fwDrones;
    if (!d) return { has: false };
    const m = d.mesh.material, s = d.stats();
    return { has: true, exports: Object.keys(d), kids: d.group.children.map((o) => `${o.type}${o.isMesh ? ":Mesh" : ""}${o.geometry?.isInstancedBufferGeometry ? ":inst" : ""}${o.isLight ? ":light" : ""}`),
      inst: d.mesh.geometry.instanceCount, n: s.n, byRole: s.byRole, vis: d.group.visible, active: s.active, drawing: s.drawing, phase: s.phase,
      blend: [m.blending, m.blendSrc, m.blendDst], dw: m.depthWrite, order: d.mesh.renderOrder, cull: d.mesh.frustumCulled, inScene: g.scene.children.includes(d.group) };
  });
  check("A1 接线: main.js 建了 fw_drones 并挂进场景 (window.__game.fwDrones); 整组只有一个实例化网格 (1 个 draw call 的料), 不加灯; 纯加色、不写深度; 层序 -0.6 (星空之后、漂雾的烟团之前); 不做视锥剔除 (位置在着色器里算); 空闲时整组不画",
    a0.has && a0.inScene && a0.kids.length === 1 && a0.kids[0] === "Mesh:Mesh:inst" && a0.blend.join() === "5,201,201" && a0.dw === false && a0.order === -0.6 && a0.cull === false && a0.vis === false && a0.active === false && a0.drawing === false,
    a0.has ? `子节点 ${a0.kids.join(" ")} | 混合 ${a0.blend.join(",")} | 层序 ${a0.order} | 可见 ${a0.vis} | 导出 ${a0.exports.join(",")}` : "没有 fwDrones");
  const need = ["plan", "begin", "stop", "setTime", "resume", "show", "update", "applySettings", "setTune", "stats", "group", "mesh", "cfg"];
  check("A1b 接口齐全 (第 2 期的大秀外壳要靠它们接入): plan / begin / stop / setTime / resume / show / update / applySettings / setTune / stats", a0.has && need.every((k) => a0.exports.includes(k)));
  const roles = a0.byRole ?? {}, sumRoles = Object.values(roles).reduce((x, y) => x + y, 0);
  check("A2 实例数 = 角色计数之和, 且就是网格的 instanceCount; 亮划灯位 187 × 6、亮划条 187、彗星火苗 187; 彩珠每根刻度 2–4 颗、尾珠每簇 7–9 颗、内圈白点 250–400",
    a0.inst === a0.n && a0.n === sumRoles && roles[0] === 1122 && roles[10] === 187 && roles[11] === 187 && inR(roles[1], 374, 748) && inR(roles[3], 1309, 1683) && inR(roles[2], 250, 400),
    `实例 ${a0.n} = ${JSON.stringify(roles)}`);
  // 编队几何 (数值, 直接读 buildFormation)
  const form = D.buildFormation(cfg), form2 = D.buildFormation(cfg), tiltR = rad(cfg.tilt);
  const lineErr = [], gaps = [], crossZ = [], tipRs = [];
  for (let k = 0; k < N; k++) {
    const th = (TAU * k) / N, ax = th + tiltR, dx = Math.cos(ax), dy = Math.sin(ax), Q = [cfg.tipR * Math.cos(th), cfg.tipR * Math.sin(th)];
    const q = form.filter((p) => p.k === k && (p.role === 0 || p.role === 1 || p.role === 10)), b = q.filter((p) => p.role === 0).sort((u, v) => u.j - v.j);
    for (const p of q) lineErr.push(Math.abs((p.x - Q[0]) * dy - (p.y - Q[1]) * dx));     // 到刻度轴 (过外梢灯位、朝逆时针偏 tilt) 的垂距
    for (let j = 1; j < b.length; j++) gaps.push(Math.hypot(b[j].x - b[j - 1].x, b[j].y - b[j - 1].y));
    crossZ.push(Math.cos(th) * dy - Math.sin(th) * dx);                                   // 径向 × 刻度方向: 正 = 朝逆时针偏
    tipRs.push(Math.hypot(b[0].x, b[0].y));
  }
  check("A3 编队几何: 187 根刻度沿圆周等分, 每根 = 6 个灯位 + 2–4 颗彩珠 + 1 根条, 全在同一条刻度轴上 (垂距 < 1e-12); 轴过半径 1.029R 的外梢灯位、相对半径方向朝逆时针偏 33°; 灯位间距 0.0134R; 同一个 seed 两次生成逐项相同",
    lineErr.length === roles[0] + roles[1] + roles[10] && Math.max(...lineErr) < 1e-12 && allIn(tipRs, cfg.tipR - 1e-12, cfg.tipR + 1e-12) && allIn(gaps, cfg.beadStep - 1e-12, cfg.beadStep + 1e-12) &&
      allIn(crossZ, Math.sin(tiltR) - 1e-12, Math.sin(tiltR) + 1e-12) && JSON.stringify(form) === JSON.stringify(form2),
    `垂距最大 ${Math.max(...lineErr).toExponential(1)}, 灯位间距 ${Math.min(...gaps).toFixed(5)}–${Math.max(...gaps).toFixed(5)}, 外梢半径 ${Math.min(...tipRs).toFixed(6)}–${Math.max(...tipRs).toFixed(6)}`);
  const inner = form.filter((p) => p.role === 2), rr = inner.map((p) => Math.hypot(p.x, p.y));
  const perRing = cfg.rings.map((g) => inner.filter((p) => Math.abs(Math.hypot(p.x, p.y) - g) < cfg.band / 2).length);
  const nn = inner.map((p) => Math.min(...inner.map((o) => (o === p ? 9 : Math.hypot(o.x - p.x, o.y - p.y)))));
  check("A4 内圈白点: 全部落在三条环带里 (半径 0.910 / 0.815 / 0.712R, 带宽 0.034R), 每条环带至少 60 颗; 盘心 (r < 0.66R) 没有; 最近邻间距的中位 ≈ 网格的横向间距 0.026R (成对的点)",
    rr.every((r) => cfg.rings.some((g) => Math.abs(r - g) < cfg.band / 2)) && perRing.every((c) => c >= 60) && Math.min(...rr) > 0.66 && inR(med(nn), 0.02, 0.032),
    `每条环带 ${perRing.join(" / ")} 共 ${inner.length} 颗, r ${Math.min(...rr).toFixed(3)}–${Math.max(...rr).toFixed(3)}, 最近邻中位 ${f(med(nn), 4)}R`);
  const fl = form.filter((p) => p.role === 11), tb = form.filter((p) => p.role === 3);
  const halfOff = fl.map((p) => p.th - (TAU * p.k) / N), frr = fl.map((p) => Math.hypot(p.x, p.y)), tails = fl.map((p) => tb.filter((o) => o.k === p.k).length);
  const anchored = tb.every((o) => { const c = fl.find((p) => p.k === o.k); return c && c.x === o.x && c.y === o.y; });
  let minUp = 9, maxDown = -9, leanOk = true, kTop = 0, kBot = 0;
  for (let d = 0; d < 360; d += 0.25) {
    const meas = cometDirDeg(rad(d)), head = 90 + (meas - 90) * cfg.leanHead, tail = 270 + (meas - 90) * cfg.leanTail;
    minUp = Math.min(minUp, Math.sin(rad(head))); maxDown = Math.max(maxDown, Math.sin(rad(tail)));
    if (d >= 30 && d <= 150) { kTop++; if (head <= 92) leanOk = false; }      // 上半圈: 头偏左 (大于 90°)
    if (d >= 210 && d <= 330) { kBot++; if (head >= 88) leanOk = false; }     // 下半圈: 头偏右 (小于 90°)
  }
  check("A5 彗星刻度 (数值): 187 簇, 与 A 的刻度错开半格 (换装的一瞬不会原地硬切), 在半径 0.95 / 0.975R 上; 每簇 7–9 颗尾珠、尾珠的锚点就是火苗中心; 绕一圈 1440 个方位上头都朝上 (竖直分量 ≥ 0.80)、尾都朝下 (≤ −0.85, 即与竖直夹角 ≤ 27°), 上半圈头偏左、下半圈偏右",
    fl.length === 187 && allIn(halfOff, Math.PI / N - 1e-12, Math.PI / N + 1e-12) && frr.every((r) => Math.abs(r - 0.95) < 1e-12 || Math.abs(r - 0.975) < 1e-12) && allIn(tails, 7, 9) && anchored && minUp >= 0.8 && maxDown <= -0.85 && leanOk && kTop > 0 && kBot > 0,
    `头的竖直分量最小 ${f(minUp)}, 尾的最大 ${f(maxDown)}, 尾珠每簇 ${Math.min(...tails)}–${Math.max(...tails)} 颗`);
  const cp = D.buildFormation(cfg);
  D.choreograph(cp, cfg);
  const B = cfg.block, sw = cp.filter((p) => p.role < 2.5), thS = Math.atan2(B.cy, B.cx);
  const inBlock = sw.every((p) => Math.abs(p.x0 - B.cx) <= B.hx + 0.004 && Math.abs(p.y0 - B.cy) <= B.hy + 0.004);
  const timesOk = sw.every((p) => inR(p.leave, T.sweep0, T.sweep1 + 1e-12) && p.on >= 0 && p.on <= p.leave + 1e-12 && p.arrive >= Math.max(T.conv0, p.leave + T.move0 + T.settle) - 1e-12 && p.arrive + T.move1 <= T.conv1 + 1e-9);
  const byLeave = [...sw].sort((a, b) => a.leave - b.leave), dcw = byLeave.map((p) => ((thS - p.th) % TAU + TAU) % TAU);   // 从方阵出发顺时针走到终位的路程
  let inv = 0;
  for (let i = 1; i < dcw.length; i++) if (dcw[i] < dcw[i - 1] - 0.02) inv++;
  check("A6 进场编排 (数值): 每颗进场的点都从方阵框里的格位出发; 出发时刻在 0.6–3.3 秒内、点亮不晚于出发; 先走的是顺时针路程近的 (按出发时刻排好后路程不回头, 逆序 0 处); 最晚 9.9 秒全部到位",
    sw.length === roles[0] + roles[1] + roles[2] && inBlock && timesOk && inv === 0, `${sw.length} 颗, 逆序 ${inv}, 出发 ${Math.min(...sw.map((p) => p.leave)).toFixed(2)}–${Math.max(...sw.map((p) => p.leave)).toFixed(2)} s`);
  const lay = await page.evaluate(([TOWER, FLOOR, EYE]) => {
    const g = window.__game, d = g.fwDrones, V = g.camera.position.constructor, out = [];
    const began = d.begin();                                   // 还没摆位: 不亮
    const noPlan = { began, vis: d.group.visible, drawing: d.stats().drawing };
    for (const az of [90, 0, 200, 90]) {
      const c = (az * Math.PI) / 180, L = d.plan({ center: c, tower: TOWER, eye: FLOOR + EYE }), e = d.group.matrix.elements;
      const ax = new V(e[0], e[1], e[2]), ay = new V(e[4], e[5], e[6]), azv = new V(e[8], e[9], e[10]), pos = new V(e[12], e[13], e[14]), toTower = new V(TOWER.x - pos.x, 0, TOWER.z - pos.z).normalize(), zn = azv.clone().normalize(), xn = ax.clone().normalize();
      out.push({ az, D: L.D, elev: L.elev, rho: L.rho, R: L.R, dh: L.Hc - (FLOOR + EYE), hDist: Math.hypot(pos.x - TOWER.x, pos.z - TOWER.z), len: [ax.length(), ay.length(), azv.length()], horiz: Math.abs(ax.y) + Math.abs(azv.y),
        up: ay.y / ay.length(), ortho: ax.dot(azv), facing: zn.dot(toTower), right: xn.dot(new V(-Math.sin(c), 0, Math.cos(c))), bottom: L.Hc - L.R, centerAz: (Math.atan2(pos.z - TOWER.z, pos.x - TOWER.x) * 180) / Math.PI });
    }
    d.stop();
    return { noPlan, out };
  }, [TOWER, FLOOR, EYE]);
  const L = lay.out;
  check("A7 摆位: 没摆位就 begin 不亮 (返回 false); 环心在塔轴外 250m、方位 = 给的视线方向 (三个方位各摆一次); 角半径 19.4° → 半径 88.0m; 环心高出眼位 D·tan12° = 53.1m (环底高出环廊地面约 6.8m, 压在地平线上); 竖直面正对塔 (x 轴 = 观众看到的右、y 轴竖直、z 轴指向塔); 三个轴等长 (不拉伸)",
    lay.noPlan.began === false && lay.noPlan.vis === false && lay.noPlan.drawing === false && L.length === 4 && L.every((x) => x.D === 250 && x.elev === 12 && x.rho === 19.4 && Math.abs(x.R - 88.039) < 0.01 && Math.abs(x.dh - 250 * Math.tan(rad(12))) < 0.01 &&
      Math.abs(x.hDist - 250) < 1e-6 && Math.abs(wrap(x.centerAz - x.az)) < 1e-6 && x.len.every((v) => Math.abs(v - x.R) < 1e-6) && x.horiz < 1e-9 && Math.abs(x.up - 1) < 1e-12 && Math.abs(x.ortho) < 1e-9 && x.facing > 0.999999 && x.right > 0.999999 && inR(x.bottom, 5, 9)),
    `半径 ${L[0].R.toFixed(2)}m, 环心高出眼位 ${L[0].dh.toFixed(2)}m, 环底离地 ${L[0].bottom.toFixed(2)}m, 指向塔 ${L.map((x) => x.facing.toFixed(6)).join(" ")}`);
  const spun = [];
  for (const t of [5, 9.9, 20.9, 31, 39]) spun.push([t, (await page.evaluate((t) => { const d = window.__game.fwDrones; d.begin(); const s0 = d.setTime(t), s = d.stats(); d.stop(); return s.spinDeg; }, t))]);
  check("A8 时钟 → 转角: 点火 (9.9 秒) 之前不转, 之后 0.84°/秒 (视频实测成形后 0.82、换装后 0.86)", spun.every(([t, v]) => Math.abs(v - cfg.spin * Math.max(0, t - T.ignite)) < 0.01), spun.map(([t, v]) => `${t}s→${v}°`).join(" "));
}

// 像素段共用的取证台: 站上环廊南侧朝南、微抬头 2.8° (视频构图), 冻结相机、按住天穹时钟、摆位
let geo = null;
if ([..."BCDEFGH"].some((k) => ONLY.has(k))) {
  await stand(page, 2.8);
  geo = await rig(page);
  console.log(`取证台: 环心 (${geo.css.cx}, ${geo.css.cy}) CSS px, 半径 横 ${geo.css.Rx} / 竖 ${geo.css.Ry} CSS px (上短下长是透视), 裁剪框 ${JSON.stringify(geo.clip)}`);
}
// 「白像素沿刻度轴的范围」: 每根刻度从外梢灯位 (s = 0) 沿刻度轴向里, 三个通道都 ≥ 200 的最外 / 最里位置 (R); 只扫到 s = 0.082 (再往里是彩珠)
const growExt = async (t) => {
  const r = await page.evaluate(([spin, tipR, tilt]) => {
    const out = [];
    for (let k = 0; k < 187; k++) {
      const th = ((2 * Math.PI * k) / 187) + spin, ax = th + tilt, ux = -Math.cos(ax), uy = -Math.sin(ax), qx = tipR * Math.cos(th), qy = tipR * Math.sin(th);
      let sIn = -9, sOut = 9, n = 0;
      for (let s = -0.012; s <= 0.082; s += 0.00025) for (let o = -0.003; o <= 0.0031; o += 0.0015) {
        const c = window.__an.rgb(qx + ux * s - uy * o, qy + uy * s + ux * o);
        if (c[0] >= 200 && c[1] >= 200 && c[2] >= 200) { n++; if (s > sIn) sIn = s; if (s < sOut) sOut = s; }
      }
      if (n >= 3) out.push([sOut, sIn]);
    }
    return out;
  }, [spinAt(t), cfg.tipR, rad(cfg.tilt)]);
  return { n: r.length, sOut: med(r.map((p) => p[0])), sIn: med(r.map((p) => p[1])) };
};

// ---------------------------------------------------------------------------------------------- B --
if (ONLY.has("B")) {
  const d15 = await grabDiff(page, 15, geo.clip);
  const tk = await an(page, "ticks", 1.0);
  const gaps = tk.th.map((x, i) => (((tk.th[(i + 1) % tk.th.length] - x) % 360) + 360) % 360);
  check("B2 环缘刻度: 半径 R 的圆上数出 187 根 (每根刻度穿过这个圆一次), 相邻间距 1.925° (1.7–2.2°), 每根都比两侧的谷底高出 150 以上",
    tk.n === N && inR(med(gaps), 1.85, 2.0) && Math.min(...gaps) > 1.7 && Math.max(...gaps) < 2.2 && Math.min(...tk.prom) >= 150,
    `${tk.n} 根, 间距 ${f(med(gaps))}° [${f(Math.min(...gaps))} … ${f(Math.max(...gaps))}], 凸出高度最小 ${Math.min(...tk.prom)}`);
  const outer = await an(page, "ringProfile", 1.06, 1.12, 61, 1440);
  check("B1 环缘的位置与大小: 刻度都在「投影到画面的 R 圆」上 (B2), 环缘亮划的光晕到 1.045R 为止 —— 1.06R 以外是黑的 (环心 / 半径按摆位投影; 差值和 1.9M 上下)", Math.max(...outer.p) <= 3 && d15.sum > 1.5e7 && d15.max > 235,
    `1.06–1.12R 的径向剖面最大 ${f(Math.max(...outer.p), 2)}, 差值总和 ${(d15.sum / 1e6).toFixed(2)}M, 峰值 ${d15.max}`);
  const tl = await an(page, "tilts", tk.th, 0.972, 1.02);
  const bs = await an(page, "bars", tk.th, tl);
  check("B4 亮划: 核心长 (85% 峰高) 0.062–0.074R (视频 0.067R)、核心宽 4.5–7.5 设备像素 (名义 3.9 CSS px × 1.5 = 5.85, 胶囊边缘略软); 连光晕算半高全宽: 长 0.070–0.090R、宽 9.5–13.5 像素",
    inR(med(bs.map((b) => b.lenCore)), 0.062, 0.074) && inR(med(bs.map((b) => b.widCore)), 4.5, 7.5) && inR(med(bs.map((b) => b.len)), 0.07, 0.09) && inR(med(bs.map((b) => b.wid)), 9.5, 13.5),
    `核心长 ${f(med(bs.map((b) => b.lenCore)), 4)}R 宽 ${f(med(bs.map((b) => b.widCore)), 2)}px | 含光晕 长 ${f(med(bs.map((b) => b.len)), 4)}R 宽 ${f(med(bs.map((b) => b.wid)), 2)}px | 峰值 ${f(med(bs.map((b) => b.pk)), 0)}`);
  const medT = med(tl), near = tl.filter((x) => Math.abs(x - medT) <= 3).length / tl.length;
  const later = [];
  for (const t of [12, 30]) { await grabDiff(page, t, geo.clip); const k2 = await an(page, "ticks", 1.0); const t2 = await an(page, "tilts", k2.th, 0.972, 1.02); later.push([t, k2.n, med(t2)]); }
  check("B3 刻度倾角: 每根刻度相对半径方向朝逆时针偏 (沿刻度向外走方位角增大), 量到的局部倾角中位 31–35° (名义 33°), 95% 的刻度在中位 ±3° 内、全部同号; 环在转, 倾角不随之变 (12 / 30 秒与 15 秒相差 ≤ 0.6°, 仍数出 187 根)",
    inR(medT, 31, 35) && near >= 0.95 && tl.every((x) => x > 0) && later.every(([, n2, m2]) => n2 === N && Math.abs(m2 - medT) <= 0.6),
    `15s 中位 ${f(medT, 2)}° (区间 ${f(Math.min(...tl), 1)} … ${f(Math.max(...tl), 1)}, 落在中位 ±3° 内的 ${(near * 100).toFixed(1)}%) | ${later.map(([t, n2, m2]) => `${t}s ${n2} 根 ${f(m2, 2)}°`).join(" | ")}`);
  await grabDiff(page, 15, geo.clip);
  await grabDiff(page, 15, geo.clip);
  const ir = await an(page, "innerRings", cfg.rings);
  const [p1, p2, p3] = ir.peaks;
  check("B5 内圈三环 (按白度量, 彩珠进不来): 径向剖面在 0.910 / 0.815 / 0.712R 的环带里 (±0.018R) 各有一个峰; 第二、三环之间的谷不到两峰较低者的 75%; 第三环往里到盘心是黑的",
    ir.peaks.length === 3 && ir.peaks.every((p, i) => Math.abs(p.off) <= 0.018 && p.h >= 3) && ir.valleys[1] <= 0.75 * Math.min(p2.h, p3.h) && ir.valleys[2] <= 1 && ir.centerMax <= 1,
    `峰 ${ir.peaks.map((p) => `${p.r} (高 ${p.h}, 偏 ${p.off})`).join(" / ")} | 谷 ${ir.valleys.join(" / ")} | 盘心最大 ${ir.centerMax}`);
  const formB = D.buildFormation(cfg), sp = spinAt(15), bp = formB.filter((p) => p.role === 1).map((p) => rot([p.x, p.y], sp));
  const bc = await an(page, "rgbM", bp, 0), ex = (c) => Math.max(...c) - Math.min(...c);
  const lit = bc.filter((c) => Math.max(...c) >= 60), col = lit.filter((c) => ex(c) >= 40), wht = lit.filter((c) => ex(c) < 15);
  const wb = await an(page, "colors", 0.995, 1.025, 100, 0.2);
  check("B6 颜色: 在每颗彩珠的位置上取色 —— 八成以上亮着 (12% 是灭的), 亮着的里面 ≥ 65% 有彩色 (红 / 粉为主, 兼有金 / 绿 / 青 / 紫; 白的 ≤ 25%); 亮划外段 98% 以上是奶白 (饱和度 < 0.2)",
    lit.length / bp.length >= 0.8 && col.length / lit.length >= 0.65 && wht.length / lit.length <= 0.25 && wb.frac <= 0.06,
    `彩珠 ${bp.length} 颗: 亮 ${lit.length}, 有彩色 ${(pct(col.length, lit.length) * 100).toFixed(0)}%, 白 ${(pct(wht.length, lit.length) * 100).toFixed(0)}%, 灭 ${bp.length - lit.length} | 亮划外段有彩色的 ${(wb.frac * 100).toFixed(1)}%`);
  const rg = await an(page, "regions", { cx: cfg.block.cx, cy: cfg.block.cy, hx: cfg.block.hx + 0.03, hy: cfg.block.hy + 0.03 }, 0.62, 1.05, 0.66, 12);
  const sec = Array.from({ length: 24 }, (_, i) => rg.hist.slice(i * 3, i * 3 + 3).reduce((a, b) => a + b, 0)), mean = sec.reduce((a, b) => a + b, 0) / 24;
  check("B7 成形后亮点只分布在环缘带里 (r 0.62–1.05R 的占 ≥ 99.5%), 盘心 (r ≤ 0.66R) 没有; 绕一圈 24 个 15° 扇区的亮点数都在平均的 80–125% 之间", rg.annFrac >= 0.995 && rg.centerFrac <= 0.001 && sec.every((x) => inR(x / mean, 0.8, 1.25)),
    `环缘带 ${(rg.annFrac * 100).toFixed(2)}%, 盘心 ${(rg.centerFrac * 100).toFixed(2)}% (${rg.center} 像素), 扇区 ${Math.round(Math.min(...sec) / mean * 100)}–${Math.round(Math.max(...sec) / mean * 100)}%`);
  await an(page, "keepLum");
  await grabDiff(page, 15, geo.clip);
  const same = await an(page, "cmpLum");
  check("B8 手动时钟定格在同一个时刻拍两张, 画面一样: 第一张亮着的像素 (亮度 > 40) 上两张的平均亮度差 ≤ 0.4% —— 位置 / 颜色 / 闪烁全是演出时钟的函数, 时钟不动画面就不动 (剩下的差是园里漂雾 / 幽灵火的走动)",
    inR(same.ratio, 0, 0.004), `亮着像素 ${same.litN} 个, 两张平均亮度差占比 ${(same.ratio * 100).toFixed(3)}%, 其中差 > 3 的 ${same.big} 个 (最大差 ${same.max})`);
}

// ---------------------------------------------------------------------------------------------- C --
if (ONLY.has("C")) {
  const BB = { cx: cfg.block.cx, cy: cfg.block.cy, hx: cfg.block.hx + 0.03, hy: cfg.block.hy + 0.03 };
  const RG = async (t, c0 = 0.6) => { const d = await grabDiff(page, t, geo.clip); const r = await an(page, "regions", BB, 0.62, 1.05, c0, 12); return { ...r, sum: d.sum, max: d.max }; };
  const secFrac = (h, a0, a1) => { let s = 0; const n = Math.round((a1 - a0) / 5); for (let i = 0; i < n; i++) s += h[(Math.round(a0 / 5) + i + 72) % 72]; return s / Math.max(1, h.reduce((a, b) => a + b, 0)); };
  const r02 = await RG(0.2), r05 = await RG(0.5);
  check("C1 进场 · 点亮 (0.2 / 0.5 秒): 亮点都在方阵框里 (≥ 97%), 盘心没有; 点是逐颗多起来的 (0.5 秒的亮点 ≥ 1.5 倍)",
    r02.blockFrac >= 0.97 && r05.blockFrac >= 0.97 && r02.centerFrac <= 0.001 && r05.centerFrac <= 0.001 && r05.total > 1.5 * r02.total,
    `方阵内 ${(r02.blockFrac * 100).toFixed(1)}% / ${(r05.blockFrac * 100).toFixed(1)}%, 亮点 ${r02.total} → ${r05.total}`);
  const r16 = await RG(1.6), r26 = await RG(2.6), r34 = await RG(3.4);
  check("C2 进场 · 顺时针扫开: 1.6 秒时亮点都在环缘带里 (方阵框里剩 ≤ 25%), 从 9 点钟位 (168°) 起顺时针 —— 95°–170° 已铺到 (≥ 40%), 185°–350° 还没有 (≤ 2%); 2.6 秒扫到 270°–350° (≥ 10%); 3.4 秒下半圈也铺到",
    r16.blockFrac <= 0.25 && r16.annFrac >= 0.98 && secFrac(r16.hist, 95, 170) >= 0.4 && secFrac(r16.hist, 185, 350) <= 0.02 && secFrac(r26.hist, 270, 350) >= 0.1 && secFrac(r34.hist, 185, 265) >= 0.03,
    `1.6s: 方阵内 ${(r16.blockFrac * 100).toFixed(1)}%, 95–170° 占 ${(secFrac(r16.hist, 95, 170) * 100).toFixed(0)}%, 185–350° 占 ${(secFrac(r16.hist, 185, 350) * 100).toFixed(1)}% | 2.6s: 270–350° 占 ${(secFrac(r26.hist, 270, 350) * 100).toFixed(0)}% | 3.4s: 185–265° 占 ${(secFrac(r34.hist, 185, 265) * 100).toFixed(0)}%`);
  const r6 = await RG(6), r98 = await RG(9.8);
  check("C3 进场 · 铺满盘面再收到位: 6 秒时亮点铺满盘面 (盘心 r ≤ 0.6R 的占 ≥ 25%); 9.8 秒全部收回到环缘带里 (≥ 99.5%), 盘心 ≤ 0.5%", r6.centerFrac >= 0.25 && r6.centerFrac + r6.annFrac >= 0.97 && r98.centerFrac <= 0.005 && r98.annFrac >= 0.995,
    `6s 盘心 ${(r6.centerFrac * 100).toFixed(1)}% 环缘带 ${(r6.annFrac * 100).toFixed(1)}% | 9.8s 盘心 ${(r98.centerFrac * 100).toFixed(2)}% 环缘带 ${(r98.annFrac * 100).toFixed(2)}%`);
  const gr = [];
  for (const t of [10.15, 10.6, 11.0]) { await grabDiff(page, t, geo.clip); gr.push([t, await growExt(t)]); }
  const g1 = gr[0][1], g2 = gr[1][1], g3 = gr[2][1];
  check("C4 点火 · 亮划由外梢向里长: 10.15 / 10.6 / 11.0 秒三个时刻, 187 根亮划的外端都钉在外梢灯位上 (偏 ≤ 0.004R), 内端依次 0.02–0.038 → 0.05–0.064 → 0.064–0.074R (单根调) —— 不是从环外滑进来的, 也不是从中间往外长",
    gr.every(([, g]) => g.n === N && Math.abs(g.sOut) <= 0.004) && inR(g1.sIn, 0.02, 0.038) && inR(g2.sIn, 0.05, 0.064) && inR(g3.sIn, 0.064, 0.074) && g1.sIn < g2.sIn && g2.sIn < g3.sIn,
    gr.map(([t, g]) => `${t}s ${g.n} 根 外端 ${f(g.sOut, 4)} 内端 ${f(g.sIn, 4)}`).join(" | "));
  const rA = await RG(31.06, 0.88), rB = await RG(31.1, 0.88);
  check("C5 换装 · 一瞬 (视频 37.48 秒 = 演出 31.08 秒): 31.06 秒还是斜刻度环 (盘心 r ≤ 0.88R 里的内圈白点 ≥ 5000 个像素), 31.10 秒 (隔 0.04 秒) 已换成彗星刻度环 —— 内圈白点没了 (≤ 15%), 总亮度降到 ≤ 30%",
    rA.center >= 5000 && rB.center <= 0.15 * rA.center && rB.sum <= 0.3 * rA.sum, `内圈 ${rA.center} → ${rB.center} 像素 | 总亮度 ${(rA.sum / 1e6).toFixed(2)}M → ${(rB.sum / 1e6).toFixed(2)}M`);
  const r395 = await RG(39.5, 0.88), r3975 = await RG(39.75, 0.88), r40 = await RG(40.0, 0.88), r41 = await RG(41, 0.88);
  const st40 = await stats(page);
  check("C6 熄灭 (视频约 46 秒 = 演出 39.6 秒): 39.5 秒还在亮 (≥ 换装时的 90%), 39.75 秒在淡出 (50%–97%), 40.0 秒全灭 (≤ 3%), 熄完之后网格不再画 (stats.drawing = false, 0 draw call)",
    r395.sum >= 0.9 * rB.sum && inR(r3975.sum / r395.sum, 0.5, 0.97) && r40.sum <= 0.03 * r395.sum && r41.sum <= 0.03 * r395.sum && st40.drawing === false && st40.phase === "off",
    `总亮度 39.5s ${(r395.sum / 1e6).toFixed(2)}M (换装时的 ${(pct(r395.sum, rB.sum) * 100).toFixed(1)}%) → 39.75s ${(r3975.sum / 1e6).toFixed(2)}M (${(pct(r3975.sum, r395.sum) * 100).toFixed(1)}%) → 40.0s ${r40.sum} → 41s ${r41.sum} | drawing ${st40.drawing}`);
}

// ---------------------------------------------------------------------------------------------- D --
if (ONLY.has("D")) {
  const GR = [0.66, 0.87, 43, 720];   // 内圈点形的极坐标网格 (r 0.66–0.87R: 第二、三环, 不含会变色的彩珠)
  await grabDiff(page, 12, geo.clip);
  await page.evaluate((GR) => { window.__gA = window.__an.grid(...GR); }, GR);
  await grabDiff(page, 30, geo.clip);
  const rc = await page.evaluate((GR) => window.__an.rotCorr(window.__gA, window.__an.grid(...GR), GR[2], GR[3], -24, 24, 0.05), GR);
  const want = cfg.spin * (30 - 12);
  check("D2 整个画面逆时针转 (用户 2026-12-03): 成形后 12 秒与 30 秒两张的内圈点形做旋转相关, 峰在 +15.1° (0.84°/秒 × 18 秒; ±0.6°), 相关 ≥ 0.6, 偏 5° 以上掉到 0.2 以下",
    Math.abs(rc.phi - want) <= 0.6 && rc.best >= 0.6 && Object.entries(rc.at).filter(([k]) => Math.abs(+k - want) >= 4).every(([, v]) => v <= 0.2),
    `峰 ${rc.phi}° 相关 ${rc.best} | 各处相关 ${JSON.stringify(rc.at)}`);
  await page.evaluate(() => window.__game.fwDrones.setTune({ spin: 0 }));
  await grabDiff(page, 12, geo.clip);
  await page.evaluate((GR) => { window.__gA = window.__an.grid(...GR); }, GR);
  await grabDiff(page, 30, geo.clip);
  const rc0 = await page.evaluate((GR) => window.__an.rotCorr(window.__gA, window.__an.grid(...GR), GR[2], GR[3], -24, 24, 0.05), GR);
  await page.evaluate((spin) => window.__game.fwDrones.setTune({ spin }), cfg.spin);
  check("D3 对照: 把转速调到 0, 同样两张的峰回到 0° (±0.3°)、相关 ≥ 0.9 —— D2 量到的是环的转动, 不是别的", Math.abs(rc0.phi) <= 0.3 && rc0.best >= 0.9, `峰 ${rc0.phi}° 相关 ${rc0.best}`);
  const GC = [0.9, 1.05, 30, 720];   // 换装后: 火苗 + 尾珠的一圈 (刻度间距 1.925° 有 187 重对称, 只在 ±0.9° 内找)
  await grabDiff(page, 32, geo.clip);
  await page.evaluate((GC) => { window.__gA = window.__an.grid(...GC); }, GC);
  await grabDiff(page, 33, geo.clip);
  const rc3 = await page.evaluate((GC) => window.__an.rotCorr(window.__gA, window.__an.grid(...GC), GC[2], GC[3], -0.9, 0.9, 0.02), GC);
  check("D4 换装后也在转: 32 秒与 33 秒两张的峰在 +0.84° (±0.3°)", Math.abs(rc3.phi - cfg.spin) <= 0.3 && rc3.best >= 0.25, `峰 ${rc3.phi}° 相关 ${rc3.best}`);
}

// ---------------------------------------------------------------------------------------------- E --
if (ONLY.has("E")) {
  const bad = [], rows = [];
  for (const t of [32, 35]) {
    await grabDiff(page, t, geo.clip);
    const list = cometList(t), res = await an(page, "comets", list, 25);
    res.forEach((r, i) => {
      const ok = r.hn >= 40 && Math.abs(r.hu) <= 0.005 && inR(r.hv, -0.003, 0.008) && r.tn >= 10 && r.tv <= -0.04 && Math.abs(r.tu) <= 0.7 * Math.abs(r.tv);
      if (!ok) bad.push(`${t}s ${list[i].phi}° (头 ${r.hn} @ ${r.hu},${r.hv} 尾 ${r.tn} @ ${r.tu},${r.tv})`);
      rows.push(`${list[i].phi}°:${r.tv}/${r.tu}`);
    });
  }
  check("E1 重力规则 (用户 2026-12-03: 任何方位的火苗尾都朝下): 换装后 12 个方位 × 2 个时刻 (32 / 35 秒) —— 火苗体的亮点重心压在火苗中心上 (横向 ≤ 0.005R、竖直 −0.003…+0.008R), 火星尾 (火苗底下 0.04R 以外的亮点) 的重心在中心下方 ≥ 0.04R、横向偏移 ≤ 0.7 × 下落距离 (与竖直夹角 ≤ 35°)",
    bad.length === 0, bad.length ? bad.join(" | ") : `24 个采样全过; 尾巴重心的 (下落 / 横向偏移, R): ${rows.join(" ")}`);
  // 逐帧 (手动时钟 1/60 秒一步, 共 24 帧): 关掉转动, 免得环的移动冒充跳动
  await page.evaluate(() => window.__game.fwDrones.setTune({ spin: 0 }));
  const clip = await setClip(page, 0, 0.95, 0.56, 0.2), cs = [];
  for (let k = 0; k < N; k++) { const c = cometAt(k, 32.2, 0); if (c.th < 62 || c.th > 118) continue; cs.push(c); }
  const WC = (await projClip(page, cs.map((c) => [c.u + 0.002, c.v + 0.006]))).map(([x, y]) => ({ x: x - 10, y: y - 11, w: 20, h: 22 }));   // 只罩火苗的白热部分 (上 60%), 不含下面的尾
  const S = [];
  for (let i = 0; i < 24; i++) { await grabOn(page, 32 + i / 60, clip); S.push((await page.evaluate(([W]) => window.__an.windows(window.__im, W, 200, 200), [WC])).map((w) => w.white)); }
  const relC = [];
  for (let i = 1; i < 24; i++) S[i].forEach((x, k) => { if (S[i - 1][k] > 20) relC.push(Math.abs(x - S[i - 1][k]) / Math.max(x, S[i - 1][k])); });
  const jump = relC.filter((x) => x >= 0.1).length / relC.length;
  check("E2 火苗逐帧在跳: 环顶 29 簇火苗的白热部分, 相邻两帧 (1/60 秒) 像素数变化 ≥ 10% 的占 8%–40% (每簇每秒约 15 次随机换长短 / 宽窄)",
    inR(jump, 0.08, 0.4), `${cs.length} 簇 × 23 步: 变化 ≥ 10% 的占 ${(jump * 100).toFixed(1)}%, 中位 ${(med(relC) * 100).toFixed(1)}%`);
  const clipB = await setClip(page, 0, 0.99, 0.56, 0.14), wb2 = [];
  for (let k = 0; k < N; k++) { const th = (TAU * k) / N; if (th < 1.05 || th > 2.09) continue; for (const s of [-0.004, 0.012]) wb2.push([Math.cos(th) + Math.cos(th + 0.58) * s, Math.sin(th) + Math.sin(th + 0.58) * s]); }
  const WB = (await projClip(page, wb2)).map(([x, y]) => ({ x: x - 3, y: y - 3, w: 6, h: 6 })), W2 = [];
  for (let i = 0; i < 24; i++) { await grabOn(page, 15 + i / 60, clipB); W2.push((await page.evaluate(([W]) => window.__an.windows(window.__im, W, 60, 200), [WB])).reduce((a, w) => a + w.white, 0)); }
  await page.evaluate((spin) => window.__game.fwDrones.setTune({ spin }), cfg.spin);
  check("E3 对照 · 成形后的亮划不跳: 同样逐帧 24 帧, 环顶 62 个亮划外段小窗里的白像素数一个不变 (极差 ≤ 1) —— 跳的只有火苗", Math.max(...W2) - Math.min(...W2) <= 1, `白像素数 ${W2[0]}…${W2[23]} (极差 ${Math.max(...W2) - Math.min(...W2)})`);
}

// ---------------------------------------------------------------------------------------------- F --
if (ONLY.has("F")) {
  const rates = [];
  for (const twk of [null, 0]) {
    if (twk !== null) await page.evaluate((twk) => window.__game.fwDrones.setTune({ twinkle: twk }), twk);
    const curTwk = await page.evaluate(() => window.__game.fwDrones.cfg.twinkle);
    const clip = await setClip(page, 0, 0.99, 0.56, 0.14), series = [];
    for (let i = 0; i < 24; i++) {
      const t = 15 + i / 60, P0 = [];
      for (let k = 0; k < N; k++) { const th0 = (TAU * k) / N; if (th0 < 1.0 || th0 > 2.14) continue; for (let m = 0; m < 3; m++) P0.push(beadAt(k, m, t)); }
      const P = await projClip(page, P0);
      await grabOn(page, t, clip);
      series.push(await page.evaluate(([P]) => window.__an.dots(window.__im, P), [P]));
    }
    let changes = 0, beads = 0;
    for (let b = 0; b < series[0].length; b++) {
      if (!series.some((fr) => Math.max(...fr[b]) > 70)) continue;
      beads++;
      for (let i = 1; i < 24; i++) if ([0, 1, 2].some((c) => Math.abs(series[i][b][c] - series[i - 1][b][c]) > 40)) changes++;
    }
    rates.push([curTwk, changes / Math.max(1, beads) / 0.4, beads, changes]);
  }
  await page.evaluate((twinkle) => window.__game.fwDrones.setTune({ twinkle }), cfg.twinkle);
  check("F1 彩珠变色: 环顶 97 颗彩珠逐帧取色 (24 帧 = 0.4 秒), 相邻两帧颜色变了的记一次 —— 约 10 次/秒/颗 (5.5–11.5; 用户 2026-12-03 定的快慢), 调成 0 次时一次不变",
    inR(rates[0][1], 5.5, 11.5) && rates[1][1] <= 0.5, rates.map(([twk, r, b, c]) => `${twk} 次/秒: ${b} 颗 0.4 秒里变色 ${c} 次 → ${f(r, 2)} 次/秒/颗`).join(" | "));
  const sums = [];
  for (const v of [100, 200, 0]) {
    await setS(page, "fireworkBright", v);
    const b = (await stats(page)).bright, d = await grabDiff(page, 15, geo.clip);
    sums.push([v, b, d.sum]);
  }
  await setS(page, "fireworkBright", 100);
  check("F2 跟着设置「烟花亮度」: 100% = 设计亮度 (×1.0)、200% ×2、0 全灭; 像素上 200% 的差值总和 ≥ 108% (亮的部分早已压饱和, 暗的点变亮), 0% 时 ≤ 2%",
    sums[0][1] === 1 && sums[1][1] === 2 && sums[2][1] === 0 && sums[1][2] >= 1.08 * sums[0][2] && sums[2][2] <= 0.02 * sums[0][2],
    sums.map(([v, b, s]) => `${v}%: 系数 ${b} 差值总和 ${(s / 1e6).toFixed(2)}M`).join(" | "));
  // 换窗口大小: 1280×720 (设备像素比 1)。环的角半径由摆位定 (与窗口无关), 亮划宽度是「定标画布的 CSS 像素」, 随画布等比缩放
  const small = await openPage(browser, { width: 1280, height: 720, dpr: 1 }, { mutate });
  try {
    await installLib(small.pg);
    await stand(small.pg, 2.8);
    const g2 = await rig(small.pg);
    await grabDiff(small.pg, 15, g2.clip);
    const k2 = await an(small.pg, "ticks", 1.0), t2 = await an(small.pg, "tilts", k2.th, 0.972, 1.02), b2 = await an(small.pg, "bars", k2.th, t2);
    const ratio = [geo.css.Rx / geo.css.h, g2.css.Rx / g2.css.h];
    check("F3 换窗口大小: 1280×720 下环半径占画面高度的比例与 4K@150% 相同 (±1%) —— 对应的视角不变; 仍是 187 根、倾角 33°; 亮划核心宽 1.8–3.4 px (定标画布的 3.9 CSS px 按画面高度等比缩小: 4K@150% 是 5.9 设备像素, 720p 是 2.2)",
      Math.abs(ratio[0] - ratio[1]) <= 0.01 * ratio[0] && k2.n === N && inR(med(t2), 31, 35) && inR(med(b2.map((b) => b.widCore)), 1.8, 3.4),
      `半径 / 画面高: 4K ${f(ratio[0], 4)} 720p ${f(ratio[1], 4)} | ${k2.n} 根, 倾角 ${f(med(t2), 2)}°, 核心宽 ${f(med(b2.map((b) => b.widCore)), 2)}px`);
  } finally { await closePage(small.pg); }
  // 默认夜色 (100%): 天空是亮的蓝紫色, 环缘每个方向都要比背景亮得出
  await setS(page, "nightBrightness", 100);
  await frames(page, 8);
  await grabDiff(page, 15, geo.clip);
  const sh = await an(page, "sectors", 0.96, 1.05);
  await grabDiff(page, 32, geo.clip);
  const sc = await an(page, "sectors", 0.93, 1.05);
  await setS(page, "nightBrightness", 10);
  await frames(page, 8);
  check("F4 默认夜色 (100%, 像素段的其余项都是 10%) 下的可读性: 24 个 15° 扇区里, 环缘亮划 (成形后) 与火苗 (换装后) 各自比背景至少亮 70 —— 没有哪个方向被亮天空吃掉",
    Math.min(...sh) >= 70 && Math.min(...sc) >= 70, `亮划 24 个扇区的最大亮度 ${sh.join(" ")} | 火苗 ${sc.join(" ")}`);
}

// ---------------------------------------------------------------------------------------------- G --
if (ONLY.has("G")) {
  // 实时播 (时钟按真实 dt 走)。开 / 关每 300ms 交替共 20 段 (头 300ms 与每段头 3 帧不算): 帧间隔开着 / 关着各取统计; draw call 与三角面量「每次切换前后两帧的差」, 别的东西 (幽灵火 / 漂雾的来去) 的起伏进不来。
  //   hold = 成形后从 14 秒起播 | comets = 换装后从 31.3 秒起播 | off40 = 时钟定在 40 秒 (已熄灭: 整组标成可见, 但不该画)
  //   draw call 读 renderer.info (一帧里 postfx 渲染多次, 关掉自动复位、每帧自己清, 才是一整帧的总数); CPU 耗时包一层 update 来量
  const tg = (kind) => page.evaluate((kind) => new Promise((resolve) => {
    const g = window.__game, d = g.fwDrones, info = g.renderer.info;
    window.__dCpu = 0; window.__dN = 0;
    if (!window.__dWrap) { const orig = d.update; window.__dWrap = true; d.update = (a) => { const s = performance.now(); orig(a); window.__dCpu += performance.now() - s; window.__dN++; }; }
    info.autoReset = false;
    d.begin();
    if (kind === "off40") d.setTime(40); else { d.setTime(kind === "hold" ? 14 : 31.3); d.resume(); }
    const rec = { on: { dt: [], calls: [], tris: [] }, off: { dt: [], calls: [], tris: [] }, slow: 0, jumpCalls: [], jumpTris: [] };
    let state = true, lastSeg = 0, segFrames = 0, last = performance.now(), prev = null;   // prev = 上一个记下的帧 (状态 / draw call / 三角面)
    const t0 = last, SEG = 300, WARM = 300;
    d.show(true);
    const tick = (now) => {
      const dd = now - last; last = now;
      const el = now - t0;
      segFrames++;
      if (el > WARM && segFrames > 3) {
        const r = state ? rec.on : rec.off; r.dt.push(dd); r.calls.push(info.render.calls); r.tris.push(info.render.triangles); if (state && dd > 9) rec.slow++;
        if (prev && prev.state !== state) { const sg = state ? 1 : -1; rec.jumpCalls.push(sg * (info.render.calls - prev.calls)); rec.jumpTris.push(sg * (info.render.triangles - prev.tris)); }   // 切换前后两帧的差 (开 − 关)
        prev = { state, calls: info.render.calls, tris: info.render.triangles };   // 留着: 下一状态的头一个记下的帧要跟它比
      }
      info.reset();
      if (el - lastSeg >= SEG) { lastSeg = el; segFrames = 0; if (el > WARM) { state = !state; d.show(state); } }
      if (el < WARM + 20 * SEG) requestAnimationFrame(tick);
      else { info.autoReset = true; resolve({ ...rec, cpu: window.__dCpu / Math.max(1, window.__dN) }); }
    };
    requestAnimationFrame(tick);
  }), kind);
  const h = await tg("hold"), c = await tg("comets");
  const off = fstat([...h.off.dt, ...c.off.dt]), on = fstat([...h.on.dt, ...c.on.dt]), slowOn = h.slow + c.slow;
  const envOk = off.p95 <= 7.35 && off.max <= 12;
  check("G0 测量环境: 无人机关着时 4K@150% 的空场帧间隔平稳 (p95 ≤ 7.35ms, max ≤ 12ms) —— 不平稳说明机器上有别的负载 / 锁屏 / 你自己的游戏窗口开着, 本段的帧率数字不可信", envOk,
    `空场 avg ${off.avg.toFixed(2)} / p95 ${off.p95.toFixed(2)} / max ${off.max.toFixed(1)}ms (${off.n} 帧)`);
  check("G1 4K@150% 开着不掉帧: 成形后与换装后各实时播 (开 / 关交替共 12 秒), 开着时帧间隔 avg ≤ 关着 + 0.25ms, 超过 9ms 的帧 ≤ 0.5% (3883 个实例、1 个 draw call、位置 / 颜色全在着色器里算)",
    envOk && on.avg <= off.avg + 0.25 && slowOn <= Math.max(3, 0.005 * on.n),
    `开着 avg ${on.avg.toFixed(2)} / p95 ${on.p95.toFixed(2)} / max ${on.max.toFixed(1)}ms, >9ms ${slowOn}/${on.n} 帧 | 关着 avg ${off.avg.toFixed(2)} / p95 ${off.p95.toFixed(2)}ms`);
  const n = (await stats(page)).n, jC = [...h.jumpCalls, ...c.jumpCalls], jT = [...h.jumpTris, ...c.jumpTris];
  check("G2 只多 1 个 draw call: 开 / 关每切换一次, 前后两帧的 draw call 恰好差 1、三角面恰好差 2 × 实例数 (每颗一个四边形); 取 38 次切换的中位", Math.abs(med(jC) - 1) <= 0.001 && Math.abs(med(jT) - 2 * n) <= 2 && jC.length >= 30,
    `${jC.length} 次切换: draw call 差的中位 ${f(med(jC), 3)} (范围 ${Math.min(...jC)}…${Math.max(...jC)}), 三角面差的中位 ${f(med(jT), 0)} (范围 ${Math.min(...jT)}…${Math.max(...jT)}; 2 × 实例数 = ${2 * n})`);
  const cpu = (h.cpu * (h.on.dt.length + h.off.dt.length) + c.cpu * (c.on.dt.length + c.off.dt.length)) / Math.max(1, h.on.dt.length + h.off.dt.length + c.on.dt.length + c.off.dt.length);
  check("G3 fwDrones.update 自身的 CPU 耗时: 平均 ≤ 0.05ms/帧 (演出中每帧只推一个时钟; 空闲时什么都不做)", cpu <= 0.05, `平均 ${cpu.toFixed(4)}ms/帧`);
  const o40 = await tg("off40");
  const s40 = await stats(page);
  check("G4 熄灭之后不再画: 时钟定在 40 秒, 整组虽标成可见、也在演出状态, 开 / 关切换前后两帧的 draw call 与三角面一样多 (stats.drawing = false)", med(o40.jumpCalls) === 0 && Math.abs(med(o40.jumpTris)) <= 2 && s40.drawing === false,
    `${o40.jumpCalls.length} 次切换: draw call 差的中位 ${f(med(o40.jumpCalls), 3)}, 三角面差的中位 ${f(med(o40.jumpTris), 0)} | drawing ${s40.drawing}`);
}

// ---------------------------------------------------------------------------------------------- H --
if (ONLY.has("H")) {
  const snap = async (name, t) => {
    await page.evaluate((t) => { const d = window.__game.fwDrones; if (!d.stats().active) d.begin(); d.setTime(t); }, t);
    await frames(page, 3);
    await page.screenshot({ path: `${outDir}/H_${name}.png` });
  };
  await snap("hold_video_view", 15);
  await snap("comets_video_view", 32);
  for (const [name, t] of [["entry_0.5", 0.5], ["entry_1.6", 1.6], ["entry_3.4", 3.4], ["entry_6.0", 6.0], ["ignite_10.3", 10.3]]) await snap(name, t);
  await stand(page, 0);   // 游戏默认的平视
  geo = await rig(page);
  await snap("hold_level", 15);
  await snap("comets_level", 32);
  await setS(page, "nightBrightness", 100);
  await frames(page, 8);
  await snap("hold_level_night100", 15);
  await snap("comets_level_night100", 32);
  await setS(page, "nightBrightness", 10);
  check("H 截图已出 (4K@150%, 辉光 0): 成形后 / 换装后 (视频构图, 夜色 10%) · 进场 ×4 / 点火 · 平视 (默认取景) ×2 · 默认夜色 100% ×2", true, outDir);
}

check("全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
await closePage(page);
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} 通过${failed ? `, ${failed} 项失败` : ""}`);
process.exit(failed ? 1 : 0);
