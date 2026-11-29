// 尾迹与闪星验证 (2026-11-28 第 1 期): 五种新花型 + 升空亮头渐亮 + 「普通烟花」总开关 + 余烬池
//   A 设置与开关   「普通烟花」开关存在且默认开; 走面板路径: 关 = 自动烟花 / F 点射 / 到顶礼花全拒, 发射架提示说明原因且无 F 键帽; 开 = 恢复
//   B 新花型       塔顶环廊眼位 140m 处逐个炸开: 星体 / 闪星 / 余烬数在范围内, 银冠转闪星, 闪星在明灭; 0.3 / 0.9 / 1.8s 各拍一张 1:1
//   C 原有三型不变 F 点射 L1 / L4 / L5: 仍是牡丹 / 垂柳 / 椰芯, 爆裂后星体数在原范围内, 没有带尾迹的星体 / 闪星
//   D 轮换         钉住随机数排秀: 抽中时炸开的是新花型, 没抽中时是发射架自己的型号
//   E 升空         亮头越近顶点越亮、由暖橙转奶白; 近顶点有光晕余烬; 尾迹挂在弹道后方
//   F 池与帧率     终曲 (含新花型) 在塔顶 / 地面两个机位 4K@150%: 两池都不溢出, 帧间隔 ≤ 空闲 + 8ms
//   G 近距离       16m / 40m 处炸开的截图 (看珠子会不会一颗颗太明显), 两池坐标无 NaN
// 用法: GAME_URL=http://127.0.0.1:8767 node scripts/verify_fw_trails.mjs [输出目录]   (需 dev 服务器在跑; 8765 常是正在玩的实例)
//       ONLY=A,B,C 单段重跑
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const outDir = process.argv[2] ?? "shots/fw_trails";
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
// 逐帧间隔抽样 (rAF), 逐帧记两池的存活峰值 (逐帧采样, 不漏帧间尖峰)
const frames = (pg, ms, peaks = false) => pg.evaluate(([ms, peaks]) => new Promise((resolve) => {
  const dt = [];
  let maxAlive = 0, maxEmb = 0, last = performance.now();
  const t0 = last;
  const tick = (now) => {
    dt.push(now - last);
    last = now;
    if (peaks) {
      const s = window.__game.fireworks.stats();
      if (s.alive > maxAlive) maxAlive = s.alive;
      if (s.embers > maxEmb) maxEmb = s.embers;
    }
    if (now - t0 < ms) requestAnimationFrame(tick);
    else resolve({ dt, maxAlive, maxEmb });
  };
  requestAnimationFrame(tick);
}), [ms, peaks]);

const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
async function openPage(ctxOpts) {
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
  await pg.evaluate(() => window.__settings.store.set("fireworkPeriod", 0)); // 关自动秀, 逐项取证
  return pg;
}

const page = await openPage({ viewport: { width: 1280, height: 720 } });
const sleep = (ms) => page.waitForTimeout(ms);
const store = (k, v) => page.evaluate(([k, v]) => window.__settings.store.set(k, v), [k, v]);
// 烟花两池的读数, 并上七彩雨帘 (fx/fw_curtain.js) 的枝条数: curAlive = 还在场的 (含烟没散完的), curBurning = 枝头还亮着的
const stats = () => page.evaluate(() => { const c = window.__game.fwCurtain?.stats?.() ?? {}; return { ...window.__game.fireworks.stats(), curAlive: c.alive ?? 0, curBurning: c.burning ?? 0 }; });
const drain = async (timeout = 40000) => { // 等队列 / 壳体 / 星体全部清空, 余烬也基本烧完, 七彩雨帘的烟也散完 (整朵约 5 秒)
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await stats();
    if (s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers < 40 && s.curAlive === 0) return true;
    await sleep(150);
  }
  return false;
};
await page.evaluate(() => {
  window.__ev = [];
  window.__game.fireworks.onBurst = (e) => window.__ev.push({ ...e });
  // 钉住随机数排一轮秀 (新花型按 Math.random 抽签, 钉住后结果确定)
  window.__showWithRand = (v) => {
    const orig = Math.random;
    Math.random = () => v;
    try { window.__game.fireworks.debugShow(); } finally { Math.random = orig; }
  };
});
const evSince = async (m0) => (await page.evaluate(() => window.__ev)).slice(m0);
const waitForBurst = async (pred, timeout = 9000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const all = await page.evaluate(() => window.__ev);
    for (let i = all.length - 1; i >= 0; i--) if (pred(all[i], i, all)) return all[i];
    await sleep(30);
  }
  return null;
};

