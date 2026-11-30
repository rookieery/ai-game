// 夜色亮度验证 (2026-11-30): 设置项 / 参数联动 / 像素 / 持久化 / 截图
//   A 设置项     「夜色亮度」在「画面」组第一项 (0–200% · 步长 5 · 默认 100); 默认档各参数 = 加这项之前的基准;
//                默认档画面 = 改动前同机位的实测值 (用户截图机位、天穹时钟 60 秒、辉光关: 近地平天空 42/49/84、上半空 32/38/70)
//   B 参数联动   滑杆 → 天穹 uNight / 雾色 / 背景色 / 月晕 / 月光 / 半球光 / 漂雾冷色 乘同一个线性系数 (0 / 25 / 50 / 100 / 130 / 200);
//                与「月光与环境光」「极光强度」相乘叠加; 越界值钳到 0–2;
//                点光 / 自发光材质 / 拖尾与雨帘的亮度 uniform / 曝光 不随它变 (0% ↔ 200% 逐项相等)
//   C 像素       同机位、天穹与漂雾的时钟持住 (极光正过境的时刻由脚本自己扫出来), 辉光关 (天空区里只有天穹, 量得干净):
//                近地平天空随档位单调变暗、幅度落在改动前量到的自然范围里 (50% ≈ 一半、25% ≈ 四分之一), 0% 全黑;
//                上半空 (极光为主) 在 25% 时 ≤ 35% —— 极光跟着变暗;
//                100% → 25% 天空区没有像素变亮 (按个数判: 草木风摆会让画面底部的零星像素闪一下, 天空区 12 对连拍实测为 0), 灯珠亮芯 (不透明的自发光面) 不变;
//                冻结的同一帧烟花: 用「有烟花 − 藏起烟花」的背景差量烟花加进去的那份光 (线性光), 100% ↔ 25% 能量比 0.72–1.12;
//                对照: 「烟花亮度」拉到 25% 时同一把尺子量出的能量比 ≤ 0.6 (尺子有效);
//                辉光开着时 25% 下近地平仍比辉光关着亮 ≥ 10 (辉光没被缩放)
//   D 持久化     面板滑杆 (DOM) → 参数; 写入 35 → 刷新后保留; 「恢复默认」回到 100
//   E 截图       用户截图机位 × 100 / 50 / 30 / 20 / 0 (用户的设置档: 辉光 0 / 园区照明 25 / 装饰灯 30) + 默认设置档两机位 × 100 / 25 + 环廊烟花帧
// 用法: GAME_URL=http://127.0.0.1:8767 node scripts/verify_night.mjs [输出目录]   ONLY=A,B 单段重跑 (全跑约 20 秒)
// 变异测试: NIGHT_MUTATE=m1 node scripts/verify_night.mjs —— 拦下 dev 服务器吐出的模块改一处, 对应断言必须 FAIL (断言真的咬得住):
//   m1 极光不乘 uNight (只有底色乘) → C3                    m2 月光 / 半球光不乘 → B1 / B2
//   m3 着色器里完全不乘 → C1 / C2 / C3                      m4 nightK 先钳后除 (fx/wisps.js 的旧 bug) → B1 / B2 / B3
//   m5 漂雾冷色不乘 → B1                                   m6 园区点光也乘了 → B4
import { chromium } from "playwright";
import { mkdirSync, existsSync } from "node:fs";

const outDir = process.argv[2] ?? "shots/night";
const BASE_URL = process.env.GAME_URL ?? "http://127.0.0.1:8767";
const ONLY = new Set((process.env.ONLY ?? "A,B,C,D,E").split(","));
const MUTATE = (process.env.NIGHT_MUTATE ?? "").split(",").filter(Boolean);
mkdirSync(outDir, { recursive: true });

const MUTATIONS = {
  m1: { file: "/src/core/world.js", edits: [
    ["pow(h, 0.6));", "pow(h, 0.6)) * uNight;"],
    ["gl_FragColor = vec4(col * uNight, 1.0);", "gl_FragColor = vec4(col, 1.0);"]] },
  m2: { file: "/src/core/world.js", edits: [
    ['moon.intensity = BASE.moon * pct("moonLight") * night;', 'moon.intensity = BASE.moon * pct("moonLight");'],
    ['hemi.intensity = BASE.hemi * pct("moonLight") * night;', 'hemi.intensity = BASE.hemi * pct("moonLight");']] },
  m3: { file: "/src/core/world.js", edits: [["gl_FragColor = vec4(col * uNight, 1.0);", "gl_FragColor = vec4(col, 1.0);"]] },
  m4: { file: "/src/core/config.js", edits: [["Math.min(2, Math.max(0, (v ?? 100) / 100))", "Math.min(2, Math.max(0, v ?? 100)) / 100"]] },
  m5: { file: "/src/fx/mist.js", edits: [["uni.uCool.value.copy(COOL_BASE).multiplyScalar(nightK(s.nightBrightness));", "uni.uCool.value.copy(COOL_BASE);"]] },
  m6: { file: "/src/core/world.js", edits: [["plaza1.intensity = BASE.plaza1 * pct(\"parkLampLight\");", "plaza1.intensity = BASE.plaza1 * pct(\"parkLampLight\") * night;"]] },
};

