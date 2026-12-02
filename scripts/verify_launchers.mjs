// 烟花发射器验证 (全园一份资产; 源头 model/firework_launchers):
//   门口花火阵 (烟花 v2.7, 2026-12-01 造型重做: 一种花型一个原型 · 象牙漆 + 鎏金线稿 · 靠自身微发光) + 园内 7 座 (烟花 v2.8, 2026-12-01: 从 park_env.glb 搬出、
//   改成真的烟花筒 —— 牡丹花坛排架 / 垂柳塔 / 椰芯转轮炮车, 管口对准各自的礼花炸点):
//   A 清单与资产 (不开浏览器)  门口: 弹道契约 (90 根管与 v2.5 落盘时逐项逐序相同) / 清单计数 / 碰撞半径都是数 / 金喷泉编号 / 脚本里引用的发射器都在清单里 / 灯位不变 /
//                             model 与 public 两份一致 / glb 预算 (网格 ≤ 36、面 ≤ 20 万、不是金属) / 与园区其它碰撞体没有小面积重叠 / 建资产时的自检
//                             园内: 7 座的位置与型号 / 管数与管仰角 / 管口对准礼花炸点 (或园心) / 碰撞圆没有小面积重叠 / 旧发射器已从园区 glb 与碰撞表里移走
//   B 游戏内                   载入 / 可见性 (你的设置下本体近黑占比、主路 25m 亮像素占比; 默认设置不过曝) / 识别色 (每种型号的花型色在画面里的像素数) /
//                             开膛 (115 根管沿管轴打进去了) / 碰撞 (真实按键: 门口 13 条 + 园内 7 条走线都进不去; 园内的碰撞圆 = 离地 2m 内零件的最大伸出) /
//                             管口朝向与导演登记的三处炸点一致 / 性能 (发射器网格的 draw call 与三角面) / 不影响别的
//   C 园内的弹道 (烟花 v2.8)   常规弹 / F 点射从管口严格沿管轴出膛 (出膛点 / 轴向 / 多管轮换 / 炸点高度与漂移) / 地标礼花从管口出膛、落点不变 / 弹道不穿园区物体
//   D 状态环 (烟花 v2.9)      结构 (1 个实例化网格 / 115 个实例 / 不加灯) / 几何与射线 (环盖住资产里的静态发光箍) / 待机色 = 花型色 / 点射一次的白热与装填 /
//                             专用钩子不靠 onLaunch / 靠近转灵火青 / 不可用熄到 25% / 跟「烟花亮度」滑杆 / 门口逐管余辉 / 只多 1 个 draw call
//   E 键位条                   补了 F「烟花」
// 用法: GAME_URL=http://127.0.0.1:8765 node scripts/verify_launchers.mjs [输出目录]      ONLY=A,B,C,D,E 单段, 全跑约 7 分钟
// 变异 (验证判据真的咬得住; 都不改仓库里的文件, 只用 page.route 拦下 dev 服务器吐出的那一份):
//   MUT=oldmanifest  清单的门口部分换成 v2.5 的 (git show 39490c3:…): 地面喷泉没有碰撞 → 门口走线进得去
//   MUT=oldglb       把发射器 glb 换成门口 v2.5 的 (合并网格叫 GL_*): 门口本体近黑 82–99%、识别色 0、开膛 0, 园内 7 座不见
//   MUT=noemi        把新 glb 里结构材质 (管身 / 鎏金 / 铁艺 / 绒面 / 石材 …) 的微自发光归零, 只剩花型色与灯: 判「靠自身微发光」这条判据咬不咬得住
//   MUT=shrinkr      清单里园内 7 座的碰撞圆半径减半: B4d 挂 (圆比零件的伸出小)
//   MUT=nolaunchers  清单里去掉 launchers: 园内 7 座退回兜底表 (没有管、没有碰撞圆)
//   MANIFEST=<路径>  静态段 (A) 改读另一份清单: 例如把某座的朝向改掉 → A10 / A10b 必须挂
//   状态环 (拦下 dev 服务器吐出的模块源码改一处; 都用 ONLY=D): MUT=nohook (出膛时不叫钩子 → D3 / D4 / D7 / D8) | nofade (余辉不退 → D3) |
//     noload (没有装填中变暗 → D3) | nocyan (靠近不转青 → D5) | noblock (不可用不熄 → D6) | noslider (不跟滑杆 → D7) | idlex2 (待机色翻倍 → D2 / D2b) |
//     noupload (颜色表一帧都不上传 → D2 起全挂) | bandshift (环沿管身挪 12 cm → D1 / D1b / D2b)
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const outDir = process.argv[2] ?? "shots/launchers";
const BASE_URL = process.env.GAME_URL ?? "http://127.0.0.1:8765";
const ONLY = new Set((process.env.ONLY ?? "A,B,C,D,E").split(","));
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
const MODEL = "model/firework_launchers", PUB = "public/assets/models";
// 园内 7 座的设计值 (model/firework_launchers/launchers.py 的 PARK_SITE): 位置 = 旧 colliders.json / salute_launcher.json 的原位
const PARK = [
  { id: "L1", kind: "A", x: 22, z: 22, n: 5, elev: 74, aim: "wheel" }, { id: "L2", kind: "A", x: 56, z: -30, n: 5, elev: 80, aim: "tower" },
  { id: "L3", kind: "B", x: 43.5, z: 45, n: 1, elev: 78, aim: "center" }, { id: "L4", kind: "B", x: -55, z: -30, n: 1, elev: 78, aim: "center" },
  { id: "L5", kind: "C", x: -30, z: 24, n: 6, elev: 78, aim: "center" }, { id: "L6", kind: "C", x: 11, z: 84, n: 6, elev: 78, aim: "center" },
  { id: "L7", kind: "B", x: 46, z: -125, n: 1, elev: 80, aim: "coaster" },
];
const deg = (r) => (r * 180) / Math.PI;
// 三处礼花炸点的水平位置 —— 与 src/fx/fw_director.js 同一算法 (游戏里的 B6b 再拿导演实际登记的炸点核对一遍)
function saluteAnchors() {
  const cl = jl(`${PUB}/roller_coaster_centerline.json`), S = cl.samples;
  const ymax = Math.max(...S.map((s) => s.p[2]));
  let i0 = S.findIndex((s) => s.p[2] >= ymax - 0.01), i1 = i0;
  while (i1 + 1 < S.length && S[i1 + 1].p[2] >= ymax - 0.01) i1++;
  const a = S[i0].p, b = S[i1].p, tn = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const tw = jl(`${PUB}/colliders_tower.json`);
  return { wheel: [0, 18], tower: [tw.place.x + 16, tw.place.z], coaster: [(a[0] + b[0]) / 2 + ((b[0] - a[0]) / tn) * 16, -(a[1] + b[1]) / 2 - ((b[1] - a[1]) / tn) * 16], center: [0, 0] };
}