// 塔顶环廊眼位 (地面 40.0 + 眼高 1.65, 离塔轴 4.6m), 看向方位 az; 返回炸点函数: dir(az) × D + 高出眼位 h
const TOWER = { x: 17.5, z: -30.5 };
async function towerCam(az, D = 140, h = 14, drop = 0) {
  const eye = await page.evaluate(([az, D, h, drop, TOWER]) => {
    const g = window.__game;
    g.player.update = () => {};
    g.camera.fov = 60; g.camera.updateProjectionMatrix();
    const a = az * Math.PI / 180, dx = Math.cos(a), dz = Math.sin(a);
    const eye = [TOWER.x + 4.6 * dx, 41.65, TOWER.z + 4.6 * dz];
    g.camera.position.set(eye[0], eye[1], eye[2]);
    g.camera.lookAt(eye[0] + dx * D, eye[1] + h - drop, eye[2] + dz * D);
    g.camera.updateMatrixWorld();
    return eye;
  }, [az, D, h, drop, TOWER]);
  const a = az * Math.PI / 180, dx = Math.cos(a), dz = Math.sin(a);
  return { eye, burst: (D2, h2) => [eye[0] + dx * D2, eye[1] + h2, eye[2] + dz * D2] };
}

// ---------------------------------------------------------------------------------------------- A --
if (ONLY.has("A")) {
  await store("fireworkSalute", true);
  await drain();
  const def = await page.evaluate(() => ({
    val: window.__settings.store.get("fireworkRegular"),
    on: window.__game.fireworks.regularOn,
    why: window.__game.fireworks.blockReason(),
    label: [...document.querySelectorAll(".set-label")].some((n) => n.textContent === "普通烟花"),
  }));
  check("A1 「普通烟花」开关在设置里、默认开、放行", def.val === true && def.on === true && def.why === "" && def.label, JSON.stringify(def));
  await page.keyboard.press("KeyO");
  await sleep(700);
  await page.evaluate(() => [...document.querySelectorAll(".set-group h3")].find((n) => n.textContent === "烟花")?.scrollIntoView({ block: "start" }));
  await page.click('button.set-switch[aria-label="普通烟花"]');
  await sleep(250);
  const shown = await page.evaluate(() => [...document.querySelectorAll(".set-row")].find((r) => r.querySelector('[aria-label="普通烟花"]'))?.querySelector(".set-val")?.textContent);
  await page.keyboard.press("KeyO");
  await sleep(400);
  const m0 = (await page.evaluate(() => window.__ev)).length;
  const q0 = await stats();
  const off = await page.evaluate(async () => {
    const fw = window.__game.fireworks;
    const fire = fw.fire(0), salute = fw.salute("tower");
    window.__showWithRand(0.1);   // 随机数 0.1: 放行的话每一发都会抽中新花型
    await new Promise((r) => setTimeout(r, 600));
    return { fire, salute, why: fw.blockReason(), on: fw.regularOn, val: window.__settings.store.get("fireworkRegular"), st: fw.stats() };
  });
  const offEv = (await evSince(m0)).length;
  check("A2 面板点一下关: 显示「关」, F 点射 / 到顶礼花 / 自动秀全部拒绝 (600ms 内零出膛零爆裂)", shown === "关" && off.fire === false && off.salute === false &&
    off.why === "off" && off.on === false && off.val === false && off.st.shells === 0 && offEv === 0,
    `显示 ${shown}, fire ${off.fire}, salute ${off.salute}, 原因 "${off.why}", 壳体 ${off.st.shells}, 爆裂 ${offEv}`);
  // 发射架旁: 只说明原因, 不出 F 键帽
  await page.evaluate(() => { const p = window.__game.player; p.teleport(23.3, 23.3); p.setView(0, 0.8); });
  await sleep(700);
  const pr = await page.evaluate(() => {
    const p = document.querySelector(".spirit-prompt");
    const cap = p?.querySelector(".keycap");
    return { text: p?.querySelector(".prompt-text")?.textContent ?? "", shown: p?.classList.contains("show"), cap: cap?.textContent, disp: cap ? getComputedStyle(cap.parentElement).display : null };
  });
  check("A3 关着时站在发射架旁: 提示「普通烟花已关闭」且没有键帽", pr.shown && /普通烟花已关闭/.test(pr.text) && pr.cap === "" && pr.disp === "none", JSON.stringify(pr));
  // 重新打开: 走面板路径
  await page.keyboard.press("KeyO");
  await sleep(700);
  await page.evaluate(() => [...document.querySelectorAll(".set-group h3")].find((n) => n.textContent === "烟花")?.scrollIntoView({ block: "start" }));
  await page.click('button.set-switch[aria-label="普通烟花"]');
  await sleep(250);
  await page.keyboard.press("KeyO");
  await sleep(400);
  const on = await page.evaluate(() => {
    const fw = window.__game.fireworks;
    return { fire: fw.fire(1), salute: fw.salute("tower"), why: fw.blockReason(), on: fw.regularOn, val: window.__settings.store.get("fireworkRegular") };
  });
  const pr2 = await page.evaluate(() => {
    const p = document.querySelector(".spirit-prompt");
    return { text: p?.querySelector(".prompt-text")?.textContent ?? "", disp: getComputedStyle(p.querySelector(".keycap").parentElement).display };
  });
  check("A4 再点一下开: F 点射 / 到顶礼花恢复, 发射架提示回到「… · F 点射」带键帽 (键帽容器还原成建元素时的 flex)",
    on.fire === true && on.salute === true && on.why === "" && on.on === true && on.val === true && /F 点射/.test(pr2.text) && pr2.disp === "flex",
    `${JSON.stringify(on)} 提示「${pr2.text}」键帽容器 display ${pr2.disp}`);
  await sleep(2000);   // 刚入列的一发点射 + 一发礼花烧完
  await drain();
}

