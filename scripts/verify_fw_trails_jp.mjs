// 拖尾花型验证 (烟花 v2.4, 2026-11-29 第二种大秀「和风·菊」第 1 期): 接线与花型表 / 轨迹 / 亮区跟着燃料走 / 池与帧率 / 截图 / 亮度设置
//   A 接线与花型表  fw_trails 接在烟花的 onRibbons 上; 原有配方表仍是五种 (七彩雨帘的验收按这个数断言); 和风大秀的十一种花型在 showRecipes 里;
//                  七种线型花型各出多少根、不占星体池的带尾迹星体与余烬池; 芯 / 红星带 / 双色牡丹出在星体池里 (双色牡丹上红下蓝);
//                  没接模块时线型花型兜底成牡丹 (不空爆); 模块只有一个网格 (没有亮头面片 —— 用户: 尾梢的亮点端点和实际不符)
//   B 轨迹         把时钟定格到指定年龄, 在按「初速 + 重力 + 线性阻尼」解析解算出来的星体位置上做像素采样 (「有 − 无」逐像素求差):
//                  亮处就在解析解的位置上; 按无阻尼算的位置是暗的 (证明确实按阻尼 + 重力画)
//   C 亮区跟着燃料走 每一点的亮度只看「星体走过多久」: 巨菊 2.6 秒时头身后比根部亮得多, 3.6 秒时根部熄灭; 金瀑布只亮头身后一段 (走过的路暗下去);
//                  地面喷泉的火星从喷口上方一段才开始亮 (不会从喷口一直亮到头)
//   D 池与帧率     4K@150% 墙的规模 (约 2.4 万条在场) 池不溢出; 条带开 / 关的帧间隔; fw_trails.update 自身的 CPU 耗时; 放完后池复位
//   E 截图         4K@150%: 巨菊的一生 / 双朵 / 墙 / 金瀑布 / 地面喷泉 / 点状星
//   F 亮度设置     跟着「烟花亮度」
// 用法: GAME_URL=http://127.0.0.1:8767 node scripts/verify_fw_trails_jp.mjs [输出目录]   (需 dev 服务器在跑)
//       ONLY=A,B,C 单段重跑 (E 依附于 D 的页面)。帧率那几项对机器上别的负载敏感: 空场帧间隔自己就在抖时会报「测量环境」不可信, 稍后重跑
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const outDir = process.argv[2] ?? "shots/fw_trails_jp";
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
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
async function openPage(ctxOpts, hideHud) {
  const ctx = await browser.newContext(ctxOpts);
  const pg = await ctx.newPage();
  // 变异测试 (2026-11-30): MUT = hold (金瀑布的尾 9 秒不衰减) | line (条带画成直线: 不受阻尼和重力) | wide (线宽 × 32) | floor (轨迹加亮度底线) —— 对应的判据应当挂
  //   用 page.route 把 dev 服务器吐出的 fw_trails.js 改一行, 不动仓库里的文件。用法: MUT=hold ONLY=B,C node scripts/verify_fw_trails_jp.mjs
  const MUT = {
    hold: ['tail: { hold: 0.5, tau: 1.2 }, w: 0.9, col: "#F8AE58"', 'tail: { hold: 9.0, tau: 1.2 }, w: 0.9, col: "#F8AE58"'],
    line: ["float e = (1.0 - exp(-kd * s)) / kd;", "float e = s;"],
    wide: ["float fw = aT.z * pow(dep, uDepW);", "float fw = aT.z * 32.0 * pow(dep, uDepW);"],   // 线宽 ×32 ≈ 24 像素宽 (×8 才 6 像素, 够不到 12 像素外的采样点)
    floor: ["(vAP < vHold ? 1.0 : exp(-(vAP - vHold) / vTau))", "(vAP < vHold ? 1.0 : max(exp(-(vAP - vHold) / vTau), 0.3))"],   // 轨迹加亮度底线 (2026-11-28 被用户否掉的那类)
  }[process.env.MUT];
  if (MUT) {
    const mod = await (await fetch(`${BASE_URL}/src/fx/fw_trails.js`)).text();
    if (!mod.includes(MUT[0])) throw new Error(`变异的原文没找到: ${MUT[0]}`);
    await pg.route("**/src/fx/fw_trails.js*", (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: mod.replace(MUT[0], MUT[1]) }));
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
  await pg.waitForTimeout(1500);
  await pg.evaluate((hideHud) => {
    window.scrollTo(0, 0);
    if (hideHud) { const st = document.createElement("style"); st.textContent = "#hud, #hud *{visibility:hidden !important}"; document.head.appendChild(st); }
    window.__settings.store.set("fireworkPeriod", 0);   // 关自动秀与到顶礼花, 逐项取证
    window.__settings.store.set("fireworkSalute", false);
  }, !!hideHud);
  return pg;
}
const setS = (pg, k, v) => pg.evaluate(([k, v]) => window.__settings.store.set(k, v), [k, v]);
const TOWER = { x: 17.5, z: -30.5 }, FLOOR = 40.0;   // 环廊地面 (39.92 + 0.08)
// 站环廊南侧 (离塔轴 4.6m) 朝南平视 —— 这个朝向背后最干净 (远处是深色山影, 没有摩天轮和过山车的灯)
async function stand(pg, pitch = 0) {
  await pg.evaluate(([TOWER, FLOOR, pitch]) => {
    const p = window.__game.player;
    p.teleport(TOWER.x, TOWER.z + 4.6, FLOOR);
    p.setView(Math.atan2(0, -1), pitch);
  }, [TOWER, FLOOR, pitch]);
  await pg.waitForTimeout(700);
}
// 取证台: 冻结相机; 包一层 update 让两个模块的时钟可以定格 (__freezeAt) 并能拍「无条带」的那一张 (__hide);
// 位置一律相对视轴给: __at(距离米, 高出视轴的度数, 横向偏角度数)
async function rig(pg) {
  await pg.evaluate(() => {
    const g = window.__game;
    g.player.update = () => {};
    g.camera.updateMatrixWorld(true);
    window.__origTr = g.fwTrails.update;
    window.__origFw = g.fireworks.update;
    window.__frames = 0;
    g.fireworks.update = (dt, el) => { window.__frames++; window.__lastEl = el; window.__origFw(dt, window.__freezeAt ?? el); };
    g.fwTrails.update = (dt, el) => {
      const a = performance.now();
      window.__origTr(dt, window.__freezeAt ?? el);
      if (window.__hide) g.fwTrails.mesh.visible = false;
      window.__cpuTr = (window.__cpuTr ?? 0) + performance.now() - a; window.__cpuN = (window.__cpuN ?? 0) + 1;
    };
    const V = g.camera.position.constructor;
    window.__at = (d, el, x) => {
      const cam = g.camera, f = new V(); cam.getWorldDirection(f);
      const r = new V().crossVectors(f, new V(0, 1, 0)).normalize(), u = new V().crossVectors(r, f).normalize();
      const E = (el * Math.PI) / 180, X = (x * Math.PI) / 180;
      return cam.position.clone().addScaledVector(f, d * Math.cos(E) * Math.cos(X)).addScaledVector(r, d * Math.cos(E) * Math.sin(X)).addScaledVector(u, d * Math.sin(E));
    };
    window.__proj = (p) => { const v = new V(p[0], p[1], p[2]).project(g.camera); return [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight]; };
    window.__posAt = (s, q) => { const e = (1 - Math.exp(-q.drag * s)) / q.drag; return [q.x + q.vx * e, q.y + q.vy * e + q.gk * (e - s), q.z + q.vz * e]; };   // 与顶点着色器同式
    window.__W = innerWidth; window.__H = innerHeight;
  });
}
const frames = (pg, n) => pg.evaluate((n) => new Promise((r) => { let k = 0; const tick = () => (++k >= n ? r() : requestAnimationFrame(tick)); requestAnimationFrame(tick); }), n);
// 清场: 条带池直接清; 烟花两池等它自己烧完 (爆裂白闪只活 0.1 秒)
const reset = async (pg) => {
  await pg.evaluate(() => { window.__freezeAt = null; window.__hide = false; window.__game.fwTrails.clear(); });
  await pg.waitForFunction(() => { const s = window.__game.fireworks.stats(); return s.alive === 0 && s.embers === 0 && s.shells === 0; }, null, { timeout: 15000 }).catch(() => {});
  await frames(pg, 3);
};
// 解冻后直接在指定点炸一发 (或直接给条带池出生数据), 记下出生时刻 —— 取烟花模块手里的时钟 (爆裂时刻就是它), 定格的年龄才准
const spawnAt = (pg, fn, arg) => pg.evaluate(([fnSrc, arg]) => {
  window.__freezeAt = null; window.__hide = false;
  window.__t0 = window.__lastEl;
  const g = window.__game, at = window.__at;
  eval(`(${fnSrc})`)(g, at, window.__t0, arg);
  return { n: g.fwTrails.stats().alive, born: +(window.__lastEl - window.__t0).toFixed(3) };
}, [fn.toString(), arg]);
const freeze = async (pg, age) => {
  await pg.evaluate((a) => { window.__freezeAt = window.__t0 + a; }, age);
  await frames(pg, 4);   // 下一帧两个模块才拿到定格的时钟, 再留几余
};
// 定格图一对 (有 / 无条带) 的「有 − 无」逐像素亮度差: 在给定点位的 5×5 方窗里取最大值; 同时给「无」那张在同一窗口里的最大亮度 (天区干不干净)
const pair = async (pg) => {
  const shot = () => pg.screenshot({ type: "png" }).then((b) => b.toString("base64"));
  await pg.evaluate(() => { window.__hide = false; }); await frames(pg, 2);
  const on = await shot();
  await pg.evaluate(() => { window.__hide = true; }); await frames(pg, 2);
  const off = await shot();
  await pg.evaluate(() => { window.__hide = false; });
  return [on, off];
};
const measure = (pg, pairImgs, pts) => pg.evaluate(async ([on, off, pts, loadSrc]) => {
  const load = eval(`(${loadSrc})`), W = window.__W, H = window.__H;
  const A = (await load(on)).d, B = (await load(off)).d;
  const cl = (v, n) => Math.max(0, Math.min(n - 1, Math.round(v)));
  const lum = (d, x, y) => { const i = (cl(y, H) * W + cl(x, W)) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
  const out = [];
  for (const q of pts) {
    const [x, y] = q.p;
    if (x < 16 || y < 16 || x > W - 16 || y > H - 16) { out.push({ nm: q.nm, i: q.i, out: true }); continue; }   // 出画的点不采
    let mD = 0, mOff = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const a = lum(A, x + dx, y + dy), b = lum(B, x + dx, y + dy); if (a - b > mD) mD = a - b; if (b > mOff) mOff = b; }
    out.push({ nm: q.nm, i: q.i, d: mD, off: mOff });
  }
  return out;
}, [...pairImgs, pts, (async (b64) => {
  // eslint-disable-next-line no-undef
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/png" }));
  const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext("2d"); x.drawImage(bmp, 0, 0);
  return { d: x.getImageData(0, 0, c.width, c.height).data };
}).toString()]);
// 只统计「天区干净」的采样点 (无条带的那一张里窗口最大亮度 < 110: 落进亮星 / 云带的点不要; 夜空下半段偏亮, 门槛不能比它低)
const clean = (arr) => arr.filter((q) => !q.out && q.off < 110);
const vals = (arr) => clean(arr).map((q) => q.d);
const med = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
// 按条带归组: { 条带下标: 该采样点的「有 − 无」亮度 } (出画的点不要)
const byStrand = (arr, nm) => Object.fromEntries(arr.filter((q) => q.nm === nm && !q.out).map((q) => [q.i, q.d]));
// 从在场的条带里挑「孤立」的: 星体 (亮头) 互相至少隔开 gap 像素、离画面边缘至少 40 像素
const isolated = (pg, age, gap) => pg.evaluate(([age, gap]) => {
  const all = window.__game.fwTrails.strands(window.__t0 + age), W = window.__W, H = window.__H;
  const head = all.map((q) => window.__proj(window.__posAt(Math.min(age, q.life), q)));
  const out = [];
  all.forEach((q, i) => {
    const [x, y] = head[i];
    if (x < 40 || y < 40 || x > W - 40 || y > H - 40) return;
    if (head.some((p, j) => j !== i && Math.hypot(p[0] - x, p[1] - y) < gap)) return;
    out.push(q.i);
  });
  return { n: all.length, pick: out.slice(0, 8) };
}, [age, gap]);
// 给选中的条带生成采样点: fn(q, s1, posAt, proj) 返回 [{ 名字, p: [像素 x, y] }]; s1 = min(这根条带的年龄, 星体寿命)
const samples = (pg, ids, age, fn) => pg.evaluate(([ids, age, fnSrc]) => {
  const all = window.__game.fwTrails.strands(window.__t0 + age).filter((q) => ids.includes(q.i)), out = [];
  const f = eval(`(${fnSrc})`);
  for (const q of all) for (const r of f(q, Math.min(q.age, q.life), window.__posAt, window.__proj)) out.push({ i: q.i, nm: r.nm, p: r.p });
  return out;
}, [ids, age, fn.toString()]);