const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const vecNear = (a, b, tol) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
const lum = (rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];

const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
async function openPage() {
  // 视口取用户实机的 CSS 尺寸 (A 段的基线就是在这个视口下量的)
  const pg = await browser.newPage({ viewport: { width: 1920, height: 953 } });
  pg.on("console", (m) => { if (m.type() === "error" && !m.text().includes("favicon")) errors.push(m.text()); });
  pg.on("pageerror", (e) => errors.push(String(e)));
  for (const id of MUTATE) {
    const mu = MUTATIONS[id];
    if (!mu) throw new Error(`未知的变异 ${id}`);
    await pg.route(`**${mu.file}`, async (route) => {
      const res = await route.fetch();
      let body = await res.text();
      for (const [from, to] of mu.edits) {
        if (!body.includes(from)) throw new Error(`变异 ${id}: 在 ${mu.file} 里找不到要改的那一行`);
        body = body.replace(from, to);
      }
      await route.fulfill({ response: res, body, headers: { ...res.headers(), "cache-control": "no-store" } });
    });
    console.log(`[mutate] ${id}: ${mu.file} 改 ${mu.edits.length} 处`);
  }
  await pg.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => { const b = document.getElementById("enter-btn"); return b && !b.disabled; }, { timeout: 120000 });
  await pg.click("#enter-btn");
  await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 }).catch(async () => {
    await pg.evaluate(() => document.getElementById("enter-btn").click());
    await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 });
  });
  await pg.waitForTimeout(1200);
  await pg.addStyleTag({ content: "#hud, #hud *{visibility:hidden !important}" });
  await pg.evaluate(() => window.__settings.store.set("fireworkRegular", false)); // 关自动秀 (C 段的烟花由脚本自己炸)
  return pg;
}