// ---------------------------------------------------------------------------------------------- B --
if (ONLY.has("B")) {
  await store("fireworkSalute", false);
  await drain();
  const { burst } = await towerCam(45);
  const CW = 1280, CH = 720;
  const clip = { x: CW / 2 - 320, y: CH / 2 - 180, width: 640, height: 360 };
  // 各花型的取数时刻与范围: stars = 带尾迹的星体数 / strobes = 闪星数 / embers = 余烬数
  const PLAN = [
    ["palm",  [[0.3, { stars: [20, 32] }], [0.9, { stars: [20, 32], embers: [500, 1500] }], [1.8, { stars: [20, 32], embers: [900, 2000] }], [3.7, { stars: [0, 0] }]]],
    ["crown", [[0.3, { stars: [115, 140] }], [0.9, { stars: [115, 140], embers: [1000, 3000] }], [1.8, { stars: [115, 140], embers: [2500, 5000] }], [3.7, { stars: [0, 0], strobes: [115, 140] }]]],
    // 七彩雨帘 (v2.3, 取代彩叶; 2026-11-29 改成和普通雨帘同一副轮廓): 枝条与烟都在 fw_curtain 的面片带里, 不占星体池 / 余烬池 (那两池应当是空的);
    // 140 根枝头的寿命 = 每发 3.3 秒 × (0.95–1.05) × 每根 0.86–1.12 = 2.7–3.9 秒, 整朵 (烟再留 1.6 秒) 最晚 5.5 秒散尽。
    // 这里是实时等待, 读数只会晚于标称时刻: 3.9 秒时枝头全熄 (最长 3.89 秒), 烟都还在 (最短 2.70 + 1.6 秒, 晚 0.3 秒读也还在)
    ["curtain", [[0.3, { curAlive: [140, 140], curBurning: [140, 140], stars: [0, 0], embers: [0, 40] }], [0.9, { curAlive: [140, 140], curBurning: [140, 140], stars: [0, 0], embers: [0, 0] }],
                 [1.8, { curAlive: [140, 140], curBurning: [140, 140], stars: [0, 0], embers: [0, 0] }], [3.9, { curAlive: [140, 140], curBurning: [0, 0], stars: [0, 0], embers: [0, 0] }], [6, { curAlive: [0, 0], curBurning: [0, 0], stars: [0, 0] }]]],
    ["strobe", [[0.3, { stars: [0, 0], strobes: [225, 255] }], [0.9, { stars: [0, 0], strobes: [225, 255] }], [1.8, { stars: [0, 0], strobes: [225, 255] }]]],
    ["rain",  [[0.3, { stars: [180, 220] }], [0.9, { stars: [180, 220], embers: [2000, 5000] }], [1.8, { stars: [180, 220], embers: [3500, 6000] }]]],
  ];
  for (const [id, samples] of PLAN) {
    for (const [t, rng] of samples) {
      await drain();
      const ok = await page.evaluate(([id, c]) => window.__game.fireworks.debugBurst(id, c[0], c[1], c[2]), [id, burst(140, 14)]);
      await sleep(Math.round(t * 1000));
      const s = await stats();
      if (t <= 1.8 + 1e-9) await page.screenshot({ path: `${outDir}/B_${id}_t${t}.png`, clip });
      const bad = Object.entries(rng).filter(([k, [lo, hi]]) => s[k] < lo || s[k] > hi).map(([k, r]) => `${k}=${s[k]} 不在 ${r}`);
      check(`B ${id} · 炸开后 ${t}s: ${Object.keys(rng).join("/")} 在范围内${t > 3 && id !== "curtain" ? " (尾迹阶段结束)" : ""}`, ok && bad.length === 0, bad.length ? bad.join("; ") : `星体 ${s.stars} 闪星 ${s.strobes} 余烬 ${s.embers}`);
    }
  }
  // 闪星在明灭: 同一发隔 0.1s 两次数亮着的点, 两次都在 25%–65% 之间且不相等
  await drain();
  await page.evaluate(([id, c]) => window.__game.fireworks.debugBurst(id, c[0], c[1], c[2]), ["strobe", burst(140, 14)]);
  await sleep(2000);
  const lit = () => page.evaluate(() => {
    let n = 0, lit = 0;
    window.__game.scene.traverse((o) => {
      if (!o.isPoints || !o.geometry?.attributes?.aColor) return;
      const c = o.geometry.attributes.aColor.array;
      for (let i = 0; i < c.length; i += 3) { if (c[i] + c[i + 1] + c[i + 2] <= 0.0001) continue; n++; if (c[i] + c[i + 1] + c[i + 2] > 0.5) lit++; }
    });
    return { n, lit };
  });
  const l1 = await lit();
  await sleep(100);
  const l2 = await lit();
  const frac = (l) => l.lit / l.n;
  check("B 闪星在明灭: 相隔 0.1s 两次数亮着的点都占 25%–65% 且不相等", l1.n === l2.n && l1.n > 0 && frac(l1) !== frac(l2) && [l1, l2].every((l) => frac(l) >= 0.25 && frac(l) <= 0.65),
    `第一次 ${l1.lit}/${l1.n} 第二次 ${l2.lit}/${l2.n}`);
  await drain();
}