const N_RIBBON = { kiku: 500, yanagi: 300, brush: 14, kamuro: 100, srain: 150, kikuG: 260, ring: 34 };   // 七种线型花型各出多少根 (与 fx/fw_trails.js 的配方一致)
const BURST = (pg, d = 250, el = 8.5, x = 0) => pg.evaluate(([d, el, x]) => { const q = window.__at(d, el, x); return { x: q.x, y: q.y, z: q.z }; }, [d, el, x]);


// ---------------------------------------------------------------------------------------------- A --
const page = await openPage({ viewport: { width: 1280, height: 720 } }, false);
await setS(page, "bloomStrength", 0);   // 像素判据要干净: 关掉辉光
await stand(page);
await rig(page);
// 等烟花两池空下来再取证。「入园后 8s 首秀」按页面时钟计: 资产加载慢时 (2026-11-30 起页面多了门口花火阵的 glb, 按钮晚到几秒) 入园那一刻已经过了点,
// 第一轮自动烟花在 openPage 关掉它之前的 1.5s 窗口里就放出去了, 升空的弹沿途撒余烬 —— 下面的 A5 (线型花型不占两池) 读到的就是这些余烬
// (回归 regress10 的 A5 因此挂掉: 余烬 247–435)。以前只是因为加载快才没撞上
const settled = await page.waitForFunction(() => { const s = window.__game.fireworks.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers === 0; }, null, { timeout: 40000 }).then(() => true).catch(() => false);
const a0 = await page.evaluate(() => {
  const g = window.__game, fw = g.fireworks, tr = g.fwTrails;
  return { hasTr: !!tr, hooked: !!tr && fw.onRibbons === tr.spawn, recipes: fw.recipes, show: fw.showRecipes, order: tr?.mesh.renderOrder,
    exports: tr ? Object.keys(tr) : [], cap: tr?.stats().cap, blend: tr ? [tr.mesh.material.blending, tr.mesh.material.blendSrc, tr.mesh.material.blendDst] : null };
});
check("A1 接线: main.js 建了 fw_trails 并接在烟花的 onRibbons 上 (就是模块自己的 spawn); 层序 -0.2 (烟尾 -0.5 之下、火星 0 之上), 纯加色; 条带池 ≥ 32768",
  a0.hasTr && a0.hooked && a0.order === -0.2 && a0.blend[0] === 5 && a0.blend[1] === 201 && a0.blend[2] === 201 && a0.cap >= 32768,
  `层序 ${a0.order}, 池 ${a0.cap}, 导出 ${a0.exports.join(",")}`);