// ---------------------------------------------------------------------------------------------- A -- 清单与资产
if (ONLY.has("A")) {
  const m = jl(process.env.MANIFEST ?? `${MODEL}/colliders_launchers.json`);   // MANIFEST=: 变异测试时指到另一份清单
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
  const cmpPark = (f) => Buffer.compare(rd(`model/park_env/${f}`), rd(`${PUB}/${f}`)) === 0;
  check("A7 model/ 与 public/assets/models/ 里的 glb 和清单逐字节相同 (发射器的两件 + 园区的两件; 改了资产要 npm run assets:sync)",
    cmp("launchers.glb") && cmp("colliders_launchers.json") && cmpPark("park_env.glb") && cmpPark("colliders.json"));
  // A8 glb 预算
  const glb = rd(`${PUB}/launchers.glb`);
  const jsonLen = glb.readUInt32LE(12);
  const js = JSON.parse(glb.subarray(20, 20 + jsonLen).toString("utf8"));
  const tris = js.meshes.reduce((s, me) => s + me.primitives.reduce((t, p) => t + js.accessors[p.indices].count / 3, 0), 0);
  const mats = js.materials.map((q) => q.name);
  const metal = js.materials.filter((q) => (q.pbrMetallicRoughness?.metallicFactor ?? 1) > 0.5).map((q) => q.name);
  const want = m.asset ?? {};
  check("A8 glb 预算: 网格数 ≤ 36、三角面 ≤ 20 万 (门口 v2.7 是 13.9 万, 园内 7 座约 4.3 万)、材质都是 LK_ 且金属度 ≤ 0.5 (夜园没有环境贴图)、只有一张贴图 (名牌图集)",
    js.meshes.length <= 36 && tris <= 200000 && mats.length === js.meshes.length && mats.every((n) => n.startsWith("LK_")) && metal.length === 0 && (js.images ?? []).length === 1,
    `${js.meshes.length} 网格 / ${mats.length} 材质 / ${Math.round(tris)} 面 / ${(js.images ?? []).length} 张贴图 / 金属材质 [${metal}]`);
  check("A8b 清单记着建资产时的自检: 网格数 / 面数与 glb 对得上, 自检 0 问题 (开膛、管仰角、自发光件没被包住、碰撞圆没有小面积重叠), 自发光件 ≥ 300 个 (门口 189 + 园内 129)",
    want.meshes === js.meshes.length && want.tris === Math.round(tris) && want.selfcheck?.problems === 0 && want.selfcheck?.emissive_parts >= 300, J(want));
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

  // ---------------------------------------------------------------------------------------------- 园内 7 座 --
  const Ls = m.launchers ?? [];
  const AN = saluteAnchors();
  const at = (id, i) => Ls.find((l) => l.id === id)?.tubes?.[i];
  // A10 位置 / 型号 / 管数 / 管仰角 / 同座各管平行
  const rows = PARK.map((p) => {
    const l = Ls.find((q) => q.id === p.id);
    if (!l) return `${p.id} 缺`;
    const T = l.tubes ?? [];
    const el = T.map((t) => deg(Math.asin(t.axis[1])));
    const az0 = Math.atan2(T[0]?.axis[0] ?? 0, T[0]?.axis[2] ?? 0);
    const bad = [];
    if (Math.hypot(l.x - p.x, l.z - p.z) > 0.01) bad.push(`位置 (${l.x},${l.z})`);
    if (l.kind !== p.kind) bad.push(`型号 ${l.kind}`);
    if (T.length !== p.n) bad.push(`管数 ${T.length}`);
    if (el.some((e) => Math.abs(e - p.elev) > 0.05)) bad.push(`仰角 ${el.map((e) => e.toFixed(2))}`);
    for (const t of T) {
      const n = Math.hypot(...t.axis);
      if (Math.abs(n - 1) > 0.002 || !(t.r > 0)) bad.push(`${t.id} 轴向不是单位向量 (${n.toFixed(4)}) 或缺管口半径`);
      if (Math.abs(Math.atan2(t.axis[0], t.axis[2]) - az0) > 0.002) bad.push(`${t.id} 与同座的管不平行`);
      if (Math.hypot(t.muzzle[0] - l.x, t.muzzle[2] - l.z) > l.r) bad.push(`${t.id} 管口在碰撞圆外`);
      if (Math.abs(t.muzzle[1] - l.mz) > (p.kind === "C" ? 0.06 : 0.01)) bad.push(`${t.id} 管口高 ${t.muzzle[1]} 离 mz ${l.mz} 太远`);   // 转轮的 6 根管口高差 ±4cm
      if (t.id !== `${p.id}_${t.role}${T.indexOf(t)}`) bad.push(`${t.id} 编号`);
    }
    // 管口朝向 = 从座心指向礼花炸点 (没有炸点的指向园心), 夹角 < 0.05°; 水平分量是单位向量
    const [tx, tz] = AN[p.aim], dx = tx - l.x, dz = tz - l.z, dn = Math.hypot(dx, dz), hn = Math.hypot(l.dx, l.dz);
    const ang = deg(Math.acos(Math.max(-1, Math.min(1, (l.dx * dx + l.dz * dz) / (dn * hn || 1)))));
    if (Math.abs(hn - 1) > 0.001) bad.push(`dx/dz 不是单位向量 (${hn.toFixed(4)})`);
    return `${p.id}${p.kind} ${T.length} 管 ${el[0]?.toFixed(1)}° 管口高 ${l.mz} r${l.r} 朝 ${p.aim} 偏 ${ang.toFixed(3)}°${bad.length ? " ✗ " + bad.join("; ") : ""}`;
  });
  check("A10 园内 7 座 (L1–L7): 位置与型号同旧表、管数 5/5/1/1/6/6/1、管仰角 L1 74° / L2 80° / L3–L6 78° / L7 80°、同座各管平行、每根管带管口半径且管口在碰撞圆内、管口高与 mz 一致",
    Ls.length === 7 && rows.every((r) => !r.includes("✗")), rows.join(" | "));
  const aimOff = PARK.map((p, i) => [p.id, +rows[i].match(/偏 ([\d.]+)°/)?.[1]]).filter((q) => !(q[1] < 0.05));
  check("A10b 园内 7 座的管口朝向: L1 → 摩天轮顶炸点 (0, 18)、L2 → 缠魂塔顶炸点 (塔轴正东 16 m)、L7 → 过山车顶炸点 (中心线现算)、其余朝园心, 夹角 < 0.05°",
    Ls.length === 7 && aimOff.length === 0, `偏得过多的 [${J(aimOff)}]`);
  // A10c 园内 25 根管的管口契约: 与 v2.8 落盘时的表 (scripts/fixtures/park_tubes_v28.json) 逐项逐序相同 —— 造型怎么改都行, 管口 / 管轴动了就是改了弹道
  const fxP = jl("scripts/fixtures/park_tubes_v28.json").launchers ?? [];
  const pickP = (l) => JSON.stringify({ id: l.id, kind: l.kind, type: l.type, x: l.x, z: l.z, dx: l.dx, dz: l.dz, mz: l.mz, elev: l.elev,
    tubes: (l.tubes ?? []).map((t) => ({ id: t.id, role: t.role, muzzle: t.muzzle, axis: t.axis, r: t.r })) });
  const diffP = PARK.map((p, i) => [p.id, fxP[i]?.id, pickP(Ls[i] ?? {}) === pickP(fxP[i] ?? {})]).filter((q) => q[1] !== q[0] || !q[2]);
  check("A10c 园内 25 根管的管口契约: 各座的座心 / 朝向 / 管口高 / 管仰角与每根管的 编号 / 花型 / 管口 / 轴向 / 管口半径, 与 v2.8 落盘时的表 (scripts/fixtures/park_tubes_v28.json) 逐项逐序相同",
    Ls.length === 7 && fxP.length === 7 && diffP.length === 0, `不一致 [${J(diffP)}]`);
  // A9b 园内 7 颗碰撞圆与园区的圆 / 盒没有 0–12cm 的小面积重叠 (L3 旁的长椅是大面积重叠: 两颗圆连成一片, 没有接缝)
  const nearP = [];
  for (const l of Ls) {
    const c = { x: l.x, z: l.z, r: l.r };
    for (const o of others) {
      const d = o.kind === "c" ? Math.hypot(c.x - o.x, c.z - o.z) - o.r : Math.hypot(Math.max(0, Math.abs(c.x - o.x) - o.hw), Math.max(0, Math.abs(c.z - o.z) - o.hd));
      const gap = d - c.r;
      if (gap < 0.6) nearP.push([l.id, c.r, o.kind, o.x, o.z, o.r ?? `${o.hw}x${o.hd}`, +gap.toFixed(2)]);
    }
  }
  const smallP = nearP.filter((q) => q[6] < 0 && q[6] > -0.12);
  check("A9b 园内 7 颗碰撞圆与园区的圆 / 盒 (不含可站顶面与环廊高度带) 没有 0–12cm 的小面积重叠", Ls.length === 7 && smallP.length === 0,
    `离得近 (<0.6m) 的 ${nearP.length} 对, 小面积重叠 [${J(smallP)}]`);
  console.log(`      园内碰撞圆与园区碰撞体离得近的对: ${J(nearP.slice(0, 10))}`);
  // A11 旧发射器已从园区资产里移走: 4 个只有发射器在用的材质网格不在了, 碰撞表里没有旧的 6 颗圆与 launchers 键
  const pg = rd(`${PUB}/park_env.glb`);
  const pjs = JSON.parse(pg.subarray(20, 20 + pg.readUInt32LE(12)).toString("utf8"));
  const pmats = pjs.meshes.map((q) => q.name);
  const stale = ["PE_PE_EmitGreenSoft", "PE_PE_EmitOrangeSoft", "PE_PE_Steel", "PE_PE_WoodDark"].filter((n) => pmats.includes(n));
  const oldC = PARK.filter((p) => p.id !== "L7" && park.circles.some((c) => c.x === p.x && c.z === p.z)).map((p) => p.id);
  check("A11 旧发射器已从园区资产移走: 园区 glb 里没有只有发射器在用的 4 个材质网格 (PE_Steel / PE_EmitOrangeSoft / PE_EmitGreenSoft / PE_WoodDark), colliders.json 里没有旧的 6 颗发射器圆、也没有 launchers 键",
    stale.length === 0 && oldC.length === 0 && !("launchers" in park), `残留材质网格 [${stale}], 残留圆 [${oldC}]`);
  console.log(`      园区 glb: ${pjs.meshes.length} 网格; colliders.json: ${park.circles.length} 圆 / ${park.rects.length} 盒 / ${park.pois.length} 打卡点`);
}

