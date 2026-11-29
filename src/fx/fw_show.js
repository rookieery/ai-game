// 塔顶烟花大秀 (v2.2, 2026-11-28 第 2 期): 站上缠魂塔环廊按 F 手动触发的一台约 30 秒脚本秀
// 结构照用户提供的实拍视频: 金椰独奏 → 加入七彩雨帘 / 银冠 / 雨帘 / 闪星 → 齐放五波 → 停弹收尾 (闪星与余烬自然衰减)
// 七彩雨帘 (v2.3, 取代彩叶): 齐放时占中远层的一半左右 —— 视频里带同色烟的彩色雨帘是齐放的主角
// 纵深三层:
//   近  园内 7 座发射架 (园内常规弹道, 炸高 = 设置「地面炸点高度」; 一半用发射架自己的型号)
//   中  园外虚拟发射点, 离塔轴 115–165m, 炸高 60–95m
//   远  园外虚拟发射点, 离塔轴 235–360m, 炸高 90–160m (天穹半径 700m, 放得下)
//   中远层走定向弹道 (闭式解): 飞固定时长恰好落在炸点, 不需要发射架模型
// 朝向: 以触发瞬间玩家朝外看的方向为中心铺 ±80° 的扇面 (朝着塔里看时, 取所在位置的径向朝外方向)
// 密度: 设置「大秀密度」(50–200%, 默认 150%) 按比例缩放每一波的发数; 触发时才读取, 所以调完是下一场生效
// 互斥 (与普通烟花两边严格不同框, 普通烟花那边由 fireworks.setLock 压住):
//   idle → clearing (已点火, 等在飞的普通烟花 —— 壳体 / 星体 / 余烬 —— 全部烧完)
//        → running (按脚本出弹) → cooling (不再出弹, 等最后一颗星体熄灭) → idle (解锁, 普通烟花恢复)
import * as THREE from "three";
import { EYE } from "../player/controller.js";

const TOWER_R = 6.4;      // 算「在塔顶」的范围 (与 fx/fw_director.js 一致: 环廊外缘 5.6m + 余量)
const FAN_HALF = 80;      // 扇面半角 (度)
const NEAR_HALF = 95;     // 发射架离塔轴的方位与扇心相差不超过这个角度, 就算在扇面里 (优先挑)
const R_OUT = 165;        // 虚拟发射点离园心至少这么远 (园区半径约 150m): 落在园内的沿径向推到园外
const NEAR_OWN = 0.5;     // 近层里用发射架自己型号 (牡丹 / 垂柳 / 椰芯) 的比例

// 园外两层的取值范围: 离塔轴的水平距离 / 炸高 (绝对高度, 米) / 飞行时长
const LAYER = {
  mid: { d: [115, 165], h: [60, 95], t: [2.2, 2.6] },
  far: { d: [235, 360], h: [90, 160], t: [2.6, 3.2] },
};
// 各层新花型的权重
const WEIGHTS = {
  near: { palm: 25, curtain: 30, crown: 15, rain: 30 },
  mid: { palm: 12, curtain: 50, crown: 14, rain: 16, strobe: 8 },   // 七彩雨帘占一半
  far: { palm: 10, curtain: 50, crown: 12, strobe: 13, rain: 15 },  // 七彩雨帘占一半
};
// 按权重把 n 发分到各种花型 (逐发补给「欠得最多」的那种, 结果确定)
function count(n, w) {
  const keys = Object.keys(w), tot = keys.reduce((s, k) => s + w[k], 0), out = {};
  for (let i = 1; i <= n; i++) {
    let best = keys[0], bv = -Infinity;
    for (const k of keys) {
      const v = (i * w[k]) / tot - (out[k] ?? 0);
      if (v > bv) { bv = v; best = k; }
    }
    out[best] = (out[best] ?? 0) + 1;
  }
  return out;
}
// 齐放一波 (基准 n 发): 近 5 / 中 6 / 其余在远层; 三层都按密度倍率重算, 发数与倍率成正比
const fullWave = (n) => (d) => ({
  near: count(Math.round(5 * d), WEIGHTS.near), mid: count(Math.round(6 * d), WEIGHTS.mid), far: count(Math.round((n - 11) * d), WEIGHTS.far),
});
// 波次表: [开火时刻(秒, 从大秀第一发起算), 构成, 这一波前后拉开多少秒]
// 表里是 100% 密度 (共 116 发; 用户 2026-11-28 看过这一档, 反馈偏稀 → 默认 150%)。设置「大秀密度」触发时才读取
const WAVES = [
  [0.0, { mid: { palm: 2 }, far: { palm: 2 } }, 0.5],                                                       // 金椰独奏
  [1.8, { near: { palm: 1 }, mid: { palm: 2 }, far: { palm: 2 } }, 0.5],
  [3.6, { mid: { palm: 2 }, far: { palm: 3 } }, 0.6],
  [5.6, { near: { curtain: 1 }, mid: { palm: 1, crown: 1, curtain: 1 }, far: { palm: 1, curtain: 1 } }, 0.8],     // 加色: 七彩雨帘进来
  [8.0, { near: { rain: 1 }, mid: { palm: 1, curtain: 1, rain: 1 }, far: { curtain: 2, strobe: 1, rain: 1 } }, 0.9],
  [10.8, fullWave(16), 1.0],                                                                                // 齐放五波
  [14.6, fullWave(18), 1.1],
  [18.4, fullWave(20), 1.2],
  [22.2, fullWave(18), 1.1],
  [25.4, fullWave(16), 1.0],
];
// 一波按密度倍率缩放后的构成: 齐放波交给 fullWave 重算; 开头的小波里每种花型的发数四舍五入, 最少留 1 发 (调低是变稀, 不是删掉某种花型)
function composition(w, d) {
  const c = w[1];
  if (typeof c === "function") return c(d);
  const out = {};
  for (const layer of ["near", "mid", "far"]) {
    if (!c[layer]) continue;
    out[layer] = {};
    for (const [type, k] of Object.entries(c[layer])) out[layer][type] = Math.max(1, Math.round(k * d));
  }
  return out;
}