check("A2 花型表分开: 原有配方表仍是五种 (金椰 / 银冠 / 七彩雨帘 / 闪星 / 雨帘 —— 常规秀的轮换没动), 和风大秀的十一种在 showRecipes 里 (第 2 期加了白闪排)",
  a0.recipes.length === 5 && ["palm", "crown", "curtain", "strobe", "rain"].every((k) => a0.recipes.includes(k)) &&
    ["kiku", "yanagi", "brush", "kamuro", "srain", "kikuG", "ring", "pistil", "reds", "peony2", "wflash"].every((k) => a0.show.includes(k)) && a0.show.length === 11,
  `recipes ${a0.recipes.join(" ")} | showRecipes ${a0.show.join(" ")}`);
check("A3 模块只有一个网格 (面片带), 没有亮头面片 (用户 2026-11-29: 每根尾梢的亮点端点和实际不符, 全部去掉)", a0.exports.includes("mesh") && !a0.exports.includes("tips"),
  `导出 ${a0.exports.join(",")}`);
const B1 = await BURST(page);
const expK = 250 / 140;   // 炸点离相机 250m → 口径
const rib = await page.evaluate((B) => {
  const g = window.__game, fw = g.fireworks, tr = g.fwTrails, out = {};
  for (const id of ["kiku", "yanagi", "brush", "kamuro", "srain", "kikuG", "ring"]) {
    tr.clear();
    const ok = fw.debugBurst(id, B.x, B.y, B.z, 0);
    const sd = tr.strands();
    out[id] = { ok, n: sd.length, same: sd.length > 0 && sd.every((q) => q.id === id), k: sd.length ? sd[0].k : 0, life: sd.length ? [Math.min(...sd.map((q) => q.life)), Math.max(...sd.map((q) => q.life))] : [0, 0] };
  }
  return out;
}, B1);
await frames(page, 2);
const ribSt = await page.evaluate(() => window.__game.fireworks.stats());
check("A4 七种线型花型各出多少根 (与 fx/fw_trails.js 的配方一致), 全部进了条带池; 口径 = 炸点距离 / 140m",
  Object.keys(N_RIBBON).every((id) => rib[id].ok && rib[id].n === N_RIBBON[id] && rib[id].same && Math.abs(rib[id].k - expK) < 0.01),
  Object.keys(N_RIBBON).map((id) => `${id} ${rib[id].n}/${N_RIBBON[id]} 星体寿命 ${rib[id].life.map((v) => v.toFixed(1)).join("–")}s`).join("; ") + ` | 口径 ${rib.kiku.k.toFixed(3)}`);
check("A5 线型花型不占星体池的带尾迹星体与余烬池 (每发只补一撮 0.1 秒的爆裂白闪)", Object.values(rib).reduce((s, q) => s + q.n, 0) > 0 && settled && ribSt.stars === 0 && ribSt.embers === 0,
  `带尾迹星体 ${ribSt.stars}, 余烬 ${ribSt.embers}`);