// 页内工具: 冻结会动的东西 (控制器 / 设施 / 烟花各模块) + 持住天穹与漂雾的时钟 + 读画布像素
// 读像素不开 preserveDrawingBuffer: 这里注册的 rAF 排在游戏循环之后 (它的下一帧在它自己的回调开头就注册了), 同一帧里画面还没被清
async function install(pg) {
  await pg.evaluate(() => {
    const g = window.__game, s = g.scene;
    const find = (pred) => { let r = null; s.traverse((o) => { if (!r && pred(o)) r = o; }); return r; };
    const hex = (c) => (c && c.getHexString ? c.getHexString() : "");
    const T = (window.__nightTest = { frames: {} });
    T.sky = find((o) => o.isMesh && o.material?.uniforms?.uAurora);
    T.glow = find((o) => o.isSprite && hex(o.material?.color) === "d9dcff");
    T.dir = find((o) => o.isDirectionalLight);
    T.hemi = find((o) => o.isHemisphereLight);
    T.mists = [];
    s.traverse((o) => { if (o.isMesh && o.material?.uniforms?.uCool) T.mists.push(o); });
    const Color = (T.Color = s.fog.color.constructor);
    T.FOG0 = new Color("#0a0c1e"); T.BG0 = new Color("#060812"); T.COOL0 = new Color("#5e6c96"); // 改动前的三个基准色
    T.t = 60;
    for (const o of [T.sky, ...T.mists]) {
      const u = o.material.uniforms.uTime;
      if (u) Object.defineProperty(u, "value", { get: () => T.t, set() {} });
    }
    g.player.update = () => {};
    const mods = (T.mods = [g.ferris, g.carousel, g.coaster, g.coasterGate, g.tower, g.interact, g.fireworks, g.fwCurtain, g.fwTrails, g.fwDirector, g.fwShows]);
    T.drv = mods.map((m) => m.update);
    for (const m of mods) m.update = () => {};
    T.virt = performance.now() / 1000;
    // 虚拟时钟驱动 n 步 (C 段炸一发烟花后走到指定年龄再停住 = 冻结的一帧)
    T.step = (n, dt = 1 / 30) => {
      for (let i = 0; i < n; i++) {
        T.virt += dt;
        for (let j = 0; j < T.drv.length; j++) T.drv[j].call(T.mods[j], dt, T.virt);
      }
    };
    T.pose = ({ x, y, z, yaw, pitch }) => {
      g.camera.position.set(x, y, z);
      g.camera.rotation.order = "YXZ";
      g.camera.rotation.set(pitch, yaw, 0);
    };
    // 随「夜色亮度」变的 7 样
    T.night = () => ({
      k: T.sky.material.uniforms.uNight.value, aurora: T.sky.material.uniforms.uAurora.value,
      fog: s.fog.color.toArray(), bg: s.background.toArray(),
      moon: T.dir.intensity, hemi: T.hemi.intensity, glow: T.glow.material.opacity,
      cool: T.mists[0].material.uniforms.uCool.value.toArray(),
    });
    // 不该随它变的一切: 点光 / 自发光强度 / 烟花各渲染器的亮度 uniform / 曝光
    T.rest = () => {
      const lights = [], fx = [], emis = new Map();
      s.traverse((o) => {
        if (o.isPointLight) lights.push(`${hex(o.color)}|${o.distance}|${o.decay}|${o.intensity.toFixed(4)}`);
        const u = o.material?.uniforms;
        if (u?.uBright) fx.push(`trails|${u.uBright.value}`);
        if (u?.uHazeA) fx.push(`curtain|${u.uHazeA.value}|${u.uLineA.value}|${u.uTipA.value}`);
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) if (m.isMeshStandardMaterial && m.emissive && !emis.has(m)) emis.set(m, m.emissiveIntensity);
      });
      return { exposure: g.renderer.toneMappingExposure, lights: lights.sort(), fx: fx.sort(), emis: [...emis].map(([m, v]) => `${m.uuid}|${v}`).sort() };
    };
    const med = (a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
    const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // 两个量天空的区域 (画面高度的比例): 上半空 / 近地平 —— 用户截图机位 (抬头 16°) 下都是纯天空
    T.REG = { up: [0.02, 0.45], hor: [0.56, 0.74] };
    T.reg = (d) => {
      const w = d.width, h = d.height, p = d.data, out = {};
      for (const [name, [f0, f1]] of Object.entries(T.REG)) {
        const rs = [], gs = [], bs = [];
        let sum = 0, n = 0;
        const y0 = Math.floor(h * f0), y1 = Math.floor(h * f1);
        for (let y = y0; y < y1; y += 2) {
          for (let x = (y * 3) % 8; x < w; x += 4) {
            const i = (y * w + x) * 4;
            rs.push(p[i]); gs.push(p[i + 1]); bs.push(p[i + 2]);
            sum += lum(p[i], p[i + 1], p[i + 2]); n++;
          }
        }
        const rgb = [med(rs), med(gs), med(bs)];
        out[name] = { rgb, lum: +lum(rgb[0], rgb[1], rgb[2]).toFixed(1), mean: +(sum / n).toFixed(1) };
      }
      return out;
    };
    // 抓一帧: keep = 留下整幅像素 (给 T.diff 用); 返回各区域的中位 RGB / 亮度 / 均亮
    T.grab = (key, keep = true) => new Promise((resolve) => {
      requestAnimationFrame(() => {
        const c = g.renderer.domElement, w = c.width, h = c.height;
        const c2 = document.createElement("canvas"); c2.width = w; c2.height = h;
        const x = c2.getContext("2d", { willReadFrequently: true });
        x.drawImage(c, 0, 0);
        const d = x.getImageData(0, 0, w, h);
        if (keep) T.frames[key] = d;
        resolve(T.reg(d));
      });
    });
    // 两帧逐像素比 (画面 y0–y1): b 比 a 每通道最多亮多少、变亮 > tol 的像素有几个 (upN); a 里亮度 > thr 的像素 (亮芯) 在 b 里变了多少:
    //   hotBad = 其中变化 > 3 的个数。判「没有像素变亮」用个数不用最大值 —— 草木风摆会让零星几个像素闪一下 (2026-11-30 实测: 只出现在画面
    //   底部, 主路机位 80–90% 高、环廊机位 85% 以下, 每对几个到几十个; 天空区 12 对连拍都是 0), 所以调用时把 y1 收在天空区内
    T.diff = (a, b, f0, f1, thr, tol = 10) => {
      const A = T.frames[a], B = T.frames[b], w = A.width, h = A.height, pa = A.data, pb = B.data;
      let maxUp = -255, upN = 0, hotN = 0, hotBad = 0;
      const y0 = Math.floor(h * f0), y1 = Math.floor(h * f1);
      for (let y = y0; y < y1; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const la = lum(pa[i], pa[i + 1], pa[i + 2]);
          const up = Math.max(pb[i] - pa[i], pb[i + 1] - pa[i + 1], pb[i + 2] - pa[i + 2]);
          if (up > maxUp) maxUp = up;
          if (up > tol) upN++;
          if (la > thr) {
            hotN++;
            const d = Math.max(Math.abs(pb[i] - pa[i]), Math.abs(pb[i + 1] - pa[i + 1]), Math.abs(pb[i + 2] - pa[i + 2]));
            if (d > 3) hotBad++;
          }
        }
      }
      return { maxUp, upN, hotN, hotBad };
    };
    // 幽灵火 + 塔顶灯室的火: 加色精灵, 呼吸明灭 (风摆与它们都不在 __game 上, 冻不住) —— 量烟花时先藏起来
    T.wisps = [];
    s.traverse((o) => { if (o.isSprite && o.material?.color && hex(o.material.color) === "8fe3d9") T.wisps.push(o); });
    T.showWisps = (v) => { for (const o of T.wisps) o.visible = v; };
    // 烟花的三路渲染器: 星体池 / 余烬池 (Points) · 雨帘的枝与烟 + 枝头 · 拖尾带
    T.fwObjects = [];
    s.traverse((o) => { if (o.isPoints && o.material?.uniforms?.uScale) T.fwObjects.push(o); });
    T.fwObjects.push(g.fwCurtain.mesh, g.fwCurtain.tips, g.fwTrails.mesh);
    T.showFw = (v) => { for (const o of T.fwObjects) if (o) o.visible = v; };
    const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    // 烟花加进去的那一份光 (线性光): 有烟花的帧 − 同一帧把烟花藏起来的帧, 画面上部 (0–60%) 每通道取正差求和
    T.energy = (tag) => {
      const A = T.frames[`fw${tag}`], B = T.frames[`bg${tag}`], w = A.width, h = A.height, pa = A.data, pb = B.data;
      let e = 0, n = 0;
      const y1 = Math.floor(h * 0.6);
      for (let y = 0; y < y1; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const f = (Math.max(0, lin(pa[i]) - lin(pb[i])) + Math.max(0, lin(pa[i + 1]) - lin(pb[i + 1])) + Math.max(0, lin(pa[i + 2]) - lin(pb[i + 2]))) / 3;
          if (f > 0.004) { e += f; n++; }
        }
      }
      return { e: +e.toFixed(1), n };
    };
  });
}
const set = (pg, k, v) => pg.evaluate(([k, v]) => window.__settings.store.set(k, v), [k, v]);
const night = (pg, v) => set(pg, "nightBrightness", v);
const frames = (pg, n) => pg.evaluate((n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const hold = (pg, t) => pg.evaluate((t) => { window.__nightTest.t = t; }, t);
const grab = (pg, key, keep = true) => pg.evaluate(([key, keep]) => window.__nightTest.grab(key, keep), [key, keep]);
const snap = (pg) => pg.evaluate(() => ({ n: window.__nightTest.night(), rest: window.__nightTest.rest() }));
const USER = { bloomStrength: 0, parkLampLight: 25, decoLight: 30 }; // 用户实机设置档 (2026-11-25 反推): 辉光关
const GATE = { x: 0.354, y: 1.65, z: 107.135, yaw: -2.97, pitch: 0.274 }; // 用户截图机位: 主路中段朝南看大门, 抬头 16°
const TOWER = { x: 17.5, y: 41.65, z: -26.0, yaw: Math.PI, pitch: 0.12 }; // 缠魂塔环廊南侧朝南平视
const GATE_N = { x: -3.2, y: 1.65, z: 138.5, yaw: 0, pitch: 0.35 }; // 大门口点火台旁朝北抬头 20°
// 在环廊机位炸一发各路渲染器都有的烟花, 走到炸开后 1.3 秒停住 (C / E 共用): 拖尾带 (银柳 / 巨菊 / 金椰束 / 金瀑布) +
// 星体与余烬 (金椰 / 银冠 / 闪星 / 雨帘 / 芯 / 双色牡丹) + 七彩雨帘的枝与烟
async function burstFrame(pg) {
  return pg.evaluate(() => {
    const f = window.__game.fireworks;
    let n = 0;
    const shots = [
      ["yanagi", 5, 52, 70], ["kiku", 17.5, 56, 75], ["brush", 30, 52, 70], ["kamuro", 42, 50, 62], ["palm", -5, 50, 62],
      ["crown", 24, 46, 60], ["strobe", 10, 46, 60], ["rain", 36, 54, 78], ["curtain", 0, 48, 68, 4], ["pistil", 17.5, 56, 75], ["peony2", 48, 50, 70],
    ];
    for (const [id, x, y, z, ci] of shots) if (f.debugBurst(id, x, y, z, ci ?? 0)) n++;
    window.__nightTest.step(40, 1 / 30);
    return { n, stats: f.stats() };
  });
}

const pg = await openPage();
await install(pg);

if (ONLY.has("A")) {
  console.log("\n— A 设置项 —");
  const ui = await pg.evaluate(() => {
    const sec = [...document.querySelectorAll(".set-group")].find((s) => s.querySelector("h3")?.textContent === "画面");
    const input = sec?.querySelector(".set-slider");
    return {
      found: !!sec, label: input?.getAttribute("aria-label"), min: input?.min, max: input?.max, step: input?.step, value: input?.value,
      val: input?.closest(".set-row")?.querySelector(".set-val")?.textContent,
    };
  });
  check("A1 「夜色亮度」是「画面」组第一项: 0–200% · 步长 5 · 默认 100",
    ui.found && ui.label === "夜色亮度" && ui.min === "0" && ui.max === "200" && ui.step === "5" && ui.value === "100" && ui.val === "100%", JSON.stringify(ui));

  const base = (await snap(pg)).n;
  const exp = await pg.evaluate(() => { const T = window.__nightTest; return { fog: T.FOG0.toArray(), bg: T.BG0.toArray(), cool: T.COOL0.toArray() }; });
  check("A2 默认档 (100%) 的七个参数 = 加这项之前的基准",
    base.k === 1 && base.aurora === 0.85 && base.moon === 0.85 && base.hemi === 0.55 && base.glow === 0.4
    && vecNear(base.fog, exp.fog, 1e-6) && vecNear(base.bg, exp.bg, 1e-6) && vecNear(base.cool, exp.cool, 1e-6),
    `uNight ${base.k} · 极光 ${base.aurora} · 月光 ${base.moon} · 半球 ${base.hemi} · 月晕 ${base.glow} · 雾色 ${base.fog.map((v) => v.toFixed(5)).join("/")} · 冷色 ${base.cool.map((v) => v.toFixed(5)).join("/")}`);

  // 改动前同机位的实测值 (原着色器, 2026-11-30 沙盒 k = 1 量了三次都一样): 近地平 42/49/84、上半空 32/38/70
  await pg.evaluate((p) => { window.__nightTest.pose(p); }, GATE);
  await hold(pg, 60);
  for (const [k, v] of Object.entries(USER)) await set(pg, k, v);
  await frames(pg, 6);
  const r = await grab(pg, "a3");
  check("A3 默认档画面 = 改动前同机位的实测值 (天穹时钟 60 s · 辉光关): 近地平 42/49/84 · 上半空 32/38/70 (±2)",
    vecNear(r.hor.rgb, [42, 49, 84], 2) && vecNear(r.up.rgb, [32, 38, 70], 2), `近地平 ${r.hor.rgb.join("/")} · 上半空 ${r.up.rgb.join("/")}`);
}

if (ONLY.has("B")) {
  console.log("\n— B 参数联动 —");
  await pg.evaluate(() => window.__settings.store.reset());
  const exp = await pg.evaluate(() => { const T = window.__nightTest; return { fog: T.FOG0.toArray(), bg: T.BG0.toArray(), cool: T.COOL0.toArray() }; });
  const scale = (v, k) => v.map((x) => x * k);
  const rows = [];
  let all = true;
  for (const v of [0, 25, 50, 100, 130, 200]) {
    await night(pg, v);
    const n = (await snap(pg)).n;
    const k = v / 100;
    const ok = near(n.k, k, 1e-12) && near(n.moon, 0.85 * k, 1e-9) && near(n.hemi, 0.55 * k, 1e-9) && near(n.glow, 0.4 * k, 1e-9)
      && vecNear(n.fog, scale(exp.fog, k), 1e-6) && vecNear(n.bg, scale(exp.bg, k), 1e-6) && vecNear(n.cool, scale(exp.cool, k), 1e-6);
    all = all && ok;
    rows.push(`${v}%:${ok ? "ok" : JSON.stringify(n)}`);
  }
  check("B1 滑杆 → 天穹 / 雾色 / 背景色 / 月晕 / 月光 / 半球光 / 漂雾冷色 都乘同一个线性系数", all, rows.join(" "));

  await night(pg, 50);
  await set(pg, "moonLight", 200);
  let n = (await snap(pg)).n;
  const s1 = near(n.moon, 0.85, 1e-9) && near(n.hemi, 0.55, 1e-9);
  await set(pg, "auroraLight", 0);
  const s2 = (await snap(pg)).n.aurora === 0;
  await set(pg, "auroraLight", 200);
  n = (await snap(pg)).n;
  const s3 = near(n.aurora * n.k, 0.85, 1e-9); // 极光自己的系数在着色器里再乘 uNight
  check("B2 与「月光与环境光」「极光强度」相乘叠加 (50% × 200% = 原基准; 极光强度 0 仍为 0)", s1 && s2 && s3,
    `50% × 月光 200% → 月光 ${n.moon} / 半球 ${n.hemi}; 极光强度 0 → uAurora ${s2 ? 0 : "×"}; 50% × 极光 200% → ${n.aurora} × ${n.k} = ${+(n.aurora * n.k).toFixed(3)}`);
  await set(pg, "moonLight", 100);
  await set(pg, "auroraLight", 100);

  await night(pg, 999);
  const hi = (await snap(pg)).n.k;
  await night(pg, -50);
  const lo = (await snap(pg)).n.k;
  check("B3 越界值钳到 0–2 (999 → 2, −50 → 0)", hi === 2 && lo === 0, `${hi} / ${lo}`);

  await night(pg, 0);
  const r0 = (await snap(pg)).rest;
  await night(pg, 200);
  const r200 = (await snap(pg)).rest;
  const same = JSON.stringify(r0) === JSON.stringify(r200);
  check("B4 0% ↔ 200%: 点光 / 自发光强度 / 烟花亮度 uniform / 曝光 逐项相等", same,
    `点光 ${r0.lights.length} 盏 · 自发光材质 ${r0.emis.length} 个 · 曝光 ${r0.exposure}` + (same ? "" : `  不同: ${JSON.stringify(r0).slice(0, 160)} ↔ ${JSON.stringify(r200).slice(0, 160)}`));
  await night(pg, 100);
}

if (ONLY.has("C")) {
  console.log("\n— C 像素 —");
  await pg.evaluate(() => window.__settings.store.reset());
  for (const [k, v] of Object.entries(USER)) await set(pg, k, v);
  await night(pg, 100);
  await pg.evaluate((p) => { window.__nightTest.pose(p); }, GATE);
  // 扫出极光正过境的时刻 (上半空最亮的那一格)
  let best = { t: 60, lum: -1 };
  for (let t = 0; t <= 240; t += 4) {
    await hold(pg, t);
    await frames(pg, 2);
    const l = (await grab(pg, "", false)).up.lum;
    if (l > best.lum) best = { t, lum: l };
  }
  await hold(pg, best.t);
  const R = {};
  for (const v of [100, 50, 25, 0]) {
    await night(pg, v);
    await frames(pg, 3);
    R[v] = await grab(pg, `c${v}`);
  }
  const L = (v, reg) => R[v][reg].lum;
  const ratio = (a, b, reg) => L(a, reg) / Math.max(L(b, reg), 1e-6);
  const lv = [100, 50, 25, 0];
  console.log(`  极光时刻 t=${best.t}s · 近地平天空 100/50/25/0: ${lv.map((v) => `${L(v, "hor")} (${R[v].hor.rgb.join("/")})`).join(" · ")} · 上半空: ${lv.map((v) => L(v, "up")).join(" / ")}`);
  check("C1 近地平天空: 现状够亮 (基线成立, 42–58), 随档位单调变暗, 0% 全黑",
    L(100, "hor") >= 42 && L(100, "hor") <= 58 && L(100, "hor") > L(50, "hor") && L(50, "hor") > L(25, "hor") && L(25, "hor") > L(0, "hor") && L(0, "hor") <= 1.5,
    lv.map((v) => L(v, "hor")).join(" → "));
  // 改动前量到的: k = 0.5 → 53%, k = 0.25 → 23–29%
  check("C2 变暗幅度在改动前量到的范围里: 50% → 42–64%, 25% → 15–36%",
    ratio(50, 100, "hor") >= 0.42 && ratio(50, 100, "hor") <= 0.64 && ratio(25, 100, "hor") >= 0.15 && ratio(25, 100, "hor") <= 0.36,
    `50% → ${(ratio(50, 100, "hor") * 100).toFixed(0)}% · 25% → ${(ratio(25, 100, "hor") * 100).toFixed(0)}%`);
  check("C3 极光跟着变暗: 上半空 (极光为主, 比近地平亮 ≥ 8) 在 50% ≤ 70%、25% ≤ 35%",
    L(100, "up") >= L(100, "hor") + 8 && ratio(50, 100, "up") <= 0.7 && ratio(25, 100, "up") <= 0.35,
    `上半空 ${lv.map((v) => L(v, "up")).join(" → ")} · 50% → ${(ratio(50, 100, "up") * 100).toFixed(0)}% · 25% → ${(ratio(25, 100, "up") * 100).toFixed(0)}%`);
  const d = await pg.evaluate(() => window.__nightTest.diff("c100", "c25", 0, 0.74, 240));
  check("C4 100% → 25%: 画面上部 74% (天空区) 没有像素变亮 (变亮 > 10 的不超过 20 个), 灯珠亮芯 (≥ 300 px, 不透明的自发光面) 不变 (变化 > 3 的 ≤ 0.5%)",
    d.upN <= 20 && d.hotN >= 300 && d.hotBad <= 0.005 * d.hotN, JSON.stringify(d));

  // 冻结的一帧烟花 (环廊朝南): 两个夜色档位拍的是同一帧。烟花的亮度用背景差来量 (线性光): 有烟花的帧 − 同一帧把烟花三路渲染器藏起来的帧 ——
  //   烟花是加色叠加, 加进去的这一份不随夜色变 (色调映射的非线性只让它差几个百分点)。
  //   画面底边一溜是草木在风摆 (风摆不在 __game 上, 冻不住), 所以「没有像素变亮」只看上部 82%; 幽灵火在呼吸明灭, 这一段先藏起来
  await night(pg, 100);
  await pg.evaluate((p) => { window.__nightTest.pose(p); }, TOWER);
  await hold(pg, 70);
  const nb = await burstFrame(pg);
  await pg.evaluate(() => window.__nightTest.showWisps(false));
  const energy = async (tag) => {
    await frames(pg, 4);
    await grab(pg, `fw${tag}`);
    await pg.evaluate(() => window.__nightTest.showFw(false));
    await frames(pg, 3);
    await grab(pg, `bg${tag}`);
    await pg.evaluate(() => window.__nightTest.showFw(true));
    await frames(pg, 3);
    return pg.evaluate((tag) => window.__nightTest.energy(tag), tag);
  };
  const e100 = await energy(100);
  await night(pg, 25);
  const e25 = await energy(25);
  const up = await pg.evaluate(() => window.__nightTest.diff("fw100", "fw25", 0, 0.82, 200));
  // 对照: 「烟花亮度」拉到 25%, 再走一帧让新的亮度写进粒子颜色 —— 确认这把尺子量得出烟花的明暗
  await night(pg, 100);
  await set(pg, "fireworkBright", 25);
  await pg.evaluate(() => window.__nightTest.step(1));
  const ectrl = await energy("ctrl");
  await set(pg, "fireworkBright", 100);
  await pg.evaluate(() => { window.__nightTest.step(1); window.__nightTest.showWisps(true); });
  const r = e25.e / e100.e;
  check("C5 冻结的同一帧烟花: 烟花加进去的那份光在 100% ↔ 25% 之间不变 (线性光能量比 0.72–1.12), 上部 82% 没有像素变亮 (变亮 > 10 的不超过 20 个)",
    e100.n >= 2000 && r >= 0.72 && r <= 1.12 && up.upN <= 20,
    `${nb.n} 发 · 星体 ${nb.stats.alive} 余烬 ${nb.stats.embers} · 亮像素 ${e100.n} · 能量 ${e100.e} → ${e25.e} (×${r.toFixed(3)}) · 变亮 > 10 的像素 ${up.upN} 个 (最大 ${up.maxUp})`);
  check("C6 对照 (尺子有效): 「烟花亮度」拉到 25%, 同一帧的能量比掉到 0.6 以下", ectrl.e / e100.e <= 0.6, `×${(ectrl.e / e100.e).toFixed(3)}`);

  // 辉光开着 (默认 30%) 时 25% 下: 近地平仍比辉光关着亮 ≥ 10 —— 辉光没被缩放
  await night(pg, 25);
  await pg.evaluate((p) => { window.__nightTest.pose(p); }, GATE);
  await set(pg, "bloomStrength", 0);
  await frames(pg, 3);
  const off = (await grab(pg, "b0")).hor.mean;
  await set(pg, "bloomStrength", 100);
  await frames(pg, 3);
  const on = (await grab(pg, "b1")).hor.mean;
  check("C7 辉光没被缩放: 25% 夜色下辉光开着比关着近地平均亮 ≥ 10", on - off >= 10, `${off} → ${on}`);
  await pg.evaluate(() => window.__settings.store.reset());
}

if (ONLY.has("E")) {
  console.log("\n— E 截图 —");
  const shot = (name) => pg.screenshot({ path: `${outDir}/${name}.jpg`, type: "jpeg", quality: 88 });
  // 环廊烟花帧 (冻结的一帧): 100 / 25
  await pg.evaluate(() => window.__settings.store.reset());
  await night(pg, 100);
  await pg.evaluate((p) => { window.__nightTest.pose(p); }, TOWER);
  await hold(pg, 70);
  await burstFrame(pg);
  await frames(pg, 4);
  await shot("tower_show_100");
  await night(pg, 25);
  await frames(pg, 3);
  await shot("tower_show_25");
  await pg.evaluate(() => window.__nightTest.showFw(false)); // 这帧烟花冻结在场景里, 后面的机位 (大门口朝北) 会拍到它 —— 先藏起来
  // 用户截图机位 × 五档 (用户的设置档; 天穹时钟 60 s = 用户截图那一刻, 极光不在这一带)
  for (const [k, v] of Object.entries(USER)) await set(pg, k, v);
  await pg.evaluate((p) => { window.__nightTest.pose(p); }, GATE);
  await hold(pg, 60);
  for (const v of [100, 50, 30, 20, 0]) {
    await night(pg, v);
    await frames(pg, 3);
    await shot(`gate_user_${v}`);
  }
  // 默认设置档 (辉光开着): 主路中段 × 100 / 25, 大门口朝北 × 100 / 25
  await pg.evaluate(() => window.__settings.store.reset());
  for (const v of [100, 25]) {
    await night(pg, v);
    await frames(pg, 3);
    await shot(`gate_default_${v}`);
  }
  await pg.evaluate((p) => { window.__nightTest.pose(p); }, GATE_N);
  await hold(pg, 5);
  for (const v of [100, 25]) {
    await night(pg, v);
    await frames(pg, 3);
    await shot(`gateN_default_${v}`);
  }
  await night(pg, 100);
  await pg.evaluate(() => window.__nightTest.showFw(true));
  const names = ["tower_show_100", "tower_show_25", ...[100, 50, 30, 20, 0].map((v) => `gate_user_${v}`), "gate_default_100", "gate_default_25", "gateN_default_100", "gateN_default_25"];
  const missing = names.filter((nm) => !existsSync(`${outDir}/${nm}.jpg`));
  check(`E1 截图 ${names.length} 张落在 ${outDir}`, missing.length === 0, missing.join(" "));
}

if (ONLY.has("D")) {
  console.log("\n— D 持久化 —");
  // 面板滑杆 (DOM 路径): 拉到 40
  await pg.evaluate(() => {
    const input = document.querySelector('input.set-slider[aria-label="夜色亮度"]');
    input.value = "40";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const n40 = (await snap(pg)).n;
  const txt = await pg.evaluate(() => document.querySelector('input.set-slider[aria-label="夜色亮度"]').closest(".set-row").querySelector(".set-val").textContent);
  check("D1 面板滑杆拉到 40 → 系数 0.4、月光 0.34, 面板显示 40%", near(n40.k, 0.4, 1e-12) && near(n40.moon, 0.34, 1e-9) && txt === "40%",
    `uNight ${n40.k} · 月光 ${n40.moon} · 面板 ${txt}`);
  await night(pg, 35);
  await pg.waitForTimeout(600); // persistSoon 去抖 250 ms
  await pg.reload({ waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => window.__settings !== undefined && window.__game !== undefined, { timeout: 120000 });
  const kept = await pg.evaluate(() => {
    let sky = null;
    window.__game.scene.traverse((o) => { if (!sky && o.isMesh && o.material?.uniforms?.uAurora) sky = o; });
    return { v: window.__settings.store.get("nightBrightness"), k: sky.material.uniforms.uNight.value, moon: window.__game.scene.children.find((o) => o.isDirectionalLight)?.intensity };
  });
  check("D2 写入 35 → 刷新后仍是 35, 天穹系数 0.35 (入园前就已生效)", kept.v === 35 && near(kept.k, 0.35, 1e-12) && near(kept.moon ?? 0, 0.2975, 1e-9), JSON.stringify(kept));
  await pg.waitForFunction(() => { const b = document.getElementById("enter-btn"); return b && !b.disabled; }, { timeout: 120000 });
  await pg.click("#enter-btn");
  await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 }).catch(async () => {
    await pg.evaluate(() => document.getElementById("enter-btn").click());
    await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 });
  });
  await pg.evaluate(() => document.querySelector(".settings-reset").click());
  const rst = await pg.evaluate(() => {
    let sky = null;
    window.__game.scene.traverse((o) => { if (!sky && o.isMesh && o.material?.uniforms?.uAurora) sky = o; });
    return { v: window.__settings.store.get("nightBrightness"), k: sky.material.uniforms.uNight.value, slider: document.querySelector('input.set-slider[aria-label="夜色亮度"]').value };
  });
  check("D3 「恢复默认」→ 100, 面板滑杆跟着回 100", rst.v === 100 && rst.k === 1 && rst.slider === "100", JSON.stringify(rst));
}

const fails = results.filter((r) => !r).length;
console.log(`\n${MUTATE.length ? `[mutate ${MUTATE.join(",")}] ` : ""}${results.length - fails}/${results.length} 通过`);
console.log("console-errors:", errors.length ? JSON.stringify(errors.slice(0, 8), null, 1) : "none");
await browser.close();
if (fails) process.exitCode = 1;