// ---------------------------------------------------------------------------------------------- C --
if (ONLY.has("C")) {
  await store("fireworkSalute", false);
  await drain();
  // F 点射: 发射架 → 期望型号 / 爆裂后首批星体数 (原范围的星体 + 最多 3 颗爆闪); 站到发射架旁再按 F
  for (const [lid, kind, x, z, rng] of [[0, "A", 23.3, 23.3, [755, 930]], [3, "B", -53.8, -28.8, [375, 470]], [4, "C", -28.9, 24.9, [15, 26]]]) {
    await drain();
    await page.evaluate(([x, z]) => { const p = window.__game.player; p.teleport(x, z); p.setView(0, 0.8); }, [x, z]);
    await sleep(700);
    const m0 = (await page.evaluate(() => window.__ev)).length;
    await page.keyboard.press("KeyF");
    const e = await waitForBurst((r, i, arr) => arr.indexOf(r) >= m0 && !r.aimed && !r.recipe);
    const s = await stats();
    check(`C ${kind} 型发射架 F 点射仍是原型号: 爆裂首批星体 ${rng[0]}–${rng[1]} 颗, 无带尾迹星体 / 闪星`,
      !!e && e.kind === kind && e.recipe === null && s.alive >= rng[0] && s.alive <= rng[1] && s.stars === 0 && s.strobes === 0,
      e ? `${e.kind} recipe=${e.recipe} 星体池存活 ${s.alive} (带尾迹 ${s.stars} / 闪星 ${s.strobes}) 余烬 ${s.embers}` : "未爆");
  }
  await drain();
}