// 点状星逐发测: 计数在积分循环里顺手数, 晚一帧才更新 → 炸完后等两帧再读
const starRes = {};
for (const id of ["pistil", "reds", "peony2"]) {
  await reset(page);
  starRes[id] = await page.evaluate(([B, id]) => new Promise((r) => {
    const g = window.__game, fw = g.fireworks, tr = g.fwTrails;
    const ok = fw.debugBurst(id, B.x, B.y, B.z, 0);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const s = fw.stats(), pool = g.scene.children.find((o) => o.isPoints && o.geometry.attributes.aColor);
      const P = pool.geometry.attributes.position.array, C = pool.geometry.attributes.aColor.array;
      let n = 0, up = 0, upRed = 0, downBlue = 0;
      for (let i = 0; i < P.length / 3; i++) {
        if (P[i * 3 + 1] < -9000 || C[i * 3] + C[i * 3 + 1] + C[i * 3 + 2] <= 0) continue;   // 空槽 / 已熄
        n++;
        if (P[i * 3 + 1] > B.y) { up++; if (C[i * 3] > 2.5 * C[i * 3 + 2]) upRed++; } else if (C[i * 3 + 2] > 1.5 * C[i * 3]) downBlue++;
      }
      r({ ok, stars: s.stars, strands: tr.strands().length, n, up, upRed, downBlue, down: n - up });
    }));
  }), [B1, id]);
}
const expN = (n0) => Math.round(n0 * Math.sqrt(expK));
check("A6 芯 / 红星带 / 双色牡丹出在星体池里 (带短尾的星体, 条数 = 配方 × √口径), 不进条带池",
  [["pistil", 320], ["reds", 60], ["peony2", 420]].every(([id, n0]) => starRes[id].ok && starRes[id].stars === expN(n0) && starRes[id].strands === 0),
  `芯 ${starRes.pistil.stars}/${expN(320)}, 红星带 ${starRes.reds.stars}/${expN(60)}, 双色牡丹 ${starRes.peony2.stars}/${expN(420)} 根; 条带池 ${starRes.peony2.strands} 条`);
const pr = starRes.peony2;
check("A7 双色牡丹: 上半球的星是红的、下半球是蓝的 (各 ≥ 97%)", pr.n > 400 && pr.up > 100 && pr.down > 100 && pr.upRed >= 0.97 * pr.up && pr.downBlue >= 0.97 * pr.down,
  `上 ${pr.upRed}/${pr.up} 红, 下 ${pr.downBlue}/${pr.down} 蓝`);
await reset(page);
const fb = await page.evaluate(async (B) => {
  const g = window.__game, fw = g.fireworks, tr = g.fwTrails, wait = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  fw.onRibbons = null;   // 取掉钩子 = 没接 fw_trails
  const ok = fw.debugBurst("kiku", B.x, B.y, B.z, 0);
  await wait();
  const s = fw.stats(), strands = tr.strands().length;
  fw.onRibbons = tr.spawn;   // 装回去
  const back = fw.debugBurst("kiku", B.x, B.y, B.z, 0), n2 = tr.strands().length;
  return { ok, alive: s.alive, stars: s.stars, strands, back, n2 };
}, B1);
check("A8 没接 fw_trails 时的兜底: 取掉钩子后「巨菊」按牡丹出在星体池里 (不空爆); 钩子装回去后恢复成条带",
  fb.ok && fb.strands === 0 && fb.alive > 500 && fb.stars === 0 && fb.back && fb.n2 === N_RIBBON.kiku,
  `取掉钩子: 星体 ${fb.alive} 颗 (带尾迹星体 ${fb.stars}), 条带 ${fb.strands} 条 | 装回去: ${fb.n2} 条`);
await page.evaluate((B) => { window.__ev = []; window.__game.fireworks.onBurst = (e) => window.__ev.push(e); window.__game.fireworks.debugBurst("kamuro", B.x, B.y, B.z, 0); }, B1);
const ev = await page.evaluate(() => { window.__game.fireworks.onBurst = null; return window.__ev; });
check("A9 取证的 onBurst 钩子照常触发, 带花型 id 与音色 (大秀脚本 / 验收靠它对时刻)", ev.length === 1 && ev[0].recipe === "kamuro" && ev[0].kind === "B" && Math.abs(ev[0].x - B1.x) < 0.01,
  JSON.stringify(ev[0] ? { recipe: ev[0].recipe, kind: ev[0].kind, aimed: ev[0].aimed, show: ev[0].show } : null));

