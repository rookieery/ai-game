// 门口花火阵验证 (烟花 v2.7, 2026-12-01 造型重做: 一种花型一个原型 · 象牙漆 + 鎏金线稿 · 靠自身微发光):
//   A 清单与资产 (不开浏览器)  弹道契约 (90 根管与 v2.5 落盘时逐项逐序相同) / 清单计数 / 碰撞半径都是数 / 金喷泉编号 / 脚本里引用的发射器都在清单里 /
//                             灯位不变 / model 与 public 两份一致 / glb 预算 (网格 ≤ 36、面 ≤ 15 万、不是金属) / 与园区其它碰撞体没有小面积重叠 / 建资产时的自检
//   B 游戏内                   载入 / 可见性 (你的设置下本体近黑占比、主路 25m 亮像素占比; 默认设置不过曝) / 识别色 (每种型号的花型色在画面里的像素数) /
//                             开膛 (90 根管沿管轴打进去了) / 碰撞 (真实按键: 12 条走线都进不去) / 性能 (门口网格的 draw call 与三角面) / 不影响别的
// 用法: GAME_URL=http://127.0.0.1:8765 node scripts/verify_launchers.mjs [输出目录]      ONLY=A,B 单段, 全跑约 2 分钟
// 变异 (验证判据真的咬得住; 都不改仓库里的文件):
//   MUT=oldmanifest  用 page.route 把清单换成 v2.5 的 (git show 39490c3:…): 地面喷泉没有碰撞 → 走线进得去
//   MUT=oldglb       把 gate_launchers.glb 换成 v2.5 的: 本体近黑 82–99%、识别色 0、开膛 0
//   MUT=noemi        把新 glb 里结构材质 (管身 / 鎏金 / 铁艺 / 绒面 / 石材 …) 的微自发光归零, 只剩花型色与灯: 判「靠自身微发光」这条判据咬不咬得住
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const outDir = process.argv[2] ?? "shots/launchers";
const BASE_URL = process.env.GAME_URL ?? "http://127.0.0.1:8765";
const ONLY = new Set((process.env.ONLY ?? "A,B").split(","));
const MUT = process.env.MUT ?? "";
mkdirSync(outDir, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const J = (v) => JSON.stringify(v);
const rd = (p) => readFileSync(p);
const jl = (p) => JSON.parse(rd(p).toString("utf8"));
const MODEL = "model/gate_launchers", PUB = "public/assets/models";

// ---------------------------------------------------------------------------------------------- A -- 清单与资产
if (ONLY.has("A")) {
  const m = jl(process.env.MANIFEST ?? `${MODEL}/colliders_gate_launchers.json`);   // MANIFEST=: 变异测试时指到另一份清单
  const fx = jl("scripts/fixtures/gate_tubes_v25.json").tubes;
  // A1 弹道契约
  const T = m.tubes ?? [];
  const diff = [];
  for (let i = 0; i < Math.max(T.length, fx.length); i++) {
    const a = T[i], b = fx[i];
    if (!a || !b || a.id !== b.id || a.unit !== b.unit || a.role !== b.role || J(a.muzzle) !== J(b.muzzle) || J(a.axis) !== J(b.axis)) diff.push(a?.id ?? b?.id ?? i);
  }
  const badR = T.filter((t) => !(t.r > 0)).map((t) => t.id);
  const badAxis = T.filter((t) => Math.abs(Math.hypot(...t.axis) - 1) > 0.002).map((t) => t.id);
  check("A1 弹道契约: 90 根管的 编号 / 单元 / 花型 / 管口 / 轴向 与 v2.5 落盘时的清单 (scripts/fixtures/gate_tubes_v25.json) 逐项逐序相同, 每根带管口半径 r, 轴向是单位向量",
    T.length === 90 && fx.length === 90 && diff.length === 0 && badR.length === 0 && badAxis.length === 0,
    `管 ${T.length} 根, 不一致 ${diff.length} [${diff.slice(0, 4).join(", ")}], 缺半径 [${badR.slice(0, 3)}], 轴向不是单位向量 [${badAxis.slice(0, 3)}]`);
  // A2 清单计数
  const kc = {};
  for (const u of m.units) kc[u.kind] = (kc[u.kind] ?? 0) + 1;
  const ec = {};
  for (const e of m.emitters) ec[e.type] = (ec[e.type] ?? 0) + 1;
  check("A2 清单计数: 35 个单元 (型号 18 / 地面喷泉 8 / 金喷泉 3 / 场地灯柱 4 / 点火台 2), 11 个地面发射器 (喷泉 8 + 金喷泉 3), 2 座点火台, 5 盏清单灯, 37 颗碰撞圆",
    m.units.length === 35 && kc.unit === 18 && kc.fan === 8 && kc.geyser === 3 && kc.lamp === 4 && kc.console === 2 &&
    m.emitters.length === 11 && ec.fan === 8 && ec.geyser === 3 &&
    m.consoles.length === 2 && m.lights.length === 5 && m.circles.length === 37, `${m.units.length} 单元 ${J(kc)} / ${m.emitters.length} ${J(ec)} / ${m.consoles.length} 台 / ${m.lights.length} 灯 / ${m.circles.length} 圆`);
  // A3 碰撞半径都是数 (v2.5 的 bug: 地面喷泉的半径是字符 "a" / "e" → 控制器里 c.r + 0.38 成了字符串比较, 14 件没有碰撞)
  const badC = m.circles.filter((c) => !Number.isFinite(c.r) || c.r <= 0).map((c) => `${c.x},${c.z}=${J(c.r)}`);
  const badU = m.units.filter((u) => !Number.isFinite(u.r) || u.r <= 0).map((u) => `${u.id}=${J(u.r)}`);
  const uR = new Map(m.units.map((u) => [`${u.x},${u.z}`, u.r]));
  const mis = m.circles.filter((c) => uR.has(`${c.x},${c.z}`) && uR.get(`${c.x},${c.z}`) !== c.r).length;
  check("A3 碰撞: 37 颗圆与 35 个单元的半径都是大于 0 的数, 单元半径 = 它那颗圆的半径", badC.length === 0 && badU.length === 0 && mis === 0,
    `不是数的圆 [${badC.slice(0, 4)}], 不是数的单元 [${badU.slice(0, 4)}], 不一致 ${mis}`);
  // A4 金喷泉: 3 根, 编号与所在那一侧一致
  const gy = Object.fromEntries(m.emitters.filter((e) => e.type === "geyser").map((e) => [e.id, [e.x, e.z]]));
  const gyOk = J(Object.keys(gy).sort()) === J(["geyser1_E", "geyser2_E", "geyser3_W"]) && Object.entries(gy).every(([id, [x]]) => Math.sign(x) === (id.endsWith("_E") ? 1 : -1)) &&
    J(gy.geyser1_E) === J([5.5, 114]) && J(gy.geyser2_E) === J([6.2, 128]) && J(gy.geyser3_W) === J([-5.5, 114]);
  check("A4 金喷泉 3 根 (geyser1_E / geyser2_E / geyser3_W), 编号的 E / W 与所在那一侧一致, 位置 (±5.5, 114) 与 (6.2, 128)", gyOk, J(gy));
  // A5 大秀脚本里点名的地面发射器都在清单里 (写错一个字就是「表面照常、那一发没喷」: emit() 找不到会静默放一个空项)
  const src = rd("src/fx/fw_show_jp.js").toString("utf8");
  const refs = [...new Set([...src.matchAll(/emit\(plan,\s*[\d.]+,\s*"([A-Za-z0-9_]+)"/g)].map((q) => q[1]))];
  const missing = refs.filter((id) => !m.emitters.some((e) => e.id === id));
  check("A5 和风大秀脚本点名的地面发射器都在清单里", refs.length > 0 && missing.length === 0, `脚本点名 [${refs.join(", ")}], 缺 [${missing}]`);
  // A6 灯位不变 (场地灯柱 ×4 + 大门点火台的灯)
  const L = m.lights.map((l) => [l.tag, l.x, l.y, l.z, l.intensity]);
  const lampsOk = [[6.8, 4.07, 100.5], [23.5, 4.07, 127.5], [-6.8, 4.07, 100.5], [-23.5, 4.07, 127.5]].every((p) => m.lights.some((l) => l.intensity === 55 && J([l.x, l.y, l.z]) === J(p))) &&
    m.lights.some((l) => l.tag === "GL_C_gate" && l.intensity === 7);
  check("A6 清单灯: 4 根场地灯柱各 55 cd 在原位 (灯心高 4.07), 大门点火台的灯 7 cd", lampsOk, J(L));
  // A7 model 与 public 两份一致 (npm run assets:sync)
  const cmp = (f) => Buffer.compare(rd(`${MODEL}/${f}`), rd(`${PUB}/${f}`)) === 0;
  check("A7 model/ 与 public/assets/models/ 里的 glb 和清单逐字节相同 (改了资产要 npm run assets:sync)", cmp("gate_launchers.glb") && cmp("colliders_gate_launchers.json"));
  // A8 glb 预算
  const glb = rd(`${PUB}/gate_launchers.glb`);
  const jsonLen = glb.readUInt32LE(12);
  const js = JSON.parse(glb.subarray(20, 20 + jsonLen).toString("utf8"));
  const tris = js.meshes.reduce((s, me) => s + me.primitives.reduce((t, p) => t + js.accessors[p.indices].count / 3, 0), 0);
  const mats = js.materials.map((q) => q.name);
  const metal = js.materials.filter((q) => (q.pbrMetallicRoughness?.metallicFactor ?? 1) > 0.5).map((q) => q.name);
  const want = m.asset ?? {};
  check("A8 glb 预算: 网格数 ≤ 36 (v2.5 是 36)、三角面 ≤ 15 万、材质都是 LK_ 且金属度 ≤ 0.5 (夜园没有环境贴图)、只有一张贴图 (名牌图集)",
    js.meshes.length <= 36 && tris <= 150000 && mats.length === js.meshes.length && mats.every((n) => n.startsWith("LK_")) && metal.length === 0 && (js.images ?? []).length === 1,
    `${js.meshes.length} 网格 / ${mats.length} 材质 / ${Math.round(tris)} 面 / ${(js.images ?? []).length} 张贴图 / 金属材质 [${metal}]`);
  check("A8b 清单记着建资产时的自检: 网格数 / 面数与 glb 对得上, 自检 0 问题 (开膛、管仰角、自发光件没被包住、碰撞圆没有小面积重叠)",
    want.meshes === js.meshes.length && want.tris === Math.round(tris) && want.selfcheck?.problems === 0 && want.selfcheck?.emissive_parts >= 150, J(want));
  // A9 门口的碰撞圆与园区别的碰撞体没有小面积重叠 (异径圆只重叠一点点时, 推挤会把人从接缝里挤过去)
  const park = jl(`${PUB}/colliders.json`);
  const others = [
    ...[...park.circles, ...jl(`${PUB}/colliders_coaster.json`).circles ?? [], ...jl(`${PUB}/colliders_tower.json`).circles ?? []].filter((c) => c.y0 === undefined && c.h === undefined).map((c) => ({ kind: "c", x: c.x, z: c.z, r: c.r })),
    ...(park.rects ?? []).filter((r) => r.h === undefined).map((r) => ({ kind: "r", x: r.x, z: r.z, hw: r.hw, hd: r.hd })),
  ];
  const near = [];
  for (const c of m.circles) {
    if (c.y0 !== undefined || c.r === 0.2) continue;                 // 环廊上的高度带圆 / 点火台挑臂下的小圆另算
    for (const o of others) {
      const d = o.kind === "c" ? Math.hypot(c.x - o.x, c.z - o.z) - o.r : Math.hypot(Math.max(0, Math.abs(c.x - o.x) - o.hw), Math.max(0, Math.abs(c.z - o.z) - o.hd));
      const gap = d - c.r;
      if (gap < 0.6) near.push([+(c.x).toFixed(1), +(c.z).toFixed(1), c.r, o.kind, +(o.x).toFixed(1), +(o.z).toFixed(1), +gap.toFixed(2)]);
    }
  }
  const smallOverlap = near.filter((q) => q[6] < 0);
  check("A9 门口 37 颗碰撞圆与园区的圆 / 盒 (不含可站顶面与环廊高度带) 没有 0–12cm 的小面积重叠", smallOverlap.length === 0,
    `离得近 (<0.6m) 的 ${near.length} 对, 重叠的 [${J(smallOverlap.slice(0, 6))}]`);
  console.log(`      碰撞圆与园区碰撞体离得近的对 (全部): ${J(near.slice(0, 12))}`);
}

// ---------------------------------------------------------------------------------------------- 共用 (游戏内)
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
const USER = { bloomStrength: 0, decoLight: 30, parkLampLight: 25, nightBrightness: 55, cabinLight: 15 };   // 用户实机设置的近似值 (新 profile = 默认设置)
async function openPage(settings) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const pg = await ctx.newPage();
  const git = (p) => { const r = spawnSync("git", ["show", `39490c3:${p}`], { maxBuffer: 64 << 20 }); if (r.status !== 0) throw new Error(String(r.stderr)); return r.stdout; };
  if (MUT === "oldmanifest") await pg.route("**/assets/models/colliders_gate_launchers.json", (rt) => rt.fulfill({ status: 200, contentType: "application/json", body: git("model/gate_launchers/colliders_gate_launchers.json") }));
  if (MUT === "oldglb") await pg.route("**/assets/models/gate_launchers.glb", (rt) => rt.fulfill({ status: 200, contentType: "model/gltf-binary", body: git("model/gate_launchers/gate_launchers.glb") }));
  if (MUT === "noemi") await pg.route("**/assets/models/gate_launchers.glb", (rt) => rt.fulfill({ status: 200, contentType: "model/gltf-binary", body: noemi(rd(`${PUB}/gate_launchers.glb`)) }));
  pg.on("console", (msg) => { if (msg.type() === "error" && !msg.text().includes("favicon")) errors.push(msg.text()); });
  pg.on("pageerror", (e) => errors.push(String(e)));
  await pg.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => { const b = document.getElementById("enter-btn"); return b && !b.disabled; }, { timeout: 120000 });
  await pg.click("#enter-btn");
  await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 }).catch(async () => {
    await pg.evaluate(() => document.getElementById("enter-btn").click());
    await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 });
  });
  // 一进园就关自动秀与到顶礼花 (入园 8s 首秀按页面时钟计), 再等烟花两池空下来
  await pg.evaluate((settings) => {
    window.scrollTo(0, 0);
    const st = document.createElement("style"); st.textContent = "#hud, #hud *{visibility:hidden !important}"; document.head.appendChild(st);
    const S = window.__settings.store;
    for (const [k, v] of Object.entries({ fireworkPeriod: 0, fireworkSalute: false, bgmOn: false, ...(settings ?? {}) })) S.set(k, v);
  }, settings);
  await pg.waitForFunction(() => { const s = window.__game.fireworks.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers === 0; }, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForTimeout(500);
  return pg;
}
// 变异 noemi: 改 glb 的 JSON 块 (结构材质的 emissiveFactor 归零、去掉 KHR_materials_emissive_strength), 二进制块原样接回去
function noemi(glb) {
  const jsonLen = glb.readUInt32LE(12);
  const js = JSON.parse(glb.subarray(20, 20 + jsonLen).toString("utf8"));
  const keep = /^LK_(Role|Warm|PumpFace|Red|Tag)/;
  let n = 0;
  for (const m of js.materials) {
    if (!m.name.startsWith("LK_") || keep.test(m.name)) continue;
    if (m.emissiveFactor) m.emissiveFactor = [0, 0, 0];
    if (m.extensions) delete m.extensions.KHR_materials_emissive_strength;
    n++;
  }
  let txt = JSON.stringify(js);
  const bin = glb.subarray(20 + jsonLen);
  const pad = (4 - (txt.length % 4)) % 4;
  txt += " ".repeat(pad);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + txt.length + bin.length, 8);
  head.writeUInt32LE(txt.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  console.log(`      变异 noemi: ${n} 个结构材质的微自发光归零`);
  return Buffer.concat([head, Buffer.from(txt, "utf8"), bin]);
}
// 页面内取证台 (只读游戏, 不改源码): 摆相机 / 掩膜 / 开膛射线 / 性能
async function rig(pg) {
  await pg.evaluate(async () => {
    const g = window.__game;
    let T = null;
    try { T = await import("/node_modules/three/build/three.module.js"); } catch (e) { console.warn("[verify_launchers] three import failed", String(e)); }
    const fill = {};
    window.__vl = {
      T,
      freeze(on) { if (on) { if (!g.__pu) g.__pu = g.player.update; g.player.update = () => {}; } else if (g.__pu) { g.player.update = g.__pu; delete g.__pu; } },
      cam(pos, target, fov) {
        const c = g.camera, dx = target[0] - pos[0], dy = target[1] - pos[1], dz = target[2] - pos[2];
        c.rotation.order = "YXZ"; c.up.set(0, 1, 0); c.position.set(...pos);
        c.rotation.set(Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(-dx, -dz), 0);
        if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); }
        c.updateMatrixWorld(true);
      },
      lk() { const a = []; g.scene.traverse((o) => { if (o.isMesh && /^LK_/.test(o.name)) a.push(o.name); }); return a; },
      gl() { const a = []; g.scene.traverse((o) => { if (o.isMesh && /^GL_/.test(o.name)) a.push(o.name); }); return a; },
      async perf(n) {   // 每帧 draw call / 三角面: 门口网格可见 / 藏起来
        const info = g.renderer.info, meshes = []; g.scene.traverse((o) => { if (o.isMesh && /^LK_/.test(o.name)) meshes.push(o); });
        const meas = async () => { info.autoReset = false; info.reset(); await new Promise((res) => { let f = 0; const t = () => (++f >= n ? res() : requestAnimationFrame(t)); requestAnimationFrame(t); });
          const o = { calls: info.render.calls / n, tris: info.render.triangles / n }; info.autoReset = true; return o; };
        const on = await meas(); for (const o of meshes) o.visible = false; const off = await meas(); for (const o of meshes) o.visible = true;
        return { on, off, dCalls: on.calls - off.calls, dTris: on.tris - off.tris, meshes: meshes.length };
      },
      bore(tubes) {     // 90 根管: 从管口外 0.6m 沿管轴往里打, 先碰到的必须是膛 (深色内壁 / 膛里的弹 = LK_Velvet), 不是管壁或盖子
        if (!T) return { error: "no three" };
        const rc = new T.Raycaster(), meshes = []; g.scene.updateMatrixWorld(true);
        g.scene.traverse((o) => { if (o.isMesh && /^LK_/.test(o.name)) meshes.push(o); });
        let ok = 0; const bad = [];
        for (const t of tubes) {
          const ax = new T.Vector3(...t.axis);
          rc.set(new T.Vector3(...t.muzzle).addScaledVector(ax, 0.6), ax.multiplyScalar(-1)); rc.far = 1.2;
          const h = rc.intersectObjects(meshes, false)[0];
          if (h && h.object.name === "LK_Velvet") ok++; else bad.push([t.id, h ? h.object.name : null]);
        }
        return { ok, bad, n: tubes.length };
      },
      // 掩膜: GPU 渲一遍「世界坐标 + 物体号」浮点图, 逐像素按 rule(name, x, y, z) 分类 (0 = 不算)。透明层 / 点 / 精灵 / 天穹在这一遍里暂时隐藏
      idMap(ruleSrc) {
        if (!T) return { error: "no three" };
        const rule = (0, eval)("(" + ruleSrc + ")");
        g.scene.updateMatrixWorld(true); g.camera.updateMatrixWorld(true);
        const sz = g.renderer.getDrawingBufferSize(new T.Vector2()), w = sz.x, h = sz.y;
        if (!fill.rt) fill.rt = new T.WebGLRenderTarget(w, h, { type: T.FloatType, format: T.RGBAFormat, minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: true });
        fill.rt.setSize(w, h);
        const objs = [], hid = [];
        const VS = "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }";
        const FS = "uniform float uId; varying vec3 vW; void main(){ gl_FragColor = vec4(vW, uId); }";
        g.scene.traverse((o) => {
          let p = o.parent, vis = o.visible; while (vis && p) { if (!p.visible) vis = false; p = p.parent; }
          if (!vis) return;
          if (o.isMesh) {
            if (o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh) { hid.push(o); return; }
            const ms = Array.isArray(o.material) ? o.material : [o.material];
            if (ms.some((mm) => !mm || mm.transparent || mm.isShaderMaterial || mm.opacity < 1 || (mm.uniforms && (mm.uniforms.uWrap || mm.uniforms.uGlobalAlpha || mm.uniforms.uTime)))) { hid.push(o); return; }
            objs.push(o);
          } else if (o.isPoints || o.isSprite || o.isLine || o.isLineSegments || o.isLine2) hid.push(o);
        });
        const swap = objs.map((o, i) => {
          const m0 = Array.isArray(o.material) ? o.material[0] : o.material;
          return [o, new T.ShaderMaterial({ uniforms: { uId: { value: i + 1 } }, vertexShader: VS, fragmentShader: FS, side: m0?.side ?? T.FrontSide, transparent: false, depthTest: true, depthWrite: true, fog: false, toneMapped: false }), o.material];
        });
        const bg = g.scene.background, r0 = g.renderer;
        const prevRT = r0.getRenderTarget(), pc = r0.getClearColor(new T.Color()), pa = r0.getClearAlpha();
        for (const [o, mm] of swap) o.material = mm;
        for (const o of hid) o.visible = false;
        g.scene.background = null;
        r0.setRenderTarget(fill.rt); r0.setClearColor(0x000000, 0); r0.clear(true, true, false);
        r0.render(g.scene, g.camera);
        const buf = new Float32Array(w * h * 4);
        r0.readRenderTargetPixels(fill.rt, 0, 0, w, h, buf);
        r0.setRenderTarget(prevRT); r0.setClearColor(pc, pa);
        for (const [o, , m0] of swap) o.material = m0;
        for (const o of hid) o.visible = true;
        g.scene.background = bg;
        const out = new Uint8Array(w * h), cnt = [0, 0, 0, 0];
        for (let y = 0; y < h; y++) {
          const src = (h - 1 - y) * w;
          for (let x = 0; x < w; x++) {
            const i = (src + x) * 4, id = buf[i + 3];
            if (id < 0.5) continue;
            const c = rule(objs[Math.round(id) - 1].name, buf[i], buf[i + 1], buf[i + 2]) | 0;
            if (!c) continue;
            out[y * w + x] = c; cnt[c]++;
          }
        }
        let s = ""; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
        return { w, h, cnt, b64: btoa(s) };
      },
    };
  });
}
const pngRaw = (file) => {
  const buf = rd(file), w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  const ff = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 256 << 20 });
  return { w, h, b: ff.stdout };
};
// 截图 + 掩膜, 量「结构件本体」(1) 的亮度分布: 近黑 (<12) / ≥24 / 近白 (≥230); 返回各类像素数
async function shot(pg, name, pos, target, fov, rule, cls = 1) {
  await pg.evaluate(([pos, target, fov]) => { window.__vl.freeze(true); window.__vl.cam(pos, target, fov); }, [pos, target, fov]);
  await pg.waitForTimeout(500);
  const file = path.join(outDir, `${name}.png`);
  await pg.screenshot({ path: file });
  const mask = await pg.evaluate((src) => window.__vl.idMap(src), rule);
  if (mask.error) return { error: mask.error };
  const { w, h, b } = pngRaw(file);
  if (w !== mask.w || h !== mask.h) return { error: `size mismatch png ${w}x${h} vs mask ${mask.w}x${mask.h}` };
  const m = Buffer.from(mask.b64, "base64");
  let n = 0, lt12 = 0, ge24 = 0, ge230 = 0, ge60 = 0, sum = 0;
  for (let i = 0; i < w * h; i++) {
    if (m[i] !== cls) continue;
    const o = i * 3, l = 0.2126 * b[o] + 0.7152 * b[o + 1] + 0.0722 * b[o + 2];
    n++; sum += l; if (l < 12) lt12++; if (l >= 24) ge24++; if (l >= 230) ge230++; if (l >= 60) ge60++;
  }
  return { n, ge60, lt12Pct: n ? +(100 * lt12 / n).toFixed(1) : 100, ge24Pct: n ? +(100 * ge24 / n).toFixed(1) : 0, ge230Pct: n ? +(100 * ge230 / n).toFixed(2) : 100, mean: n ? +(sum / n).toFixed(1) : 0, cnt: mask.cnt };
}