// ---------------------------------------------------------------------------------------------- 共用 (游戏内)
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
const USER = { bloomStrength: 0, decoLight: 30, parkLampLight: 25, nightBrightness: 55, cabinLight: 15 };   // 用户实机设置的近似值 (新 profile = 默认设置)
async function openPage(settings) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const pg = await ctx.newPage();
  const git = (p) => { const r = spawnSync("git", ["show", `39490c3:${p}`], { maxBuffer: 64 << 20 }); if (r.status !== 0) throw new Error(String(r.stderr)); return r.stdout; };
  // 变异都不改仓库里的文件, 只拦下 dev 服务器吐给页面的那一份:
  //   oldmanifest  清单的门口部分换成 v2.5 的 (园内的 launchers 仍是新的): 地面喷泉没有碰撞 → 门口走线进得去
  //   oldglb       发射器 glb 换成门口 v2.5 的 (只有门口、旧造型): 门口本体近黑 82–99%、识别色 0、开膛 0; 园内 7 座整个不见
  //   noemi        新 glb 里结构材质 (管身 / 鎏金 / 铁艺 / 绒面 / 石材 …) 的微自发光归零, 只剩花型色与灯: 门口与园内的本体一起回到近黑
  //   shrinkr      清单里园内 7 座的碰撞圆半径减半 → B4d 挂 (圆比零件的伸出小); 走线 B4c 仍停在清单的半径上 —— 它验「碰撞与清单一致」, 「清单与几何一致」归 B4d
  //   nolaunchers  清单里去掉 launchers → 园内 7 座退回兜底表 (没有管、没有碰撞圆)
  const cur = jl(`${PUB}/colliders_launchers.json`);
  const mutManifest = () => {
    const mm = JSON.parse(JSON.stringify(cur));
    if (MUT === "oldmanifest") Object.assign(mm, JSON.parse(git("model/gate_launchers/colliders_gate_launchers.json").toString("utf8")), { launchers: cur.launchers });
    if (MUT === "shrinkr") for (const l of mm.launchers ?? []) l.r = +(l.r * 0.5).toFixed(2);
    if (MUT === "nolaunchers") delete mm.launchers;
    return mm;
  };
  if (["oldmanifest", "shrinkr", "nolaunchers"].includes(MUT)) await pg.route("**/assets/models/colliders_launchers.json", (rt) => rt.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(mutManifest()) }));
  if (MUT === "oldglb") await pg.route("**/assets/models/launchers.glb", (rt) => rt.fulfill({ status: 200, contentType: "model/gltf-binary", body: git("model/gate_launchers/gate_launchers.glb") }));
  if (MUT === "noemi") await pg.route("**/assets/models/launchers.glb", (rt) => rt.fulfill({ status: 200, contentType: "model/gltf-binary", body: noemi(rd(`${PUB}/launchers.glb`)) }));
  // 状态环的变异 (D 段): 拦下 dev 服务器吐出的模块源码, 改一处再吐给页面 —— 不动仓库里的文件
  const MODMUT = {
    nohook: ["src/fx/fireworks.js", "if (tid !== null) onMuzzle?.(", "if (false) onMuzzle?.("],
    nofade: ["src/fx/fw_status.js", "AFTER: 1.5,", "AFTER: 1e9,"],
    noload: ["src/fx/fw_status.js", 'const loading = park && idle && block === "" && !(fireworks && fireworks.isReady(t.lid));', "const loading = false;"],
    nocyan: ["src/fx/fw_status.js", "t.lid === nearLid ? CYAN", "t.lid === nearLid ? WHITE"],
    noblock: ["src/fx/fw_status.js", 'const dim = park && idle && block !== "" ? STATUS.OFF : loading ? STATUS.LOAD : 1;', "const dim = loading ? STATUS.LOAD : 1;"],
    noslider: ["src/fx/fw_status.js", "brightK = Math.min(2, Math.max(0, (s.fireworkBright ?? 100) / 100));", "brightK = 1;"],
    idlex2: ["src/fx/fw_status.js", ".multiplyScalar(st.dim);", ".multiplyScalar(st.dim * 2);"],
    noupload: ["src/fx/fw_status.js", ".fill(-1);", ".fill(NaN);"],
    bandshift: ["src/fx/fw_status.js", "return { zg: BAND.ZG0 + 2 * lipT + hg / 2,", "return { zg: BAND.ZG0 + 2 * lipT + hg / 2 + 0.12,"],
  };
  if (MODMUT[MUT]) {
    const [f, a, b] = MODMUT[MUT];
    const mod = await (await fetch(`${BASE_URL}/${f}`)).text();
    if (!mod.includes(a)) throw new Error(`变异 ${MUT} 的原文没找到: ${a}`);
    await pg.route(`**/${f}*`, (rt) => rt.fulfill({ status: 200, contentType: "application/javascript", body: mod.replace(a, b) }));
  }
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
      reach(lid) {      // 园内一座的碰撞圆该多大: 发射器网格 (LK_*) 里离座心 3m 内、离地 2m 以下的顶点, 水平伸出最大值
        const L = window.__game.fireworks.getLaunchers().find((l) => l.id === lid);
        if (!L) return NaN;                                          // 清单里没有这一座 (退回了兜底表): 让 B4d 判挂, 不抛
        let fp = 0;
        g.scene.traverse((o) => {
          if (!o.isMesh || !/^LK_/.test(o.name)) return;
          const P = o.geometry.attributes.position;
          for (let i = 0; i < P.count; i++) { const d = Math.hypot(P.getX(i) - L.x, P.getZ(i) - L.z); if (P.getY(i) < 2.0 && d < 3.0) fp = Math.max(fp, d); }   // 门口的网格也在同一个 LK_ 里: 只算这座 3m 内的
        });
        return fp;
      },
      clear(tubes) {    // v2.8: 每根管的常规弹弹道 (标称: 设置「地面炸点高度」55m, 只受重力) 沿抛物线分 60 段打射线 —— 不该穿过任何园区物体 (发射器自己的网格、
        if (!T) return { error: "no three" };   // 透明件 / 特效不算; 候选网格按包围球预筛, 不然每条射线都要遍历全园 150 万个面)
        const rc = new T.Raycaster(), G = 7.5, v0y = Math.sqrt(2 * G * 55.42), asc = (v0y - 2.5) / G, cand = [];
        g.scene.updateMatrixWorld(true);
        g.scene.traverse((o) => {
          if (!o.isMesh || /^LK_/.test(o.name) || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh) return;
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          if (ms.some((mm) => !mm || mm.transparent || mm.isShaderMaterial || mm.opacity < 1 || mm.side === T.BackSide)) return;
          const bs = o.geometry.boundingSphere ?? (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere);
          cand.push([o, bs.center.clone().applyMatrix4(o.matrixWorld), bs.radius]);
        });
        const res = [];
        for (const t of tubes) {
          const a = new T.Vector3(...t.axis), sp = v0y / a.y, v = a.multiplyScalar(sp), p0 = new T.Vector3(...t.muzzle), q = (tt) => new T.Vector3(p0.x + v.x * tt, p0.y + v.y * tt - 0.5 * G * tt * tt, p0.z + v.z * tt);
          let hit = null;
          for (let i = 0; i < 60 && !hit; i++) {
            const A = q(asc * i / 60), Bq = q(asc * (i + 1) / 60), d = Bq.clone().sub(A), len = d.length();
            rc.set(A, d.multiplyScalar(1 / len));
            rc.far = len + 0.6;
            const near = cand.filter(([, c, r]) => c.distanceTo(A) - r < len + 0.6).map((c) => c[0]);
            const h = rc.intersectObjects(near, false)[0];
            if (h) hit = { d: +Math.hypot(h.point.x - p0.x, h.point.z - p0.z).toFixed(1), y: +h.point.y.toFixed(1), name: h.object.name };
          }
          if (hit) res.push([t.id, hit]);
        }
        return { hits: res, meshes: cand.length, n: tubes.length };
      },
      bore(tubes) {     // 每根管: 从管口外 0.6m 沿管轴往里打, 先碰到的必须是膛 (深色内壁 / 膛里的弹 = LK_Velvet), 不是管壁或盖子
        if (!T) return { error: "no three" };
        const rc = new T.Raycaster(), meshes = []; g.scene.updateMatrixWorld(true);
        g.scene.traverse((o) => { if (o.isMesh && /^LK_/.test(o.name)) meshes.push(o); });
        let ok = 0; const bad = [];
        for (const t of tubes) {
          if (!t) { bad.push(["(这座没有管)", null]); continue; }            // 清单缺了 launchers → 退回兜底表 (没有 tubes)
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
  // 园内 7 座的机位: 站在「玩家来的那一侧」(launchers.py 的 PARK_SITE 注释); 近景 3.6 m (排架 / 炮车) 或 4.2 m (塔: 管口高 3.95 m), 中景 8 m
  const CLOSE_P = {
    L1: [[21.3, 1.65, 18.3], [22.0, 1.2, 22.0], 50], L2: [[53.6, 1.65, -27.4], [56.0, 1.2, -30.0], 50], L3: [[40.1, 1.65, 42.5], [43.5, 2.2, 45.0], 50],
    L4: [[-55.0, 1.65, -34.2], [-55.0, 2.2, -30.0], 50], L5: [[-30.0, 1.65, 28.0], [-30.0, 1.1, 24.0], 50], L6: [[7.0, 1.65, 84.0], [11.0, 1.1, 84.0], 50],
    L7: [[46.0, 1.65, -120.8], [46.0, 2.2, -125.0], 50],
  };
  const MID_P = { L1: [15.9, 1.65, 16.8], L3: [37.1, 1.65, 40.2], L5: [-30.0, 1.65, 32.0] };   // 每种型号一个 (L2 / L4 / L7 同型)
  const TY_P = { A: 1.2, B: 2.2, C: 1.1 };
  const ROLE_P = { A: "LK_Role_peonyIn", B: "LK_Role_willow", C: "LK_Role_crossette" };
  // 识别色判据 (1600×900, 数的是「这一座的花型色材质、亮度 ≥ 60」的像素): 自然范围 —— 阵内中景 754–3837 px、主路机位 326–2734 px (2026-12-01 实测);
  // v2.5 的资产是 0。判据取各段最小值的四成左右
  const ROLE_CLOSE_MIN = +(process.env.ROLE_CLOSE_MIN ?? 300), ROLE_ROAD_MIN = +(process.env.ROLE_ROAD_MIN ?? 120);

  const page = await openPage(USER);
  await rig(page);
  // B0 载入
  const b0 = await page.evaluate(() => {
    const g = window.__game, gl = window.__park?.gate ?? null, L = g.fireworks.getLaunchers();
    return { tubes: gl?.tubes?.length ?? 0, units: gl?.units?.length ?? 0, circles: gl?.circles?.length ?? 0, lk: window.__vl.lk().length, gl: window.__vl.gl().length,
      asset: gl?.asset ?? null, launchers: L.length, ids: L.map((l) => l.id).join(), parkTubes: L.reduce((s, l) => s + (l.tubes?.length ?? 0), 0), withTubes: L.filter((l) => l.tubes?.length).length,
      parkCircles: L.filter((l) => window.__park.circles.some((c) => c.x === l.x && c.z === l.z && c.r === l.r)).length, parkLights: window.__park?.lights?.length ?? 0 };
  });
  check("B0 发射器载入了: 门口清单 90 根管 / 35 单元 / 37 圆, 场景里 LK_ 网格数 = 清单记的 (28 个; v2.5 的 GL_ 网格一个不剩); 园内 7 座都在 F 点射的发射架表里、都带管 (共 25 根) 与自己的碰撞圆",
    b0.tubes === 90 && b0.units === 35 && b0.circles === 37 && b0.lk === 28 && b0.lk === b0.asset?.meshes && b0.gl === 0 && b0.launchers === 7 && b0.withTubes === 7 && b0.parkTubes === 25 && b0.parkCircles === 7, J(b0));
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
  // B1d 园内 7 座 (烟花 v2.8): 你的设置下近景看得见, 默认设置不过曝。机位站在「玩家来的那一侧」, 3.6 m (排架 / 炮车) 或 4.2 m (塔: 管口高 3.95 m)
  const closeP = {};
  for (const [k, [p, t, f]] of Object.entries(CLOSE_P)) closeP[k] = { user: await shot(page, `b1d_${k}_close`, p, t, f, RULE_BODY) };
  for (const [k, [p, t, f]] of Object.entries(CLOSE_P)) closeP[k].def = await shot(pd, `b1d_${k}_default`, p, t, f, RULE_BODY);
  const worstP = Math.max(...Object.values(closeP).map((s) => s.user.lt12Pct ?? 100));
  const whiteP = Math.max(...Object.values(closeP).map((s) => s.def.ge230Pct ?? 100));
  check("B1d 你的设置下园内 7 座近景看得见: 结构件本体的近黑像素各 ≤ 35% (改前的 6 座并 in park_env.glb, 掩膜量不了; 评审实测是全图近黑 63–75%、只剩自发光小件)", worstP <= 35,
    Object.entries(closeP).map(([k, s]) => `${k} ${fmt(s.user)}`).join(" | "));
  check("B1e 默认设置下园内 7 座近景不过曝: 结构件本体近白 (≥230) 像素各 ≤ 2%", whiteP <= 2, Object.entries(closeP).map(([k, s]) => `${k} 近白 ${s.def.ge230Pct}% / ≥24 ${s.def.ge24Pct}%`).join(" | "));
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
  // B2b 园内三型的识别色 (管身色带 + 唇下发光箍 + 花型色的灯玻璃 + 母题件高亮: 牡丹橙 / 垂柳暖金 / 椰芯磷光绿 —— 跟各自花型的色系)
  // 判据 (2026-12-01 实测的自然范围: 近景 3.6–4.2m 6537–10607 px、中景 8m 1080–1461 px) 取各段最小值的四成: 近景 ≥ ROLE_P_CLOSE_MIN (缺省 2600) px、中景 ≥ ROLE_P_MID_MIN (缺省 430) px
  const P_CLOSE_MIN = +(process.env.ROLE_P_CLOSE_MIN ?? 2600), P_MID_MIN = +(process.env.ROLE_P_MID_MIN ?? 430);
  const recP = {};
  for (const [k, [p, t, f]] of Object.entries(CLOSE_P)) {
    const u = PARK.find((q) => q.id === k);
    const ruleC = `(name, x, y, z) => (${J([ROLE_P[u.kind]])}.includes(name) && Math.hypot(x - ${u.x}, z - ${u.z}) < 2.9 && y < 4.6) ? 3 : 0`;
    recP[k] = { close: (await shot(page, `b2b_${k}_close`, p, t, f, ruleC, 3)).ge60 ?? 0 };
    if (MID_P[k]) recP[k].mid = (await shot(page, `b2b_${k}_mid`, MID_P[k], [u.x, TY_P[u.kind], u.z], 55, ruleC, 3)).ge60 ?? 0;
  }
  const pcMin = Math.min(...Object.values(recP).map((q) => q.close)), pmMin = Math.min(...Object.values(recP).map((q) => q.mid ?? Infinity));
  console.log(`      园内识别色亮的像素 (近景 3.6–4.2m / 中景 8m): ${Object.entries(recP).map(([k, q]) => `${k} ${q.close}/${q.mid ?? "-"}`).join("  ")}`);
  check(`B2b 园内三型的识别色 (牡丹橙 / 垂柳暖金 / 椰芯磷光绿: 管身色带 + 唇下发光箍 + 灯玻璃 + 母题件高亮) 在近景里各 ≥ ${P_CLOSE_MIN} px、中景 (8m, 每型一座) 各 ≥ ${P_MID_MIN} px`,
    pcMin >= P_CLOSE_MIN && pmMin >= P_MID_MIN && Object.keys(recP).length === 7, `最少 ${pcMin} / ${pmMin} px, ${Object.keys(recP).length} 座`);
  // B3 开膛
  const bore = await page.evaluate(() => window.__vl.bore([...window.__park.gate.tubes, ...window.__game.fireworks.getLaunchers().flatMap((l) => l.tubes ?? [])]));
  check("B3 开膛: 115 根管 (门口 90 + 园内 25) 沿管轴从管口往里打, 先碰到的都是膛 (v2.5 的管口是封死的圆盖; 旧园内 6 座也是封盖)", bore.ok === 115 && !bore.error, bore.error ?? `开膛 ${bore.ok}/${bore.n}${bore.bad.length ? ", 不对: " + J(bore.bad.slice(0, 4)) : ""}`);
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
  // B4c 园内 7 座 (烟花 v2.8: 碰撞圆 0.95–1.25 → 1.70–2.20 m): 真实按键, 从空着的一侧朝座心走
  const WALKS_P = [["L1", [22.0, 27.0], [22.0, 22.0]], ["L2", [56.0, -34.5], [56.0, -30.0]], ["L3", [47.5, 45.0], [43.5, 45.0]], ["L4", [-50.5, -30.0], [-55.0, -30.0]],
    ["L5", [-28.5, 29.0], [-30.0, 24.0]], ["L6", [6.0, 84.0], [11.0, 84.0]], ["L7", [46.0, -120.5], [46.0, -125.0]]];
  const parkL = await page.evaluate(() => window.__game.fireworks.getLaunchers());
  const walkP = [];
  for (const [id, s, t] of WALKS_P) {
    const path = await walkTo(s, t, 3200);
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.min(Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]), 0.3);
    const u = parkL.find((q) => q.id === id);
    if (!u) { walkP.push({ id, r: "-", minD: NaN, need: NaN, len: 0, ok: false }); continue; }
    const minD = Math.min(...path.map((q) => Math.hypot(q[0] - u.x, q[1] - u.z)));
    const need = Number(u.r) + 0.38;
    walkP.push({ id, r: u.r, minD: +minD.toFixed(2), need: +need.toFixed(2), len: +len.toFixed(1), ok: Number.isFinite(need) && minD >= need - 0.05 && len >= 1.0 });
  }
  check("B4c 园内 7 座的碰撞 (真实按键): 7 条走线都进不去 —— 全程离座心的最小距离 ≥ 半径 + 0.38 − 0.05, 而且确实走了 (≥ 1m)",
    walkP.every((q) => q.ok), walkP.map((q) => `${q.id} ${q.minD}/${q.need}${q.ok ? "" : " ✗"}`).join("  "));
  // B4d 碰撞圆 = 离地 2m 以内零件的最大水平伸出 + 3cm (向上取到 5cm): 按场景里的发射器网格现算, 清单里的 r 既不漏伸出去的零件、也不多圈
  const reach = await page.evaluate((ids) => ids.map((id) => { const l = window.__game.fireworks.getLaunchers().find((q) => q.id === id); return l ? [id, l.r, window.__vl.reach(id)] : [id, null, null]; }), PARK.map((p) => p.id));
  check("B4d 园内 7 座的碰撞圆半径 = 离地 2m 以内零件的最大水平伸出 + 3cm (向上取到 5cm), 与场景里的网格现算的一致",
    reach.every(([, r, fp]) => r >= fp + 0.03 - 1e-6 && r < fp + 0.08), reach.map(([id, r, fp]) => `${id} r${r} 伸出 ${Number.isFinite(fp) ? fp.toFixed(2) : "-"}`).join("  "));
  // B5 性能
  await page.evaluate(() => { window.__vl.freeze(true); window.__vl.cam([-1.5, 1.65, 126.0], [12.0, 1.3, 114.0], 72); });
  const perf = await page.evaluate(() => window.__vl.perf(40));
  check("B5 性能: 主路看东翼时发射器网格占的 draw call ≤ 36 (v2.5 是 34–37)、三角面 ≤ 20 万", perf.dCalls <= 36 && perf.dCalls > 0 && perf.dTris <= 200000,
    `draw call +${perf.dCalls.toFixed(1)} (可见 ${perf.on.calls.toFixed(0)} / 藏起来 ${perf.off.calls.toFixed(0)}), 三角面 +${Math.round(perf.dTris)}`);
  // B6b 三处到顶礼花的发射架 (导演登记的: 塔顶 ← L2、摩天轮顶 ← L1、过山车顶 ← L7): 管口方位与「座心 → 炸点」的夹角
  const az = await page.evaluate(() => {
    const g = window.__game, L = g.fireworks.getLaunchers(), out = [];
    for (const a of g.fwDirector.anchors) {
      const l = L[a.lid], t = l?.tubes?.[0], hn = t ? Math.hypot(t.axis[0], t.axis[2]) : 0, dn = l ? Math.hypot(a.x - l.x, a.z - l.z) : NaN;
      out.push([a.id, l?.id ?? null, t ? +(Math.acos(Math.max(-1, Math.min(1, (t.axis[0] * (a.x - l.x) + t.axis[2] * (a.z - l.z)) / (hn * dn)))) * 180 / Math.PI).toFixed(3) : null]);
    }
    return out;
  });
  check("B6b 三处到顶礼花的发射架 (导演在游戏里登记的: 塔顶 ← L2、摩天轮顶 ← L1、过山车顶 ← L7) 管口方位与「座心 → 炸点」的夹角各 < 0.05°",
    az.length === 3 && az.every((q) => ["L2", "L1", "L7"].includes(q[1]) && q[2] !== null && q[2] < 0.05), J(az));
  // B6 不影响别的
  const pv = await page.evaluate(() => { const r = window.__game.fwShowJp.preview({ center: 0, pitch: 0 }), P = r.plan; return { cues: P.length, emitNull: P.filter((c) => c.emit === null).length, emit: P.filter((c) => c.emit).length, shells: P.length - P.filter((c) => c.emit).length }; });
  check("B6 不影响别的: 和风大秀按新清单排得出 1037 项 (1024 发 + 13 个地面发射器), 没有找不到的发射器; 清单灯并进来后全园 10 盏", pv.cues === 1037 && pv.emitNull === 0 && pv.emit === 13 && b0.parkLights === 10, J(pv) + ` 灯 ${b0.parkLights}`);
  await page.context().close();
}
// ---------------------------------------------------------------------------------------------- C -- 园内 7 座的弹道 (烟花 v2.8, 2026-12-01)
if (ONLY.has("C")) {
  // 管口出膛的口径 (fx/fireworks.js launchFrom): 出膛点 = 管口 (不抖); 初速 = 管轴 × (v0y / axis.y), v0y = sqrt(2g(h + 0.42)), h = 55 × (1 ± 8%);
  // v.y 降到 V_BURST = 2.5 即爆 → 升空 3.51 s (h = 55 时), 炸点高出管口 h, 水平漂移 = v0y × 升空时长 / tan(仰角): 74° → 29.0 m / 78° → 21.5 m / 80° → 17.8 m (各 ±16%)
  const NOM = { 74: 28.98, 78: 21.47, 80: 17.81 };
  const page = await openPage({ ...USER, fireworkSalute: true });
  await rig(page);
  await page.evaluate(() => { window.__L = []; window.__B = []; const fw = window.__game.fireworks; fw.onLaunch = (e) => window.__L.push({ ...e }); fw.onBurst = (e) => window.__B.push({ ...e }); });
  const drain = () => page.waitForFunction(() => { const s = window.__game.fireworks.stats(); return s.pending === 0 && s.shells === 0; }, null, { timeout: 20000 });
  const LX = await page.evaluate(() => window.__game.fireworks.getLaunchers());
  // C1 常规弹 / F 点射 (同一个入口): 逐座连打 (管数 + 2) 发
  const c1 = [];
  for (let lid = 0; lid < LX.length; lid++) {
    await drain();
    const n = LX[lid].tubes?.length ?? 0;                                   // 清单缺了 launchers → 退回兜底表 (没有管): 记一条就跳过
    if (!n) { c1.push({ id: LX[lid]?.id ?? lid, n: 0, bad: ["这座没有管"], wp: 0, wa: 0, dh: [], drift: [] }); continue; }
    const r = await page.evaluate(async ([lid, n]) => {
      window.__L = []; window.__B = [];
      const fw = window.__game.fireworks, wait = (ms) => new Promise((res) => setTimeout(res, ms));
      for (let k = 0; k < n + 2; k++) { fw.fire(lid); await wait(660); }   // 装填 0.6s
      await wait(4300);                                                    // 最后一发出膛 0.02s + 升空 3.5s 后炸
      return { L: window.__L, B: window.__B };
    }, [lid, n]);
    const L = LX[lid], idx = Object.fromEntries(L.tubes.map((t, i) => [t.id, i])), row = { id: L.id, n, bad: [] };
    if (r.L.length !== n + 2) row.bad.push(`出膛 ${r.L.length}/${n + 2}`);
    let wp = 0, wa = 0;
    r.L.forEach((e, i) => {
      const t = L.tubes[idx[e.tid]];
      if (!t) { row.bad.push(`${e.tid} 不是这座的管`); return; }
      if (e.aimed || e.kind !== L.kind) row.bad.push(`${e.tid} 定向=${e.aimed} 型号 ${e.kind}`);
      wp = Math.max(wp, Math.hypot(e.x - t.muzzle[0], e.y - t.muzzle[1], e.z - t.muzzle[2]));
      wa = Math.max(wa, deg(Math.acos(Math.min(1, (e.vx * t.axis[0] + e.vy * t.axis[1] + e.vz * t.axis[2]) / (Math.hypot(e.vx, e.vy, e.vz) * Math.hypot(...t.axis))))));
      if (i && idx[r.L[i - 1].tid] !== undefined && idx[e.tid] !== (idx[r.L[i - 1].tid] + 1) % n) row.bad.push(`轮换错位 ${r.L[i - 1].tid} → ${e.tid}`);
    });
    if (new Set(r.L.slice(0, n).map((e) => e.tid)).size !== n) row.bad.push("一轮没用遍所有管");
    const bursts = r.B.filter((b) => !b.aimed);                            // 这一批的常规弹都是这一座的 (上一批已放空)
    if (bursts.length !== n + 2) row.bad.push(`爆裂 ${bursts.length}/${n + 2}`);
    const rng = (f) => (bursts.length ? [Math.min(...bursts.map(f)), Math.max(...bursts.map(f))].map((v) => +v.toFixed(1)) : []);
    row.dh = rng((b) => b.y - L.mz); row.drift = rng((b) => Math.hypot(b.x - L.x, b.z - L.z));
    for (const b of bursts) {
      const rx = b.x - L.x, rz = b.z - L.z, along = rx * L.dx + rz * L.dz, lat = Math.abs(rx * L.dz - rz * L.dx), dh = b.y - L.mz, k = along / NOM[L.elev];
      if (b.kind !== L.kind) row.bad.push(`炸点型号 ${b.kind}`);
      if (dh < 55 * 0.92 - 0.6 || dh > 55 * 1.08 + 0.6) row.bad.push(`炸点高出管口 ${dh.toFixed(1)} m`);
      if (lat > 0.8) row.bad.push(`炸点偏离管口方向 ${lat.toFixed(2)} m`);   // 多管的管口各离座心连线 ≤ 0.52 m
      if (k < 0.8 || k > 1.2) row.bad.push(`水平漂移 ${along.toFixed(1)} m = 标称的 ${k.toFixed(2)} 倍`);
    }
    row.wp = wp; row.wa = wa;
    c1.push(row);
  }
  console.log(`      园内常规弹: ${c1.map((q) => `${q.id} ${q.n} 管 出膛点偏差 ${q.wp.toExponential(1)} m 夹角 ${q.wa.toExponential(1)}° 高出管口 ${q.dh} m 离座心 ${q.drift} m`).join(" | ")}`);
  check("C1 园内 7 座的常规弹 / F 点射从管口严格沿管轴出膛: 逐座连打 (管数 + 2) 发 —— 出膛点 = 管口 (≤ 1 mm)、初速与管轴夹角 ≤ 0.01°、多管的按顺序轮换且一轮用遍所有管、炸点高出管口 55 m (±8% + 0.6) 并落在管口指的方向上 (偏离 ≤ 0.8 m)、水平漂移 = 标称的 0.8–1.2 倍",
    c1.length === 7 && c1.every((q) => !q.bad.length && q.wp <= 1e-3 && q.wa <= 0.01), c1.filter((q) => q.bad.length || q.wp > 1e-3 || q.wa > 0.01).map((q) => `${q.id}: ${q.bad.join("; ")} 偏差 ${q.wp.toExponential(1)} m 夹角 ${q.wa.toExponential(1)}°`).join(" | ") || "7 座全对");
  // C2 地标礼花 (定向弹道不变, 出膛点挪到管口): 三处各打一发, 「地标炸点高度」0 / +40 / −20 各一轮
  const c2 = [];
  for (const dy of [0, 40, -20]) {
    await page.evaluate((dy) => window.__settings.store.set("fireworkSaluteHeight", dy), dy);
    for (const aid of ["tower", "wheel", "coaster"]) {
      await drain();
      const r = await page.evaluate(async (aid) => {
        window.__L = []; window.__B = [];
        const fw = window.__game.fireworks, f = fw.saluteFlight(aid), a = fw.getAnchors().find((q) => q.id === aid), L = a ? fw.getLaunchers()[a.lid] : null;   // 清单缺了 launchers 时导演登记不上 L7 → a / L 可能没有
        const tube = L ? fw.nextTube(a.lid) : null;
        const ok = f ? fw.salute(aid) : false;
        await new Promise((res) => setTimeout(res, ((f?.T ?? 1) + 0.7) * 1000));
        return { ok, f, ax: a?.x, az: a?.z, L: L ? { id: L.id, x: L.x, z: L.z, dx: L.dx, dz: L.dz } : null, tube, Lch: window.__L, B: window.__B.filter((b) => b.aimed && b.aid === aid) };
      }, aid);
      const e = r.Lch[0], b = r.B[0], t = r.tube, row = { dy, lid: r.L?.id ?? null, bad: [] };
      if (!r.ok || !e || !b || !t) { row.bad.push(`入列=${r.ok} 出膛 ${!!e} 爆裂 ${!!b} 管 ${!!t}`); c2.push(row); continue; }
      row.pos = +Math.hypot(e.x - t.muzzle[0], e.y - t.muzzle[1], e.z - t.muzzle[2]).toExponential(1);
      // 初速方向与管轴: 方位差与仰角差 (0 / +40 m 时 ≤ 8°; −20 m 时弹道很平, 沙盒里给用户看过: 22–29°)。
      // 方位差的自然上限: 落点的横向散布 ±1 m 是相对「管口 → 炸点」量的 (fireworks.js launchFrom 的 aim 分支), 管口自己还离座心连线 eLat
      //   (5 管排架最外侧 0.52 m) → 最多偏 atan((1 + eLat) / 管口到炸点的水平距离)。第一版按座心算成 atan(1.05 / D): 5 管的座是 2.9°,
      //   而自然上限是 3.9° —— 2026-12-01 的回归里 L2 恰好轮到最外侧那根管、又抽到 0.8 m 的散布 (3.33°) 就咬线了
      const mx = t.muzzle[0] - r.L.x, mz = t.muzzle[2] - r.L.z, eLat = Math.abs(mx * r.L.dz - mz * r.L.dx);
      const Da = Math.max(1, Math.hypot(r.ax - r.L.x, r.az - r.L.z) - (mx * r.L.dx + mz * r.L.dz)), azV = Math.atan2(e.vx, e.vz), azT = Math.atan2(t.axis[0], t.axis[2]);
      row.azOff = +Math.abs(Math.atan2(Math.sin(azV - azT), Math.cos(azV - azT)) * 180 / Math.PI).toFixed(2);
      row.azMax = +(Math.atan((1 + eLat) / Da) * 180 / Math.PI + 0.2).toFixed(2);
      row.elDev = +((Math.atan2(e.vy, Math.hypot(e.vx, e.vz)) - Math.asin(t.axis[1])) * 180 / Math.PI).toFixed(1);
      row.lat = +Math.hypot(b.x - r.f.x, b.z - r.f.z).toFixed(2); row.dyH = +(b.y - r.f.y).toFixed(2);
      if (row.pos > 1e-3) row.bad.push(`出膛点离管口 ${row.pos} m`);
      if (e.tid !== t.id) row.bad.push(`管号 ${e.tid} ≠ 下一发 ${t.id}`);
      if (row.azOff > row.azMax) row.bad.push(`初速方位偏 ${row.azOff}° > ${row.azMax}°`);
      if (Math.abs(row.elDev) > (dy === -20 ? 30 : 8)) row.bad.push(`初速仰角与管轴差 ${row.elDev}°`);
      if (row.lat > 1.1 || Math.abs(row.dyH) > 0.02 * r.f.y + 0.05) row.bad.push(`落点变了: 水平 ${row.lat} m 高 ${row.dyH} m`);
      c2.push(row);
    }
  }
  console.log(`      礼花初速与管轴的差 (方位 / 仰角): ${c2.map((q) => `${q.lid}@${q.dy > 0 ? "+" : ""}${q.dy}m ${q.azOff ?? "-"}°/${q.elDev ?? "-"}°`).join("  ")}`);
  check("C2 地标礼花从管口出膛、弹道不变: 塔顶 ← L2 / 摩天轮顶 ← L1 / 过山车顶 ← L7 各打一发 (炸点高度 0 / +40 / −20 各一轮, 共 9 发) —— 出膛点 = 下一发那根管的管口 (≤ 1 mm), 落点与 saluteFlight 一致 (水平 ≤ 1.1m / 高度 ≤ 2%), 初速方位在管轴的散布角内, 仰角与管轴的差 ≤ 8° (−20 m 时 ≤ 30°)",
    c2.length === 9 && c2.every((q) => !q.bad.length), c2.filter((q) => q.bad.length).map((q) => `${q.lid}@${q.dy}: ${q.bad.join("; ")}`).join(" | ") || "9 发全对");
  // C3 弹道不穿园区物体: 25 根管的标称弹道 (到炸点为止) 沿抛物线打射线
  const clr = await page.evaluate(() => window.__vl.clear(window.__game.fireworks.getLaunchers().flatMap((l) => l.tubes ?? [])));
  check("C3 园内 25 根管的弹道净空: 标称弹道 (炸点高 55m, 从管口到炸点) 沿抛物线分 60 段打射线, 不穿过任何园区物体 (树 / 灯杆 / 灯串 / 过山车 / 塔 / 摩天轮 …; 发射器自己的网格不算)",
    !clr.error && clr.n === 25 && clr.hits.length === 0, clr.error ?? `${clr.n} 根管 / ${clr.meshes} 个候选网格; 穿过的: ${J(clr.hits)}`);
  // C3b 射线自检 (不然 C3 可能是空过的): 一条故意穿过缠魂塔的假弹道 —— 塔东 27.5 m、高 2 m 起步, 朝西仰 53°, 0.97 s 后到塔身边 (x = 24, 高 26.5 m)
  const ctl = await page.evaluate(() => window.__vl.clear([{ id: "ctl", muzzle: [45, 2, -30.5], axis: [-0.6, 0.8, 0], r: 0.1 }]));
  check("C3b 射线自检: 一条故意横穿缠魂塔的假弹道会被同一套射线抓到 (塔身 x ≤ 24 处, 高 20–35 m)", !ctl.error && ctl.hits.length === 1 && +ctl.hits[0][1].d >= 20 && +ctl.hits[0][1].d <= 27 && ctl.hits[0][1].y >= 20 && ctl.hits[0][1].y <= 35,
    ctl.error ?? `抓到 ${ctl.hits.length} 处: ${J(ctl.hits)}`);
  await page.context().close();
}
// ---------------------------------------------------------------------------------------------- D -- 状态环 (烟花 v2.9, 2026-12-02)
// 每根管一圈贴管身的环 (实例化网格, 1 个 draw call, 不加灯): 待机 = 花型色 / 装填中变暗 / 出膛后白热 1.5 秒退回 / 靠近转灵火青 / 不可用熄到 25% / 白热跟「烟花亮度」。
// 颜色一律读实例颜色表 (画面上真正用的那份; 线性, 没过色调映射), 时刻用出膛事件的游戏时钟 —— 不靠截图认颜色。
if (ONLY.has("D")) {
  const page = await openPage(USER);
  await rig(page);
  await page.evaluate(async () => {
    const g = window.__game;
    let T = null;
    try { T = await import("/node_modules/three/build/three.module.js"); } catch (e) { console.warn("[verify_launchers] three import failed", String(e)); }
    const ringAndLk = () => { const a = []; g.scene.traverse((o) => { if (o.isMesh && (o.name === "FW_StatusRing" || /^LK_/.test(o.name))) a.push(o); }); return a; };
    window.__st = {
      col(tid) { const S = g.fwStatus, i = S.tubes.findIndex((t) => t.id === tid), a = S.mesh.instanceColor.array; return [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]]; },
      geom() {   // 每个实例的位置 / 轴向 / 缩放 (从实例矩阵拆出来)
        const m = g.fwStatus.mesh, out = [];
        for (let i = 0; i < m.count; i++) {
          const M = new T.Matrix4(), p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3();
          m.getMatrixAt(i, M);
          M.decompose(p, q, s);
          out.push({ p: p.toArray(), up: new T.Vector3(0, 1, 0).applyQuaternion(q).toArray(), sx: s.x, sy: s.y, sz: s.z });
        }
        return out;
      },
      cover() {   // 射线: 从管外 6 cm 朝管轴打, 打在环中心的高度上 —— 有环时先碰到的该是状态环 (把资产里那圈静态发光箍从外面盖住了);
        if (!T) return { error: "no three" };   // 去掉环再打同一条射线, 先碰到的该是 LK_Role_* (静态发光箍) —— 证明环正好压在它上面
        const S = g.fwStatus, rc = new T.Raycaster(), withRing = ringAndLk(), noRing = withRing.filter((o) => o.name !== "FW_StatusRing");
        const TB = S.tubes.map((t) => ({ id: t.id, A: new T.Vector3(...t.axis).normalize(), mz: new T.Vector3(...t.muzzle), r: t.r }));
        const mid = TB.reduce((a, t) => a.add(t.mz), new T.Vector3()).multiplyScalar(1 / TB.length);
        const res = { ring: 0, role: 0, other: [], n: S.tubes.length };
        // 射线的起点要落在管外的空处 (转轮炮车的 6 根管挨得近: 朝东的起点会落进邻管的膛里): 候选方向 = 离开各管的平均中心 / +x / −x / +z / −z
        // 在垂直管轴的平面里的投影, 取第一个「起点附近 (邻管半径 + 2 cm) 没有别的管」的
        const segDist = (p, t) => { const d = new T.Vector3().subVectors(p, t.mz), k = Math.min(0.1, Math.max(-2.6, d.dot(t.A))); return d.addScaledVector(t.A, -k).length(); };   // 点到管 (管口往后 2.6 m) 的距离
        g.scene.updateMatrixWorld(true);
        for (let i = 0; i < TB.length; i++) {
          const t = TB[i], A = t.A, gme = S.bandOf(t.id), c = t.mz.clone().addScaledVector(A, -gme.zg);
          const perp = (v) => v.addScaledVector(A, -v.dot(A)).normalize();
          const cands = [perp(new T.Vector3().subVectors(c, mid)), perp(new T.Vector3(1, 0, 0)), perp(new T.Vector3(-1, 0, 0)), perp(new T.Vector3(0, 0, 1)), perp(new T.Vector3(0, 0, -1))].filter((v) => v.length() > 0.5);
          let done = false, last = null;
          for (const rad of cands) {
            const o = c.clone().addScaledVector(rad, t.r + 0.06);
            if (!TB.every((u, j) => j === i || segDist(o, u) > u.r + 0.02)) continue;   // 起点附近有别的管 (落进邻管的膛里)
            rc.set(o, rad.clone().negate());
            rc.far = t.r + 0.08;
            const h1 = rc.intersectObjects(withRing, false)[0], n1 = h1 ? h1.object.name : null;
            rc.set(o, rad.clone().negate());
            rc.far = t.r + 0.08;
            const h2 = rc.intersectObjects(noRing, false)[0], n2 = h2 ? h2.object.name : null;
            last = [n1, n2];
            if (n1 === "FW_StatusRing" && /^LK_Role_/.test(n2)) { res.ring++; res.role++; done = true; break; }   // 这个方向上: 有环先碰环, 没环先碰静态箍
          }
          if (!done) res.other.push([t.id, "找不到能同时打到环和静态箍的方向", last]);
        }
        return res;
      },
      lights() { const c = {}; g.scene.traverse((o) => { if (o.isLight) c[o.type] = (c[o.type] ?? 0) + 1; }); return c; },
      async perf(n) {   // 状态环自己占的 draw call / 三角面: 可见 / 藏起来各量 n 帧
        const info = g.renderer.info, m = g.fwStatus.mesh;
        const meas = async (vis) => {
          m.visible = vis; info.autoReset = false; info.reset();
          await new Promise((res) => { let f = 0; const t = () => (++f >= n ? res() : requestAnimationFrame(t)); requestAnimationFrame(t); });
          const o = { calls: info.render.calls / n, tris: info.render.triangles / n };
          info.autoReset = true;
          return o;
        };
        const on = await meas(true), off = await meas(false);
        m.visible = true;
        return { on, off, dCalls: on.calls - off.calls, dTris: on.tris - off.tris };
      },
    };
  });
  const TUBES = await page.evaluate(() => window.__game.fwStatus.tubes.map((t) => ({ id: t.id, role: t.role, muzzle: t.muzzle, axis: t.axis, r: t.r, lid: t.lid })));
  const ids = TUBES.map((t) => t.id), idx = (id) => ids.indexOf(id);
  const PARK = TUBES.filter((t) => t.lid !== null), GATE = TUBES.filter((t) => t.lid === null);
  const lidIdx = await page.evaluate(() => window.__game.fireworks.getLaunchers().map((l) => l.id));
  const maxErr = (a, b) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));
  const IDLE = await page.evaluate(() => Array.from(window.__game.fwStatus.mesh.instanceColor.array));   // 进园后、还没点射时的颜色表 = 待机色
  const idle = (i) => IDLE.slice(i * 3, i * 3 + 3);
  const cols = () => page.evaluate(() => Array.from(window.__game.fwStatus.mesh.instanceColor.array));
  const WHITE = 2.4;   // 白热峰值 (fw_status.STATUS.WHITE)
  const heat = (age) => Math.max(0, 1 - age / 1.5) ** 1.5;
  const expect = (base, age, k = 1) => base.map((v) => { const pk = v + (WHITE * k - v) * k; return v + (pk - v) * heat(age); });   // 待机色向白热峰值过渡

  // D0 结构
  await page.waitForFunction(() => window.__game.fwStatus.state.resolved, null, { timeout: 20000 }).catch(() => {});
  const d0 = await page.evaluate(() => {
    const g = window.__game, S = g.fwStatus, m = S.mesh;
    let lk = 0;
    g.scene.traverse((o) => { if (o.isMesh && /^LK_/.test(o.name)) lk++; });
    return m ? { name: m.name, inst: m.isInstancedMesh, count: m.count, basic: m.material.isMeshBasicMaterial, hasColor: !!m.instanceColor, tris: m.geometry.index.count / 3, lk, resolved: S.state.resolved, lights: window.__st.lights() } : null;
  });
  check("D0 状态环: 场景里有一个实例化网格 FW_StatusRing, 115 个实例 (门口 90 + 园内 25), 不受光的材质 + 每实例颜色, 每个实例 32 个面; 名字不带 LK_ 前缀 (按材质合并的发射器网格仍是 28 个); 花型色已从资产的材质读到",
    !!d0 && d0.name === "FW_StatusRing" && d0.inst && d0.count === 115 && d0.basic && d0.hasColor && d0.tris === 32 && d0.lk === 28 && d0.resolved, J(d0));
  const want = jl("scripts/fixtures/lights_v29.json").lights;
  const sortJ = (o) => J(Object.fromEntries(Object.entries(o).sort()));
  check("D0b 没有加灯: 场景里的灯与加状态环之前相同 (点光 27 / 平行光 1 / 半球光 1; 对照表 scripts/fixtures/lights_v29.json) —— 冷启动与显卡负担不变的前提",
    !!d0 && sortJ(d0.lights) === sortJ(want), `${J(d0?.lights)} 对 ${J(want)}`);
  // D1 几何
  const geo = await page.evaluate(() => window.__st.geom());
  const badG = [];
  TUBES.forEach((t, i) => {
    const q = geo[i], lipT = 0.012 + 0.022 * t.r, hg = Math.max(0.045, 0.32 * t.r), zg = 0.004 + 2 * lipT + hg / 2, A = t.axis.map((v) => v / Math.hypot(...t.axis));
    const e = t.muzzle.map((v, k) => v - A[k] * zg);
    const err = Math.max(maxErr(q.p, e), maxErr(q.up, A), Math.abs(q.sx - (t.r + 0.010)), Math.abs(q.sz - (t.r + 0.010)), Math.abs(q.sy - (hg + 0.004)));
    if (err > 1e-4) badG.push([t.id, +err.toFixed(5)]);
  });
  check("D1 几何: 115 个实例逐一核对 —— 环心 = 管口沿管轴往下 (0.004 + 2 × 唇厚 + 箍高 / 2), 环轴 = 管轴, 半径 = 管口半径 + 1 cm, 高 = 箍高 + 4 mm (与资产里唇下发光箍同一个式子, 误差 ≤ 1e-4)",
    geo && geo.length === 115 && badG.length === 0, `不对的 [${J(badG.slice(0, 4))}]`);
  const cov = await page.evaluate(() => window.__st.cover());
  check("D1b 环盖住了静态发光箍: 115 根管各从管外朝管轴打射线 (打在箍中心的高度; 逐个方向试到能同时打到为止 —— 转轮炮车齿盘那一侧, 环和静态箍一起被齿盘挡住) —— 有环时先碰到状态环, 去掉环后先碰到的是 LK_Role_* (资产里那圈静态发光箍)",
    !cov.error && cov.ring === 115 && cov.role === 115 && cov.other.length === 0, cov.error ?? `环 ${cov.ring} / 静态箍 ${cov.role} / 115; 不对: ${J(cov.other.slice(0, 4))}`);
  // D2 待机色
  const d2 = await page.evaluate(() => {
    const g = window.__game, S = g.fwStatus, mats = {};
    g.scene.traverse((o) => { for (const m of Array.isArray(o.material) ? o.material : [o.material]) { const mm = /^LK_Role_(\w+)$/.exec(m?.name ?? ""); if (mm && m.emissive) mats[mm[1]] = [m.emissive.r, m.emissive.g, m.emissive.b].map((v) => v * m.emissiveIntensity); } });
    const arr = S.mesh.instanceColor.array, bad = [];
    S.tubes.forEach((t, i) => { const e = mats[t.role]; if (!e) { bad.push([t.id, "没有这种花型的材质"]); return; } for (let k = 0; k < 3; k++) if (Math.abs(arr[i * 3 + k] - e[k]) > 1e-3) bad.push([t.id, k, arr[i * 3 + k], e[k]]); });
    return { bad, roles: Object.keys(mats).length };
  });
  check("D2 待机色 = 花型色: 115 个实例的颜色表逐项等于资产里 LK_Role_<花型> 材质的「自发光 × 强度」(≤ 1e-3) —— 盖住静态发光箍之后平时看不出多了东西",
    d2.bad.length === 0 && d2.roles >= 13, `不对的 [${J(d2.bad.slice(0, 4))}], 花型材质 ${d2.roles} 种`);
  // D2b 画面上: 环盖住的像素, 有环 / 没环 (露出静态箍) 的平均亮度差 ≤ 15% (沙盒标定: 你的设置 3.8%)
  {
    const [p, t, f] = [[5.6, 1.7, 119.4], [9.0, 1.2, 116.0], 50], file = path.join(outDir, "d2b_tmp.png");   // 孔雀屏架近景 3 m (同 B 段的机位; CLOSE 在 B 段的块作用域里)
    await page.evaluate(([p, t, f]) => { window.__vl.freeze(true); window.__vl.cam(p, t, f); }, [p, t, f]);
    await page.waitForTimeout(400);
    // 掩膜: 把环临时涂成纯红 (不过色调映射) 拍一张 —— 取红像素。B 段的 idMap 把实例化网格排除在外, 用不上
    const maskOf = (b) => { const m = Buffer.alloc(b.length / 3); for (let i = 0; i < m.length; i++) { const o = i * 3; m[i] = b[o] > 200 && b[o + 1] < 40 && b[o + 2] < 40 ? 1 : 0; } return m; };
    await page.evaluate(() => {
      const S = window.__game.fwStatus, m = S.mesh;
      window.__stUpd = S.update;
      S.update = () => {};
      m.material.toneMapped = false;
      const a = m.instanceColor.array;
      window.__stKeep = Array.from(a);
      for (let i = 0; i < a.length; i++) a[i] = i % 3 === 0 ? 1 : 0;
      m.instanceColor.needsUpdate = true;
    });
    await page.waitForTimeout(120);
    await page.screenshot({ path: file });
    const mask = maskOf(pngRaw(file).b);
    // 还原: 颜色表写回原值再上传 (模块只上传「与上次不同」的实例 —— 不写回去, 红色会一直留在表里), 然后恢复每帧更新
    await page.evaluate(() => { const S = window.__game.fwStatus, a = S.mesh.instanceColor.array; a.set(window.__stKeep); S.mesh.instanceColor.needsUpdate = true; S.mesh.material.toneMapped = true; S.update = window.__stUpd; });
    await page.waitForTimeout(150);
    const mean = async () => { await page.screenshot({ path: file }); const { w, h, b } = pngRaw(file); let n = 0, s = 0; for (let i = 0; i < w * h; i++) { if (mask[i] !== 1) continue; const o = i * 3; s += 0.2126 * b[o] + 0.7152 * b[o + 1] + 0.0722 * b[o + 2]; n++; } return { n, mean: n ? s / n : 0 }; };
    const on = await mean();
    await page.evaluate(() => { window.__game.fwStatus.mesh.visible = false; });
    await page.waitForTimeout(250);
    const off = await mean();
    await page.evaluate(() => { window.__game.fwStatus.mesh.visible = true; window.__vl.freeze(false); });
    check("D2b 画面上待机与现在一样: 孔雀屏架近景里环盖住的像素, 有环时的平均亮度与没环时 (露出原来的静态箍) 相差 ≤ 15%", on.n >= 200 && Math.abs(on.mean - off.mean) <= 0.15 * off.mean,
      `${on.n} px: 有环 ${on.mean.toFixed(1)} / 没环 ${off.mean.toFixed(1)} (差 ${(100 * (on.mean - off.mean) / Math.max(1, off.mean)).toFixed(1)}%)`);
  }
  // D3 园内点射一次
  const ser = await page.evaluate(() => new Promise((res) => {
    const g = window.__game, fw = g.fireworks, S = g.fwStatus, a = S.mesh.instanceColor.array;
    const l1 = S.tubes.map((t, i) => (t.id.startsWith("L1_") ? i : -1)).filter((i) => i >= 0);   // L1 的 5 根管在实例表里的下标
    const at = (i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
    let fired = -1, tLaunch = null;
    const rec = [], tCall = performance.now() / 1000;
    fw.onLaunch = (e) => { const k = l1.findIndex((q) => q >= 0 && S.tubes[q].id === e.tid); if (k >= 0) { fired = k; tLaunch = performance.now() / 1000; } };   // 跟着实际出膛的那根管 (园内的管按顺序轮换: 进园时的首轮自动烟花可能已经从这座打过一发); 这里只借它取出膛时刻 (D4 另证明状态环不靠它)
    fw.fire(0);
    const tick = () => {
      const now = performance.now() / 1000;
      if (fired >= 0) {
        const iF = l1[fired], iN = l1[(fired + 2) % l1.length], age = now - tLaunch, c0 = at(iF);
        if (rec.length === 0 && c0[2] > 1.5) rec.push({ age, c0, cN: at(iN), loading: S.state.loading.slice() });
        else if (rec.length === 1 && age >= 0.75) rec.push({ age, c0, cN: at(iN), loading: S.state.loading.slice() });
        else if (rec.length === 2 && age >= 1.7) {
          rec.push({ age, c0, cN: at(iN), loading: S.state.loading.slice() });
          fw.onLaunch = () => {};
          res({ rec, iF, iN, idF: S.tubes[iF].id, delay: tLaunch - tCall });
          return;
        } else if (age > 3.5) {   // 出膛了却一直不白热 / 不按曲线退回 (钩子被拆、颜色表不上传 …): 报错返回, 别一直等 (page.evaluate 没有超时, 会挂死整个脚本)
          fw.onLaunch = () => {};
          res({ rec, iF, iN, idF: S.tubes[iF].id, delay: tLaunch - tCall, error: `出膛后 ${age.toFixed(1)} 秒还没走完三段 (只抓到 ${rec.length} 段): 这根环没有白热, 或没有按曲线退回` });
          return;
        }
      } else if (now - tCall > 5) { res({ rec, error: "5 秒内没有出膛" }); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
  ser.base0 = idle(ser.iF ?? 0);
  ser.baseN = idle(ser.iN ?? 0);
  const [hot, mid, end] = ser.rec;
  const okHot = !!hot && hot.age <= 0.15 && Math.min(...hot.c0) >= 2.0 && maxErr(hot.c0, expect(ser.base0, hot.age)) <= 0.2 && hot.loading.includes(0) && maxErr(hot.cN, ser.baseN.map((v) => v * 0.35)) <= 0.02;
  const okMid = !!mid && maxErr(mid.c0, expect(ser.base0, mid.age)) <= 0.2 && mid.loading.length === 0 && maxErr(mid.cN, ser.baseN) <= 0.02;
  const okEnd = !!end && maxErr(end.c0, ser.base0) <= 0.02 && maxErr(end.cN, ser.baseN) <= 0.02;
  const f3 = (c) => `[${c.map((v) => v.toFixed(2)).join(" ")}]`;
  check("D3 园内点射一次 (L1, 这一发实际用的那根管): 出膛那一帧这根环 = 纯白 2.4 倍 (r g b 都 ≥ 2)、同一座还没打的管变暗到 35%; 0.75 秒后按 (1 − t/1.5)^1.5 退下来、其余的管已回到花型色 (装填 0.6 秒); 1.7 秒后全部回到待机色",
    okHot && okMid && okEnd && ser.delay < 0.2, ser.error ?? `白热 +${hot?.age.toFixed(2)}s ${hot ? f3(hot.c0) : "没抓到"} 邻管 ${hot ? f3(hot.cN) : "-"} | 0.75 秒 ${mid ? f3(mid.c0) : "没抓到"} 邻管 ${mid ? f3(mid.cN) : "-"} | 1.7 秒 ${end ? f3(end.c0) : "没抓到"} | 待机 ${f3(ser.base0)}`);
  // D4 专用钩子
  const d4 = await page.evaluate((lid) => new Promise((res) => {
    const g = window.__game, fw = g.fireworks, S = g.fwStatus, a = S.mesh.instanceColor.array, l2 = S.tubes.map((t, i) => (t.id.startsWith("L2_") ? i : -1)).filter((i) => i >= 0);
    fw.onLaunch = () => {};
    fw.fire(lid);
    const t0 = performance.now();
    const tick = () => {
      if (l2.some((i) => a[i * 3 + 2] > 1.5)) { res({ ok: true, ms: Math.round(performance.now() - t0) }); return; }   // 这一发实际用的那根管 (园内的管按顺序轮换)
      if (performance.now() - t0 > 3000) { res({ ok: false }); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), lidIdx.indexOf("L2"));
  check("D4 状态环走专用钩子: 把取证的 onLaunch 改写成空函数再点射 L2, L2 出膛的那根管照样白热 (不借 onLaunch —— 验收脚本都会改写它)",
    d4.ok, d4.ok ? `${d4.ms} ms 内白热` : "3 秒内没有白热");
  await page.waitForTimeout(1700);
  // D5 靠近
  const CYAN = [0.2747, 0.7683, 0.6939];
  await page.evaluate(() => { const p = window.__game.player; p.teleport(22, 24.6, 0); p.setView(0, 0); });
  // 等「已经画上去」的状态, 别等 interact 的标志: interact 每帧排在状态环之后才更新, 等到它的时候环还是上一帧的旧色 (2026-12-02 批处理里三次全挂在这)。
  // 后面几步也会因此挤进同一帧的间隙 —— 人传送走、「普通烟花」刚关, 状态环拿到的还是上一帧的「就近」→ 读到一帧的过渡色 (D6 的 0.169 就是这么来的)
  await page.waitForFunction(() => window.__game.fwStatus.state.near === 0 && window.__game.fwStatus.state.heatMax === 0, null, { timeout: 5000 }).catch(() => {});   // 没有管在留余辉: 留余辉的管是白的, 不转青
  const near = await page.evaluate(() => { const arr = Array.from(window.__game.fwStatus.mesh.instanceColor.array); return { near: window.__game.interact.nearLauncher(), l1: window.__game.fwStatus.tubes.map((t, i) => [t.id, arr.slice(i * 3, i * 3 + 3)]).filter((q) => q[0].startsWith("L1_")).map((q) => q[1]), l3: window.__st.col("L3_willow0") }; });
  await page.evaluate(() => { window.__game.player.teleport(0, 130, 0); });
  await page.waitForFunction(() => window.__game.fwStatus.state.near === -1 && window.__game.fwStatus.state.heatMax === 0, null, { timeout: 5000 }).catch(() => {});   // 走开: 等环画回花型色 (没有管在留余辉)
  const farL1 = await page.evaluate(() => window.__st.col("L1_peonyIn2"));
  check("D5 靠近转灵火青: 站到 L1 旁 2.6 米 (能按 F) → 这一整座 5 根管的环都是 #8FE3D9, 别的发射架不变; 走开 100 多米 → 回到花型色",
    near.near === 0 && near.l1.length === 5 && near.l1.every((c) => maxErr(c, CYAN) <= 0.01) && maxErr(near.l3, idle(idx("L3_willow0"))) <= 0.02 && maxErr(farL1, idle(idx("L1_peonyIn2"))) <= 0.02,
    `就近 ${near.near}; L1 ${near.l1.map((c) => c.map((v) => v.toFixed(2)).join("/")).join("  ")}; 走开后 ${f3(farL1)}`);
  // D6 不可用
  const dim = async () => { const a = await cols(); const e = (t, k) => maxErr(a.slice(idx(t.id) * 3, idx(t.id) * 3 + 3), idle(idx(t.id)).map((v) => v * k)); const worst = (list, k) => list.reduce((b, t) => { const d = e(t, k); return d > b.d ? { d, id: t.id, c: a.slice(idx(t.id) * 3, idx(t.id) * 3 + 3), want: idle(idx(t.id)).map((v) => v * k) } : b; }, { d: -1 });   // 失败时报出偏得最多的那根管 (哪种状态一眼能看出)
    return { park: Math.max(...PARK.map((t) => e(t, 0.25))), gate: Math.max(...GATE.map((t) => e(t, 1))), wp: worst(PARK, 0.25), wg: worst(GATE, 1) }; };
  await page.evaluate(() => window.__settings.store.set("fireworkRegular", false));
  // 三次都等「这一状态已经画上去 + 人不在发射架旁 + 没有管在留余辉」: 留余辉的管按设计不受「不可用」压, 赶上余辉时量会把它们当成没熄
  const painted = (block) => { const st = window.__game.fwStatus.state; return st.block === block && st.near === -1 && st.heatMax === 0; };   // 自带全部逻辑: waitForFunction 的函数是序列化到页面里执行的, 引用不到这边的闭包
  await page.waitForFunction(painted, "off", { timeout: 5000 }).catch(() => {});
  const off = await dim();
  await page.evaluate(() => window.__settings.store.set("fireworkRegular", true));
  await page.evaluate(() => window.__game.fireworks.setLock(true));
  await page.waitForFunction(painted, "show", { timeout: 5000 }).catch(() => {});
  const show = await dim();
  await page.evaluate(() => window.__game.fireworks.setLock(false));
  await page.waitForFunction(painted, "", { timeout: 5000 }).catch(() => {});
  const back = await cols();
  check("D6 不可用: 「普通烟花」关着 (F 点射被拒) → 园内 25 根管的环都熄到待机色的 25%, 门口 90 根不变; 大秀放映中 (setLock) 同样; 恢复后 115 根都回到待机色",
    off.park <= 0.02 && off.gate <= 0.02 && show.park <= 0.02 && show.gate <= 0.02 && TUBES.every((t) => maxErr(back.slice(idx(t.id) * 3, idx(t.id) * 3 + 3), idle(idx(t.id))) <= 0.02),
    `关着: 园内偏差 ${off.park.toFixed(3)} / 门口 ${off.gate.toFixed(3)} | 放映中: ${show.park.toFixed(3)} / ${show.gate.toFixed(3)}${off.park > 0.02 || show.park > 0.02 ? ` | 园内偏得最多: 关着 ${off.wp.id ?? "-"} ${f3(off.wp.c ?? [0])} (应为 ${f3(off.wp.want ?? [0])}), 放映中 ${show.wp.id ?? "-"} ${f3(show.wp.c ?? [0])}` : ""}`);
  // D7 跟「烟花亮度」滑杆 (待机色不跟; 白热 0 = 没有、200% = 峰值翻倍)
  const fireWatch = (id) => page.evaluate((id) => new Promise((res) => {
    const g = window.__game, fw = g.fireworks, S = g.fwStatus, c0 = window.__st.col(id);
    fw.onLaunch = (e) => { if (e.tid === id) requestAnimationFrame(() => requestAnimationFrame(() => res({ c: window.__st.col(id), c0 }))); };   // 出膛之后再过两帧读 (状态环在出膛之后的下一帧才重画)
    fw.fire(S.tubes.find((t) => t.id === id).lid);
    setTimeout(() => res({ c: window.__st.col(id), c0, error: "没有出膛" }), 2500);
  }), id);
  await page.evaluate(() => window.__settings.store.set("fireworkBright", 0));
  const z = await fireWatch("L3_willow0");
  await page.waitForTimeout(1700);
  await page.evaluate(() => window.__settings.store.set("fireworkBright", 200));
  const d = await fireWatch("L4_willow0");
  const dHot = await page.evaluate(() => new Promise((res) => { const t0 = performance.now(); const tick = () => { const c = window.__st.col("L4_willow0"); if (Math.min(...c) >= 3.5) { res({ c, ok: true }); return; } if (performance.now() - t0 > 600) { res({ c, ok: false }); return; } requestAnimationFrame(tick); }; requestAnimationFrame(tick); }));
  const idle200 = await page.evaluate(() => window.__st.col("L5_crossette0"));
  await page.evaluate(() => window.__settings.store.set("fireworkBright", 100));
  check("D7 跟「烟花亮度」滑杆: 0 = 没有白热 (出膛后这根环的颜色不变), 200% = 白热峰值翻倍 (最暗的通道 ≥ 3.5; 100% 时是 2.4); 待机色在两档下都与 100% 相同 (待机色是场景, 不跟滑杆)",
    !z.error && maxErr(z.c, z.c0) <= 0.02 && !d.error && dHot.ok && maxErr(idle200, idle(idx("L5_crossette0"))) <= 0.02,
    `0 档出膛 ${f3(z.c)} (待机 ${f3(z.c0)}) | 200% 白热 ${f3(dHot.c)} | 200% 下别的管 ${f3(idle200)}`);
  await page.waitForTimeout(1700);
  // D8 门口: 和风大秀走的就是这条接口 (launchTube); 出膛的管白热 → 1.7 秒后回待机, 邻管不动; 字段不全的管对象被拒绝时环也不亮
  const d8 = await page.evaluate(async () => {
    const g = window.__game, fw = g.fireworks, raw = window.__park.gate.tubes.find((q) => q.id === "H_E_brush3");
    const tube = { id: raw.id, x: raw.muzzle[0], z: raw.muzzle[2], mz: raw.muzzle[1], ax: raw.axis[0], ay: raw.axis[1], az: raw.axis[2] };
    const nb0 = window.__st.col("H_E_brush4");
    const ok = fw.launchTube(tube, 35.2, 3.7, "brush", tube);
    const t0 = performance.now();
    const hotC = await new Promise((res) => { const tick = () => { const c = window.__st.col(raw.id); if (c[2] > 1.5) { res({ c, ms: Math.round(performance.now() - t0) }); return; } if (performance.now() - t0 > 1500) { res(null); return; } requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    const nbHot = window.__st.col("H_E_brush4");
    await new Promise((r) => setTimeout(r, 1600));
    const endC = window.__st.col(raw.id);
    const bad = fw.launchTube(raw, 35.2, 3.7, "brush", raw);   // 清单里的原始管对象 (没有展开的 x / z / mz / ax …): 该被拒绝
    const nbBad = window.__st.col("H_E_brush4");
    return { ok, hotC, nb0, nbHot, endC, bad, nbBad, idleHot: window.__st.col("H_E_brush5") };
  });
  check("D8 门口逐管余辉 (和风大秀用的接口 launchTube): 孔雀屏架的一根管出膛后 1.5 秒内白热 (蓝通道 > 1.5)、邻管不动; 1.6 秒后回到待机色; 字段不全的管对象被拒绝 (返回 false), 它的邻管也纹丝不动",
    d8.ok && !!d8.hotC && d8.endC[2] < 0.3 && d8.bad === false && maxErr(d8.nbHot, d8.nb0) <= 0.02 && maxErr(d8.nbBad, d8.nb0) <= 0.02,
    `入列 ${d8.ok}; 白热 ${d8.hotC ? `${f3(d8.hotC.c)} (+${d8.hotC.ms} ms)` : "没抓到"}; 1.6 秒后 ${f3(d8.endC)}; 邻管 ${f3(d8.nb0)} → ${f3(d8.nbHot)}; 坏对象返回 ${d8.bad}`);
  // D9 性能: 状态环只多 1 个 draw call、115 × 32 = 3680 个三角面
  const perf = await page.evaluate(() => window.__st.perf(30));
  check("D9 性能: 状态环自己只多 1 个 draw call、3680 个三角面 (115 × 32)", Math.abs(perf.dCalls - 1) <= 0.05 && Math.abs(perf.dTris - 3680) <= 1,
    `draw call +${perf.dCalls.toFixed(2)}, 三角面 +${Math.round(perf.dTris)}`);
  await page.context().close();
}
// ---------------------------------------------------------------------------------------------- E -- 键位条补 F
if (ONLY.has("E")) {
  const page = await openPage(USER);
  const keys = await page.evaluate(() => [...document.querySelectorAll(".keys-bar .key-group")].map((q) => `${q.querySelector(".keycap")?.textContent ?? ""}=${q.querySelector(".key-label")?.textContent ?? ""}`));
  check("E0 键位条补了 F: 七组键帽 = 移动 / 跳跃 / 互动 / F 烟花 / 疾走 / 释放鼠标 / 设置 (F 紧跟在 E 后面; 文案「烟花」是用户 2026-12-02 定的 —— F 在园内是点射, 在环廊 / 点火台旁是放大秀)",
    J(keys) === J(["W A S D=移动", "Space=跳跃", "E=互动", "F=烟花", "Shift=疾走", "Esc=释放鼠标", "O=设置"]), J(keys));
  await page.context().close();
}
check("全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} 通过${failed ? `, ${failed} 项失败` : ""}`);
writeFileSync(path.join(outDir, "summary.txt"), results.map((r, i) => `${r ? "PASS" : "FAIL"} ${i}`).join("\n") + `\n${results.length - failed}/${results.length}\n`);
process.exit(failed ? 1 : 0);