// ---------------------------------------------------------------------------------------------- D --
if (ONLY.has("D")) {
  await store("fireworkSalute", false);
  await drain();
  // 随机数 0.1: 每发都抽中新花型, 且权重抽签落在金椰; 0.51: 每发都不抽中, 用发射架自己的型号
  for (const [rnd, want] of [[0.1, "palm"], [0.51, null]]) {
    const m0 = (await page.evaluate(() => window.__ev)).length;
    await page.evaluate((v) => window.__showWithRand(v), rnd);
    await sleep(9000);
    const es = (await evSince(m0)).filter((e) => !e.aimed);
    await drain();
    const good = es.every((e) => e.recipe === want && (want ? ["A", "B", "C"].includes(e.kind) : true));
    check(`D 排秀随机数钉在 ${rnd}: ${want ? `每一发都是新花型「${want}」` : "每一发都是发射架自己的型号"}`, es.length >= 2 && good,
      `${es.length} 发: ${es.map((e) => `${e.kind}${e.recipe ? "/" + e.recipe : ""}`).join(" ")}`);
  }
}

// ---------------------------------------------------------------------------------------------- E --
if (ONLY.has("E")) {
  await store("fireworkSalute", false);
  await drain();
  // L1 (牡丹发射架) 东北 42m 处看向它: 拍升空段; 每 20ms 读一次池首 16 个亮头槽里最亮的一颗
  await page.evaluate(() => {
    const g = window.__game;
    g.player.update = () => {};
    g.camera.fov = 60; g.camera.updateProjectionMatrix();
    g.camera.position.set(22 + 30, 1.65 + 20, 22 + 30);
    g.camera.lookAt(22, 34, 22);
    g.camera.updateMatrixWorld();
    window.__heads = [];
    let pts = null;
    g.scene.traverse((o) => { if (!pts && o.isPoints && o.geometry?.attributes?.aColor) pts = o; });
    window.__headTimer = setInterval(() => {
      const c = pts.geometry.attributes.aColor.array, p = pts.geometry.attributes.position.array;
      let best = -1, bv = 0;
      const HM = window.__game.fireworks.headMax ?? 16;   // 亮头槽数 (v2.2 首版 32, 加「大秀密度」后 64)
      for (let i = 0; i < HM; i++) { const v = c[i * 3] + c[i * 3 + 1] + c[i * 3 + 2]; if (v > bv) { bv = v; best = i; } }
      if (best >= 0) window.__heads.push({ r: c[best * 3], g: c[best * 3 + 1], b: c[best * 3 + 2], y: p[best * 3 + 1], emb: window.__game.fireworks.stats().embers });
    }, 20);
  });
  const m0 = (await page.evaluate(() => window.__ev)).length;
  await page.evaluate(() => window.__game.fireworks.fire(0));
  await sleep(1700);
  await page.screenshot({ path: `${outDir}/E_ascent_mid.png` });
  const e = await waitForBurst((r, i, arr) => arr.indexOf(r) >= m0 && !r.aimed, 9000);
  const hs = await page.evaluate(() => { clearInterval(window.__headTimer); return window.__heads; });
  const n = hs.length, cut = Math.floor(n * 0.3);
  const med = (arr, f) => { const v = arr.map(f).sort((a, b) => a - b); return v[v.length >> 1]; };
  const early = hs.slice(Math.floor(cut / 2), cut), late = hs.slice(-Math.max(3, Math.floor(n * 0.12)));
  const sum = (h) => h.r + h.g + h.b;
  const ratio = med(late, sum) / med(early, sum);
  const warmEarly = med(early, (h) => h.g / h.r), warmLate = med(late, (h) => h.g / h.r);
  check("E1 升空亮头越近顶点越亮: 末段亮度 ≥ 起始段的 1.5 倍", !!e && ratio >= 1.5, `亮度和 早期 ${med(early, sum).toFixed(2)} → 末段 ${med(late, sum).toFixed(2)} (×${ratio.toFixed(2)}), ${n} 次采样`);
  check("E2 亮头色温由暖橙转奶白: 绿/红比上升 ≥ 0.12", warmLate - warmEarly >= 0.12, `绿/红比 早期 ${warmEarly.toFixed(3)} → 末段 ${warmLate.toFixed(3)}`);
  const embLate = med(late, (h) => h.emb);
  check("E3 升空尾迹挂在亮头身后: 末段余烬 120–320 颗 (含光晕)", embLate >= 120 && embLate <= 320, `末段余烬 ${embLate} 颗`);
  await sleep(500);
  const s2 = await stats();
  check("E4 爆裂后 0.5s 星体池里是牡丹 (≥ 760 颗), 余烬仍在渐暗 (≥ 100 颗)", s2.alive >= 760 && s2.embers >= 100, `星体 ${s2.alive} 余烬 ${s2.embers}`);
  await page.screenshot({ path: `${outDir}/E_ascent_burst.png` });
  await drain();
}