// ---------------------------------------------------------------------------------------------- B -- 游戏内
if (ONLY.has("B")) {
  const RULE_BODY = "(name) => /^LK_/.test(name) ? (/^LK_(Role|Warm|Tag|PumpFace|Red)/.test(name) ? 2 : 1) : 0";
  // 近景 (3m, 站在单元的「主路 + 大门口」一侧) / 中景 (8–9m, 手调避开邻近单元) 的机位 (app 坐标)
  const CLOSE = {
    K: [[7.0, 1.7, 108.5], [10.9, 1.7, 104.2], 50], R: [[4.6, 1.5, 110.4], [7.2, 0.9, 108.0], 50], KA: [[5.6, 1.7, 115.4], [9.5, 1.1, 112.0], 50],
    H: [[5.6, 1.7, 119.4], [9.0, 1.2, 116.0], 50], Y2: [[14.0, 1.7, 113.8], [18.0, 1.0, 110.0], 50], S: [[17.6, 1.6, 125.4], [21.0, 0.8, 122.0], 50],
    Y1: [[8.0, 1.7, 127.8], [12.0, 1.0, 124.0], 50], U: [[11.2, 1.7, 133.2], [15.0, 1.2, 130.0], 50], A: [[6.4, 1.5, 136.2], [9.5, 0.7, 133.0], 50],
  };
  const MID = { K: [5.0, 1.65, 98.5], R: [2.6, 1.65, 101.5], KA: [14.5, 1.65, 106.0], H: [14.8, 1.65, 110.5], Y2: [14.0, 1.65, 102.5], S: [15.5, 1.65, 115.0],
    Y1: [6.0, 1.65, 117.5], U: [9.0, 1.65, 123.5], A: [3.4, 1.65, 126.5] };
  const TY = { K: 1.7, R: 1.0, KA: 1.2, H: 1.2, Y2: 1.1, S: 1.0, Y1: 1.1, U: 1.2, A: 0.9 };
  const OVER = { road: [[-1.5, 1.65, 126.0], [12.0, 1.3, 114.0], 72], gate: [[0.0, 1.65, 140.0], [0.0, 14.5, 100.0], 72], north: [[0.0, 1.65, 96.0], [10.0, 1.5, 118.0], 72] };
  // 每种型号各自的「主路机位」: 站在主路上 (x ≈ 1.8) 朝它看, 7–20m —— 手调, 视线不穿过别的型号 (从主路中段一眼看过去, 银柳架被孔雀屏挡着, 云棚架与五芒星架在画面外)
  const ROADSIDE = { K: [1.8, 1.65, 108.5], R: [1.8, 1.65, 112.6], KA: [1.8, 1.65, 117.4], H: [1.8, 1.65, 120.6], Y2: [1.8, 1.65, 104.4],
    S: [1.8, 1.65, 116.6], Y1: [1.8, 1.65, 119.6], U: [1.8, 1.65, 124.4], A: [1.8, 1.65, 138.4] };
  // 识别色判据 (1600×900, 数的是「这一座的花型色材质、亮度 ≥ 60」的像素): 自然范围 —— 阵内中景 754–3837 px、主路机位 326–2734 px (2026-12-01 实测);
  // v2.5 的资产是 0。判据取各段最小值的四成左右
  const ROLE_CLOSE_MIN = +(process.env.ROLE_CLOSE_MIN ?? 300), ROLE_ROAD_MIN = +(process.env.ROLE_ROAD_MIN ?? 120);

  const page = await openPage(USER);
  await rig(page);
  // B0 载入
  const b0 = await page.evaluate(() => {
    const g = window.__game, gl = window.__park?.gate ?? null;
    return { tubes: gl?.tubes?.length ?? 0, units: gl?.units?.length ?? 0, circles: gl?.circles?.length ?? 0, lk: window.__vl.lk().length, gl: window.__vl.gl().length,
      asset: gl?.asset ?? null, launchers: g.fireworks.getLaunchers().length, parkLights: window.__park?.lights?.length ?? 0 };
  });
  check("B0 门口花火阵载入了: 清单 90 根管 / 35 单元 / 37 圆; 场景里是 24 个 LK_ 网格 (v2.5 的 GL_ 网格一个不剩); 不进 F 点射的发射架表 (仍是 7 座)",
    b0.tubes === 90 && b0.units === 35 && b0.circles === 37 && b0.lk === 24 && b0.gl === 0 && b0.launchers === 7, J(b0));
  // B1 可见性 (用户设置)
  const close = {};
  for (const [k, [p, t, f]] of Object.entries(CLOSE)) close[k] = await shot(page, `b1_${k}_close`, p, t, f, RULE_BODY);
  const road = await shot(page, "b1_road_east", ...OVER.road, RULE_BODY);
  const gate = await shot(page, "b1_from_gate", ...OVER.gate, RULE_BODY);
  const north = await shot(page, "b1_from_north", ...OVER.north, RULE_BODY);
  const fmt = (s) => s.error ? s.error : `${s.n} px, 近黑 ${s.lt12Pct}%, ≥24 ${s.ge24Pct}%, 近白 ${s.ge230Pct}%, 均亮 ${s.mean}`;
  const worst = Math.max(...Object.values(close).map((s) => s.lt12Pct ?? 100));
  check("B1 你的设置下看得见: 9 种近景 (3m) 结构件本体的近黑像素各 ≤ 35% (v2.5 是 82–99%)", worst <= 35, Object.entries(close).map(([k, s]) => `${k} ${fmt(s)}`).join(" | "));
  check("B1b 主路 25m 看东翼 / 大门口朝园内: 本体亮度 ≥ 24 的像素各 ≥ 40% (v2.5 是 3.4% / 看不见整座阵)", (road.ge24Pct ?? 0) >= 40 && (gate.ge24Pct ?? 0) >= 40,
    `主路 ${fmt(road)} | 大门口 ${fmt(gate)} | 园内回望 ${fmt(north)}`);
  // B1c 默认设置不过曝 (新玩家)
  const pd = await openPage(null);
  await rig(pd);
  const roadD = await shot(pd, "b1_default_road_east", ...OVER.road, RULE_BODY);
  check("B1c 默认设置下主路 25m 看东翼: 结构件本体近白 (≥230) 像素 ≤ 2%", (roadD.ge230Pct ?? 100) <= 2, fmt(roadD));
  await pd.context().close();
  // B2 识别色: 每种型号的花型色 (管身色带 + 唇下发光箍 + 灯玻璃 + 母题件高亮) 在画面里占多少像素
  const units = await page.evaluate(() => window.__park.gate.units.filter((u) => u.kind === "unit" && u.id.endsWith("_E")).map((u) => ({ id: u.id, x: u.x, z: u.z, r: u.r })));
  const rolesOf = await page.evaluate(() => { const o = {}; for (const t of window.__park.gate.tubes) (o[t.unit] ??= new Set()).add("LK_Role_" + t.role); return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [...v]])); });
  const sight = { K: 104.2, R: 108.0, KA: 112.0, H: 116.0, Y2: 110.0, S: 122.0, Y1: 124.0, A: 133.0 };
  const rec = {};
  for (const u of units) {
    const key = u.id.slice(0, -2), nm = rolesOf[u.id];
    if (!MID[key]) continue;
    const ruleC = `(name, x, y, z) => (${J(nm)}.includes(name) && Math.hypot(x - ${u.x}, z - ${u.z}) < ${u.r + 0.6} && y < 4.5) ? 3 : 0`;
    const c = await shot(page, `b2_${key}_mid`, MID[key], [u.x, TY[key], u.z], 55, ruleC, 3);
    const rd_ = await shot(page, `b2_${key}_roadside`, ROADSIDE[key], [u.x, TY[key], u.z], 55, ruleC, 3);
    rec[key] = { close: c.ge60 ?? 0, road: rd_.ge60 ?? 0, dist: +Math.hypot(u.x - ROADSIDE[key][0], u.z - ROADSIDE[key][2]).toFixed(1) };
  }
  const cMin = Math.min(...Object.values(rec).map((q) => q.close)), rMin = Math.min(...Object.values(rec).map((q) => q.road));
  console.log(`      识别色亮的像素 (中景 8–9m / 主路机位): ${Object.entries(rec).map(([k, q]) => `${k} ${q.close}/${q.road} (${q.dist}m)`).join("  ")}`);
  check(`B2 识别色: 9 种型号各自的花型色 (管身色带 + 唇下发光箍 + 花型色的灯玻璃 + 母题件高亮) 在阵内的中景里各 ≥ ${ROLE_CLOSE_MIN} px、站在主路上看各 ≥ ${ROLE_ROAD_MIN} px (v2.5 的识别色是管口端面上的细环: 10m 外短轴只有 1–12 px)`,
    cMin >= ROLE_CLOSE_MIN && rMin >= ROLE_ROAD_MIN && Object.keys(rec).length === 9, `最少 ${cMin} / ${rMin} px, ${Object.keys(rec).length} 种`);
  // B3 开膛
  const bore = await page.evaluate(() => window.__vl.bore(window.__park.gate.tubes));
  check("B3 开膛: 90 根管沿管轴从管口往里打, 先碰到的都是膛 (v2.5 的管口是封死的圆盖)", bore.ok === 90 && !bore.error, bore.error ?? `开膛 ${bore.ok}/${bore.n}${bore.bad.length ? ", 不对: " + J(bore.bad.slice(0, 4)) : ""}`);
  // B4 碰撞: 真实按键 ( homing 朝目标走; 圆形排斥件会让直着走的人滑向一侧绕过去 —— 判据用全程离圆心的最小距离)
  const R = Object.fromEntries((await page.evaluate(() => window.__park.gate.units)).map((u) => [u.id, u.r]));
  const WALKS = [   // [单元, 起点 (x, z), 目标 (x, z)] —— 型号: 从草坪一侧朝圆心走; 小件: 从主路穿过去
    ["K_E", [10.9, 98.6], [10.9, 104.0]], ["R_E", [7.2, 103.0], [7.2, 108.0]], ["KA_E", [9.5, 107.0], [9.5, 112.0]], ["H_E", [9.0, 120.2], [9.0, 116.0]],
    ["Y2_E", [18.0, 104.6], [18.0, 110.0]], ["S_E", [21.0, 116.6], [21.0, 122.0]], ["Y1_E", [12.0, 118.2], [12.0, 124.0]], ["U_E", [15.0, 124.6], [15.0, 130.0]],
    ["A_E", [9.5, 127.6], [9.5, 133.0]], ["F1_E", [2.2, 118.0], [9.0, 118.0]], ["geyser1_E", [2.2, 114.0], [9.0, 114.0]],
    ["geyser2_E", [6.2, 124.5], [6.2, 131.0]],   // 这一根西边 1.6m 是长椅 (4.6, 128): 从北边顺着 x = 6.2 走过去
    ["L1_E", [3.6, 100.5], [9.0, 100.5]],
  ];
  async function walkTo(start, target, ms) {
    await page.evaluate(([s]) => { window.__vl.freeze(false); const p = window.__game.player; p.teleport(s[0], s[1], 0); }, [start]);
    await page.waitForTimeout(1100);   // 传送后首帧会卡 (着色器 / 资源), 先预热
    return page.evaluate(([target, ms]) => new Promise((res) => {
      const pl = window.__game.player, path = [], t0 = performance.now();
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
      const tick = (now) => {
        pl.setView(Math.atan2(-(target[0] - pl.pos.x), -(target[1] - pl.pos.z)), 0);
        path.push([pl.pos.x, pl.pos.z]);
        if (now - t0 >= ms) { window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW" })); res(path); } else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }), [target, ms]);
  }
  const walkRes = [];
  const allUnits = await page.evaluate(() => window.__park.gate.units);
  for (const [id, s, t] of WALKS) {
    const path = await walkTo(s, t, 3200);
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.min(Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]), 0.3);   // 传送 / 卡帧造成的跳变不算走路
    // 变异 (清单换成 v2.5) 时金喷泉的单元 id 不一样: 退而取离目标最近的那个单元
    const u = allUnits.find((q) => q.id === id) ?? allUnits.reduce((best, q) => (Math.hypot(q.x - t[0], q.z - t[1]) < Math.hypot(best.x - t[0], best.z - t[1]) ? q : best), allUnits[0]);
    const minD = Math.min(...path.map((q) => Math.hypot(q[0] - u.x, q[1] - u.z)));
    const need = Number(u.r) + 0.38;
    walkRes.push({ id, r: u.r, minD: +minD.toFixed(2), need: +need.toFixed(2), len: +len.toFixed(1), n: path.length, ok: Number.isFinite(need) && minD >= need - 0.05 && len >= 1.0 });
  }
  check("B4 碰撞 (真实按键): 9 种型号 + 2 个地面喷泉件 + 2 根金喷泉 + 1 根场地灯柱, 共 13 条走线都进不去 —— 全程离圆心的最小距离 ≥ 半径 + 0.38 − 0.05, 而且确实走了 (≥ 1m)",
    walkRes.every((q) => q.ok), walkRes.map((q) => `${q.id} ${q.minD}/${q.need}${q.ok ? "" : " ✗"}`).join("  "));
  const roadPath = await walkTo([0.0, 140.0], [0.0, 96.0], 13000);
  const roadEnd = roadPath[roadPath.length - 1];
  check("B4b 主路还是通的: 从大门口 (0, 140) 沿主路走到 (0, 96), 终点离目标 ≤ 1.5m (碰撞圆变大没有吃掉路面)", Math.hypot(roadEnd[0], roadEnd[1] - 96) <= 1.5, `终点 (${roadEnd[0].toFixed(2)}, ${roadEnd[1].toFixed(2)})`);
  // B5 性能
  await page.evaluate(() => { window.__vl.freeze(true); window.__vl.cam([-1.5, 1.65, 126.0], [12.0, 1.3, 114.0], 72); });
  const perf = await page.evaluate(() => window.__vl.perf(40));
  check("B5 性能: 主路看东翼时门口网格占的 draw call ≤ 36 (v2.5 是 34–37)、三角面 ≤ 15 万", perf.dCalls <= 36 && perf.dCalls > 0 && perf.dTris <= 150000,
    `draw call +${perf.dCalls.toFixed(1)} (可见 ${perf.on.calls.toFixed(0)} / 藏起来 ${perf.off.calls.toFixed(0)}), 三角面 +${Math.round(perf.dTris)}`);
  // B6 不影响别的
  const pv = await page.evaluate(() => { const r = window.__game.fwShowJp.preview({ center: 0, pitch: 0 }), P = r.plan; return { cues: P.length, emitNull: P.filter((c) => c.emit === null).length, emit: P.filter((c) => c.emit).length, shells: P.length - P.filter((c) => c.emit).length }; });
  check("B6 不影响别的: 和风大秀按新清单排得出 1037 项 (1024 发 + 13 个地面发射器), 没有找不到的发射器; 清单灯并进来后全园 10 盏", pv.cues === 1037 && pv.emitNull === 0 && pv.emit === 13 && b0.parkLights === 10, J(pv) + ` 灯 ${b0.parkLights}`);
  await page.context().close();
}
check("全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} 通过${failed ? `, ${failed} 项失败` : ""}`);
writeFileSync(path.join(outDir, "summary.txt"), results.map((r, i) => `${r ? "PASS" : "FAIL"} ${i}`).join("\n") + `\n${results.length - failed}/${results.length}\n`);
process.exit(failed ? 1 : 0);