function shuffle(a) {
  for (let k = a.length - 1; k > 0; k--) {
    const j = (Math.random() * (k + 1)) | 0;
    [a[k], a[j]] = [a[j], a[k]];
  }
  return a;
}
const rand = (r) => r[0] + Math.random() * (r[1] - r[0]);

export function createFireworkShow({ fireworks, player, park, camera, getState, hud }) {
  const noop = { update() {}, prompt: () => null, trigger: () => false, applySettings() {}, state: { phase: "idle" } };
  if (!fireworks || !player || !camera) return noop;
  const place = park?.tower?.place;
  if (!place || !Number.isFinite(place.x) || !Number.isFinite(place.z)) return noop;

  // 塔轴取自碰撞表 (colliders_tower.json); 环廊地面高的兜底值与 rides/tower.js 一致
  const TX = place.x, TZ = place.z;
  const lift = park?.lift;
  const floor = () => (Number.isFinite(lift?.zTop) ? lift.zTop : 39.92) + (Number.isFinite(lift?.floorThk) ? lift.floorThk : 0.08);

  const st = { phase: "idle", t: 0, launched: 0, center: 0, plan: [], run: null, density: 1.5 };
  let density = 1.5;   // 设置「大秀密度」: 100% = WAVES 表里的发数 (用户 2026-11-28 看过这一档, 反馈偏稀 → 默认 150%)
  let next = 0;
  const _v = new THREE.Vector3();
  const rad = (deg) => (deg * Math.PI) / 180;

  // 设置里的百分比 → 倍率 (50–200%); 只在触发时用来排脚本, 所以调完是下一场生效
  function applySettings(s) {
    density = Math.max(0.5, Math.min(2, (s.fireworkShowDensity ?? 150) / 100));
    st.density = density;
  }

  // 站在环廊上 (行走态, 脚高够到环廊地面, 离塔轴不超过 TOWER_R)
  function onTop() {
    if (getState() !== "walk") return false;
    const p = player.pos;
    return p.y >= floor() - 0.2 && Math.hypot(p.x - TX, p.z - TZ) <= TOWER_R;
  }

  // 扇心方位 (app 方位: atan2(z, x), 东 0 / 南 90 / 西 180 / 北 270)
  function facing() {
    camera.getWorldDirection(_v);
    let ax = _v.x, az = _v.z;
    const rx = player.pos.x - TX, rz = player.pos.z - TZ, rl = Math.hypot(rx, rz) || 1;
    // 朝着塔里 (灯室) 看: 扇面会落到塔身背后, 改用所在位置的径向朝外方向
    if (ax * rx + az * rz < 0.15 * Math.hypot(ax, az) * rl) { ax = rx / rl; az = rz / rl; }
    return Math.atan2(az, ax);
  }

  // 园外的发射点与炸点: 炸点在离塔轴 D 米、高 H 米处; 发射点在同方位的地面上, 落在园内的话沿径向推到园外
  function offsite(a, L) {
    const D = rand(L.d), H = rand(L.h), T = rand(L.t);
    const bx = TX + Math.cos(a) * D, bz = TZ + Math.sin(a) * D;
    let sx = TX + Math.cos(a) * (D + (Math.random() - 0.5) * 24), sz = TZ + Math.sin(a) * (D + (Math.random() - 0.5) * 24);
    const r = Math.hypot(sx, sz) || 1;
    if (r < R_OUT) { sx *= R_OUT / r; sz *= R_OUT / r; }
    return {
      site: { x: sx, z: sz, mz: 0, kind: "A", dx: -sx / r, dz: -sz / r },
      aim: { x: bx, y: H, z: bz, T },
    };
  }

  // 排脚本: 每一波里, 园外的弹在扇面里均匀开槽 (打乱后各领一格, 再加随机偏移), 开火时刻在这一波的拉开时段内错开
  function buildPlan(a0) {
    const plan = [];
    const off = (a) => { let d = (((a - a0) * 180) / Math.PI) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
    const L = fireworks.getLaunchers();
    const order = L.map((l, lid) => ({ lid, o: Math.abs(off(Math.atan2(l.z - TZ, l.x - TX))) })).sort((a, b) => a.o - b.o);
    // 发射架清单为空 (colliders.json 加载失败) 时近层整层跳过: 没有园内的弹, 大秀照放
    const nearOrder = [...order.filter((q) => q.o <= NEAR_HALF), ...order.filter((q) => q.o > NEAR_HALF)].map((q) => q.lid);
    WAVES.forEach((w) => {
      const [t0, , spread] = w;
      const comp = composition(w, density);
      const items = [];
      for (const layer of ["near", "mid", "far"]) {
        const c = comp[layer];
        if (!c || (layer === "near" && !nearOrder.length)) continue;
        const types = [];
        for (const [type, k] of Object.entries(c)) for (let i = 0; i < k; i++) types.push(type);
        shuffle(types);
        types.forEach((type, i) => {
          // 近层: 优先挑扇面里的发射架; 一部分用发射架自己的型号 (recipe = null)
          if (layer === "near") items.push({ layer, lid: nearOrder[i % nearOrder.length], recipe: Math.random() < NEAR_OWN ? null : type });
          else items.push({ layer, recipe: type });   // 园外的弹: 方位开槽后再定发射点
        });
      }
      const N = items.length;
      const slots = shuffle(items.map((_, i) => i));
      const times = shuffle(items.map((_, i) => i));
      items.forEach((it, i) => {
        it.t = +(t0 + (spread * times[i]) / Math.max(1, N - 1)).toFixed(3);
        if (it.layer !== "near") {
          const a = a0 + rad(-FAN_HALF + ((slots[i] + 0.5) / N) * 2 * FAN_HALF + (Math.random() - 0.5) * 10);
          const { site, aim } = offsite(a, LAYER[it.layer]);
          it.site = site; it.aim = aim; it.a = a;
        }
      });
      plan.push(...items);
    });
    return plan.sort((a, b) => a.t - b.t);
  }

  // 普通烟花是否已经烧干净: 队列里没有待出膛的弹 (点火前一刻排入的 F 点射 / 礼花 0.02s 后才出膛), 没有在飞的壳体,
  // 没有存活的星体, 余烬也烧完了; spent = 没有在飞的壳体和存活的星体 (收尾时余烬可以还在渐暗)
  const dry = () => { const s = fireworks.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers === 0; };
  const spent = () => { const s = fireworks.stats(); return s.shells === 0 && s.alive === 0; };

  // 点火: 只能在环廊上、且上一场已经完全结束
  function trigger() {
    if (st.phase !== "idle" || !onTop()) return false;
    st.center = facing();
    st.plan = buildPlan(st.center);
    next = 0; st.t = 0; st.launched = 0;
    st.run = { trig: performance.now(), first: 0, last: 0, end: 0, waves: WAVES.length, shells: st.plan.length };
    fireworks.setLock(true);          // 从这一刻起普通烟花全停 (自动秀 / F 点射 / 到顶礼花)
    st.phase = "clearing";
    hud?.toast("烟花大秀 · 准备中");
    return true;
  }

  function fire(c) {
    const ok = c.layer === "near" ? fireworks.launchShowFrom(c.lid, c.recipe) : fireworks.launchShow(c.site, c.aim, c.recipe);
    if (!ok) return;
    st.launched++;
    if (st.run) { if (!st.run.first) st.run.first = performance.now(); st.run.last = performance.now(); }
  }

  function update(dt) {
    if (st.phase === "clearing") {
      if (!dry()) return;
      st.phase = "running";
      st.t = 0;
      hud?.toast("烟花大秀 · 点火");
    }
    if (st.phase === "running") {
      st.t += dt;
      while (next < st.plan.length && st.t >= st.plan[next].t) fire(st.plan[next++]);
      if (next >= st.plan.length) st.phase = "cooling";
    } else if (st.phase === "cooling" && spent()) {
      st.phase = "idle";
      fireworks.setLock(false);       // 解锁: 普通烟花恢复, 自动秀重新计时
      if (st.run) st.run.end = performance.now();
    }
  }

  // 环廊上的交互提示 (interact 每帧来问): null = 不出; 放映中不出提示, 让画面干净
  function prompt() {
    if (st.phase === "running" || !onTop()) return null;
    if (st.phase === "idle") return { label: `点燃烟花大秀 · 密度 ${Math.round(density * 100)}%`, key: "F" };   // 报出下一场会用的密度
    return { label: st.phase === "clearing" ? "烟花大秀 · 准备中" : "烟花大秀 · 放映中", key: "" };
  }

  // 塔轴 / 环廊眼位 (取证与第 3 期的烟要用)
  st.tower = { x: TX, z: TZ, eye: floor() + EYE };
  return { update, trigger, prompt, applySettings, state: st };
}
