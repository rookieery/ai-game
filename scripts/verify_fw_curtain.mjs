// 七彩雨帘验证 (2026-11-28 第 3 期; 2026-11-29 随「伞形 + 颜色加深一档」更新): 设置 / 接线与触发 / 亮区跟着燃料走 / 大秀与轮换 / 性能与层序 / 截图
//   A 设置        「烟花烟雾」滑杆 (默认 100%): 只管烟量 —— 0 = 没有烟、枝条照常; 枝头与亮线跟着「烟花亮度」
//   B 接线与触发  七彩雨帘 (取代彩叶) 经 fireworks 的专用钩子出生: 140 根 / 颜色 = 壳体下标 / 初速 = 普通雨帘的配方 × 1.4 再按口径缩放;
//                 不占星体池与余烬池; 只在爆裂时出生; 其它花型不出枝也不出烟; 没接模块时退回一把同色细枝的兜底画法 (和雨帘同一种散开方式)
//   C 亮区跟着燃料走  (把时钟定格到指定年龄, 拍「有 / 无」一对图做像素采样) 整朵: 枝头全亮 → 全熄只剩烟 → 消失, 炸点先亮后灭;
//                 亮线只在枝头身后 0.4 秒内走过的那一段、烟不领先于枝头 (枝头还没走到的地方没有烟、走过的有烟) —— 这两条按单根枝条的规则验,
//                 用左右分开的两根枝条; 枝头熄后烟变淡、再一起消失
//   D 大秀与轮换  齐放时七彩雨帘是仰角中层的主角 (大秀布局 v2.2.1: 齐放波按仰角分下 / 中 / 上三层, 中层里占 ≥ 80%, 下层 / 上层没有它);
//                 200% 密度整场枝条池不溢出、放完散尽; 常规轮换里有它、没有彩叶
//   E 性能与层序  4K@150% 200% 密度: 显卡开销 (烟 / 亮线与枝头) 与帧间隔 (和同一场但不画雨帘对比); 雾画在星空之上、枝头画在雾之上
//   F 截图        塔顶大秀六个时刻 + 七色一排 + 地面看终曲
// 用法: GAME_URL=http://127.0.0.1:8767 node scripts/verify_fw_curtain.mjs [输出目录]   (需 dev 服务器在跑)
//       ONLY=A,B 单段重跑 (约 12 分钟; E 段对机器状态敏感: 机器上有别的负载、或者锁屏 / 熄屏时显卡停在低功耗档, 空场检查 E3 会不过)
import { chromium } from "playwright";
import { mkdirSync, existsSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";

const outDir = process.argv[2] ?? "shots/fw_curtain";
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
  return { avg: dt.reduce((a, b) => a + b, 0) / dt.length, p95: s[Math.floor(s.length * 0.95)], p99: s[Math.floor(s.length * 0.99)], max: s[s.length - 1], n: dt.length };
};
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const frac = (a, b) => `${a}/${b}`;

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
  await pg.evaluate((hideHud) => {
    if (hideHud) { const st = document.createElement("style"); st.textContent = "#hud, #hud *{visibility:hidden !important}"; document.head.appendChild(st); }
    window.__settings.store.set("fireworkPeriod", 0);   // 一进园立刻关自动秀与到顶礼花, 逐项取证。以前是先等 1.5 秒再关: 入园后 8s 首秀按页面时钟计,
    window.__settings.store.set("fireworkSalute", false);   // 资产加载慢时首轮会抢在这 1.5 秒里放出去 —— 2026-12-01 回归里就有一发七彩雨帘这样放了出来, A2 数到的在场枝条翻倍
  }, !!hideHud);
  // 开测前等烟花两池空下来 (抢在关掉之前放出去的那几发要烧完, 池子空了它们的枝条 / 余烬才不干扰后面的计数与像素采样)
  await pg.waitForFunction(() => {
    const s = window.__game.fireworks.stats();
    return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers === 0;
  }, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForTimeout(600);   // 界面过场
  return pg;
}
// 环廊东侧 (离塔轴 4.6m) 朝东看
async function stand(pg, pitch = 0.06) {
  await pg.evaluate((pitch) => {
    const p = window.__game.player;
    p.teleport(17.5 + 4.6, -30.5, 40.0);
    p.setView(-Math.PI / 2, pitch);
  }, pitch);
  await pg.waitForTimeout(700);
}
const cst = (pg) => pg.evaluate(() => window.__game.fwCurtain.stats());
const uni = (pg) => pg.evaluate(() => { const u = window.__game.fwCurtain.mesh.material.uniforms; return { haze: u.uHazeA.value, line: u.uLineA.value, tip: u.uTipA.value }; });
const setS = (pg, k, v) => pg.evaluate(([k, v]) => window.__settings.store.set(k, v), [k, v]);
const waitIdle = (pg, timeout = 90000) => pg.waitForFunction(() => window.__game.fwShow.state.phase === "idle", null, { timeout }).then(() => true).catch(() => false);   // 等大秀放完
// 等烟花两池与七彩雨帘全部清空
const drain = (pg, timeout = 60000) => pg.waitForFunction(() => {
  const s = window.__game.fireworks.stats(), c = window.__game.fwCurtain.stats();
  return s.pending === 0 && s.shells === 0 && s.alive === 0 && c.alive === 0;
}, null, { timeout }).then(() => true).catch(() => false);