// ---------------------------------------------------------------------------------------------- F --
if (ONLY.has("F")) {
  // 用户同款分辨率: 2560×1271 CSS @ 150% = 3840×1907 物理
  for (const [name, spot] of [["塔顶", [TOWER.x + 4.6, TOWER.z, 40.0]], ["地面", [0, 70]]]) {
    const p2 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 });
    await p2.evaluate(([x, z, y]) => { const g = window.__game; g.player.teleport(x, z, y); g.player.setView(0, 0.35); }, [...spot]);
    await p2.waitForTimeout(1500);
    await p2.evaluate(() => { window.__ev = []; window.__game.fireworks.onBurst = (e) => window.__ev.push({ ...e }); });
    const dry = () => p2.waitForFunction(() => { const s = window.__game.fireworks.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0; }, { timeout: 60000 });
    const idle = fstat((await frames(p2, 3000)).dt);
    for (let k = 0; k < 3; k++) { // 先排 3 轮常规秀, 让下一轮是终曲
      await p2.evaluate(() => window.__game.fireworks.debugShow());
      await dry();
    }
    const before = await p2.evaluate(() => window.__game.fireworks.stats());
    const m0 = await p2.evaluate(() => window.__ev.length);
    const runP = frames(p2, 14000, true);
    await p2.evaluate(() => window.__game.fireworks.debugShow());
    await p2.waitForTimeout(5000);
    await p2.screenshot({ path: `${outDir}/F_finale_${name}.png` });
    const fin = await runP;
    const st = await p2.evaluate(() => window.__game.fireworks.stats());
    const f = fstat(fin.dt);
    const recs = await p2.evaluate((m0) => window.__ev.slice(m0).filter((e) => e.recipe).map((e) => e.recipe), m0);
    check(`F1 终曲 (${name}机位) 两池都不溢出: 星体池 overflow 不变, 余烬池 emberOverflow = 0`,
      st.overflow === before.overflow && st.emberOverflow === 0, `峰值 星体 ${fin.maxAlive} / ${st.poolMax}, 余烬 ${fin.maxEmb} / ${st.emberMax}; 终曲新花型 ${recs.length} 发`);
    check(`F2 ${name}机位 4K@150% 终曲帧率 (含新花型): 平均帧间隔 ≤ 空闲 + 8ms`, recs.length >= 1 && f.avg <= idle.avg + 8,
      `空闲 avg ${idle.avg.toFixed(2)}ms → 终曲 avg ${f.avg.toFixed(2)}ms ≈ ${(1000 / f.avg).toFixed(0)} fps (p95 ${f.p95.toFixed(2)}, max ${f.max.toFixed(2)}; 截图那一帧会计入 max); 新花型 ${recs.join(",") || "无"}`);
    await dry();
    await p2.context().close();
  }
}