// ---------------------------------------------------------------------------------------------- B --
// 把巨菊临时调成 10 根 (运动参数不变): 条带互相分得开, 才能逐根在干净的天区上采样
const burstAt = (g, at, t0, a) => { const q = at(a.d, a.el, a.x); g.fireworks.debugBurst(a.id, q.x, q.y, q.z, a.ci ?? 0); };
const B_AT = { id: "kiku", d: 250, el: 8.5, x: 0 };
if (ONLY.has("B")) {
  await reset(page);
  await page.evaluate(() => { window.__game.fwTrails.recipes.kiku.n = 10; });
  await spawnAt(page, burstAt, B_AT);
  for (const [age, i] of [[1.0, 1], [2.6, 3]]) {
    await freeze(page, age);
    const iso = await isolated(page, age, 24);
    const pts = await samples(page, iso.pick, age, (q, s1, posAt, proj) => {
      const s = Math.max(s1 - 0.05, 0.03), p = proj(posAt(s, q)), h = proj(posAt(s1, q));
      const dx = h[0] - p[0], dy = h[1] - p[1], l = Math.hypot(dx, dy) || 1;      // 屏幕上的运动方向 → 垂直方向
      const out = [{ nm: "head", p }, { nm: "sideL", p: [p[0] - (dy / l) * 12, p[1] + (dx / l) * 12] }, { nm: "sideR", p: [p[0] + (dy / l) * 12, p[1] - (dx / l) * 12] }];
      if (s1 > 0.6) out.push({ nm: "mid", p: proj(posAt(0.4, q)) },   // 0.4 秒走过的位置: 解析解
        { nm: "nodrag", p: proj([q.x + q.vx * 0.4, q.y + q.vy * 0.4, q.z + q.vz * 0.4]) },   // 对照: 按「初速 × 时间」(不受阻尼和重力) 算的位置, 0.4 秒 / 0.5 秒各一点
        { nm: "nodrag5", p: proj([q.x + q.vx * 0.5, q.y + q.vy * 0.5, q.z + q.vz * 0.5]) });
      return out;
    });
    const m = await measure(page, await pair(page), pts);
    const head = vals(m.filter((q) => q.nm === "head"));
    check(`B${i} 巨菊 ${age} 秒: 星体的亮处就在解析解的位置上 (${iso.n} 根里挑出 ${iso.pick.length} 根孤立的; 干净天区上 ${head.length} 个采样点, 中位亮度 ≥ 45 且 ≥ 80% 的点 ≥ 35)`,
      iso.n === 10 && head.length >= 3 && med(head) >= 45 && head.filter((d) => d >= 35).length >= 0.8 * head.length,
      `亮处「有 − 无」: ${head.map((d) => d.toFixed(0)).join(" ")}`);
    // 对照点会被邻根的尾迹压亮 (2026-11-30 实测 80 轮: 旁边 12 像素的点单侧 5–7%、两侧同时不到 1%; 错误位置 0.4 秒处 7%、0.5 秒处 3.5%)。
    // 原来只采一侧、按点数算「≥ 80% 暗」→ 约 16% 的轮数随机挂 (B2) —— 改成逐根看: 每根取较暗的一侧 / 两个错误位置里暗的那个
    const S = byStrand(m, "sideL"), SR = byStrand(m, "sideR"), pairs = Object.keys(S).filter((k) => k in SR), thin = pairs.filter((k) => Math.min(S[k], SR[k]) < 12);
    const sideTxt = pairs.map((k) => Math.min(S[k], SR[k]).toFixed(0)).join(" ");
    if (age === 1) {
      const M = byStrand(m, "mid"), N4 = byStrand(m, "nodrag"), N5 = byStrand(m, "nodrag5");
      const midOk = Object.keys(M).filter((k) => M[k] >= 35), wrong = Object.keys(N4).filter((k) => k in N5), wrongOk = wrong.filter((k) => Math.min(N4[k], N5[k]) < 12);
      check("B2 巨菊 1 秒: 同一根两侧旁 12 像素处是暗的 (每根取较暗的一侧; ≥ 80% 的根 < 12); 同一根 0.4 秒走过的位置亮 (≥ 80% 的根 ≥ 35); 而按「初速 × 时间」(不受阻尼和重力) 算的位置是暗的 (0.4 秒 / 0.5 秒各一点, 每根至少一点 < 12; ≥ 80% 的根) —— 画的就是阻尼 + 重力的轨迹",
        pairs.length >= 3 && thin.length >= 0.8 * pairs.length && Object.keys(M).length >= 3 && midOk.length >= 0.8 * Object.keys(M).length &&
          wrong.length >= 3 && wrongOk.length >= 0.8 * wrong.length,
        `两侧取小 ${sideTxt} | 0.4 秒处: 解析解 ${Object.values(M).map((d) => d.toFixed(0)).join(" ")} / 初速 × 时间 (0.4s·0.5s) ${wrong.map((k) => `${N4[k].toFixed(0)}·${N5[k].toFixed(0)}`).join(" ")}`);
    } else {
      check("B4 巨菊 2.6 秒: 同一根两侧旁 12 像素处是暗的 (每根取较暗的一侧; ≥ 80% 的根 < 12)", pairs.length >= 3 && thin.length >= 0.8 * pairs.length, `两侧取小 ${sideTxt}`);
    }
  }
  await page.evaluate(() => { window.__game.fwTrails.recipes.kiku.n = 500; });
  await reset(page);
}