// ---------------------------------------------------------------------------------------------- A --
if (ONLY.has("A")) {
  const page = await openPage({ viewport: { width: 1280, height: 720 } });
  const slider = (label) => `[...document.querySelectorAll(".set-slider")].find((i) => i.getAttribute("aria-label") === ${JSON.stringify(label)})`;
  const valText = (label) => `[...document.querySelectorAll(".set-row")].find((r) => r.querySelector('[aria-label=${JSON.stringify(label)}]'))?.querySelector(".set-val")?.textContent`;
  await page.keyboard.press("KeyO");
  await page.waitForTimeout(700);
  await page.evaluate(() => [...document.querySelectorAll(".set-group h3")].find((n) => n.textContent === "烟花")?.scrollIntoView({ block: "start" }));
  const a = await page.evaluate(([sel, txt]) => {
    const inp = eval(sel), s = window.__settings.store;
    return { has: !!inp, min: Number(inp?.min), max: Number(inp?.max), def: s.get("fireworkSmoke"), txt: eval(txt), group: inp?.closest(".set-group")?.querySelector("h3")?.textContent ?? "" };
  }, [slider("烟花烟雾"), valText("烟花烟雾")]);
  check("A1 设置「烟花」组里有「烟花烟雾」滑杆 (0–200%), 默认 100%, 显示「100%」", a.has && a.group === "烟花" && a.min === 0 && a.max === 200 && a.def === 100 && a.txt === "100%",
    JSON.stringify({ group: a.group, min: a.min, max: a.max, def: a.def, txt: a.txt }));
  const setSlider = async (label, value) => {
    await page.evaluate(([sel, value]) => { const inp = eval(sel); inp.value = String(value); inp.dispatchEvent(new Event("input", { bubbles: true })); }, [slider(label), value]);
    await page.waitForTimeout(250);
  };
  await setSlider("烟花烟雾", 0);
  await stand(page, 0.083);
  const s0 = await page.evaluate(async ([txt]) => {
    const g = window.__game, before = g.fwCurtain.stats().spawned;
    g.fireworks.debugBurst("curtain", 142.1, 51.65, -30.5, 2);   // 正东 120m、高出院眼 10m: 落在画面中心
    await new Promise((r) => setTimeout(r, 400));
    const u = g.fwCurtain.mesh.material.uniforms;
    return { txt: eval(txt), haze: u.uHazeA.value, added: g.fwCurtain.stats().spawned - before, mesh: g.fwCurtain.mesh.visible, tips: g.fwCurtain.tips.visible, burning: g.fwCurtain.stats().burning };
  }, [valText("烟花烟雾")]);
  check("A2 滑杆拖到 0 (面板路径): 显示「关闭」、烟的透明度归零 —— 但枝条照常出生、照常显示 (滑杆只管烟量)",
    s0.txt === "关闭" && s0.haze === 0 && s0.added === 140 && s0.mesh === true && s0.tips === true && s0.burning === 140, JSON.stringify(s0));
  await setSlider("烟花烟雾", 150);
  const s1 = await uni(page);
  check("A3 拖到 150: 烟的透明度 = 基准 0.045 × 1.5", near(s1.haze, 0.0675, 0.0005), JSON.stringify(s1));
  await setSlider("烟花烟雾", 100);
  // 「烟花亮度」只管枝头与亮线, 不管烟
  const b = [];
  for (const v of [100, 50]) { await setS(page, "fireworkBright", v); await page.waitForTimeout(80); b.push(await uni(page)); }
  await setS(page, "fireworkBright", 100);
  check("A4 「烟花亮度」拉到 50%: 枝头与亮线的系数减半, 烟不变",
    near(b[1].tip / b[0].tip, 0.5, 0.01) && near(b[1].line / b[0].line, 0.5, 0.01) && near(b[1].haze / b[0].haze, 1, 0.001), JSON.stringify(b));
  await page.keyboard.press("KeyO");
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------- B --
let page = null;   // B / C 共用一页 (环廊东侧, 炸点落在画面中心)
if (ONLY.has("B") || ONLY.has("C")) {
  page = await openPage({ viewport: { width: 1280, height: 720 } });
  // 抬头 20°: 新形态的枝条往下垂 (3.6 秒落到炸点下约 50 米), 帘子底下那截要留在画面里、且在近处树影之上
  await stand(page, 0.35);
}
const BURST = { x: 142.1, y: 51.65, z: -30.5 };   // 环廊东缘眼位正东 120m、高 10m (k ≈ 0.86)
if (ONLY.has("B")) {
  const rec = await page.evaluate(() => ({ recipes: window.__game.fireworks.recipes }));
  check("B1 配方表里是「七彩雨帘」(curtain), 没有「彩叶」", rec.recipes.includes("curtain") && !rec.recipes.includes("frond") && rec.recipes.length === 5, rec.recipes.join(" "));
  // 七种颜色各炸一发: 每发 140 根, 颜色下标 = 传入的下标, 炸点 / 口径 / 初速都对
  const cols = await page.evaluate((B) => {
    const g = window.__game, out = [];
    const eye = g.camera.position;
    const k = Math.max(0.5, Math.min(2.4, eye.distanceTo({ x: B.x, y: B.y, z: B.z }) / 140));
    for (let ci = 0; ci < 7; ci++) {
      const n0 = g.fwCurtain.stats().spawned;
      const ok = g.fireworks.debugBurst("curtain", B.x, B.y, B.z, ci);
      // 池子从 0 号槽起按出生顺序排: 这一发的枝条下标 = [ci×140, ci×140+140)
      const colors = [...new Set(g.fwCurtain.strands().filter((s) => s.i >= ci * 140 && s.i < ci * 140 + 140).map((s) => s.color))];
      out.push({ ci, ok, added: g.fwCurtain.stats().spawned - n0, colors });
    }
    const sd = g.fwCurtain.strands();
    const first = sd.slice(0, 140);
    const rad = first.map((s) => Math.hypot(s.vx, s.vz) / s.k), up = first.map((s) => s.vy / s.k);
    // 方位是否铺满一圈: 把第一发的 140 根按方位分成 12 个 30° 扇区, 每个扇区里都有
    const sect = new Array(12).fill(0);
    for (const s of first) sect[Math.floor((((Math.atan2(s.vz, s.vx) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) * 12)]++;
    const T = g.fwCurtain.tune;
    return { out, k, kk: sd[0].k, rad0: Math.min(...rad), rad1: Math.max(...rad), up0: Math.min(...up), up1: Math.max(...up), sectMin: Math.min(...sect), sectMax: Math.max(...sect), tune: { radial: T.radial, up: T.up, g: T.g, drag: T.drag, scale: T.scale },
      alive: g.fwCurtain.stats().alive, shells: g.fwCurtain.stats().shells };
  }, BURST);
  check("B2 每次爆裂经 fireworks → onCurtain → fw_curtain 出生 140 根枝条, 七色各一发: 颜色下标 = 壳体的下标",
    cols.out.every((o) => o.ok && o.added === 140 && o.colors.length === 1 && o.colors[0] === o.ci) && cols.alive === 980 && cols.shells === 7,
    cols.out.map((o) => `${o.ci}:${o.added}根/色${o.colors.join("")}`).join(" "));
  // 普通雨帘的配方 (fireworks.js RECIPES.rain): 横向 3–9 米/秒、竖直 1–3 米/秒、g 14、drag 0.5 —— 这里写死一份, 核对七彩雨帘确实是照它来的
  const RAIN = { sp: [3, 9], up: [1, 3], g: 14, drag: 0.5 };
  check(`B3 与普通雨帘同一副轮廓: 炸点离镜头 ${Math.round(cols.k * 140)}m → 口径 ${cols.kk.toFixed(3)}; 初速 = 雨帘的配方 × 1.4 × 口径 (径向 ${(RAIN.sp[0] * 1.4).toFixed(1)}–${(RAIN.sp[1] * 1.4).toFixed(1)}、竖直 ${(RAIN.up[0] * 1.4).toFixed(1)}–${(RAIN.up[1] * 1.4).toFixed(1)} 米/秒), 重力 / 阻尼同雨帘, 140 根的方位铺满一圈`,
    near(cols.kk, cols.k, 0.002) && cols.rad0 >= RAIN.sp[0] * 1.4 - 0.05 && cols.rad1 <= RAIN.sp[1] * 1.4 + 0.05 && cols.up0 >= RAIN.up[0] * 1.4 - 0.05 && cols.up1 <= RAIN.up[1] * 1.4 + 0.05 &&
      cols.tune.radial[0] === RAIN.sp[0] && cols.tune.radial[1] === RAIN.sp[1] && cols.tune.up[0] === RAIN.up[0] && cols.tune.up[1] === RAIN.up[1] && cols.tune.g === RAIN.g && cols.tune.drag === RAIN.drag && cols.tune.scale === 1.4 && cols.sectMin >= 6,
    `口径 ${cols.kk.toFixed(3)} (应为 ${cols.k.toFixed(3)}); 折回口径 140m 后径向初速 ${cols.rad0.toFixed(1)}–${cols.rad1.toFixed(1)}、竖直 ${cols.up0.toFixed(1)}–${cols.up1.toFixed(1)} 米/秒; 12 个 30° 扇区里各 ${cols.sectMin}–${cols.sectMax} 根`);
  await page.waitForTimeout(500);
  const pools = await page.evaluate(() => window.__game.fireworks.stats());
  check("B4 七彩雨帘不占星体池与余烬池 (枝条与烟都在它自己的面片带里)", pools.stars === 0 && pools.strobes === 0 && pools.embers === 0 && pools.alive === 0,
    `星体 ${pools.alive} (带尾迹 ${pools.stars} / 闪星 ${pools.strobes}) 余烬 ${pools.embers}`);
  await drain(page);
  // 只在爆裂时出生; 其它花型 (四种新花型 + 三种发射架型号) 既不出枝也不出烟
  const b5 = await page.evaluate(async () => {
    const g = window.__game, out = {};
    const n0 = () => g.fwCurtain.strands().length;   // 数在场的枝条 (累计出生数会在池子复位时清零)
    for (const id of ["palm", "crown", "rain", "strobe"]) { const a = n0(); g.fireworks.debugBurst(id, 142.1, 51.65, -30.5, 0); out[id] = n0() - a; }
    const L = g.fireworks.getLaunchers(), lids = ["A", "B", "C"].map((kd) => L.findIndex((l) => l.kind === kd));
    let a = n0();
    lids.forEach((lid) => g.fireworks.fire(lid));
    out.queued3 = g.fireworks.stats().pending;   // 三发入列 (0.02s 后出膛, 约 3.3 秒后炸开)
    await new Promise((r) => setTimeout(r, 4600));
    out.afterShells = n0() - a;
    const lid = L.findIndex((l) => l.kind === "A");
    a = n0();
    out.queued = g.fireworks.debugLaunch(lid, "curtain");
    await new Promise((r) => setTimeout(r, 1200));
    out.curtainInFlight = n0() - a;              // 升空途中
    return out;
  });
  await page.waitForFunction(() => window.__game.fwCurtain.stats().shells >= 8, null, { timeout: 8000 }).catch(() => {});
  const afterBurst = await page.evaluate(() => { const c = window.__game.fwCurtain.stats(); return { shells: c.shells, spawned: c.spawned }; });
  check("B5 只在爆裂时出生: 升空途中 (1.2 秒) 一根不出, 炸开后才出; 金椰 / 银冠 / 雨帘 / 闪星与牡丹 / 垂柳 / 椰芯都不出枝、不出烟",
    b5.palm === 0 && b5.crown === 0 && b5.rain === 0 && b5.strobe === 0 && b5.afterShells === 0 && b5.queued3 === 3 && b5.queued === true && b5.curtainInFlight === 0 && afterBurst.shells === 8,
    `七彩雨帘升空 1.2 秒时 +${b5.curtainInFlight} 根; 其它四种新花型与原有三型炸完后 +${b5.afterShells} 根 (三发入列 ${b5.queued3}); 那发炸开后累计 ${afterBurst.shells} 发 ${JSON.stringify(b5)}`);
  await drain(page);
  // 兜底: 没接 fw_curtain 时 (取掉钩子) 七彩雨帘退回一把细枝的画法
  await page.waitForTimeout(300);   // 枝条散尽后池子要到下一帧才复位: 等它复位再读
  const fb = await page.evaluate(async () => {
    const g = window.__game, hook = g.fireworks.onCurtain;
    const a = g.fwCurtain.strands().length;
    g.fireworks.onCurtain = null;
    g.fireworks.debugBurst("curtain", 142.1, 51.65, -30.5, 3);
    await new Promise((r) => setTimeout(r, 400));
    const s = g.fireworks.stats();
    g.fireworks.onCurtain = hook;   // 量完装回去
    return { stars: s.stars, added: g.fwCurtain.strands().length - a, hook: typeof hook };
  });
  check("B6 没接 fw_curtain 时的兜底: 取掉钩子后七彩雨帘按一把同色细枝的画法出在星体池里 (不空爆)", fb.stars > 0 && fb.added === 0, JSON.stringify(fb));
}
if (page && ONLY.has("B") && !ONLY.has("C")) { await page.context().close(); page = null; }

// ---------------------------------------------------------------------------------------------- C --
// 亮区跟着燃料走 (用户确认的原理): 发光的只有枝头和它身后一小段尾; 走过的路上只剩不发光的烟, 烟只被附近的枝头照亮。
// 做法: 把烟花与七彩雨帘的时钟定格在「出生时刻 + 年龄」再截图 (截图本身要一两百毫秒, 实时等年龄拍不准头 0.3 秒),
//       每个年龄拍「有 / 无七彩雨帘」一对, 在按轨迹公式算出来的位置上逐点比较亮度。
// 分两层验: 整朵在 120m 外只有约 100×250 像素、140 根枝条的前后两层在屏幕上叠在一起, 没法在整朵里按位置验「每根枝条」的规则 (采到的是邻居) ——
//       整朵 → 数量上的时间线 + 根部先亮后灭 + 同一位置随时间的变化; 每根枝条的规则 → 左右分开的两根枝条单独验
if (ONLY.has("C")) {
  await setS(page, "bloomStrength", 0);   // 像素判据要干净: 关掉辉光 (亮点的光晕会扩散到轨迹之外)
  await drain(page);
  await page.evaluate(() => {
    const g = window.__game, W = window.innerWidth, H = window.innerHeight;
    g.player.update = () => {};   // 冻结相机 (机位已由 stand() 摆好): 控制器的待机摆动会让星点在帧间一亮一暗, 「有 / 无」一对图里同一颗星状态不同, 差分里全是 3×3 的假亮斑
    window.__origUpd = { fw: g.fireworks.update, cu: g.fwCurtain.update };
    window.__frames = 0;
    g.fireworks.update = (dt, el) => { window.__frames++; window.__lastEl = el; window.__lastClock = window.__freezeAt ?? el; window.__origUpd.fw(dt, window.__lastClock); };   // __lastEl: 时钟的真实读数; __lastClock: 烟花模块上一帧拿到的时钟
    g.fwCurtain.update = (dt, el) => {
      window.__lastClockCu = window.__freezeAt ?? el;   // 渲染模块上一帧拿到的时钟
      window.__origUpd.cu(dt, window.__lastClockCu);
      if (window.__hide) { g.fwCurtain.mesh.visible = false; g.fwCurtain.tips.visible = false; }   // 拍「无」的那一张
    };
    // 取读数: 在场枝条数 / 各枝寿命与实际年龄 / 出生时刻相对 __t0 的偏移 (0 = 对) / 两个模块手里的时钟 (相对 __t0) / 真实时间 (相对 __t0) / 帧序号
    window.__snap = () => {
      const sd = g.fwCurtain.strands(), ag = sd.map((s) => s.age), t0 = window.__t0 ?? 0;
      return { n: sd.length, lives: sd.map((s) => s.life), aMin: ag.length ? +Math.min(...ag).toFixed(3) : null, aMax: ag.length ? +Math.max(...ag).toFixed(3) : null,
        born: ag.length ? +((window.__lastClockCu ?? 0) - ag[0] - t0).toFixed(3) : null,
        fwClock: +((window.__lastClock ?? 0) - t0).toFixed(3), cuClock: +((window.__lastClockCu ?? 0) - t0).toFixed(3), real: +(performance.now() / 1000 - t0).toFixed(3),
        frames: window.__frames, hide: !!window.__hide, vis: g.fwCurtain.mesh.visible };
    };
    const T = g.fwCurtain.tune, V = g.camera.position.constructor;
    // 与顶点着色器同式的轨迹: 三个方向都受线性阻尼, 竖直方向再有重力 (与普通雨帘星体的积分同解)
    window.__posAt = (s, p0, v0, k) => { const e = (1 - Math.exp(-T.drag * s)) / T.drag, gk = T.g * k / T.drag; return [p0[0] + v0[0] * e, p0[1] + v0[1] * e + gk * (e - s), p0[2] + v0[2] * e]; };
    window.__proj = (p) => { const v = new V(p[0], p[1], p[2]).project(g.camera); return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H]; };
    window.__W = W; window.__H = H;
  });
  // 解除定格。定格时时钟被拨到了「出生后 N 秒」, 而烟花模块要到下一帧 update 才拿到新的时钟 ——
  // 解除后不等它回到真实时间就炸, 新枝条记下的出生时刻 (取自烟花模块手里的时钟) 会落在未来: 之后定格到 0.05 秒时它「还没出生」, 画面是空的。
  // 等的是条件不是时长 (改过辉光之类的设置后主线程可能卡住几百毫秒, 按毫秒等不可靠): 走过至少 3 帧, 且两个模块拿到的时钟已经是真实时间;
  // 然后等上一发散尽; 散尽后池子要到下一帧 update 才复位, 再走一帧
  const unfreeze = async () => {
    const f0 = await page.evaluate(() => { window.__freezeAt = null; window.__hide = false; return window.__frames; });
    await page.waitForFunction((f0) => window.__frames >= f0 + 3 && window.__lastClock === window.__lastEl && window.__lastClockCu === window.__lastEl, f0, { timeout: 15000 });
    await drain(page);
    const f1 = await page.evaluate(() => window.__frames);
    await page.waitForFunction((f1) => window.__frames > f1, f1, { timeout: 15000 });
  };
  // 定格到「出生后 age 秒」: 等两个模块都拿到了这个时钟
  const freeze = async (age) => {
    await page.evaluate((a) => { window.__freezeAt = window.__t0 + a; }, age);
    await page.waitForFunction(() => window.__lastClock === window.__freezeAt && window.__lastClockCu === window.__freezeAt, null, { timeout: 15000 });
  };
  const snap = () => page.evaluate(() => window.__snap());
  // 解除定格、等上一发散尽、再炸一发并记下出生时刻。出生时刻取烟花模块手里的时钟 (上一帧的 elapsed, 爆裂时刻就是它): 定格的年龄才准。
  // 返回炸开后的读数, 外加解除定格后的读数 (pre)
  const spawnAt = async (ci) => {
    await unfreeze();
    const pre = await snap();
    const post = await page.evaluate(([B, ci]) => {
      window.__t0 = window.__lastEl;
      window.__game.fireworks.debugBurst("curtain", B.x, B.y, B.z, ci);
      return window.__snap();
    }, [BURST, ci]);
    return { ...post, pre };
  };
  // 定格到「出生后 age 秒」, 拍「有 / 无」一对 (tag 给了就把两张存盘留档)。第三个返回值 = 拍定格图那一刻的读数
  const pair = async (age, tag) => {
    await freeze(age);
    await page.waitForTimeout(60);
    const info = await snap();
    const on = (await page.screenshot({ path: tag ? `${outDir}/C_${tag}_on.png` : undefined })).toString("base64");
    await page.evaluate(() => { window.__hide = true; });
    await page.waitForTimeout(90);
    const off = (await page.screenshot({ path: tag ? `${outDir}/C_${tag}_off.png` : undefined })).toString("base64");
    await page.evaluate(() => { window.__hide = false; });
    return [on, off, info];
  };
  const fmt = (i) => `${i.n} 根 (年龄 ${i.aMin}–${i.aMax} 秒, 出生偏移 ${i.born}, 时钟 烟花+${i.fwClock}/雨帘+${i.cuClock}, 真实 +${i.real})`;
  const load = async (b64) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/png" }));   // eslint-disable-line no-undef
    const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext("2d"); x.drawImage(bmp, 0, 0);
    return { d: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
  };
  // 采样点: 每根枝条在给定时刻 s 走到的位置 (屏幕像素)
  const points = (samples) => page.evaluate((samples) => {
    const out = [];
    for (const s of window.__game.fwCurtain.strands()) {
      const p0 = [s.x, s.y, s.z], v0 = [s.vx, s.vy, s.vz];
      for (const [nm, sT] of samples) out.push({ i: s.i, nm, p: window.__proj(window.__posAt(sT, p0, v0, s.k)) });
    }
    return out;
  }, samples);
  // 在一对图上量这些点的「有 − 无」亮度: mean = 半径 r 的方窗内逐像素亮度差的均值, max = 方窗内逐像素亮度差的最大值
  //   (必须逐像素求差: 星星的位置每次加载都不同, 「两张图各自的最大值相减」会在窗口里落进一颗亮星时把峰值拉低)
  const measure = ([on, off], pts, r = 4) => page.evaluate(async ([on, off, pts, r, loadSrc]) => {
    const load = eval(`(${loadSrc})`), W = window.__W, H = window.__H;
    const A = (await load(on)).d, B = (await load(off)).d;
    const cl = (v, n) => Math.max(0, Math.min(n - 1, Math.round(v)));   // 投影坐标是小数: 取整再当像素下标
    const lum = (d, x, y) => { const i = (cl(y, H) * W + cl(x, W)) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
    const res = {};
    for (const q of pts) {
      const [x, y] = q.p;
      if (x < 18 || y < 18 || x > W - 18 || y > H - 18) continue;   // 出画的点不采
      let s = 0, mD = 0, n = 0;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const d = lum(A, x + dx, y + dy) - lum(B, x + dx, y + dy); s += d; n++; if (d > mD) mD = d; }
      (res[q.nm] ??= []).push({ i: q.i, mean: s / n, max: mD });
    }
    return res;
  }, [on, off, pts, r, load.toString()]);
  // stat: 各采样点「有 − 无」的均值亮度 (mean) 与其中的峰值 (max)
  const stat = (arr) => (arr && arr.length ? { n: arr.length, mean: arr.reduce((a, q) => a + q.mean, 0) / arr.length, max: Math.max(...arr.map((q) => q.max)) } : { n: 0, mean: 0, max: 0 });
  const root = await page.evaluate((B) => window.__proj([B.x, B.y, B.z]), BURST);

  // C0 数量上的时间线 (整朵最晚 5.5 秒: 枝头寿命 2.7–3.9 秒 = 每发 3.3 秒 ×(0.95–1.05) × 每根 (0.86–1.12), 烟再留 1.6 秒)
  //    枝头的寿命是随机的, 所以断言落在确定的时刻上: 4.0 秒时全部熄完 (最长 3.89 秒)、烟都还在 (最短 2.70 + 1.6 秒); 6 秒连烟也没了
  await setS(page, "fireworkSmoke", 100); await setS(page, "fireworkBright", 100);
  const sp0 = await spawnAt(0);
  const tl = [];
  for (const a of [0.3, 0.9, 1.8, 4, 6]) {
    await freeze(a);
    tl.push({ a, ...(await cst(page)), ...(await snap()) });
  }
  const at = (a) => tl.find((q) => q.a === a);
  check("C0 整朵的时间线: 1.8 秒内 140 颗枝头都亮着; 4.0 秒时枝头全熄 (寿命 2.7–3.9 秒)、只剩烟; 6 秒全部消失",
    sp0.n === 140 && Math.abs(sp0.born) < 0.02 && sp0.lives.every((l) => l >= 2.7 && l <= 3.9) &&
      [0.3, 0.9, 1.8].every((a) => at(a).burning === 140 && at(a).alive === 140) &&
      at(4).alive === 140 && at(4).burning === 0 && at(6).alive === 0 && at(6).inst === 0,
    `枝头寿命 ${Math.min(...sp0.lives).toFixed(2)}–${Math.max(...sp0.lives).toFixed(2)} 秒 | 炸开后立刻 ${fmt(sp0)} | ` +
    tl.map((q) => `${q.a}s 枝头 ${q.burning}/在场 ${q.alive} (出生偏移 ${q.born}, 模块时钟 +${q.fwClock})`).join(" | "));

  // C1 根部先亮、随后熄灭 (整朵): 炸开后 0.05 秒炸点上是一个亮团 (所有枝头都还挤在这里, 峰值顶到接近白); 1.5 秒时枝头散到了伞沿,
  //    那里只剩伞盖正中叠起来的烟 —— 不再有饱和的亮点, 同一个窗口的峰值不到当时的六成 (烟是半透明的, 但叠得厚时均值并不低, 所以看峰值)
  const sp1 = await spawnAt(0);   // 深红: 烟偏暗, 0.05 秒的白亮团与 1.5 秒的烟拉得开 (琥珀的烟本身就亮, 峰值只差四成)
  const p005 = await pair(0.05, "root0.05"), p15 = await pair(1.5, "root1.5");
  const r005 = stat((await measure(p005, [{ i: 0, nm: "r", p: root }], 6)).r);
  const r15 = stat((await measure(p15, [{ i: 0, nm: "r", p: root }], 6)).r);
  check("C1 亮区跟着燃料走 · 根部: 炸开后 0.05 秒炸点上是一个亮团 (所有枝头都还挤在这里), 1.5 秒时枝头散到伞沿、炸点那一带只剩伞盖的烟 (不再有饱和的亮点: 峰值不到当时的六成)",
    sp1.n === 140 && Math.abs(sp1.born) < 0.02 && r005.mean >= 120 && r005.max >= 180 && r15.max <= 0.6 * r005.max,
    `炸点处「有 − 无」的亮度: 0.05 秒 均值 +${r005.mean.toFixed(0)} / 峰值 +${r005.max.toFixed(0)}; 1.5 秒 均值 +${r15.mean.toFixed(1)} / 峰值 +${r15.max.toFixed(0)} | 第二发 (解冻后 → 炸开后): ${fmt(sp1.pre)} → ${fmt(sp1)}`);

  // ---- 每根枝条的规则: 直接给 fw_curtain 左右分开的两根枝条 (口径 1; 竖直初速 2.8 米/秒, 径向 右 / 左各 18 米/秒, 比配方里最快的还快, 两根分得开) ----
  // 炸点抬到 BURST 上方 26m: 新形态的枝条往下垂, 3.6 秒后落到炸点下约 50 米, 不抬高会落到近处树影的后面
  const SPARSE_AT = { x: BURST.x, y: BURST.y + 26, z: BURST.z };
  const SPARSE_V = [0, 2.8, 18, 0, 2.8, -18];
  const sparse = async (color) => {
    await unfreeze();
    await page.evaluate(([B, color, v]) => {
      window.__t0 = window.__lastEl;   // 直接给渲染模块出生数据: 出生时刻 = 时钟的当前值 (同 spawnAt)
      window.__game.fwCurtain.spawn({ x: B.x, y: B.y, z: B.z, t: window.__t0, k: 1, color, life: 3.6, v });
    }, [SPARSE_AT, color, SPARSE_V]);
  };
  // 两根枝条的轨迹 (屏幕像素, 每 0.02 秒一个采样点, 记下是第几秒走过的; 一直算到 upTo 秒, 可以超过定格的年龄 = 枝头还没走到的那段)
  const tracks = (upTo) => page.evaluate((upTo) => {
    const g = window.__game, out = [];
    for (const s of g.fwCurtain.strands()) {
      const p0 = [s.x, s.y, s.z], v0 = [s.vx, s.vy, s.vz], pts = [];
      for (let t = 0; t <= upTo + 1e-6; t += 0.02) pts.push([t, window.__proj(window.__posAt(t, p0, v0, s.k))]);
      out.push({ pts });
    }
    return out;
  }, upTo);
  // 在一对图上找出「有 − 无」明显变亮的像素, 逐个量它离「该亮的线段」(good) 与「不该亮的线段」(bad) 的最近距离。
  // 只看轨迹附近 (离任一轨迹采样点 ≤ reach 像素): 烟 / 亮线只可能在轨迹附近, 别处的闪灯 / 灵火与这项无关, 不混进读数。
  // 规则用名字传 (opt 要能序列化进页面, 不能带函数):
  //   rule "tail"  (亮线): good = 头身后 opt.from 秒之后走过的线段; 亮像素须在它 opt.r 像素内
  //   rule "smoke" (烟):   good = 枝头走过的线段 (t ≤ opt.age); bad = 枝头还没走到的线段 (t > opt.age + 0.05);
  //                        雾像素须在 good 的 rGood 像素内、且不比离 bad 更近 (容许 margin 像素) → 烟不领先于枝头
  // 返回: hit / ok / nBad / bad (越界样例) / per (每根枝条名下的命中像素数) / box
  const classify = ([on, off], tr, opt) => page.evaluate(async ([on, off, tr, opt, loadSrc]) => {
    const load = eval(`(${loadSrc})`);
    const A = (await load(on)).d, B = (await load(off)).d, W = window.__W, H = window.__H;
    const lum = (d, x, y) => { const i = (y * W + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
    const reach = (opt.ribbon ? opt.rGood : opt.r) + 8;
    const all = tr.flatMap((s) => s.pts.filter((q) => q[0] <= opt.age + 1e-6).map((q) => q[1]));   // 搜索范围只跟着走过的那段铺开
    const x0 = Math.max(4, Math.floor(Math.min(...all.map((p) => p[0])) - reach)), x1 = Math.min(W - 5, Math.ceil(Math.max(...all.map((p) => p[0])) + reach));
    const y0 = Math.max(4, Math.floor(Math.min(...all.map((p) => p[1])) - reach)), y1 = Math.min(H - 5, Math.ceil(Math.max(...all.map((p) => p[1])) + reach));
    const BW = x1 - x0 + 1;
    const near = new Uint8Array(BW * (y1 - y0 + 1));   // 1 = 离某个轨迹采样点 ≤ reach
    for (const p of all) {
      const cx = Math.round(p[0]) - x0, cy = Math.round(p[1]) - y0;
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
        if (dx * dx + dy * dy > reach * reach) continue;
        const x = cx + dx, y = cy + dy;
        if (x >= 0 && y >= 0 && x < BW && y <= y1 - y0) near[y * BW + x] = 1;
      }
    }
    let hit = 0, ok = 0;
    const bad = [], per = tr.map(() => 0);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!near[(y - y0) * BW + (x - x0)]) continue;
      let on2 = lum(A, x, y) - lum(B, x, y);
      if (opt.mean) { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += lum(A, x + dx, y + dy) - lum(B, x + dx, y + dy); on2 = s / 9; }   // 雾很淡: 按 3×3 均值比
      if (on2 < opt.th) continue;
      hit++;
      let dGood = Infinity, dBad = Infinity, iGood = -1;
      tr.forEach((s, si) => {
        for (const [t, p] of s.pts) {
          const q = (x - p[0]) ** 2 + (y - p[1]) ** 2;
          if (opt.rule === "tail" ? t >= opt.from : t <= opt.age) { if (q < dGood) { dGood = q; iGood = si; } }
          else if (opt.rule === "smoke" && t > opt.age + 0.05) { if (q < dBad) dBad = q; }
        }
      });
      const g2 = Math.sqrt(dGood), b2 = Math.sqrt(dBad);
      const okPix = opt.ribbon ? g2 <= opt.rGood && g2 <= b2 + opt.margin : g2 <= opt.r;
      if (okPix) { ok++; per[iGood]++; } else bad.push([x, y, Math.round(g2), isFinite(b2) ? Math.round(b2) : -1]);
    }
    return { hit, ok, nBad: bad.length, bad: bad.slice(0, 6), per, box: [x0, y0, x1, y1] };
  }, [on, off, tr, opt, load.toString()]);
  const minMean = (arr, k) => Math.min(...(arr ?? []).map((q) => q[k]));
  const worstAbs = (arr) => Math.max(0, ...(arr ?? []).flatMap((q) => [Math.abs(q.mean), Math.abs(q.max)]));

  // C2 亮线只有枝头的尾 (关掉烟): 2.4 秒时所有变亮的像素都落在「枝头身后 0.4 秒内走过的轨迹」的 3 像素内 (两根枝条各自都有); 枝头前面一带没有亮线。
  //    新形态的枝头这时约 26 米/秒, 尾长约 10 米; 亮线只有 1 像素多宽、亮度沿尾按平方衰减, 每根数得出来的是靠枝头那一截的 30 个上下
  await setS(page, "fireworkSmoke", 0);
  await sparse(2);   // 琥珀: 亮, 好认
  const AGE_L = 2.4;
  const trL = await tracks(AGE_L);
  const cl2 = await classify(await pair(AGE_L, "lines2.4"), trL, { th: 50, r: 3, rule: "tail", from: AGE_L - 0.4, age: AGE_L });
  check(`C2 亮区跟着燃料走 · 亮线 (两根枝条, 关掉烟): ${AGE_L} 秒时轨迹附近 ${cl2.hit} 个变亮的像素里 ${cl2.ok} 个 (${((100 * cl2.ok) / Math.max(1, cl2.hit)).toFixed(1)}%) 落在枝头身后 0.4 秒内走过的轨迹的 3 像素内 (左 / 右各 ${cl2.per.join(" / ")} 个); 枝头前面一带没有亮线`,
    cl2.hit >= 40 && cl2.per.every((n) => n >= 15) && cl2.nBad <= Math.max(6, 0.02 * cl2.hit),
    cl2.nBad ? `越界的亮像素 ${cl2.nBad} 个 (坐标 / 离该亮线段 / 离不该亮线段的像素距离), 例如 ${JSON.stringify(cl2.bad)}` : `无越界 (搜索范围 x ${cl2.box[0]}–${cl2.box[2]}, y ${cl2.box[1]}–${cl2.box[3]})`);

  // C3 烟不领先于枝头 (关掉亮度, 只剩烟): 2.4 秒时
  //    ① 枝头走过的线段上有烟: 线段上 0.9 / 1.2 / 1.5 / 1.8 秒走过的位置「有 − 无」都 > 0
  //    ② 枝头还没走到的地方没有烟: 同一条线往后 2.6 / 2.9 / 3.2 / 3.5 秒的位置「有 − 无」≈ 0
  //    ③ 轨迹附近的雾像素都在走过的线段的烟带宽度内, 且不比离没走到的那段更近
  //    单根枝条的烟很淡 (每根透明度 0.045), 这一项把「烟花烟雾」拉到 200% 再量
  await setS(page, "fireworkSmoke", 200); await setS(page, "fireworkBright", 0);
  await sparse(2);  // 琥珀: 烟是土黄, 比深红的烟亮, 好量
  const AGE_S = 2.4;
  const trS = await tracks(AGE_S + 1.2);
  const pr = await pair(AGE_S, "smoke2.4");
  const walked = await measure(pr, await points([0.9, 1.2, 1.5, 1.8].map((s) => ["w", s])), 2);
  const ahead = await measure(pr, await points([2.6, 2.9, 3.2, 3.5].map((s) => ["a", s])), 2);
  const cl3 = await classify(pr, trS, { th: 3, mean: true, ribbon: true, rGood: 48, margin: 6, rule: "smoke", age: AGE_S });
  check(`C3 亮区跟着燃料走 · 烟不领先于枝头 (两根枝条, 关掉亮度, 烟 200%): ${AGE_S} 秒时枝头走过的线段上有烟 (8 个位置「有 − 无」均值 +${stat(walked.w).mean.toFixed(1)}, 最淡 +${minMean(walked.w, "mean").toFixed(1)}); 没走到的地方没有烟 (往后 8 个位置最大 ${worstAbs(ahead.a).toFixed(1)}); 轨迹附近 ${cl3.hit} 个雾像素里 ${cl3.ok} 个 (${((100 * cl3.ok) / Math.max(1, cl3.hit)).toFixed(1)}%) 归走过的线段 (左 / 右各 ${cl3.per.join(" / ")} 个)`,
    walked.w?.length === 8 && ahead.a?.length === 8 && stat(walked.w).mean >= 2.5 && minMean(walked.w, "mean") >= 1 && worstAbs(ahead.a) <= 2 &&
      cl3.hit >= 1500 && cl3.per.every((n) => n >= 500) && cl3.nBad <= 6 + 0.01 * cl3.hit,
    cl3.nBad ? `越界的雾像素 ${cl3.nBad} 个 (坐标 / 离走过的线段 / 离没走到的线段), 例如 ${JSON.stringify(cl3.bad)}` : `全部归走过的线段 (搜索范围 x ${cl3.box[0]}–${cl3.box[2]}, y ${cl3.box[1]}–${cl3.box[3]})`);

  // C4 头熄了烟失去照明、变淡但还在, 随后一起消失 (整朵, 只量烟): 同一批位置 (各枝条第 1.2 秒走过的, 伞盖的肩部) 「有 − 无」的亮度
  //    2.0 秒 (枝头还亮着, 烟被照亮) → 3.6 秒 (枝头大多已熄) → 6 秒
  await setS(page, "fireworkSmoke", 100);   // 「烟花亮度」仍是 0 (C3 设的): 亮线与枝头不画, 只量烟
  const sp4 = await spawnAt(0);
  const hp = await points([["h", 1.2]]);
  const q20 = await pair(2), q36 = await pair(3.6), q60 = await pair(6);
  const b20 = await measure(q20, hp), b36 = await measure(q36, hp), b60 = await measure(q60, hp);
  const lit20 = stat(b20.h).mean, dim36 = stat(b36.h).mean, gone = b60.h ?? [];
  check(`C4 头熄了烟变淡、再一起消失: 同一批位置「有 − 无」的亮度 2.0 秒 +${lit20.toFixed(1)} → 3.6 秒 (枝头大多已熄) +${dim36.toFixed(1)} (不到之前的 65%, 但仍看得见) → 6 秒 ${gone.length ? worstAbs(gone).toFixed(1) : "-"} (整朵消失)`,
    sp4.n === 140 && hp.length === 140 && lit20 >= 8 && dim36 >= 3 && dim36 <= 0.65 * lit20 && gone.every((q) => Math.abs(q.mean) <= 2 && Math.abs(q.max) <= 12),
    `取样 ${hp.length} 个位置; 定格时 ${[q20, q36, q60].map((q) => fmt(q[2])).join("; ")}`);
  await page.evaluate(() => { window.__freezeAt = null; window.__hide = false; });
  await page.context().close();
  page = null;
}

// ---------------------------------------------------------------------------------------------- D --
if (ONLY.has("D")) {
  const p2 = await openPage({ viewport: { width: 1280, height: 720 } });
  await stand(p2);
  // 放一场并跟踪: 脚本构成 / 枝条池峰值 / 溢出 / 出现过的颜色 / 放完后多久散尽
  const show = (density) => p2.evaluate(async (density) => {
    const g = window.__game, st = window.__settings.store, out = { peak: 0, overflowMax: 0, colors: new Set() };
    st.set("fireworkShowDensity", density);
    g.fwShow.trigger();
    const p = g.fwShow.state.plan;
    out.total = p.length;
    for (const layer of ["near", "mid", "far"]) { const l = p.filter((c) => c.layer === layer); out[layer] = { cu: l.filter((c) => c.recipe === "curtain").length, n: l.length }; }
    // 齐放波里按仰角分的三层 (tier 0 下 / 1 中 / 2 上, 只算园外的弹): 大秀布局 v2.2.1 起七彩雨帘集中在中层
    out.tiers = [0, 1, 2].map((t) => { const l = p.filter((c) => c.wave >= 5 && c.tier === t); return { cu: l.filter((c) => c.recipe === "curtain").length, n: l.length }; });
    out.early = p.filter((c) => c.t < 5 && c.layer !== "near").every((c) => c.recipe === "palm");   // 前 5 秒仍是金椰独奏
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = performance.now();
    while (performance.now() - t0 < 80000) {
      const c = g.fwCurtain.stats(), ph = g.fwShow.state;
      out.peak = Math.max(out.peak, c.alive);
      out.overflowMax = Math.max(out.overflowMax, c.overflow);
      if (ph.phase === "running") for (const s of g.fwCurtain.strands()) out.colors.add(s.color);
      if (ph.phase === "idle") break;
      await sleep(150);
    }
    out.phase = g.fwShow.state.phase;
    out.launched = g.fwShow.state.launched;
    const t1 = performance.now();
    while (performance.now() - t1 < 12000 && g.fwCurtain.stats().alive > 0) await sleep(150);
    out.drainS = +((performance.now() - t1) / 1000).toFixed(1);
    out.aliveEnd = g.fwCurtain.stats().alive;
    out.cap = g.fwCurtain.stats().cap;
    out.colors = [...out.colors];
    return out;
  }, density);
  const d1 = await show(150);
  const mf = d1.mid.cu + d1.far.cu, mfN = d1.mid.n + d1.far.n, [lo, mid, hi] = d1.tiers;
  check(`D1 大秀 150%: 脚本 186 发全部出膛; 齐放时七彩雨帘是仰角中层的主角 (齐放波里中层的园外弹 ${mid.cu}/${mid.n} = ${Math.round((100 * mid.cu) / mid.n)}%, ≥ 80%; 下层 ${lo.cu}/${lo.n}、上层 ${hi.cu}/${hi.n} 里没有它); 整场园外弹里占两成五到四成 (中纵深 ${d1.mid.cu}/${d1.mid.n}、远纵深 ${d1.far.cu}/${d1.far.n} = ${Math.round((100 * mf) / mfN)}%); 近层也有 (${d1.near.cu}/${d1.near.n}); 前 5 秒仍是金椰独奏`,
    d1.total === 186 && d1.phase === "idle" && d1.launched === 186 && mid.n >= 20 && mid.cu / mid.n >= 0.8 && lo.cu === 0 && hi.cu === 0 && mf / mfN >= 0.25 && mf / mfN <= 0.4 && d1.near.cu >= 1 && d1.early,
    `出膛 ${d1.launched}/${d1.total}; 出现过的颜色 ${d1.colors.length} 种; 枝条峰值 ${d1.peak}/${d1.cap}, 溢出 ${d1.overflowMax}`);
  const d2 = await show(200);
  check(`D2 大秀 200% 密度: 232 发全部出膛, 枝条池不溢出 (峰值 ${d2.peak} / ${d2.cap}), 七种颜色出现 ≥ 5 种 (${d2.colors.length}), 放完后残烟 ${d2.drainS} 秒内散尽`,
    d2.total === 232 && d2.phase === "idle" && d2.launched === 232 && d2.overflowMax === 0 && d2.peak <= d2.cap && d2.colors.length >= 5 && d2.aliveEnd === 0 && d2.drainS <= 8,
    `中远层里七彩雨帘 ${d2.mid.cu}/${d2.mid.n}、${d2.far.cu}/${d2.far.n}; 颜色 ${d2.colors.join("")}`);
  // D3 常规轮换: 连排 6 轮 (含终曲), 七彩雨帘在轮换里出现, 没有「彩叶」
  const rot = await p2.evaluate(async () => {
    const g = window.__game, seen = {};
    g.fireworks.onBurst = (e) => { if (e.recipe) seen[e.recipe] = (seen[e.recipe] || 0) + 1; };
    const dry = () => { const s = g.fireworks.stats(), c = g.fwCurtain.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && c.alive === 0; };
    for (let i = 0; i < 6; i++) {
      g.fireworks.debugShow();
      await new Promise((r) => { const iv = setInterval(() => { if (dry()) { clearInterval(iv); r(); } }, 100); });
    }
    return seen;
  });
  check("D3 常规轮换: 连排 6 轮 (含终曲) 里七彩雨帘会出现, 没有「彩叶」", (rot.curtain ?? 0) >= 1 && !rot.frond, JSON.stringify(rot));
  await p2.context().close();
}

// ---------------------------------------------------------------------------------------------- E --
if (ONLY.has("E")) {
  const p3 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await stand(p3, 0.083);
  // E1 层序: 雾在星空之上、火星与枝头在雾之上 (面片带 premultiplied、枝头加色)。星空 = 顶点最多的那一份 PointsMaterial 点云 (记下来, E2 照它的画法放测试点)
  const ord = await p3.evaluate(() => {
    const g = window.__game, o = { curtain: g.fwCurtain.mesh.renderOrder, tips: g.fwCurtain.tips.renderOrder, tipsBlend: g.fwCurtain.tips.material.blending, premult: g.fwCurtain.mesh.material.premultipliedAlpha, starPts: 0 };
    window.__stars = null;
    g.scene.traverse((m) => {
      if (m.isPoints && m.geometry?.attributes?.aColor) o.sparks = m.renderOrder;
      if (m.isPoints && m.material?.isPointsMaterial && m.geometry?.attributes?.position?.count > o.starPts) { o.starPts = m.geometry.attributes.position.count; o.stars = m.renderOrder; window.__stars = m; }
    });
    return o;
  });
  check("E1 层序: 星空 (-1) → 雨帘的雾 (-0.5) → 火星与枝头 (0); 雾是预乘 alpha 的普通混合, 枝头是加色",
    ord.starPts > 200 && ord.stars === -1 && ord.curtain === -0.5 && ord.sparks === 0 && ord.tips === 0 && ord.premult === true && ord.tipsBlend === 2, JSON.stringify(ord));
  // E2 雾盖得住星星 (像素): 在雾的后面放一颗临时的小白点 (照星空的画法: 同一种材质、同样的层序), 定格到 2.0 秒,
  //    比较「有雾 / 无雾」时这颗点的像素 —— 雾在它前面, 它的蓝色分量应当被深红色的雾压掉一截
  await p3.evaluate(() => {
    const g = window.__game;
    g.player.update = () => {};   // 冻结相机 (同 C 段)
    window.__origUpd = { fw: g.fireworks.update, cu: g.fwCurtain.update };
    g.fireworks.update = (dt, el) => { window.__lastEl = el; window.__lastClock = window.__freezeAt ?? el; window.__origUpd.fw(dt, window.__lastClock); };
    g.fwCurtain.update = (dt, el) => { window.__lastClockCu = window.__freezeAt ?? el; window.__origUpd.cu(dt, window.__lastClockCu); if (window.__hide) { g.fwCurtain.mesh.visible = false; g.fwCurtain.tips.visible = false; } };
  });
  await p3.waitForFunction(() => window.__lastClock > 0 && window.__lastClock === window.__lastEl, null, { timeout: 15000 });   // 走过几帧, 时钟是真实时间
  // 这一发直接交给渲染模块, 用模块自己的生成规则 (curtainPlan: 伞形, 140 根), 口径照炸点距离算; 出生时刻 = 时钟的当前值。
  // 定格到 2.0 秒: 那时伞盖正中 (炸点) 叠着全部烟带的起始段, 是整朵烟最厚的地方 (3 秒以后烟已经淡下去, 盖不满)
  await p3.evaluate(async (B) => {
    const m = await import("/src/fx/fw_curtain.js"), g = window.__game;
    const k = Math.max(0.5, Math.min(2.4, g.camera.position.distanceTo({ x: B.x, y: B.y, z: B.z }) / 140)), plan = m.curtainPlan(m.CURTAIN_DEFAULTS, 0);
    window.__t0 = window.__lastClock;
    g.fwCurtain.spawn({ x: B.x, y: B.y, z: B.z, t: window.__t0, k, color: 0, life: plan.life, v: plan.v });
  }, BURST);
  await p3.evaluate(() => { window.__freezeAt = window.__t0 + 2.0; });
  await p3.waitForFunction(() => window.__lastClock === window.__freezeAt && window.__lastClockCu === window.__freezeAt, null, { timeout: 15000 });   // 两个模块都拿到了定格的时钟
  await p3.waitForTimeout(60);
  const starPos = await p3.evaluate((B) => {
    const g = window.__game, V = g.camera.position.constructor, eye = g.camera.position;
    // 雾最厚的地方 = 炸点 (伞盖正中); 小白点放在同一视线上再远 60m —— 必须在雾的后面:
    // 星空的材质写深度, 贴在雾里的话雾的片元过不了深度测试, 根本画不到它上面
    const c = [B.x, B.y, B.z];
    const sd = g.fwCurtain.strands();
    const L = Math.hypot(c[0] - eye.x, c[1] - eye.y, c[2] - eye.z), hazeD = L;
    for (let i = 0; i < 3; i++) c[i] = eye.getComponent(i) + ((c[i] - eye.getComponent(i)) / L) * (L + 60);
    const stars = window.__stars;
    const star = stars.clone();
    star.geometry = new stars.geometry.constructor();
    star.geometry.setAttribute("position", new stars.geometry.attributes.position.constructor(new Float32Array(c), 3));
    star.material = stars.material.clone();
    star.material.opacity = 1; star.material.size = 6; star.material.fog = false;
    star.renderOrder = -1;                    // 和星空同一层: 在雾之下
    star.frustumCulled = false;
    g.scene.add(star);
    window.__star = star;
    const v = new V(c[0], c[1], c[2]).project(g.camera);
    return [(v.x * 0.5 + 0.5) * window.innerWidth, (-v.y * 0.5 + 0.5) * window.innerHeight, Math.round(hazeD), sd.length];
  }, BURST);
  await p3.waitForTimeout(120);
  await p3.screenshot({ path: `${outDir}/E_star_on.png` });
  const sOn = (await p3.screenshot()).toString("base64");
  await p3.evaluate(() => { window.__hide = true; });
  await p3.waitForTimeout(90);
  await p3.screenshot({ path: `${outDir}/E_star_off.png` });
  const sOff = (await p3.screenshot()).toString("base64");
  const starPx = await p3.evaluate(async ([on, off, pos]) => {
    const dpr = window.devicePixelRatio, x = Math.round(pos[0] * dpr), y = Math.round(pos[1] * dpr), r = Math.round(3 * dpr);
    const load = async (b64) => { const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/png" })); const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; const g = c.getContext("2d"); g.drawImage(bmp, 0, 0); return { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width }; };
    const A = await load(on), B = await load(off);
    const lum = (im, px, py) => { const i = (py * im.w + px) * 4; return 0.299 * im.d[i] + 0.587 * im.d[i + 1] + 0.114 * im.d[i + 2]; };
    // 在「无雾」图里找这颗点最亮的像素, 再到「有雾」图的同一像素读数 (两张图各找各的会读到不同的像素)
    let bx = x, by = y, bl = -1;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const l = lum(B, x + dx, y + dy); if (l > bl) { bl = l; bx = x + dx; by = y + dy; } }
    const read = (im) => { const i = (by * im.w + bx) * 4; return { l: Math.round(lum(im, bx, by)), r: im.d[i], g: im.d[i + 1], b: im.d[i + 2] }; };
    return { on: read(A), off: read(B) };
  }, [sOn, sOff, starPos]);
  const sp = starPx.on, so = starPx.off;
  check(`E2 雾盖得住星星 (像素): 雾 (${starPos[2]}m 处的炸点, ${starPos[3]} 根) 后面那颗白点, 无雾时是白的 (${so.r}, ${so.g}, ${so.b}); 有雾时蓝色分量 ${so.b} → ${sp.b}、亮度 ${so.l} → ${sp.l} (被深红色的雾压掉一截), 红仍高于蓝 (${sp.r} ≥ ${sp.b})`,
    so.l >= 170 && so.b >= 170 && sp.b <= so.b - 15 && sp.r >= sp.b, JSON.stringify({ on: sp, off: so }));
  await p3.evaluate(() => { window.__hide = false; window.__freezeAt = null; window.__star.removeFromParent(); window.__star.geometry.dispose(); window.__star.material.dispose(); });
  await drain(p3);
  // E3–E6 性能: 空场 → 200% 密度三场大秀 (① 完整 ② 烟关, 只剩亮线与枝头 ③ 七彩雨帘整个不画); 同步读回 1 像素量真实显卡耗时
  const perf = await p3.evaluate(async () => {
    const g = window.__game, st = window.__settings.store, gl = g.renderer.getContext(), px = new Uint8Array(4);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // 量一场: trigger = 放一场大秀 (放完为止, 最长 75 秒); 否则量 ms 毫秒的空场
    const measure = (ms, trigger) => new Promise((resolve) => {
      const gpu = [], gaps = [], alive = [];
      let last = performance.now();
      const t0 = last;
      if (trigger) g.fwShow.trigger();
      const tick = (now) => {
        gaps.push(now - last); last = now;
        const a = performance.now();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // 强制等显卡画完
        gpu.push(performance.now() - a);
        alive.push(g.fwCurtain.stats().alive);
        if (now - t0 > ms || (trigger && g.fwShow.state.phase === "idle" && now - t0 > 30000)) resolve({ gpu, gaps, alive });
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    // 「七彩雨帘整个不画」: 枝条照常出生 / 更新 (CPU 那一份照旧), 只是不出那两次 draw call
    const cu = g.fwCurtain, cuUpd = cu.update;
    let noDraw = false;
    cu.update = (dt, el) => { cuUpd(dt, el); if (noDraw) { cu.mesh.visible = false; cu.tips.visible = false; } };
    await sleep(1500);
    const idle = await measure(4000, false);
    st.set("fireworkShowDensity", 200); st.set("fireworkSmoke", 100);
    await sleep(400);
    const full = await measure(75000, true);        // 完整
    await sleep(1500);
    st.set("fireworkSmoke", 0);
    await sleep(400);
    const noSmoke = await measure(75000, true);     // 烟关
    await sleep(1500);
    noDraw = true; st.set("fireworkSmoke", 100);
    await sleep(400);
    const hidden = await measure(75000, true);      // 整个不画
    noDraw = false; cu.update = cuUpd;
    st.set("fireworkSmoke", 100); st.set("fireworkShowDensity", 150);
    return { idle, full, noSmoke, hidden };
  });
  const gi = fstat(perf.idle.gpu), gf = fstat(perf.full.gpu), gn = fstat(perf.noSmoke.gpu), gh = fstat(perf.hidden.gpu);
  const fi = fstat(perf.idle.gaps), ff = fstat(perf.full.gaps), fh = fstat(perf.hidden.gaps);
  const peak = Math.max(...perf.full.alive);
  // 锁屏 / 熄屏时显卡停在低功耗档, 4K 页面稳不住 144Hz —— 空场检查不过时提示这个可能
  let locked = false;
  try { locked = /LogonUI.exe/i.test(execFileSync("tasklist", ["/FI", "IMAGENAME eq LogonUI.exe"], { encoding: "utf8" })); } catch { /* 非 Windows 或查不到: 不提示 */ }
  check("E3 测量环境: 空场帧间隔 p95 ≤ 7.35ms (空场自己在抖 = 机器上有别的负载, 本段性能读数不可信)", fi.p95 <= 7.35,
    `空场 avg ${fi.avg.toFixed(2)}ms (p95 ${fi.p95.toFixed(2)}, max ${fi.max.toFixed(1)})${fi.p95 > 7.35 ? ` —— 本段性能结果不可信, 请稍后重跑${locked ? " (检测到 Windows 处于锁屏: 锁屏 / 熄屏时显卡停在低功耗档, 4K 页面稳不住 144Hz; 解锁后重跑本段)" : ""}` : ""}`);
  check(`E4 4K@150% 200% 密度整场 (枝条峰值 ${peak}): 显卡耗时平均 ≤ 空场 + 2.5ms、p99 ≤ 空场 p99 + 6ms`,
    gf.avg <= gi.avg + 2.5 && gf.p99 <= gi.p99 + 6,
    `空场 ${gi.avg.toFixed(2)}ms (p99 ${gi.p99.toFixed(2)}) → 整场 ${gf.avg.toFixed(2)}ms (p99 ${gf.p99.toFixed(2)}, 最慢 ${gf.max.toFixed(1)}; ${gf.n} 帧)`);
  check("E5 4K@150% 200% 密度整场帧间隔: 与「同一场大秀、但七彩雨帘整个不画」相比 p95 ≤ +1ms、平均 ≤ +0.5ms (雨帘没有把帧拖长)",
    ff.p95 <= fh.p95 + 1 && ff.avg <= fh.avg + 0.5,
    `不画雨帘 avg ${fh.avg.toFixed(2)} (p95 ${fh.p95.toFixed(2)}, max ${fh.max.toFixed(1)}) → 画 avg ${ff.avg.toFixed(2)} (p95 ${ff.p95.toFixed(2)}, max ${ff.max.toFixed(1)})`);
  check(`E6 烟的显卡开销 (完整一场 − 烟关一场的平均显卡耗时) ≤ 2ms`, gf.avg - gn.avg <= 2,
    `烟 +${(gf.avg - gn.avg).toFixed(2)}ms; 亮线与枝头 +${(gn.avg - gh.avg).toFixed(2)}ms (烟关那场平均 ${gn.avg.toFixed(2)}ms, 不画那场 ${gh.avg.toFixed(2)}ms); 七彩雨帘合计 +${(gf.avg - gh.avg).toFixed(2)}ms`);
  await p3.context().close();
}

// ---------------------------------------------------------------------------------------------- F --
if (ONLY.has("F")) {
  const p4 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await stand(p4);
  const shots = [];
  // 塔顶大秀 150%: 触发后 6 / 11 / 14 / 20 / 27 / 34 秒 (按墙钟等: 大秀自己的计时在最后一发出膛后就停了)
  await p4.evaluate(() => { window.__settings.store.set("fireworkShowDensity", 150); window.__game.fwShow.trigger(); window.__trig = performance.now(); });
  for (const t of [6, 11, 14, 20, 27, 34]) {
    await p4.waitForFunction((t) => performance.now() - window.__trig >= t * 1000, t, { timeout: 60000 }).catch(() => {});
    const f = `${outDir}/S_tower_t${t}.png`;
    await p4.screenshot({ path: f });
    shots.push(f);
  }
  await waitIdle(p4);
  // 七色一排: 扇面里每隔 13° 一发, 从左到右红橙黄绿青蓝紫; 炸开后 2.4 秒、3.6 秒各拍一张
  await p4.evaluate(() => {
    const g = window.__game, eye = g.camera.position;
    for (let ci = 0; ci < 7; ci++) {
      const a = ((ci - 3) * 13 * Math.PI) / 180, d = 125 + (ci % 2) * 12;
      g.fireworks.debugBurst("curtain", eye.x + Math.cos(a) * d, eye.y + 4 + (ci % 3) * 5, eye.z + Math.sin(a) * d, ci);
    }
    window.__trig = performance.now();
  });
  for (const t of [2.4, 3.6]) {
    await p4.waitForFunction((t) => performance.now() - window.__trig >= t * 1000, t, { timeout: 20000 });
    const f = `${outDir}/S_seven_t${t}.png`;
    await p4.screenshot({ path: f });
    shots.push(f);
  }
  await drain(p4);
  // 地面: 南门朝北仰视看终曲
  await p4.evaluate(() => { const g = window.__game; g.player.teleport(0, 142, 0); g.player.setView(0, 0.3); });
  await p4.waitForTimeout(800);
  await p4.evaluate(async () => {
    const g = window.__game;
    const dry = () => { const s = g.fireworks.stats(), c = g.fwCurtain.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && c.alive === 0; };
    for (let i = 0; i < 3; i++) {   // 先排 3 轮常规秀, 下一轮就是终曲
      g.fireworks.debugShow();
      await new Promise((r) => { const iv = setInterval(() => { if (dry()) { clearInterval(iv); r(); } }, 100); });
    }
    window.__trig = performance.now();
    g.fireworks.debugShow();
  });
  for (const t of [6, 12]) {
    await p4.waitForFunction((t) => performance.now() - window.__trig >= t * 1000, t, { timeout: 30000 });
    const f = `${outDir}/S_ground_t${t}.png`;
    await p4.screenshot({ path: f });
    shots.push(f);
  }
  check("F1 截图已出: 塔顶 150% 大秀 6 个时刻 + 七色一排 2 个时刻 + 地面看终曲 2 个时刻 (4K@150%)",
    shots.length === 10 && shots.every((f) => existsSync(f) && statSync(f).size > 100000), shots.map((f) => f.split("/").pop()).join(" "));
  await p4.context().close();
}

check("全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} 通过${failed ? `, ${failed} 项失败` : ""}`);
process.exit(failed ? 1 : 0);
