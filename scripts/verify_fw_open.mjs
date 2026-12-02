// 地面烟花件验证 (烟花 v2.6, 2026-11-30 和风大秀「开场」重构): 接线与配置 / 粒子模型 / 火光·照明·烟 / 升空亮柱 / 开场脚本 / 池与帧率 / 截图
//   A 接线与配置    main.js 建了 fw_ground 并接在烟花的 onAscent 上 (就是模块自己的 ascent); 三个网格的层序与混合; 地面点光启动时建好 (4 盏, 不点火时强度 0);
//                  花型表 fanG / fanS / geyser; fw_trails 里不再有 fan / geyser; 带 tracer 的花型; 烟量与亮度跟着设置
//   B 粒子模型      用户三轮定调 (2026-11-30) 的规则: 颗粒沿直线发散 (不打卷) / 任何时刻只有一段亮 (走过的路是暗的, 喷口上方留暗缝) / 到尽头就熄 (不往回垂) /
//                  颗粒感 (亮划断成一颗颗); 高度 = 2 倍 (约 7.2 米)。数值判据读条带数据 (与顶点着色器同一个解析解), 像素判据用「有 − 无」逐像素求差
//   C 火光·照明·烟  喷口火光在喷口上亮、停火星后熄; 地面被火光照亮; 烟贴着喷泉、被照成琥珀色, 火灭后散掉; 收尾的白闪余烬
//   D 升空亮柱      带 tracer 的大弹出膛后有亮柱: 弹头亮、头身后亮一截、再往回暗; 细白芯 + 宽金晕; 芯 (pistil) 没有
//   E 开场脚本      preview + 实放: 8 个地面喷泉自西向东大小相间、0 秒点火喷 4 秒, 出束频率 = 花型的 rate; 实放的总束数 = 频率 × 包络的积分; 截图
//   F 池与帧率      4K@150% 开场 (200% 密度): 亮划池不溢出; 开场的时段不掉帧; fwGround.update 的 CPU 耗时
// 用法: GAME_URL=http://127.0.0.1:8767 node scripts/verify_fw_open.mjs [输出目录]   (需 dev 服务器在跑)
//       ONLY=A,B,C,D,E,F 单段重跑, 约 7 分钟。帧率那几项对机器上别的负载敏感 (同 verify_fw_show): 空场帧间隔自己就在抖时会报「测量环境」不可信
// 变异测试 (2026-11-30): 用 page.route 把 dev 服务器吐出的 fw_ground.js 改一行, 不动仓库里的文件, 对应的判据应当挂:
//   MUT = wind (亮划加蜿蜒) | tail (金扇的亮划拖长: 头身后 0.6 秒内全亮) | solid (亮划不断颗粒) | drop (重力 ×60: 往回垂) | linger (寿命 ×3) | short (高度 1 倍)
//        | notracer (不出亮柱) | nolight (地面照明关) | nosmoke (不出烟) | smokelit (火灭后烟还亮 0.6 秒)      用法: MUT=wind ONLY=B node scripts/verify_fw_open.mjs
// 像素判据的三处量法 2026-12-02 按实测的自然范围改过 (B5 / B6 / C3·C4, 各自的说明写在判据旁边), 阈值都没放宽:
//   取证台藏掉星空 (B5 的采样窗被星星压住) / B6 每束只出 1 颗 + 整条剖面计入 (4 颗叠加的剖面倍数随相对位置变) / 「被火光照亮」= 加了烟的像素自己偏暖 (灰烟挡在偏蓝背景前不算)
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const outDir = process.argv[2] ?? "shots/fw_open";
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
const med = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const rad = (d) => (d * Math.PI) / 180;
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
let p4BCD = null;   // 4K@150% 的那一页 (B / C / D 共用)
async function openPage(ctxOpts, hideHud) {
  const ctx = await browser.newContext(ctxOpts);
  const pg = await ctx.newPage();
  const MUT = {
    wind: ["vp.xy += nrm * (position.y * (2.2 * sh * wpx));", "vp.xy += nrm * (position.y * (2.2 * sh * wpx) + 0.12 * pow(clamp(2.6 / max(sp, 1e-4), 0.0, 1.0), 2.0) * sin(s * 56.0));"],
    tail: ['win: 0.08, col: "#FFF4E0", col2: "#FFB870", colAt: 0.9, w: 1.0, bright: 2.2, tail: [0.03, 0.035, 1.3, 0.022],', 'win: 0.6, col: "#FFF4E0", col2: "#FFB870", colAt: 0.9, w: 1.0, bright: 2.2, tail: [0.6, 0.3, 1.3, 0.022],'],
    solid: ["beadA: 0.6,", "beadA: 0.0,"],
    drop: ["drag: K.drag, g: K.g * sc,", "drag: K.drag, g: K.g * sc * 60.0,"],
    linger: ["life: dieTime(sp, K.drag, vDie) * (lf[0] + Math.random() * (lf[1] - lf[0])),", "life: dieTime(sp, K.drag, vDie) * (lf[0] + Math.random() * (lf[1] - lf[0])) * 3.0,"],
    short: ["height: 2.0,", "height: 1.0,"],
    notracer: ["if (!e?.tracer || !(TR.bright > 0)) return false;", "return false;"],
    nolight: ["l.intensity = w * 1.35 * brightK;", "l.intensity = 0;"],
    nosmoke: ["smokeK = Math.min(2, Math.max(0, (s.fireworkSmoke ?? 100) / 100));", "smokeK = 0;"],
    // 火灭之后烟还亮 0.6 秒 (只动烟的颜色, 喷口火光照常熄): C4「火灭了烟先失去照明」要抓的那一种
    smokelit: ["P.amber[0] * L + 0.16 * W) * al, (P.gray[1] + P.amber[1] * L + 0.15 * W) * al, (P.gray[2] + P.amber[2] * L + 0.13 * W) * al",
      "P.amber[0] * (L + (p.home && p.home.offAt !== undefined && now < p.home.offAt + 0.6 ? 0.5 : 0)) + 0.16 * W) * al, (P.gray[1] + P.amber[1] * (L + (p.home && p.home.offAt !== undefined && now < p.home.offAt + 0.6 ? 0.5 : 0)) + 0.15 * W) * al, (P.gray[2] + P.amber[2] * (L + (p.home && p.home.offAt !== undefined && now < p.home.offAt + 0.6 ? 0.5 : 0)) + 0.13 * W) * al"],
  }[process.env.MUT];
  if (MUT) {
    const mod = await (await fetch(`${BASE_URL}/src/fx/fw_ground.js`)).text();
    if (!mod.includes(MUT[0])) throw new Error(`变异的原文没找到: ${MUT[0]}`);
    await pg.route("**/src/fx/fw_ground.js*", (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: mod.replace(MUT[0], MUT[1]) }));
  }
  pg.on("console", (m) => { if (m.type() === "error" && !m.text().includes("favicon")) errors.push(m.text()); });
  pg.on("pageerror", (e) => errors.push(String(e)));
  await pg.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => { const b = document.getElementById("enter-btn"); return b && !b.disabled; }, { timeout: 120000 });
  await pg.click("#enter-btn");
  await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 }).catch(async () => {
    await pg.evaluate(() => document.getElementById("enter-btn").click());
    await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 });
  });
  // 一进园就关自动秀与到顶礼花 (入园 8s 首秀按页面时钟计, 资产加载慢时入园那一刻已经过了点), 再等烟花两池空下来
  await pg.evaluate((hideHud) => {
    window.scrollTo(0, 0);
    if (hideHud) { const st = document.createElement("style"); st.textContent = "#hud, #hud *{visibility:hidden !important}"; document.head.appendChild(st); }
    window.__settings.store.set("fireworkPeriod", 0);
    window.__settings.store.set("fireworkSalute", false);
  }, !!hideHud);
  await pg.waitForFunction(() => { const s = window.__game.fireworks.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers === 0; }, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForTimeout(400);
  return pg;
}
const setS = (pg, k, v) => pg.evaluate(([k, v]) => window.__settings.store.set(k, v), [k, v]);
const TOWER = { x: 17.5, z: -30.5 }, FLOOR = 40.0;   // 环廊地面 (39.92 + 0.08)
// 站环廊南侧 (离塔轴 4.6m) 朝南 —— 背后是深色山影与夜空, 最干净
// (setView 只改控制器里的朝向, 相机要到下一帧 player.update 才转过去 —— rig 会把 player.update 冻住, 所以这里要等它转完)
const stand = async (pg, pitch = 0.2) => {
  await pg.evaluate(([TOWER, FLOOR, pitch]) => {
    const p = window.__game.player;
    p.teleport(TOWER.x, TOWER.z + 4.6, FLOOR);
    p.setView(Math.atan2(0, -1), pitch);
  }, [TOWER, FLOOR, pitch]);
  await pg.waitForTimeout(700);
};
// 取证台: 冻结相机; 烟花与地面件改成手动时钟 (只由 __step 推); __hide = { strands, smoke, glow, light } 时在 update 之后把那一部件藏起来 (拍「无」的那一张);
// 位置一律相对视轴给: __at(距离米, 相对视轴的仰角度数, 横向偏角度数); __proj / __at 返回与截图同口径的设备像素
async function rig(pg) {
  await pg.evaluate(() => {
    const g = window.__game, fw = g.fireworks, gr = g.fwGround;
    g.player.update = () => {};
    // 星空 (1400 颗, 每次开页面重新随机, 亮度 212) 不是这一页的被测对象: 「有 − 无」两张里它互相抵消, 只会触发「背景 ≥ 110 不采 / 记 NaN」——
    // 2026-12-01 的回归里 B5 因此被剔掉 2 颗粒子 (诊断副本 10 遍: 4 遍各被星星压住 1 颗), B6 的剖面也会被截断。取证台 (B / C / D 共用) 全程藏掉它
    // (藏掉后 B5 采样窗的背景亮度最大 43.7, 页内重复 30 次都是 8/8)
    g.scene.traverse((o) => { if (o.isPoints && o.renderOrder === -1 && o.material?.isPointsMaterial) o.visible = false; });
    g.camera.updateMatrixWorld(true);
    window.__origFw = fw.update; window.__origGr = gr.update;
    window.__clock = performance.now() / 1000;
    fw.update = () => {};
    gr.update = () => { window.__origGr(0, window.__clock); window.__applyHide(); };
    window.__step = (dt) => { window.__clock += dt; window.__origFw(dt, window.__clock); window.__origGr(dt, window.__clock); };
    window.__applyHide = () => {
      const H = window.__hide;
      if (!H) return;
      if (H.strands) gr.mesh.visible = false;
      if (H.smoke) gr.smokeMesh.visible = false;
      if (H.glow) gr.glowMesh.visible = false;
      if (H.light) for (const l of gr.lights) l.intensity = 0;
    };
    const V = g.camera.position.constructor, DPR = devicePixelRatio;
    window.__at = (d, el, x) => {
      const cam = g.camera, f = new V(); cam.getWorldDirection(f);
      const r = new V().crossVectors(f, new V(0, 1, 0)).normalize(), u = new V().crossVectors(r, f).normalize();
      const E = (el * Math.PI) / 180, X = (x * Math.PI) / 180;
      return cam.position.clone().addScaledVector(f, d * Math.cos(E) * Math.cos(X)).addScaledVector(r, d * Math.cos(E) * Math.sin(X)).addScaledVector(u, d * Math.sin(E));
    };
    window.__proj = (p) => { const v = new V(p[0], p[1], p[2]).project(g.camera); return [(v.x * 0.5 + 0.5) * innerWidth * DPR, (-v.y * 0.5 + 0.5) * innerHeight * DPR]; };
    window.__posAt = (s, q) => {   // 与 fw_ground 顶点着色器同一个解析解: e = ∫e^(−kt), drop = (s − e)/k (k = 0 时 e = s, drop = s²/2)
      const e = q.drag > 1e-6 ? (1 - Math.exp(-q.drag * s)) / q.drag : s, drop = q.drag > 1e-6 ? (s - e) / q.drag : (s * s) / 2;
      return [q.x + q.vx * e, q.y + q.vy * e - q.g * drop, q.z + q.vz * e];
    };
    window.__W = innerWidth * DPR; window.__H = innerHeight * DPR;
  });
  await pg.waitForTimeout(500);
}
const frames = (pg, n) => pg.evaluate((n) => new Promise((r) => { let k = 0; const tick = () => (++k >= n ? r() : requestAnimationFrame(tick)); requestAnimationFrame(tick); }), n);
const step = (pg, dt, n) => pg.evaluate(([dt, n]) => { for (let i = 0; i < n; i++) window.__step(dt); }, [dt, n]);
// 清场: 地面件直接清; 烟花两池按手动时钟烧完
const reset = async (pg) => {
  await pg.evaluate(() => {
    window.__hide = null; window.__game.fwGround.clear(); window.__game.fwTrails.clear();
    for (let i = 0; i < 600; i++) { const s = window.__game.fireworks.stats(); if (s.alive === 0 && s.embers === 0 && s.shells === 0) break; window.__step(1 / 30); }
    window.__step(1 / 30); window.__game.fwTrails.clear();
  });
  await frames(pg, 3);
};
// 一对定格图: 有 (hideOn) / 无 (hideOff = hideOn 再多藏一个部件)
const pair = async (pg, hideOn = {}, hideOff = {}) => {
  const shot = () => pg.screenshot({ type: "png" }).then((b) => b.toString("base64"));
  await pg.evaluate((h) => { window.__hide = Object.keys(h).length ? h : null; }, hideOn); await frames(pg, 3);
  const on = await shot();
  await pg.evaluate((h) => { window.__hide = h; }, hideOff); await frames(pg, 3);
  const off = await shot();
  await pg.evaluate(() => { window.__hide = null; });
  return [on, off];
};
const LOAD_SRC = (async (b64) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/png" }));
  const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext("2d"); x.drawImage(bmp, 0, 0);
  return { d: x.getImageData(0, 0, c.width, c.height).data };
}).toString();
// 定格图一对的「有 − 无」亮度差: 给定点位 (设备像素) 的 5×5 方窗里取最大值; 同时给「无」那张在同一窗口里的最大亮度 (背景干不干净)
const measure = (pg, pairImgs, pts) => pg.evaluate(async ([on, off, pts, loadSrc]) => {
  const load = eval(`(${loadSrc})`), W = window.__W, H = window.__H;
  const A = (await load(on)).d, B = (await load(off)).d;
  const cl = (v, n) => Math.max(0, Math.min(n - 1, Math.round(v)));
  const lum = (d, x, y) => { const i = (cl(y, H) * W + cl(x, W)) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
  const out = [];
  for (const q of pts) {
    const [x, y] = q.p;
    if (x < 16 || y < 16 || x > W - 16 || y > H - 16) { out.push({ nm: q.nm, i: q.i, out: true }); continue; }   // 出画的点不采
    let mD = 0, mOff = 0, mOn = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const a = lum(A, x + dx, y + dy), b = lum(B, x + dx, y + dy); if (a - b > mD) mD = a - b; if (b > mOff) mOff = b; if (a > mOn) mOn = a; }
    out.push({ nm: q.nm, i: q.i, d: mD, off: mOff, on: mOn });
  }
  return out;
}, [...pairImgs, pts, LOAD_SRC]);
// 线剖面: 在线段 a → b 上等距取 n 个点, 每点 = 3×3 方窗 (设备像素) 里「有 − 无」亮度的平均 —— 亮划不到 1 像素宽、没有多重采样, 逐像素看是锯齿,
//   取平均才压得掉 (颗粒周期 15 像素, 不受影响); 「无」那张这 9 个像素的平均亮度 ≥ 110 的点 (背景不干净) 记 NaN
const profile = (pg, pairImgs, segs) => pg.evaluate(async ([on, off, segs, loadSrc]) => {
  const load = eval(`(${loadSrc})`), W = window.__W, H = window.__H;
  const A = (await load(on)).d, B = (await load(off)).d;
  const cl = (v, n) => Math.max(0, Math.min(n - 1, Math.round(v)));
  const lum = (d, x, y) => { const i = (cl(y, H) * W + cl(x, W)) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
  return segs.map((q) => {
    const v = [];
    for (let k = 0; k < q.n; k++) {
      const t = k / (q.n - 1), x = q.a[0] + (q.b[0] - q.a[0]) * t, y = q.a[1] + (q.b[1] - q.a[1]) * t;
      let d = 0, o = 0;
      for (let jy = -1; jy <= 1; jy++) for (let jx = -1; jx <= 1; jx++) { d += lum(A, x + jx, y + jy) - lum(B, x + jx, y + jy); o += lum(B, x + jx, y + jy); }
      v.push(o / 9 < 110 ? d / 9 : NaN);
    }
    return { i: q.i, v };
  });
}, [...pairImgs, segs, LOAD_SRC]);
// 颗粒感的大小: 一颗粒子的亮划上, 起伏是不是落在「颗粒周期」上。取亮划里亮度 ≥ 各自峰值的 8% 的最长一段 (≥ 60 个采样点, 即几乎整条剖面), 除以自己的
//   滑动平均 (窗 = 一个周期) 得到归一化起伏, 在颗粒周期 ±25% 的频段里取功率, 除以邻频 (周期的 0.3–0.55 倍与 1.6–3 倍) 的功率 → 倍数。
//   实心线的起伏只有细线的锯齿, 没有哪个频段突出 (≈ 1)。
//   (2026-12-02 改: 第一版是「≥ 峰值 35% 的最长一段 ≥ 40 点」—— 单颗粒子的亮划从头往尾按指数衰减 (橙扇: 头身后 0.04 秒后按 0.1 秒的时常衰减),
//    0.15 秒的剖面里尾端只有峰值的 1/4.5–1/6, 那个门槛只留下靠近头的一小截; 而当时量的是一束里叠在一起的 4 颗, 有效段是它们互相填补出来的, 倍数随相对位置变)
const BEAD_PX = (0.22 * 1653) / 24;   // 颗粒周期在画面上的像素: 路上每 0.22 米一颗 (0.11 米 × 高度倍率 2), 24 米外 (4K@150%, 焦距 1653 像素)
function beadRatio(v) {
  const hi0 = Math.max(...v.map((x) => (Number.isFinite(x) ? x : 0)));
  let lo = -1, best = 0, a = -1, n = 0;
  for (let k = 0; k <= v.length; k++) {   // 最长的一段连续 ≥ 峰值 8% 的区间 [a, a + n)
    const ok = k < v.length && Number.isFinite(v[k]) && v[k] >= 0.08 * hi0;
    if (ok) { if (a < 0) a = k; n++; } else { if (n > best) { best = n; lo = a; } a = -1; n = 0; }
  }
  if (best < 60) return { r: NaN, n: best };
  const seg = v.slice(lo, lo + best), half = Math.round(BEAD_PX / 2), N = seg.length;
  const env = seg.map((_, k) => { let t = 0, c = 0; for (let j = Math.max(0, k - half); j <= Math.min(N - 1, k + half); j++) { t += seg[j]; c++; } return t / c; });
  const m = seg.map((x, k) => x / env[k] - 1);
  const pow = (f) => { let re = 0, im = 0; for (let i = 0; i < N; i++) { re += m[i] * Math.cos(2 * Math.PI * f * i); im -= m[i] * Math.sin(2 * Math.PI * f * i); } return (re * re + im * im) / (N * N); };
  const band = (f0, f1, steps) => { let t = 0; for (let k = 0; k < steps; k++) t += pow(1 / (f0 + ((f1 - f0) * k) / (steps - 1))); return t / steps; };
  const main = band(BEAD_PX * 0.75, BEAD_PX * 1.25, 9), side = (band(BEAD_PX * 0.3, BEAD_PX * 0.55, 5) + band(BEAD_PX * 1.6, BEAD_PX * 3.0, 6)) / 2;
  return { r: main / Math.max(side, 1e-9), n: best };
}

// 区域计数: 四边形的四个角 (设备像素, 凸四边形) 围成的区域里 (每 2×2 取 1 个, 够用), 「有 − 无」亮度 > thr 的像素个数 n (有烟),
//   其中红分量比蓝分量多涨 8 以上的个数 warm (被火光照亮的琥珀色烟; 灰烟与草木风摆的噪声都不偏暖)
const regionCount = (pg, pairImgs, quad, thr = 12) => pg.evaluate(async ([on, off, quad, thr, loadSrc]) => {
  const load = eval(`(${loadSrc})`), W = window.__W, H = window.__H;
  const A = (await load(on)).d, B = (await load(off)).d;
  const cl = (v, n) => Math.max(0, Math.min(n - 1, Math.round(v)));
  const px = (d, x, y) => { const i = (cl(y, H) * W + cl(x, W)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const xs = quad.map((q) => q[0]), ys = quad.map((q) => q[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(W - 1, Math.ceil(Math.max(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)));
  const inside = (x, y) => {   // 凸四边形: 点在四条边的同一侧
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = quad[i], b = quad[(i + 1) % 4], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
      if (c !== 0) { if (!sign) sign = Math.sign(c); else if (Math.sign(c) !== sign) return false; }
    }
    return true;
  };
  let n = 0, warm = 0, area = 0;
  for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) {
    if (!inside(x, y)) continue;
    area++;
    const a = px(A, x, y), b = px(B, x, y), dl = lum(a) - lum(b);
    if (dl > thr) n++;                                         // 有烟 (亮过背景)
    // 被火光照亮 (琥珀色): 加了烟的这个像素自己就偏暖 (r − b > 8)。
    // (2026-12-02 改: 第一版是「加了烟后红比蓝比无烟时多涨 8」—— 中性的灰烟挡在偏蓝的月光背景前也满足; 火灭之后这类像素仍占峰值的 4%–30% (随烟团的随机位置变),
    //  C4 的「≤ 峰值的 25%」约一成的遍数会挂。诊断里旧定义算作暖色的像素 95%–98% 背景偏蓝 (b − r ≈ 35), 像素自己却是偏蓝的。
    //  改成「像素自己偏暖」: 峰值 1.68–2.79 万, 火灭 0.4 秒后占峰值的 5%–10%)
    if (dl > thr && a[0] - a[2] > 8) warm++;
  }
  return { n, warm, area };
}, [...pairImgs, quad, thr, LOAD_SRC]);

// ---------------------------------------------------------------------------------------------- A --
if (ONLY.has("A")) {
  const page = await openPage({ viewport: { width: 1280, height: 720 } }, false);
  const a0 = await page.evaluate(() => {
    const g = window.__game, fw = g.fireworks, gr = g.fwGround, tr = g.fwTrails;
    const mat = (m) => (m ? [m.blending, m.blendSrc, m.blendDst, m.transparent, m.depthWrite, m.premultipliedAlpha] : null);
    return { hasGr: !!gr, hooked: !!gr && fw.onAscent === gr.ascent, recipes: gr?.recipes, order: gr ? [gr.mesh.renderOrder, gr.smokeMesh.renderOrder, gr.glowMesh.renderOrder] : null,
      blend: gr ? [mat(gr.mesh.material), mat(gr.smokeMesh.material), mat(gr.glowMesh.material)] : null,
      lights: gr?.lights.length, lightsInScene: !!gr && gr.lights.every((l) => l.parent === g.scene), lightsOn: gr?.lights.filter((l) => l.intensity > 0).length,
      cap: gr?.stats().cap, trRecipes: tr ? Object.keys(tr.recipes).sort() : [], show: fw.showRecipes, tracer: fw.tracerRecipes,
      fanGone: tr ? tr.spawn({ id: "fan", x: 0, y: 0, z: 0 }) === 0 && tr.spawn({ id: "geyser", x: 0, y: 0, z: 0 }) === 0 : null,
      height: gr?.stats().height, st: gr?.stats() };
  });
  check("A1 接线: main.js 建了 fw_ground 并接在烟花的 onAscent 上 (就是模块自己的 ascent); 层序 亮划 -0.2 / 烟 -0.55 / 火光 0.05; 亮划与火光纯加色 (One/One), 烟是预乘的普通混合; 亮划池 ≥ 32768",
    a0.hasGr && a0.hooked && a0.order?.join() === "-0.2,-0.55,0.05" && a0.blend[0].join() === "5,201,201,true,false,false" && a0.blend[1][4] === false && a0.blend[1][5] === true &&
    a0.blend[2].join() === "5,201,201,true,false,false" && a0.cap >= 32768,
    `层序 ${a0.order?.join("/")}, 池 ${a0.cap}, 混合 ${a0.blend?.map((b) => b.join(":")).join(" | ")}`);
  check("A2 花型: 地面件 fanG 金扇 / fanS 橙扇 / geyser 金喷泉; fw_trails 里不再有 fan / geyser (spawn 返回 0, 线型花型仍是七种); 带升空亮柱的 = 巨菊 / 金瀑布 / 金菊 / 双色牡丹 (芯与墙里的小弹不带); 大秀的花型仍是十一种",
    a0.recipes?.join() === "fanG,fanS,geyser" && a0.fanGone === true && a0.trRecipes.join() === "brush,kamuro,kiku,kikuG,ring,srain,yanagi" &&
    [...a0.tracer].sort().join() === "kamuro,kiku,kikuG,peony2" && a0.show.length === 11,
    `地面件 ${a0.recipes?.join(" ")} | fw_trails ${a0.trRecipes.join(" ")} | tracer ${a0.tracer?.join(" ")}`);
  check("A3 地面点光启动时建好: 4 盏, 都在场景里, 不点火时强度都是 0 (运行时加灯会让所有受光材质重编译); 高度倍率 = 2 (用户 2026-11-30 定)",
    a0.lights === 4 && a0.lightsInScene && a0.lightsOn === 0 && a0.height === 2 && a0.st.on === 0 && a0.st.alive === 0,
    `${a0.lights} 盏 (亮着 ${a0.lightsOn}), 高度倍率 ${a0.height}`);
  const a4 = await page.evaluate(async () => {
    const g = window.__game, gr = g.fwGround, S = window.__settings.store, out = {};
    const read = () => ({ ...gr.stats(), su: gr.mesh.material.uniforms.uBright.value, gu: gr.glowMesh.material.uniforms.uBright.value });
    for (const v of [0, 50, 200]) { S.set("fireworkSmoke", v); await new Promise((r) => setTimeout(r, 250)); out["smoke" + v] = read().smokeK; }
    for (const v of [200, 0]) { S.set("fireworkBright", v); await new Promise((r) => setTimeout(r, 250)); out["bright" + v] = [read().brightK, read().su, read().gu]; }
    S.set("fireworkSmoke", 100); S.set("fireworkBright", 100); await new Promise((r) => setTimeout(r, 250));
    out.back = [read().smokeK, read().brightK, read().su, read().gu];
    return out;
  });
  check("A4 跟着设置: 烟量跟「烟花烟雾」(0 → 0, 50% → 0.5, 200% → 2), 亮划 / 火光跟「烟花亮度」(200% → 2, 0 → 0), 改回 100% 复原",
    a4.smoke0 === 0 && a4.smoke50 === 0.5 && a4.smoke200 === 2 && a4.bright200.join() === "2,2,2" && a4.bright0.join() === "0,0,0" && a4.back.join() === "1,1,1,1",
    JSON.stringify(a4));
  const a5 = await page.evaluate(() => {
    const g = window.__game, fw = g.fireworks, gr = g.fwGround, ev = [], out = {}, tube = (id, x) => ({ id, x, y: 40, z: -90, mz: 40, ax: 0, ay: 1, az: 0 });
    fw.onLaunch = () => {};   // 验收脚本会改写取证的 onLaunch —— 亮柱走的是专用钩子, 不能受影响
    out.stillHooked = fw.onAscent === gr.ascent;
    const t0 = gr.stats().tracers;
    fw.launchTube(tube("A5a", 0), 20, 2, "kiku");
    out.kiku = gr.stats().tracers - t0;
    fw.launchTube(tube("A5b", 5), 20, 2, "pistil");
    fw.launchTube(tube("A5c", -5), 20, 2, "yanagi");
    out.others = gr.stats().tracers - t0 - out.kiku;
    fw.onAscent = (e) => { ev.push({ tracer: e.tracer, recipe: e.recipe, T: e.T, v: +Math.hypot(e.vx, e.vy, e.vz).toFixed(3), keys: Object.keys(e).sort().join() }); gr.ascent(e); };
    fw.launchTube(tube("A5d", 0), 20, 2, "kamuro");
    fw.onAscent = gr.ascent; fw.onLaunch = null;
    out.ev = ev[0] ?? null;
    const ts = gr.strands().filter((q) => q.kind === "tracer");
    out.tracerStrands = ts.length;
    out.ballistic = ts.length > 0 && ts.every((q) => q.drag === 0 && Math.abs(q.g - 7.5) < 1e-6 && q.life === 2);
    return out;
  });
  check("A5 升空亮柱走专用钩子 onAscent (取证的 onLaunch 被改写也照出): 巨菊 / 金瀑布各出 1 根亮柱 (每根 = 白芯 + 两根金晕 = 3 条, 不受阻尼的抛物线, 活到炸点), 芯 / 银柳不出; 事件带 { t, x, y, z, vx, vy, vz, T, recipe, tracer, show }",
    a5.stillHooked && a5.kiku === 1 && a5.others === 0 && a5.ev?.tracer === true && a5.ev.recipe === "kamuro" && a5.ev.T === 2 && a5.ev.v === 20 &&
    a5.ev.keys === "T,recipe,show,t,tracer,vx,vy,vz,x,y,z" && a5.tracerStrands === 6 && a5.ballistic === true,
    JSON.stringify(a5));
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------- B -- (像素判据在 4K@150% 上做: 24 米外 1 米 = 69 设备像素, 颗粒 (路上每 0.22 米一颗) 才分得开)
if (["B", "C", "D"].some((k) => ONLY.has(k))) {
  const p4 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await setS(p4, "bloomStrength", 0);   // 像素判据要干净: 关掉辉光
  await setS(p4, "fireworkSmoke", 0);
  await setS(p4, "auroraLight", 0);   // 极光在自己漂: 「有 / 无」两张隔一两秒, 不关掉的话差的全是极光 (这个朝向正好压着一道帘幕)
  await stand(p4, 0.2);
  await rig(p4);
  if (process.env.DBG) await p4.evaluate(() => { window.__dbgB = true; });
  if (ONLY.has("B")) {
    // ---- 数值: 与顶点着色器同一个解析解, 读 900 束金扇 (4500 颗粒子) 的出生数据 ----
    const NUM = await p4.evaluate(() => {
      const g = window.__game, gr = g.fwGround, q = window.__at(24, -3, 0), t0 = window.__clock;
      const n = gr.spawn({ kind: "fanG", x: q.x, y: q.y, z: q.z, n: 900, t: t0 });
      const all = gr.strands(t0), k = 2.4, vDie = 1.4, D = 180 / Math.PI, P = window.__posAt;
      let angEnd = 0, angMid = 0, lifeBad = 0, falls = 0, reach = 0, top = 0, wings = 0, gMax = 0;
      const dot = (p, q2, v) => ((p[0] - q2.x) * v[0] + (p[1] - q2.y) * v[1] + (p[2] - q2.z) * v[2]);
      for (const p of all) {
        const v0 = Math.hypot(p.vx, p.vy, p.vz), vv = [p.vx, p.vy, p.vz], pe = P(p.life, p), pm = P(p.life * 0.5, p);
        const L = Math.hypot(pe[0] - p.x, pe[1] - p.y, pe[2] - p.z), Lm = Math.hypot(pm[0] - p.x, pm[1] - p.y, pm[2] - p.z);
        angEnd = Math.max(angEnd, Math.acos(Math.min(1, dot(pe, p, vv) / (L * v0))) * D);
        angMid = Math.max(angMid, Math.acos(Math.min(1, dot(pm, p, vv) / (Lm * v0))) * D);
        const lf = p.life / (Math.log(v0 / vDie) / k);
        if (lf < 0.84 || lf > 1.11) lifeBad++;
        if (pe[1] < pm[1]) falls++;
        reach = Math.max(reach, L);
        gMax = Math.max(gMax, p.g);
        const el = Math.atan2(Math.hypot(p.vx, p.vz), p.vy) * D;
        if (el > 25.5) wings++;
        if (el <= 24.5 && v0 > 18) top = Math.max(top, pe[1] - p.y);
      }
      return { n, strands: all.length, angEnd, angMid, lifeBad, falls, reach, top, wings: wings / all.length, caps: [...new Set(all.map((p) => p.winCap))], g: gMax, drag: all[0].drag, height: g.fwGround.stats().height };
    });
    check("B1 颗粒沿直线发散 (数值: 900 束 = 4500 颗): 每颗粒子从喷口到熄灭的位置都在出喷口那一条射线上 —— 熄灭处偏离出射方向 ≤ 6.5° (两翼的火星最斜), 半程处 ≤ 2.5°",
      NUM.n === 4500 && NUM.strands === 4500 && NUM.angEnd <= 6.5 && NUM.angMid <= 2.5,
      `最大偏离 熄灭处 ${NUM.angEnd.toFixed(2)}° / 半程 ${NUM.angMid.toFixed(2)}°; 重力 ${NUM.g.toFixed(2)} 米/秒², 阻尼 ${NUM.drag}`);
    check("B2 到尽头就熄、不往回垂 (数值): 寿命 = 速度减到 1.4 米/秒的时刻 (×0.84–1.11); 熄灭时是全程最高点 (没有一颗在中途比熄灭时更高); 最远 8.5 米上下",
      NUM.lifeBad === 0 && NUM.falls === 0 && NUM.reach <= 9.0, `寿命出界 ${NUM.lifeBad} 颗, 中途比尽头高 ${NUM.falls} 颗, 最远 ${NUM.reach.toFixed(2)} 米`);
    check("B3 高度 2 倍 (用户 2026-11-30 定: 1.5 或 2 倍里选 2): 中间那一束飞得最高的一颗 (初速 ×1.08、寿命 ×1.1) 熄灭时离喷口 7.7–8.4 米 —— 名义速度的粒子是 7.2 米 (1 倍时 3.6 米), 慢的一颗约 5.5 米; 两翼 (出射角 > 25.5°) 约占 35%",
      NUM.height === 2 && NUM.top >= 7.7 && NUM.top <= 8.4 && NUM.wings > 0.3 && NUM.wings < 0.42,
      `最高 ${NUM.top.toFixed(2)} 米, 两翼占 ${(NUM.wings * 100).toFixed(0)}%`);
    check("B4 任何时刻只有一段亮 (配置): 每颗粒子只亮头身后的一小段 (金扇 0.08 秒走过的路, 橙扇 0.3 秒), 再往回不画", NUM.caps.length === 1 && Math.abs(NUM.caps[0] - 0.08) < 1e-6, `亮划时长上限 ${NUM.caps.join(",")} 秒`);
    await reset(p4);

    // ---- 像素: 0.85 秒时 (粒子已经慢下来, 最容易看得出蜿蜒) 的粒子。8 颗粒子各走一条射线 (自竖直 ±21°, 每 6° 一条 —— 相邻两条至少隔 3.8°, 旁侧采样不会扎到邻居), 每束只出 1 颗。
    //      (一束里的几颗在同一条射线的前后: 快的那颗「身后 0.3 秒」的位置正好是慢的那颗的头, 没法判「走过的路是暗的」) ----
    const RAYS_G = Array.from({ length: 8 }, (_, i) => [-21 + 6 * i, 0]);
    await p4.evaluate((RAYS_G) => { const g = window.__game, q = window.__at(24, -3, 0); window.__tB = window.__clock; g.fwGround.spawn({ kind: "fanG", x: q.x, y: q.y, z: q.z, n: RAYS_G.length, t: window.__tB, rays: RAYS_G, single: true }); }, RAYS_G);
    await step(p4, 1 / 60, 51);
    const pick1 = await p4.evaluate(() => {
      const g = window.__game, age = 0.85, all = g.fwGround.strands(window.__tB + age).filter((q) => q.life > age + 0.02), W = window.__W, H = window.__H, P = window.__posAt, pr = window.__proj;
      const pts = [];
      for (const q of all) {
        const s1 = age, head = pr(P(s1 - 0.006, q)), on1 = pr(P(s1 - 0.025, q)), on2 = pr(P(s1 - 0.045, q));
        if (head[0] < 60 || head[1] < 60 || head[0] > W - 60 || head[1] > H - 60) continue;   // 出画的不采
        let dx = head[0] - on2[0], dy = head[1] - on2[1];
        const L = Math.hypot(dx, dy) || 1;
        dx /= L; dy /= L;
        const side = (sgn) => [on1[0] - dy * 9 * sgn, on1[1] + dx * 9 * sgn];   // 两侧旁 9 像素 (5×5 方窗够到 7–11 像素): 再近就落进亮划自己的光晕 (芯 1 像素多宽, 晕到 4–5 像素)
        pts.push({ i: q.i, nm: "head", p: head }, { i: q.i, nm: "on1", p: on1 }, { i: q.i, nm: "on2", p: on2 }, { i: q.i, nm: "side", p: side(1) }, { i: q.i, nm: "side", p: side(-1) },
          { i: q.i, nm: "back", p: pr(P(s1 - 0.30, q)) }, { i: q.i, nm: "gap", p: pr(P(0.07, q)) });
      }
      return { n: pts.length / 7, pts };
    });
    const m1 = await measure(p4, await pair(p4, {}, { strands: true }), pick1.pts);
    const by = {};
    for (const r of m1) (by[r.i] ??= []).push(r);
    let used = 0, lit = 0, straight = 0, dark = 0;
    const dbg1 = [];
    for (const rs of Object.values(by)) {
      const v = (nm) => rs.filter((r) => r.nm === nm && !r.out), Hd = v("head")[0], a = v("on1")[0], b = v("on2")[0], S = v("side"), B = v("back")[0], Gp = v("gap")[0];
      if (!Hd || !a || !b || !B || !Gp || S.length < 2 || [Hd, a, b, B, Gp, ...S].some((r) => r.off >= 110)) continue;   // 出画 / 背景不干净的不采
      used++;
      const okLit = Hd.d >= 40 && a.d >= 30 && b.d >= 12, okStraight = Math.max(...S.map((r) => r.d)) <= 12, okDark = B.d <= 10 && Gp.d <= 10;
      lit += okLit; straight += okStraight; dark += okDark;
      if (dbg1.length < 6) dbg1.push(`${Hd.d.toFixed(0)}/${a.d.toFixed(0)}/${b.d.toFixed(0)} 侧${S.map((r) => r.d.toFixed(0)).join(",")} 后${B.d.toFixed(0)} 口${Gp.d.toFixed(0)}`);
    }
    check("B5 任何时刻只有一段亮 · 颗粒沿直线发散 (像素: 金扇 0.85 秒, 各走一条射线的 8 颗粒子): 头与头身后 0.025 / 0.045 秒走过的位置亮 (≥ 40 / 30 / 12); 射线两侧旁 9 像素处都是暗的 (两侧都 ≤ 12 —— 亮划就贴在出喷口的那条直线上, 没有左右摆); 头身后 0.3 秒走过的位置与喷口上方 0.07 秒处是暗的 (≤ 10) —— 三条各 ≥ 85%",
      pick1.n === RAYS_G.length && used >= RAYS_G.length - 1 && lit >= 0.85 * used && straight >= 0.85 * used && dark >= 0.85 * used,
      `${used} 颗 (画面内 ${pick1.n}): 亮划 ${lit}, 直线 ${straight}, 身后暗 ${dark} | 头/后0.025/后0.045 两侧 后0.3秒 喷口上: ${dbg1.join(" ; ")}`);
    await reset(p4);

    // ---- 像素: 颗粒感 —— 橙扇的亮划长 (0.3 秒), 沿亮划取剖面, 看起伏是不是落在颗粒周期上。16 束各走一条射线 (自竖直 ±55°), **每束只出 1 颗** (single) ----
    //      (2026-12-02 改: 第一版不加 single, 每束出 4 颗速度略不同的粒子、叠在同一条射线上 —— 剖面是 4 条亮划的叠加, 倍数随它们的相对位置变:
    //       48 段里只有 13–25 段可用, 「≥ 3 倍」的占比 69%–100%, 判据 (≥ 12 段、≥ 75%) 被咬到约一成的遍数。
    //       每束 1 颗之后每段剖面就是一颗粒子自己的亮划: 16 段全可用, 倍数 5–60 (中位约 30); 实心线的变异下 ≥ 3 倍的只有 0–31%)
    const RAYS_S = Array.from({ length: 16 }, (_, i) => [-55 + (110 * i) / 15, 0]);
    await p4.evaluate((RAYS_S) => { const g = window.__game, q = window.__at(24, -3, 0); window.__tB = window.__clock; g.fwGround.spawn({ kind: "fanS", x: q.x, y: q.y, z: q.z, n: RAYS_S.length, t: window.__tB, rays: RAYS_S, single: true }); }, RAYS_S);
    await step(p4, 1 / 60, 24);
    const pick2 = await p4.evaluate(() => {
      const g = window.__game, age = 0.4, all = g.fwGround.strands(window.__tB + age), W = window.__W, H = window.__H, P = window.__posAt, pr = window.__proj, segs = [];
      for (const q of all) {
        const [x, y] = pr(P(age, q));
        if (x < 80 || y < 80 || x > W - 80 || y > H - 80) continue;
        segs.push({ i: q.i, a: pr(P(age - 0.17, q)), b: pr(P(age - 0.02, q)), n: 70 });
      }
      return segs;
    });
    const cnt = (await profile(p4, await pair(p4, {}, { strands: true }), pick2)).map((r) => beadRatio(r.v)).filter((q) => Number.isFinite(q.r)).map((q) => q.r);
    const hist = { "≥5": 0, "3–5": 0, "2–3": 0, "<2": 0 };
    for (const r of cnt) hist[r >= 5 ? "≥5" : r >= 3 ? "3–5" : r >= 2 ? "2–3" : "<2"]++;
    check("B6 颗粒感: 亮划不是实心线 —— 橙扇 0.4 秒时沿各走一条射线的 16 颗粒子 (每束 1 颗) 取「有 − 无」剖面 (头身后 0.02–0.17 秒走过的一段), 起伏落在颗粒周期 (约 15 像素) 上的功率 ≥ 邻频的 3 倍 (≥ 12 段剖面可用、其中 ≥ 75% 过线; 实测 16 段全可用、倍数 5–60 中位约 30); 实心线只有细线的锯齿, 没有哪个频段突出 (邻频之比在 1 上下, 过线的 0–31%)",
      cnt.length >= 12 && cnt.filter((r) => r >= 3).length >= 0.75 * cnt.length,
      `${cnt.length} 段剖面: 倍数分布 ${JSON.stringify(hist)} (最小 ${cnt.length ? Math.min(...cnt).toFixed(1) : "-"}, 中位 ${cnt.length ? cnt.slice().sort((a, b) => a - b)[cnt.length >> 1].toFixed(1) : "-"})`);
    await reset(p4);
  }
  p4BCD = p4;
}
// ---------------------------------------------------------------------------------------------- C -- (真场地: 清单里的 fan2_W, 站在它东北 10 米的草坪上)
const setCam = (pg, pos, yawDeg, pitchDeg) => pg.evaluate(([pos, yaw, pitch]) => {
  const c = window.__game.camera; c.rotation.order = "YXZ";
  c.position.set(pos[0], pos[1], pos[2]); c.rotation.set((pitch * Math.PI) / 180, -(yaw * Math.PI) / 180, 0); c.updateMatrixWorld(true);
}, [pos, yawDeg, pitchDeg]);
if (ONLY.has("C")) {
  const p4 = p4BCD, FAN = { x: -10.5, z: 118 };
  await reset(p4);
  await setCam(p4, [-7.9, 1.65, 127.5], 15.3, 4);
  await frames(p4, 3);
  const geo = await p4.evaluate(([FAN]) => {
    const pr = window.__proj, smoke = [];
    // 采样点在喷泉东侧 (烟随风往东漂): 横 1.2 / 2.2 / 3.2 米 × 高 1.4 / 2.3 / 3.2 米
    return {
      lawn: [[-1.2, -2.6], [1.2, -2.6], [-2.4, -1.6], [2.4, -1.6]].map((d) => ({ nm: "lawn", p: pr([FAN.x + d[0], 0.02, FAN.z + d[1]]) })),   // 喷泉前后的草坪 (扇面之外)
      far: { nm: "far", p: pr([-18, 0.02, 112]) },
      nozzle: { nm: "nozzle", p: pr([FAN.x, 0.74, FAN.z]) },
      // 烟: 喷泉下风处 (东侧) 横 0.5–4.5 米 × 高 0.8–4.5 米 的立面 (离扇面 0.6 米, 烟团飘过去的那一片)
      smokeQuad: [[0.5, 0.8], [4.5, 0.8], [4.5, 4.5], [0.5, 4.5]].map((d) => pr([FAN.x + d[0], d[1], FAN.z + 0.6])),
    };
  }, [FAN]);
  const okI = await p4.evaluate(([FAN]) => { const gr = window.__game.fwGround; window.__tC = window.__clock; return !!gr.ignite({ id: "C", type: "fan", kind: "fanG", x: FAN.x, z: FAN.z, dur: 3 }); }, [FAN]);
  await step(p4, 1 / 60, 72);   // 1.2 秒
  const mL = await measure(p4, await pair(p4, { strands: true, glow: true, smoke: true }, { strands: true, glow: true, smoke: true, light: true }), [...geo.lawn, geo.far]);
  const lawnD = mL.filter((q) => q.nm === "lawn" && !q.out).map((q) => q.d), farD = mL.filter((q) => q.nm === "far" && !q.out).map((q) => q.d);
  check("C1 地面照明: 点着 1.2 秒时喷泉前后的草坪上有光斑 (4 个采样点「有灯 − 无灯」的中位 ≥ 6); 8 米外 (同一盏灯的射程里, 按 1/r² 衰减) 不到近处的一半",
    okI && lawnD.length === 4 && med(lawnD) >= 6 && (farD.length === 0 || Math.max(...farD) <= 0.6 * med(lawnD)),
    `草坪 ${lawnD.map((v) => v.toFixed(1)).join(" ")}, 远处 ${farD.map((v) => v.toFixed(1)).join(" ")}`);
  const gOn = await measure(p4, await pair(p4, { strands: true, smoke: true }, { strands: true, smoke: true, glow: true }), [geo.nozzle]);
  await step(p4, 1 / 60, 180);   // 到停火星后 1.2 秒
  const gOff = await measure(p4, await pair(p4, { strands: true, smoke: true }, { strands: true, smoke: true, glow: true }), [geo.nozzle]);
  check("C2 喷口火光: 点着时喷口上是白热的亮芯 (「有 − 无」≥ 80); 停火星 1.2 秒后熄掉 (≤ 10)",
    !gOn[0].out && gOn[0].d >= 80 && !gOff[0].out && gOff[0].d <= 10, `点着 ${gOn[0].d.toFixed(0)} → 停火星后 ${gOff[0].d.toFixed(0)}`);
  await reset(p4);
  await setS(p4, "fireworkSmoke", 100);
  await p4.evaluate(([FAN]) => { window.__tC = window.__clock; window.__game.fwGround.ignite({ id: "C", type: "fan", kind: "fanG", x: FAN.x, z: FAN.z, dur: 3 }); }, [FAN]);
  await step(p4, 1 / 60, 120);   // 2.0 秒
  const smokeAt = async () => regionCount(p4, await pair(p4, { strands: true }, { strands: true, smoke: true }), geo.smokeQuad);   // 这片立面里: 有烟 / 被照亮的像素数
  const c2 = await smokeAt(), p2 = await p4.evaluate(() => { const q = window.__game.fwGround.stats(); return { puffs: q.puffs, on: q.on }; });
  await step(p4, 1 / 60, 84);    // 停火星后 0.4 秒
  const cEnd = await smokeAt();
  const twMid = await p4.evaluate(() => { const q = window.__game.fwGround.stats(); return { twinkles: q.twinkles, puffs: q.puffs, on: q.on }; });
  await step(p4, 1 / 60, 144);   // 停火星后 2.8 秒
  const cLate = await smokeAt();
  const twLate = await p4.evaluate(() => { const q = window.__game.fwGround.stats(); return { tw: q.twinkles, on: q.on, lit: q.lit, puffs: q.puffs }; });
  const fmt = (c) => `${c.warm} / 有烟 ${c.n} (区域 ${c.area})`;
  check("C3 被火光照亮的烟 (设置「烟花烟雾」100%): 点着 2 秒时喷泉下风处 (东侧 4 米 × 高 3.7 米的立面) 被火光照亮的琥珀色烟 ≥ 8000 个采样 (「有烟 − 无烟」> 12 且这个像素自己偏暖; 实测 1.68–2.79 万), 烟团 20–40 团 (一个金扇每秒 15 团)",
    p2.puffs >= 20 && p2.puffs <= 40 && c2.warm >= 8000,
    `2.0 秒: 被照亮 ${fmt(c2)}, 烟团 ${p2.puffs}`);
  check("C4 火灭了烟先失去照明、再散掉, 白闪余烬也灭: 停火星 0.4 秒时烟团还在 (≥ 六成) 但已经不被照亮 (偏暖的像素 ≤ 峰值的 25%; 实测 5%–10%), 扇面里有白闪余烬 (> 0 颗); 2.8 秒时烟团 0、余烬 0 颗、喷口火光与地面照明都熄",
    c2.warm >= 8000 && twMid.puffs >= 0.6 * p2.puffs && cEnd.warm <= 0.25 * c2.warm && twMid.twinkles > 0 && twLate.puffs === 0 && twLate.tw === 0 && twLate.on === 0 && twLate.lit === 0,
    `停火星后 0.4 秒: 被照亮 ${fmt(cEnd)} (烟团 ${twMid.puffs}, 余烬 ${twMid.twinkles} 颗); 2.8 秒: ${fmt(cLate)} (烟团 ${twLate.puffs}), 余烬 ${twLate.tw} 颗, 亮着的灯 ${twLate.lit}`);
  await setS(p4, "fireworkSmoke", 0);
}

// ---------------------------------------------------------------------------------------------- D --
if (ONLY.has("D")) {
  const p4 = p4BCD;
  await reset(p4);
  await setCam(p4, [TOWER.x, 41.65, TOWER.z + 4.6], 180, 15);   // 环廊南侧朝南抬头 15°
  await frames(p4, 3);
  const L0 = await p4.evaluate(() => {
    const g = window.__game, fw = g.fireworks, q0 = window.__at(110, -20, 0), q1 = window.__at(110, -20, 14), tube = (id, q) => ({ id, x: q.x, y: q.y, z: q.z, mz: q.y, ax: 0, ay: 1, az: 0 });
    const tr0 = g.fwGround.stats().tracers;
    fw.launchTube(tube("D-kiku", q0), 41.25, 5.5, "kiku");   // 飞 5.5 秒 (和巨菊一样): 竖直初速 = g·T, 最高点 110 米
    fw.launchTube(tube("D-pistil", q1), 41.25, 5.5, "pistil");
    return { q0: [q0.x, q0.y, q0.z], q1: [q1.x, q1.y, q1.z], tr0 };
  });
  await step(p4, 1 / 60, 276);   // 4.6 秒 (还没到炸点)
  const pts = await p4.evaluate(([q0, q1]) => {
    const pr = window.__proj, at = (q, a) => pr([q[0], q[1] + 41.25 * a - 3.75 * a * a, q[2]]);   // 与 fireworks 的闭式解同式: p = p0 + v·t − ½g·t²
    const c = at(q0, 4.4), c1 = at(q0, 4.42), dx = c[0] - c1[0], dy = c[1] - c1[1], L = Math.hypot(dx, dy) || 1, side = (s) => [c[0] - (dy / L) * s, c[1] + (dx / L) * s];
    return [{ nm: "head", p: at(q0, 4.58) }, { nm: "b1", p: c }, { nm: "b2", p: at(q0, 4.2) }, { nm: "d1", p: at(q0, 2.6) }, { nm: "d2", p: at(q0, 0.6) },
      { nm: "s5", p: side(5) }, { nm: "s5", p: side(-5) }, { nm: "s40", p: side(40) }, { nm: "s40", p: side(-40) }, { nm: "p1", p: at(q1, 4.4) }, { nm: "p2", p: at(q1, 4.2) }];
  }, [L0.q0, L0.q1]);
  const md = await measure(p4, await pair(p4, {}, { strands: true, glow: true }), pts);
  const g1 = (nm) => md.filter((q) => q.nm === nm && !q.out).map((q) => q.d);
  const st = await p4.evaluate(() => { const g = window.__game.fwGround; return { tracers: g.stats().tracers, heads: g.stats().heads, n: g.strands().filter((q) => q.kind === "tracer").length }; });
  const b1 = Math.min(...g1("b1"));
  // 亮柱的衰减按秒设计: 头身后 0.35 秒全亮, 之后 0.75 秒时间常数 —— 2.0 秒前走过的位置约剩一成 (还在, 但比头身后暗得多), 4.0 秒前的基本没了。
  // 实拍 (参考 4.5s): 亮柱约占可见尾迹的上 35%, 再往下是细点线 —— 5.5 秒的飞行里亮的是头身后约 2 秒
  check("D1 升空亮柱跟着弹头走 (飞 5.5 秒的巨菊, 出膛 4.6 秒, 「有 − 无」): 弹头亮 (≥ 60), 头身后 0.2 / 0.4 秒走过的位置亮 (≥ 40 / 30); 再往回暗下去 —— 2.0 秒前走过的位置不到头身后的 70%, 4.0 秒前走过的位置 ≤ 12 (走过的路上只剩细点线)",
    st.tracers - L0.tr0 === 1 && st.heads === 1 && st.n === 3 && g1("head").length === 1 && g1("head")[0] >= 60 && b1 >= 40 && Math.min(...g1("b2")) >= 30 &&
    Math.max(...g1("d1")) <= 0.7 * b1 && Math.max(...g1("d2")) <= 12,
    `弹头 ${g1("head").map((v) => v.toFixed(0))} | 头身后 0.2s ${g1("b1").map((v) => v.toFixed(0))} / 0.4s ${g1("b2").map((v) => v.toFixed(0))} / 2.0s ${g1("d1").map((v) => v.toFixed(0))} / 4.0s ${g1("d2").map((v) => v.toFixed(0))}; 亮柱 ${st.n} 条, 亮柱 ${st.tracers - L0.tr0} 根, 弹头 ${st.heads} 个`);
  check("D2 亮柱是「细白芯 + 宽淡的金晕」: 中线两侧 5 像素处还看得见 (两侧都 ≥ 40), 40 像素外回到夜空 (≤ 15); 芯 (pistil, 同一时刻在旁边 14° 升起, 同样飞 5.5 秒) 没有亮柱 —— 它头身后的位置 ≤ 巨菊头身后的 25%",
    g1("s5").length === 2 && Math.min(...g1("s5")) >= 40 && g1("s40").length === 2 && Math.max(...g1("s40")) <= 15 &&
    g1("p1").length === 1 && g1("p1")[0] <= 0.25 * b1 && g1("p2")[0] <= 0.25 * Math.min(...g1("b2")),
    `±5 像素 ${g1("s5").map((v) => v.toFixed(0)).join("/")} | ±40 像素 ${g1("s40").map((v) => v.toFixed(0)).join("/")} | 芯 ${g1("p1").map((v) => v.toFixed(0))} / ${g1("p2").map((v) => v.toFixed(0))}`);
}
// ---------------------------------------------------------------------------------------------- E --
const camP = (pg, x, z, yaw, pitch) => pg.evaluate(([x, z, yaw, pitch]) => { const p = window.__game.player; p.teleport(x, z, 0); p.setView(yaw, pitch); }, [x, z, yaw, pitch]);
const waitT = (pg, t, timeout = 60000) => pg.waitForFunction((t) => { const s = window.__game.fwShowJp.state; return s.t >= t || s.phase === "idle"; }, t, { timeout }).then(() => true).catch(() => false);
// 出束数的期望值 = 花型频率 × 密度倍率 × ∫(0.3 + 0.7 × 包络) dt —— 包络与 fx/fw_ground.js 的 groundEnvelope 同式 (起势 0.45 秒 / 收尾 0.8 秒)
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const envAt = (age, rem) => sm(0, 0.45, age) * (0.22 + 0.78 * sm(0, 0.8, rem));
const expectPackets = (rate, dur, k) => { let s = 0; for (let t = 0.0025; t < dur; t += 0.005) s += (0.3 + 0.7 * envAt(t, dur - t)) * 0.005; return rate * k * s; };
if (ONLY.has("E")) {
  const pe = await openPage({ viewport: { width: 1280, height: 720 } }, false);
  const ev = await pe.evaluate(() => {
    const J = window.__game.fwShowJp, out = {};
    for (const d of [50, 150, 200]) {
      window.__settings.store.set("fireworkShowDensity", d);
      const P = J.preview().plan, em = P.filter((c) => c.emit), fans = em.filter((c) => c.emit.type === "fan").sort((a, b) => a.emit.x - b.emit.x), gy = em.filter((c) => c.emit.type === "geyser").sort((a, b) => a.t - b.t);
      out[d] = { cues: P.length, shells: P.length - em.length, emitters: em.length, ok: em.every((c) => c.emit && c.kind && c.rate > 0),
        row: fans.map((c) => c.kind).join(" "), fanT: fans.every((c) => c.t === 0 && c.dur === 4), fanRate: [...new Set(fans.map((c) => c.rate))].sort((a, b) => a - b).join("/"),
        gy: gy.map((c) => `${c.t}:${c.kind}:${c.dur}`).join(" "), gyRate: [...new Set(gy.map((c) => c.rate))].join("/") };
    }
    window.__settings.store.set("fireworkShowDensity", 150);
    return out;
  });
  const E1 = ev[150];
  check("E1 脚本 (只排不点): 150% 密度一场 1037 项 = 1024 发 + 13 个地面发射器 (墙的发数随密度变, 发射器 13 项与频率不变); 开场 8 个喷泉 0 秒点火、各喷 4 秒, 自西向东「橙扇 金扇 橙扇 金扇 金扇 橙扇 金扇 橙扇」(大小相间, 靠主路的两个是金扇); 金喷泉 5 项 (13.7 / 15 / 16.6 / 69.5 / 70.3 秒); 各项的 rate = 花型的出束频率 (金扇 150 / 橙扇 72 / 金喷泉 120, 150% 密度)",
    E1.cues === 1037 && E1.shells === 1024 && E1.emitters === 13 && [50, 150, 200].every((d) => ev[d].emitters === 13 && ev[d].ok && ev[d].row === E1.row && ev[d].fanRate === E1.fanRate && ev[d].gy === E1.gy) &&
    E1.row === "fanS fanG fanS fanG fanG fanS fanG fanS" && E1.fanT && E1.fanRate === "72/150" &&
    E1.gy === "13.7:geyser:1.3 15:geyser:1.3 16.6:geyser:1 69.5:geyser:1.5 70.3:geyser:1.3" && E1.gyRate === "120",
    `${E1.cues} 项 / ${E1.shells} 发 + ${E1.emitters} 个发射器; 一排 ${E1.row}; 频率 ${E1.fanRate}; 金喷泉 ${E1.gy} (${E1.gyRate})`);
  await pe.context().close();
  // 实放 + 截图 (4K@150%, 150% 密度): 站在入口主路上 —— 用户截图的机位 (略偏东, 抬头 8°)
  const pE = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await setS(pE, "bloomStrength", 0);
  await camP(pE, -1.7, 141, Math.PI / 2, 0.05);
  await pE.waitForTimeout(600);
  const trig = await pE.evaluate(() => window.__game.fwShows.trigger());
  await camP(pE, 1.0, 142.0, 0, rad(8));
  const shots = [];
  for (const t of [1.3, 2.8, 4.3]) {
    await waitT(pE, t);
    shots.push(`${t}→${(await pE.evaluate(() => +window.__game.fwShowJp.state.t.toFixed(2)))}`);
    await pE.screenshot({ path: `${outDir}/E_open_${t}.png` });
  }
  await waitT(pE, 5.6);
  const fin = await pE.evaluate(() => {
    const g = window.__game, st = g.fwShowJp.state, gs = g.fwGround.stats();
    return { t: +st.t.toFixed(2), phase: st.phase, em: st.emitters.map((e) => `${e.id}:${e.kind}:${+e.t0.toFixed(2)}:${e.dur}:${e.k}:${e.h.n}:${+e.h.on.toFixed(2)}`).sort(),
      gEm: gs.emitters, on: gs.on, lit: gs.lit, height: gs.height, burning: gs.burning, launched: st.launched };
  });
  check("E2 实放 (150% 密度): 点火那一刻 8 个喷泉按自西向东的大小相间各点一次 (t0 = 0, 喷 4 秒, 密度倍率 1); 到 5.6 秒火光与地面照明都已熄, 条带的粒子都熄了 (只剩烟在散)",
    trig && fin.em.length === 8 && fin.em.map((e) => e.split(":").slice(0, 2).join(":")).join(" ") === "fan1_E:fanG fan1_W:fanG fan2_E:fanS fan2_W:fanS fan3_E:fanG fan3_W:fanG fan4_E:fanS fan4_W:fanS" &&
    fin.em.every((e) => { const q = e.split(":"); return +q[2] < 0.02 && +q[3] === 4 && +q[4] === 1 && +q[6] === 0; }) && fin.gEm === 8 && fin.on === 0 && fin.lit === 0 && fin.burning === 0,
    `${fin.em.join(" ")} | 时刻 ${fin.t}, 照明 ${fin.lit} 盏, 亮着的粒子 ${fin.burning}; 截图时刻 ${shots.join(", ")}`);
  check("E 截图已出 (4K@150%, 辉光 0, 150% 密度, 入口主路): 开场 1.3 / 2.8 / 4.3 秒", true, outDir);
  await pE.context().close();
}

// ---------------------------------------------------------------------------------------------- F --
if (ONLY.has("F")) {
  const idleFrames = (pg, ms) => pg.evaluate((ms) => new Promise((resolve) => {
    const dt = []; let last = performance.now(); const t0 = last;
    const tick = (now) => { dt.push(now - last); last = now; if (now - t0 > ms) resolve(dt); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }), ms);
  const pf = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await setS(pf, "bloomStrength", 0);
  await setS(pf, "fireworkShowDensity", 200);   // 最高密度 = 最坏情况
  await camP(pf, 1.0, 142.0, 0, rad(8));
  await pf.waitForTimeout(700);
  let idle = fstat(await idleFrames(pf, 3000));
  for (let k = 0; k < 2 && idle.p95 > 7.35; k++) { await pf.waitForTimeout(5000); idle = fstat(await idleFrames(pf, 3000)); }
  const noisy = idle.p95 > 7.35;
  await pf.evaluate(() => {
    const g = window.__game, gr = g.fwGround, J = g.fwShowJp, orig = gr.update;
    const S = { dt: [], ts: [], peak: { alive: 0, burning: 0, puffs: 0, lit: 0, emitters: 0 }, over: 0, cpu: 0, cpuN: 0, n: 0, saw: false };
    window.__S = S;
    gr.update = (dt, el) => { const a = performance.now(); orig(dt, el); S.cpu += performance.now() - a; S.cpuN++; if (S.saw) S.cpuRun = (S.cpuRun ?? 0) + (performance.now() - a), S.cpuRunN = (S.cpuRunN ?? 0) + 1; };
    let last = performance.now(); const t0 = last;
    const tick = (now) => {
      const d = now - last; last = now; const st = J.state;
      if (st.phase !== "idle") S.saw = true;   // 点火之前 (clearing / 还没按) 不计
      if ((S.saw && st.t >= 6.2) || (S.saw && st.phase === "idle") || now - t0 > 90000) { S.done = true; return; }
      if (!S.saw) { requestAnimationFrame(tick); return; }
      S.dt.push(d); S.ts.push(st.t); S.n++;
      if (S.n % 10 === 0) {   // stats 要扫整池, 每 10 帧读一次
        const s = gr.stats(), P = S.peak;
        P.alive = Math.max(P.alive, s.alive); P.burning = Math.max(P.burning, s.burning); P.puffs = Math.max(P.puffs, s.puffs); P.lit = Math.max(P.lit, s.lit); P.emitters = Math.max(P.emitters, s.emitters);
        S.over = s.overflow;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await camP(pf, -1.7, 141, Math.PI / 2, 0.05);
  await pf.waitForTimeout(500);
  const trig = await pf.evaluate(() => window.__game.fwShows.trigger());
  await camP(pf, 1.0, 142.0, 0, rad(8));
  await waitT(pf, 5.5);   // 双巨菊 5.75 秒才炸: 这时两根亮柱 (出膛 0.45 / 0.6 秒, 活 5–5.3 秒) 的 6 条都该还在场
  const tr = await pf.evaluate(() => { const g = window.__game.fwGround; return { n: g.strands().filter((q) => q.kind === "tracer").length, t: +window.__game.fwShowJp.state.t.toFixed(2), spawned: g.stats().spawned }; });
  await pf.waitForFunction(() => window.__S.done, null, { timeout: 90000 });
  const S = await pf.evaluate(() => window.__S);
  const d = await pf.evaluate(() => {
    const g = window.__game, st = g.fwShowJp.state, gs = g.fwGround.stats();
    return { t: st.t, plan: st.plan.length, k: st.layout.k, cap: gs.cap, smokeCap: gs.smokeCap, height: gs.height, n: st.emitters.map((e) => [e.kind, e.h.n]), sparks: st.sparks };
  });
  const win = S.dt.map((v, i) => [v, S.ts[i]]).filter((q) => q[1] >= 0.4 && q[1] <= 4.0).map((q) => q[0]);
  const w = fstat(win), slow = win.filter((v) => v > 9).length;
  check("F0 测量环境: 空场帧间隔 p95 ≤ 7.35ms (空场自己在抖 = 机器上有别的负载 / 锁屏, 下面的性能读数不可信)", !noisy,
    `空场 avg ${idle.avg.toFixed(2)}ms (p95 ${idle.p95.toFixed(2)}, max ${idle.max.toFixed(1)})${noisy ? " —— 重测 3 次仍在抖, 本段结果不可信, 请稍后重跑" : ""}`);
  check("F1 4K@150% 开场 (200% 密度): 亮划池不溢出 (同屏峰值 ≤ 池 32768; 开场 6 秒累计出 2.1 万条, 环形指针不覆写还活着的亮柱), 烟团 ≤ 1024, 8 个地面发射器都在、4 盏灯都点着过, 高度倍率 2",
    trig && S.peak.alive <= d.cap && S.peak.alive > 3000 && S.over === 0 && S.peak.puffs <= d.smokeCap && S.peak.emitters === 8 && S.peak.lit === 4 && d.height === 2 && tr.n === 6,
    `峰值: 亮划 ${S.peak.alive} (亮着 ${S.peak.burning}) / ${d.cap}, 烟团 ${S.peak.puffs} / ${d.smokeCap}, 发射器 ${S.peak.emitters}, 灯 ${S.peak.lit}; 溢出 ${S.over}; ${tr.t} 秒时在场的亮柱 ${tr.n} / 6 条 (累计已出 ${tr.spawned} 条)`);
  check("F2 开场的时段 (脚本 0.4–4.0 秒: 8 个喷泉 + 亮柱 + 烟 + 4 盏灯同屏) 不掉帧: 帧间隔 avg ≤ 空场 + 0.25ms, 超过 9ms 的帧 ≤ 0.5%",
    !noisy && w.n > 300 && w.avg <= idle.avg + 0.25 && slow <= Math.max(4, 0.005 * w.n),
    `开场 avg ${w.avg.toFixed(2)} / p95 ${w.p95.toFixed(2)} / max ${w.max.toFixed(1)}ms, >9ms ${slow}/${w.n} 帧 | 空场 avg ${idle.avg.toFixed(2)} / p95 ${idle.p95.toFixed(2)}ms`);
  check(`F3 CPU 耗时: 开场的 6 秒里 fwGround.update 平均 ≤ 0.3ms/帧 (共 ${S.cpuRunN ?? 0} 帧; 每帧推进发射器、重排烟与火光、拨时钟)`, (S.cpuRunN ?? 0) > 300 && S.cpuRun / S.cpuRunN <= 0.3,
    `fwGround.update 平均 ${(S.cpuRun / Math.max(1, S.cpuRunN)).toFixed(3)}ms/帧`);
  const eG = expectPackets(150, 4, d.k), eS = expectPackets(72, 4, d.k), bad = d.n.filter(([kind, n]) => Math.abs(n - (kind === "fanG" ? eG : eS)) > 1.5);
  check(`F4 出束数 = 花型频率 × 密度 (${(d.k * 150).toFixed(0)}%) × 包络的积分: 4 个金扇各 ${eG.toFixed(1)} ± 1.5, 4 个橙扇各 ${eS.toFixed(1)} ± 1.5 (出界 0 个)`,
    d.n.length === 8 && bad.length === 0, `实测 ${d.n.map(([k2, n]) => `${k2} ${n}`).join(", ")} (合计 ${d.sparks})`);
  console.log(`      (4K@150% 200% 密度, 到 ${d.t.toFixed(2)} 秒) 脚本 ${d.plan} 项; 整段帧间隔 avg ${fstat(S.dt).avg.toFixed(2)} / max ${fstat(S.dt).max.toFixed(1)}ms`);
  await pf.context().close();
}

if (p4BCD && !p4BCD.isClosed()) await p4BCD.context().close();
check("全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
const pass = results.filter(Boolean).length;
console.log(`\n地面烟花件验证: ${pass}/${results.length} 通过`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