// ---------------------------------------------------------------------------------------------- C --
// 每一点的亮度只看「星体走过多久」: 头身后 hold 秒内全亮, 之后按 tau 变暗, 到 end 秒归零。逐根在干净的天区上量「有 − 无」
if (ONLY.has("C")) {
  // 采样函数会在页面里求值 (samples 把源码传过去), 不能引用这边的变量 —— 数字一律写死在函数里
  const run = async (spec, n, pick) => { await reset(page); await page.evaluate((n) => { window.__game.fwTrails.recipes.kiku.n = n; }, n); await spawnAt(page, burstAt, spec); return pick; };
  await run(B_AT, 10);
  await freeze(page, 2.6);
  let iso = await isolated(page, 2.6, 24);
  let m = await measure(page, await pair(page), await samples(page, iso.pick, 2.6, (q, s1, posAt, proj) => [{ nm: "near", p: proj(posAt(Math.max(s1 - 0.2, 0.12), q)) }, { nm: "root", p: proj(posAt(0.3, q)) }]));
  const near = vals(m.filter((q) => q.nm === "near")), root = vals(m.filter((q) => q.nm === "root"));
  check("C1 亮区跟着燃料走 · 巨菊 2.6 秒: 头身后 0.2 秒走过的位置亮 (中位 ≥ 45), 根部 (星体 0.3 秒走过的位置, 已过去 2.3 秒) 不到头身处的四成 (比中位; 个别采样点会落到邻根的尾迹上)",
    near.length >= 4 && root.length >= 4 && med(near) >= 45 && med(root) <= 0.4 * med(near),
    `头身处 ${near.map((d) => d.toFixed(0)).join(" ")} | 根部 ${root.map((d) => d.toFixed(0)).join(" ")}`);
  await freeze(page, 3.6);
  iso = await isolated(page, 3.6, 24);
  m = await measure(page, await pair(page), await samples(page, iso.pick, 3.6, (q, s1, posAt, proj) => [{ nm: "near", p: proj(posAt(Math.max(s1 - 0.3, 0.12), q)) }, { nm: "root", p: proj(posAt(0.3, q)) }]));
  const near36 = vals(m.filter((q) => q.nm === "near")), root36 = vals(m.filter((q) => q.nm === "root"));
  check("C2 巨菊 3.6 秒: 根部 (已过去 3.3 秒) 熄灭 (< 10), 外缘最后走过的那一段还亮 (中位 ≥ 40) —— 尾从中心往外熄, 弯钩最后消失",
    near36.length >= 4 && root36.length >= 4 && med(root36) < 10 && med(near36) >= 40,
    `外缘 ${near36.map((d) => d.toFixed(0)).join(" ")} | 根部 ${root36.map((d) => d.toFixed(0)).join(" ")}`);
  // 整朵的时间线 (数量上的, 断言落在确定的时刻上): 星体寿命 1.8–2.4 秒, 尾最晚 3.8 秒归零 → 整朵最晚 6.2 秒消失
  await reset(page);
  await page.evaluate(() => { window.__game.fwTrails.recipes.kiku.n = 500; });
  await spawnAt(page, burstAt, B_AT);
  const tl = [];
  for (const age of [0.6, 1.5, 2.5, 3.7, 6.3]) { await freeze(page, age); tl.push({ age, ...(await page.evaluate((age) => window.__game.fwTrails.stats(window.__t0 + age), age)) }); }
  const at = (age) => tl.find((q) => q.age === age);
  check("C3 巨菊整朵的时间线: 1.5 秒内 500 颗星体都亮着; 2.5 秒时全部熄完 (寿命 1.8–2.4 秒)、尾还在; 3.7 秒 500 条尾都还在; 6.3 秒全部消失",
    at(0.6).alive === 500 && at(0.6).burning === 500 && at(1.5).burning === 500 && at(2.5).burning === 0 && at(2.5).alive === 500 && at(3.7).alive === 500 && at(6.3).alive === 0 && at(6.3).inst === 0,
    tl.map((q) => `${q.age}s 星体 ${q.burning}/在场 ${q.alive}`).join(" | "));
  // 金瀑布: 走过的路很快暗下去 —— 1.5 秒时刚走过 1.2 秒的中段还亮, 4 秒时中段 (已过去 3.7 秒) 熄灭, 头身后的那一段照常亮
  await reset(page);
  await page.evaluate(() => { window.__game.fwTrails.recipes.kamuro.n = 10; });
  const K_AT = { id: "kamuro", d: 270, el: 4, x: 0 };
  await spawnAt(page, burstAt, K_AT);
  const km = {};
  for (const age of [1.5, 4.0, 5.5]) {
    await freeze(page, age);
    // 金瀑布的星体挤在一起 (窄锥), 不挑孤立的: 头身后取任意 6 根 (叠在一起只会更亮); 中段取星体 0.3 秒走过的位置 —— 各根都在炸点附近、远离头
    const idsK = await page.evaluate((age) => window.__game.fwTrails.strands(window.__t0 + age).slice(0, 6).map((q) => q.i), age);
    const mm = await measure(page, await pair(page), await samples(page, idsK, age, (q, s1, posAt, proj) => [{ nm: "head", p: proj(posAt(s1 - 0.2, q)) }, { nm: "mid", p: proj(posAt(0.3, q)) }]));
    km[age] = { head: vals(mm.filter((q) => q.nm === "head")), mid: vals(mm.filter((q) => q.nm === "mid")) };
  }
  await page.evaluate(() => { window.__game.fwTrails.recipes.kamuro.n = 100; });
  // 4 秒那一项只作参考: 金瀑布的星体落回来时会重新照亮自己走过的路 (上、下两段条带在空间里重合, 加色叠加), 这一刻中段亮不亮取决于它什么时候落回来 —— 随机。
  // 原判据「4 秒时中段不到头身后的一半」的自然范围 0.11–0.75、中位 0.49, 线正好压在中位数上 (60 轮里只有一半通过) → 判据挪到 5.5 秒:
  // 那时各根都已落回, 中段亮度的中位 0–11.5 (线 15)、最暗的一根 0–4 (线 5); 而「亮」的水平 (1.5 秒时) 最低 50 (2026-11-30 实测 60 轮)
  check("C4 金瀑布不会从根部一直亮到尾部 (用户 2026-11-29): 1.5 秒时头身后亮 (中位 ≥ 35)、刚走过 1.2 秒的中段还亮 (中位 ≥ 15); 5.5 秒时中段熄了 (中位 < 15, 最暗的一根 < 5), 头身后照常亮 (中位 ≥ 30)",
    [1.5, 5.5].every((a) => km[a].head.length >= 3 && km[a].mid.length >= 3) && med(km[1.5].head) >= 35 && med(km[1.5].mid) >= 15 &&
      med(km[5.5].mid) < 15 && Math.min(...km[5.5].mid) < 5 && med(km[5.5].head) >= 30,
    `1.5s 头身后 ${km[1.5].head.map((d) => d.toFixed(0)).join(" ")} / 中段 ${km[1.5].mid.map((d) => d.toFixed(0)).join(" ")} | 4s (参考) 头身后 ${km[4].head.map((d) => d.toFixed(0)).join(" ")} / 中段 ${km[4].mid.map((d) => d.toFixed(0)).join(" ")} | 5.5s 头身后 ${km[5.5].head.map((d) => d.toFixed(0)).join(" ")} / 中段 ${km[5.5].mid.map((d) => d.toFixed(0)).join(" ")}`);
  // 地面喷泉: 每颗火星只亮头身后约半秒的一段, 喷口那一段不画 —— 喷口上是暗的, 头身后的那一截亮。
  // 喷口摆在正前方 60 米、与眼睛齐高 (悬在空中), 口径仍按 200 米给 (画面上比实放大约 3.3 倍): 任何一颗火星的条带下端离喷口都至少 12 像素,
  // 5×5 采样窗里只可能出现「不该画的东西」。原来摆在 200 米外的地面上 (视线是俯角 11.75°): 朝镜头飞的低仰角火星相对视线爬得慢, 条带下端离喷口
  // 只有 2–3 像素, 会合法地把采样窗压亮 —— 实测 60 次抽样里 9 次点亮 (2026-11-29 第 2 期回归时抽到一次, 喷口 159); 换成这个摆法 100 次里 0 次。
  // 出生时刻在 1.15 秒里等距铺开 (必有一颗年龄恰好为 0): 「刚出生的火星被画出来」这种 bug 才必然从喷口画起 (出生时刻随机时 12 次里只抓到 8 次)。
  // 变异测试 (shots/fw_show2/tools/dbg_fan_c5.mjs): 不剔除刚出生的火星 → 12/12 抓到; 条带从起点画起 → 12/12 抓到; 正确代码 → 100 次里 0 次误报
  await reset(page);
  const fanSpawn = (g, at, t0) => { const q = at(60, 0, 0); for (let i = 0; i < 170; i++) g.fwTrails.spawn({ id: "fan", x: q.x, y: q.y, z: q.z, k: 200 / 140, t: t0 - (i / 170) * 1.15 }); };
  const fs = await spawnAt(page, fanSpawn);
  await freeze(page, 0);
  const nozzle = await page.evaluate(() => window.__proj([window.__at(60, 0, 0).x, window.__at(60, 0, 0).y, window.__at(60, 0, 0).z]));
  const fpts = (await samples(page, (await page.evaluate(() => window.__game.fwTrails.strands(window.__t0).filter((q) => q.age >= 0.95 && q.age <= 1.25).map((q) => q.i))), 0,
    (q, s1, posAt, proj) => [{ nm: "stroke", p: proj(posAt(Math.max(s1 - 0.25, 0.12), q)) }])).concat([{ i: -1, nm: "nozzle", p: nozzle }]);
  const fpair = await pair(page);
  if (process.env.DBG) {   // 排错: 把「有 / 无」两张原图存下来
    const { writeFileSync } = await import("node:fs");
    writeFileSync(`${outDir}/dbg_fan_on.png`, Buffer.from(fpair[0], "base64"));
    writeFileSync(`${outDir}/dbg_fan_off.png`, Buffer.from(fpair[1], "base64"));
    console.log(`      [dbg] 喷口屏幕坐标 ${nozzle.map((v) => v.toFixed(1)).join(",")}; 原图存为 ${outDir}/dbg_fan_on.png / dbg_fan_off.png`);
  }
  const fm = await measure(page, fpair, fpts);
  const stroke = vals(fm.filter((q) => q.nm === "stroke")), noz = fm.filter((q) => q.nm === "nozzle");
  check("C5 地面喷泉: 喷口上是暗的 (喷口那一段路径不画, < 10); 每颗火星只亮头身后约半秒的一截 (0.95–1.25 秒的火星: 中位 ≥ 45) —— 不会从喷口一直亮到头 (用户 2026-11-29)",
    fs.n === 170 && noz.length === 1 && noz[0].d < 10 && stroke.length >= 20 && med(stroke) >= 45,
    `喷口 ${noz.map((q) => q.d.toFixed(1)).join("")} (「无」那张这里 ${noz.map((q) => q.off.toFixed(0)).join("")}) | 火星头身后 ${stroke.length} 个采样点, 中位 ${med(stroke).toFixed(0)}, 最小 ${Math.min(...stroke).toFixed(0)}`);
  await reset(page);
}