// ---------------------------------------------------------------------------------------------- G --
if (ONLY.has("G")) {
  // 真实机位 + 用户同款 4K@150%: 第 1 期里新花型只从园内发射架升起, 最近的观看距离就是这两个 ——
  // 塔顶环廊东侧看 L2 (约 40 米, 近乎平视) / 园内地面仰视 L1 (约 60 米, 仰角 60°)。每种花型各拍一张全图 + 以炸点为中心的 1:1 裁切
  const p3 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 });
  await p3.evaluate(() => {
    const st = document.createElement("style");
    st.textContent = "#hud, #hud *{visibility:hidden !important}";
    document.head.appendChild(st);
    window.__settings.store.set("fireworkSalute", false);
    window.__ev = [];
    window.__game.fireworks.onBurst = (e) => window.__ev.push({ ...e });
  });
  const dry3 = () => p3.waitForFunction(() => { const s = window.__game.fireworks.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers < 40; }, { timeout: 60000 });
  const pstats = () => p3.evaluate(() => { const c = window.__game.fwCurtain?.stats?.() ?? {}; return { ...window.__game.fireworks.stats(), curBurning: c.burning ?? 0, curAlive: c.alive ?? 0 }; });
  for (const [tag, spot, lid] of [["塔顶看L2", [TOWER.x + 4.6, TOWER.z, 40.0], 1], ["地面仰视L1", [37, 37], 0]]) {
    await p3.evaluate(([x, z, y]) => {
      const g = window.__game;
      g.player.teleport(x, z, y);
      g.player.setView(0, 0.3);
    }, [...spot]);
    await p3.waitForTimeout(1500);
    for (const id of ["palm", "crown", "curtain", "rain", "strobe"]) {
      await dry3();
      const m0 = await p3.evaluate(() => window.__ev.length);
      const queued = await p3.evaluate(([lid, id]) => window.__game.fireworks.debugLaunch(lid, id), [lid, id]);
      let e = null;
      for (let k = 0; k < 200 && !e; k++) {   // 等爆裂 (升空约 3.3s)
        await p3.waitForTimeout(50);
        e = await p3.evaluate((m0) => window.__ev.slice(m0).find((x) => x.recipe) ?? null, m0);
      }
      if (!e) { check(`G ${tag} · ${id} 从发射架打出并炸开`, false, "未爆"); continue; }
      // 把视线对准实际炸点 (炸点带 ±8% 高度和随机横移), 1.2s 后取数并拍图
      const d = await p3.evaluate(([e, spot]) => {
        const g = window.__game;
        const eye = [g.camera.position.x, g.camera.position.y, g.camera.position.z];
        const dx = e.x - eye[0], dy = e.y - eye[1], dz = e.z - eye[2];
        const hd = Math.hypot(dx, dz);
        g.player.setView(Math.atan2(-dx, -dz), Math.atan2(dy, hd));
        return Math.hypot(dx, dy, dz);
      }, [e, spot]);
      await p3.waitForTimeout(1200);
      const s = await pstats();
      await p3.screenshot({ path: `${outDir}/G_${tag}_${id}.png` });
      await p3.screenshot({ path: `${outDir}/Gcrop_${tag}_${id}.png`, clip: { x: 1280 - 480, y: 636 - 270, width: 960, height: 540 } });
      // 七彩雨帘的枝条不在星体池里 (在 fw_curtain 的面片带里): 看它的枝头数
      const lit = id === "curtain" ? s.curBurning + s.curAlive * 0.001 : s.stars + s.strobes;
      check(`G ${tag} · ${id}: 从 L${lid + 1} 升空后在新花型里炸开 (炸点距眼 ${d.toFixed(1)}m)`, queued && !e.aimed && lit > 0 && s.emberOverflow === 0,
        id === "curtain" ? `七彩雨帘枝头 ${s.curBurning} / 在场 ${s.curAlive}` : `星体 ${s.stars} 闪星 ${s.strobes} 余烬 ${s.embers}`);
    }
  }
  // 贴脸极限 (16m, 只有调试才到得了): 看珠子会不会一颗颗太明显; 顺带查两池坐标
  const { burst } = await towerCam(45);
  await page.evaluate(() => window.__settings.store.set("fireworkSalute", false));
  for (const [id, D, drop] of [["crown", 16, 1], ["palm", 16, 1]]) {
    await drain();
    await page.evaluate(([id, c]) => window.__game.fireworks.debugBurst(id, c[0], c[1], c[2]), [id, burst(D, 3)]);
    await sleep(1200);
    const s = await stats();
    await page.screenshot({ path: `${outDir}/G_${id}_${D}m_t1.2.png` });
    console.log(`      G ${id} @${D}m 1.2s: 星体 ${s.stars} 闪星 ${s.strobes} 余烬 ${s.embers}`);
  }
  const nan = await page.evaluate(() => {
    let n = 0, pools = 0;
    window.__game.scene.traverse((o) => {
      if (!o.isPoints || !o.geometry?.attributes?.position) return;
      pools++;
      const p = o.geometry.attributes.position.array;
      for (let i = 0; i < p.length; i++) if (Number.isNaN(p[i])) n++;
    });
    return { n, pools };
  });
  check("G 两个粒子池坐标无 NaN", nan.n === 0, `NaN ${nan.n} 个 (带 position 的 Points ${nan.pools} 个)`);
  await drain();
  await p3.context().close();
}

check("全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} 通过${failed ? `, ${failed} 项失败` : ""}`);
process.exit(failed ? 1 : 0);