// ---------------------------------------------------------------------------------------------- F -- (放在 D / E 之前: 那一段会关掉这一页)
if (ONLY.has("F")) {
  const u = () => page.evaluate(() => window.__game.fwTrails.mesh.material.uniforms.uBright.value);
  const base = await u();
  await setS(page, "fireworkBright", 200); const hi = await u();
  await setS(page, "fireworkBright", 0); const zero = await u();
  await setS(page, "fireworkBright", 100); const back = await u();
  check("F1 拖尾花型跟着设置「烟花亮度」: 100% = 设计亮度 (整体 ×1.0, 用户 2026-11-29 定), 200% 翻倍, 0 全灭", Math.abs(base - 1) < 1e-6 && Math.abs(hi - 2 * base) < 1e-6 && zero === 0 && Math.abs(back - base) < 1e-6,
    `100% ${base.toFixed(2)}, 200% ${hi.toFixed(2)}, 0 ${zero.toFixed(2)}, 回到 100% ${back.toFixed(2)}`);
}

// ---------------------------------------------------------------------------------------------- D -- (E 截图依附于此)
if (ONLY.has("D") || ONLY.has("E")) {
  await page.context().close();
  const p4 = await openPage({ viewport: { width: 2560, height: 1271 }, deviceScaleFactor: 1.5 }, true);
  await setS(p4, "bloomStrength", 0);   // 用户实机的辉光是 0
  await stand(p4);
  await rig(p4);
  // 墙的规模 (第三轮沙盒定调的构成): 银柳 70 朵 (两头窄中间厚) + 金椰束 18 把 + 银雨 20 发, 都经烟花自己的钩子出
  const wall = () => {
    const g = window.__game, fw = g.fireworks, at = window.__at;
    const lens = (n, id, el, span) => { for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, q = at(250 + (Math.random() - 0.5) * 120, el[0] + Math.random() * (el[1] - el[0]), span * Math.sign(u) * Math.pow(Math.abs(u), 1.5)); fw.debugBurst(id, q.x, q.y, q.z, 0); } };
    lens(70, "yanagi", [3.5, 5.5], 36); lens(18, "brush", [-5, -3], 31); lens(20, "srain", [-3, -2], 34);
  };
  const WALL_N = 70 * 300 + 18 * 14 + 20 * 150;   // 24252
  const d0 = await spawnAt(p4, wall);
  const dst = await p4.evaluate(() => window.__game.fwTrails.stats());
  check(`D1 墙的规模 (银柳 70 朵 + 金椰束 18 把 + 银雨 20 发 = ${WALL_N} 条同屏): 条带池不溢出, 全部在场`,
    d0.n === WALL_N && dst.alive === WALL_N && dst.overflow === 0 && dst.inst === WALL_N && dst.spawned === WALL_N,
    `在场 ${dst.alive}, 已出生 ${dst.spawned}, 溢出 ${dst.overflow}, 实例 ${dst.inst}, 池 ${dst.cap}`);
  // 帧间隔: 同一个定格画面, 条带「关 → 开 → 关 → 开」各量 2.5 秒; 顺手量 fwTrails.update 自己的 CPU 耗时
  const framesMs = (pg, ms, hide) => pg.evaluate(([ms, hide]) => new Promise((resolve) => {
    window.__hide = hide; window.__cpuTr = 0; window.__cpuN = 0;
    const dt = []; let last = performance.now(); const t0 = last; const slow = [];
    const tick = (now) => {
      const d = now - last; last = now;
      if (now - t0 > 250) dt.push(d);          // 头 250ms 不算 (切换状态的那几帧)
      if (d > 9 && now - t0 > 250) slow.push(+d.toFixed(1));
      if (now - t0 < ms) requestAnimationFrame(tick);
      else { window.__hide = false; resolve({ dt, slow, cpu: window.__cpuN ? window.__cpuTr / window.__cpuN : 0 }); }
    };
    requestAnimationFrame(tick);
  }), [ms, hide]);
  const offA = await framesMs(p4, 2500, true), onA = await framesMs(p4, 2500, false), offB = await framesMs(p4, 2500, true), onB = await framesMs(p4, 2500, false);
  const off = fstat([...offA.dt, ...offB.dt]), on = fstat([...onA.dt, ...onB.dt]);
  const envOk = off.p95 <= 7.35 && off.max <= 12;
  const slowOn = [...onA.slow, ...onB.slow].length, nOn = on.n;
  check("D0 测量环境: 条带关着时 4K@150% 的空场帧间隔平稳 (p95 ≤ 7.35ms, max ≤ 12ms) —— 不平稳说明机器上有别的负载 / 锁屏, 本段的帧率数字不可信", envOk,
    `空场 avg ${off.avg.toFixed(2)} / p95 ${off.p95.toFixed(2)} / max ${off.max.toFixed(1)}ms (${off.n} 帧)`);
  check(`D2 4K@150% 墙的规模 (${WALL_N} 条在场): 条带开着不掉帧 —— 帧间隔 avg ≤ 空场 + 0.25ms, 超过 9ms 的帧 ≤ 0.5%`,
    envOk && on.avg <= off.avg + 0.25 && slowOn <= Math.max(3, 0.005 * nOn),
    `开着 avg ${on.avg.toFixed(2)} / p95 ${on.p95.toFixed(2)} / max ${on.max.toFixed(1)}ms, >9ms ${slowOn}/${nOn} 帧 | 关着 avg ${off.avg.toFixed(2)} / p95 ${off.p95.toFixed(2)}ms`);
  const cpu = (onA.cpu * onA.dt.length + onB.cpu * onB.dt.length) / Math.max(1, onA.dt.length + onB.dt.length);
  check("D3 fwTrails.update 自身的 CPU 耗时: 平均 ≤ 0.3ms/帧 (每帧只拨时钟 + 上传新出生的条带, 不逐条积分)", cpu <= 0.3, `平均 ${cpu.toFixed(3)}ms/帧`);
  await p4.evaluate(() => { window.__freezeAt = null; window.__game.fwTrails.clear(); });
  await p4.waitForFunction(() => window.__game.fireworks.stats().alive === 0, null, { timeout: 15000 }).catch(() => {});
  const after = await p4.evaluate(() => ({ ...window.__game.fwTrails.stats(), hidden: !window.__game.fwTrails.mesh.visible }));
  check("D4 清场后条带池复位 (在场 0、不再画)", after.alive === 0 && after.inst === 0 && after.spawned === 0 && after.hidden, `在场 ${after.alive}, 实例 ${after.inst}, 网格隐藏 ${after.hidden}`);

  // -------------------------------------------------------------------------------------------- E --
  if (ONLY.has("E")) {
    // 截图按真实时间等 (不定格): 定格只冻得住条带池的时钟, 星体池的火星照常按帧间隔积分 —— 定格拍「芯」这类点状星会拍到刚炸开 0.1 秒的样子
    const spawnReal = (fn, arg) => p4.evaluate(([fnSrc, arg]) => { window.__tReal = performance.now(); eval(`(${fnSrc})`)(window.__game, window.__at, window.__tReal / 1000, arg); }, [fn.toString(), arg]);
    const waitAge = (age) => p4.evaluate((age) => new Promise((r) => { const tick = () => (performance.now() - window.__tReal >= age * 1000 ? r() : requestAnimationFrame(tick)); tick(); }), age);
    const shot = async (name) => { await p4.screenshot({ path: `${outDir}/E_${name}.png` }); };
    const at5 = (ids, d, el, x0, dx) => (g, at, t0, a) => { a.ids.forEach((id, i) => { const q = at(a.d, a.el, a.x0 + i * a.dx); g.fireworks.debugBurst(id, q.x, q.y, q.z, 0); }); };
    await reset(p4);
    // 巨菊的一生: 芯先开, 0.35 秒后巨菊从同一点盖过它
    await spawnReal((g, at) => { const q = at(250, 8.5, 0); g.fireworks.debugBurst("pistil", q.x, q.y - 5, q.z, 0); });
    await waitAge(0.3); await shot("kiku_0.2");
    await spawnReal((g, at) => { const q = at(250, 8.5, 0); g.fireworks.debugBurst("kiku", q.x, q.y, q.z, 0); });
    for (const age of [0.9, 1.6, 2.6, 3.6]) { await waitAge(age); await shot(`kiku_${age}`); }
    await reset(p4);
    await spawnReal(at5(null), { ids: ["kiku", "kiku"], d: 250, el: 8, x0: -15.5, dx: 31 });
    await waitAge(2.6); await shot("double_2.6");
    await reset(p4);
    await spawnReal(wall);
    await waitAge(2.0); await shot("wall_2.0");
    await reset(p4);
    await spawnReal((g, at) => { for (let i = 0; i < 8; i++) { const q = at(270, 4, (i - 3.5) * 5.5); g.fireworks.debugBurst("kamuro", q.x, q.y, q.z, 0); } });
    await waitAge(2.5); await shot("kamuro_2.5");
    await waitAge(6.5); await shot("kamuro_6.5");
    await reset(p4);
    await spawnReal((g, at, t0) => { for (let i = 0; i < 8; i++) { const q = at(200, -11.75, (i - 3.5) * 5.5); for (let k = 0; k < 250; k++) g.fwTrails.spawn({ id: "fan", x: q.x, y: q.y, z: q.z, k: 200 / 140, t: t0 - Math.random() * 1.15 }); } });
    await shot("fans");
    await reset(p4);
    await spawnReal(at5(null), { ids: ["pistil", "reds", "peony2", "kikuG", "ring"], d: 250, el: 8.5, x0: -24, dx: 12 });
    await waitAge(0.9); await shot("points_0.9");
    await waitAge(1.8); await shot("points_1.8");
    check("E 截图已出 (4K@150%, 辉光 0, 按真实时间等): 巨菊的一生 ×5 / 双朵 / 墙 / 金瀑布 ×2 / 地面喷泉 / 点状星 ×2", true, outDir);
  }
  await p4.context().close();
}

check("全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} 通过${failed ? `, ${failed} 项失败` : ""}`);
process.exit(failed ? 1 : 0);
