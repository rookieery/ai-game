// 塔顶烟花大秀 (v2.2, 2026-11-28 第 2 期): 站上缠魂塔环廊按 F 手动触发的一台约 30 秒脚本秀
// 结构照用户提供的实拍视频: 金椰独奏 → 加入七彩雨帘 / 银冠 / 雨帘 / 闪星 → 齐放五波 → 停弹收尾 (闪星与余烬自然衰减)
// 七彩雨帘 (v2.3, 取代彩叶): 齐放时占中远层的一半左右 —— 视频里带同色烟的彩色雨帘是齐放的主角
// 布局 (v2.2.1, 2026-11-29 按用户反馈重做: 「横向铺得太宽一屏看不全、纵向空旷」, 要像视频那样集中在一个画面里、上下多层同时绽放):
//   ① 整场收进触发时的那一个画面: 扇面半角 = 横向半视场 − 8° 余量 (16:9 窗口 ±37.7°, 2:1 窗口 ±41.3°), 按当时的相机视场算, 窄窗口自动收窄
//   ② 炸点按仰角分下 / 中 / 上三层 (相对环廊眼位): 下层 +4° (金 / 银雨帘、金椰), 中层 +15° (七彩雨帘), 上层 +26° (金椰 / 银冠 / 闪星);
//      高度 = 眼高 + 距离 × tan(仰角) —— 中、远两层距离不同, 但同一层里仰角相同。抬头按下 F 时三层整体跟着上移 (超过 6° 的部分, 最多 +8°)
//   ③ 同一方位上下叠着放: 齐放波分 9 个方位格, 下层先炸、中层晚 0.3 秒、上层晚 0.6 秒; 脚本按炸点时刻排 (开火时刻 = 炸点时刻 − 飞行时长)
//   ④ 园内发射架只用扇面里的, 每波最多 2 发; 用不完的名额由园外的虚拟发射点补 (齐放波挪给下层, 开头的小波照原来的花型) —— 每一档密度的总发数不变
// 纵深: 近 = 园内发射架 (园内常规弹道, 炸高 = 设置「地面炸点高度」; 一半用发射架自己的型号)
//       中 / 远 = 园外虚拟发射点, 离塔轴 115–165m / 235–360m, 定向弹道 (闭式解): 飞固定时长恰好落在炸点, 不需要发射架模型
// 朝向: 以触发瞬间玩家朝外看的方向为扇心 (朝着塔里看时, 取所在位置的径向朝外方向)
// 密度: 设置「大秀密度」(50–200%, 默认 150%) 按比例缩放每一波的发数; 触发时才读取, 所以调完是下一场生效
// 互斥 (与普通烟花两边严格不同框, 普通烟花那边由 fireworks.setLock 压住):
//   idle → clearing (已点火, 等在飞的普通烟花 —— 壳体 / 星体 / 余烬 —— 全部烧完)
//        → running (按脚本出弹) → cooling (不再出弹, 等最后一颗星体熄灭) → idle (解锁, 普通烟花恢复)
import * as THREE from "three";
import { EYE } from "../player/controller.js";

const TOWER_R = 6.4;      // 算「在塔顶」的范围 (与 fx/fw_director.js 一致: 环廊外缘 5.6m + 余量)
const FAN_MARGIN = 8;     // 扇面半角 = 横向半视场 − 这个余量 (度): 每发伞在画面上约 ±11° 宽, 留出余量后最外面那发也不出画面
const FAN_MIN = 20;       // 扇面半角的下限 / 上限 (度): 窗口很窄时不必收到看不见, 很宽时也不必铺回一整圈
const FAN_MAX = 42;
const NEAR_SLACK = 3;     // 发射架离塔轴的方位与扇心相差不超过「扇面半角 + 这个角度」, 就算在扇面里
const R_OUT = 165;        // 虚拟发射点离园心至少这么远 (园区半径约 150m): 落在园内的沿径向推到园外
const NEAR_OWN = 0.5;     // 近层里用发射架自己型号 (牡丹 / 垂柳 / 椰芯) 的比例
const NEAR_MAX = 2;       // 每一波最多用几发园内发射架的弹 (扇面里往往只有一两座发射架, 都从同一个管口打)
const NEAR_T = 3.3;       // 发射架的弹从出膛到炸开大约这么多秒 (它没有定向的飞行时长; 只用来估炸点时刻)
const N_SLOTS = 9;        // 齐放波的方位格数
const LEAD = 2.6;         // 脚本时钟比炸点时刻提前这么多秒起步 (最长的飞行 3.2 秒 − 第一波的弹都在上层、晚 0.6 秒炸): 第一波的弹在 0 秒出膛、3.2 秒后开始炸
const TIER_MIX = 1;       // 每发炸点的仰角在它那一层的仰角上下随机 ± 这么多度

// 园外两层的取值范围: 离塔轴的水平距离 / 飞行时长 (炸高不在这里定: 按仰角算, 见 TIER_EL)
const LAYER = {
  mid: { d: [115, 165], t: [2.2, 2.6] },
  far: { d: [235, 360], t: [2.6, 3.2] },
};
// 三层的炸点仰角 (度, 相对环廊眼位 41.6m) / 园外弹的份额 / 同一格里的炸点先后 (相对下层, 秒) / 花型权重
const TIER_EL = [4, 15, 26];
const TIER_LIFT = [6, 8];           // 抬头超过 6° 的部分三层跟着上移, 最多 8° (平视时不上移)
const TIER_SHARE = [0.32, 0.47, 0.21];
const TIER_STACK = [0, 0.3, 0.6];
// 下层以金 / 银雨帘和金椰为主 (亮, 垂在树影前); 雨帘每发要掉几千颗余烬, 金椰只占它的三分之一 —— 下层里雨帘压到一半多一点 (沙盒时是 75%),
// 否则 200% 密度时余烬峰值逼近池子容量 (实测 9.7 万 / 13.1 万)、约 1% 的帧会掉一次刷新
const TIER_W = [{ rain: 55, palm: 45 }, { curtain: 92, crown: 8 }, { palm: 55, crown: 20, strobe: 25 }];
// 齐放波里园内发射架的弹抽花型时的权重 (开头的小波照波次表)
const NEAR_W = { palm: 25, curtain: 30, crown: 15, rain: 30 };
// 开头小波 (独奏 / 加色) 里的弹按花型归层: 雨帘在下层, 七彩雨帘在中层, 其余在上层
const TIER_OF = { rain: 0, curtain: 1, strobe: 2, palm: 2, crown: 2 };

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
// 齐放一波 (基准 n 发): 园内发射架 5 发 / 园外 6 + (n − 11) 发; 都按密度倍率重算, 发数与倍率成正比。园外的弹再按 TIER_SHARE 分给三层
const fullWave = (n) => (d) => ({ nearN: Math.round(5 * d), offN: Math.round(6 * d) + Math.round((n - 11) * d) });
// 波次表: [炸点时刻(秒, 从第一波炸点起算), 构成, 这一波前后拉开多少秒]
//   开头的小波: near = 园内发射架的弹, mid / far = 园外中层 / 远层的弹, 都按花型计 (层数只用来按密度取整; 方位 / 仰角排脚本时再定);
//   fullWave(n) = 齐放波
// 表里是 100% 密度 (共 116 发; 用户 2026-11-28 看过这一档, 反馈偏稀 → 默认 150%)。设置「大秀密度」触发时才读取
const WAVES = [
  [0.0, { mid: { palm: 2 }, far: { palm: 2 } }, 0.5],                                       // 金椰独奏
  [1.8, { near: { palm: 1 }, mid: { palm: 2 }, far: { palm: 2 } }, 0.5],
  [3.6, { mid: { palm: 2 }, far: { palm: 3 } }, 0.6],
  [5.6, { near: { curtain: 1 }, mid: { palm: 1, crown: 1, curtain: 1 }, far: { palm: 1, curtain: 1 } }, 0.8],   // 加色: 七彩雨帘进来
  [8.0, { near: { rain: 1 }, mid: { palm: 1, curtain: 1, rain: 1 }, far: { curtain: 2, strobe: 1, rain: 1 } }, 0.9],
  [10.8, fullWave(16), 1.0],                                                                    // 齐放五波
  [14.6, fullWave(18), 1.1],
  [18.4, fullWave(20), 1.2],
  [22.2, fullWave(18), 1.1],
  [25.4, fullWave(16), 1.0],
];
// 一波按密度倍率缩放后的构成: 齐放波交给 fullWave 重算 (园内的弹只定发数, 花型排脚本时按 NEAR_W 抽);
// 开头的小波里每种花型的发数四舍五入, 最少留 1 发 (调低是变稀, 不是删掉某种花型); 园内的弹带着波次表里的花型
function composition(w, d) {
  const c = w[1];
  if (typeof c === "function") return c(d);
  const out = { near: [], off: [] };
  for (const [type, k] of Object.entries(c.near ?? {})) for (let i = 0; i < Math.max(1, Math.round(k * d)); i++) out.near.push(type);
  for (const layer of ["mid", "far"]) for (const [type, k] of Object.entries(c[layer] ?? {})) for (let i = 0; i < Math.max(1, Math.round(k * d)); i++) out.off.push(type);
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
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createFireworkShow({ fireworks, player, park, camera, getState, hud }) {
  const noop = { update() {}, prompt: () => null, trigger: () => false, applySettings() {}, state: { phase: "idle" } };
  if (!fireworks || !player || !camera) return noop;
  const place = park?.tower?.place;
  if (!place || !Number.isFinite(place.x) || !Number.isFinite(place.z)) return noop;

  // 塔轴取自碰撞表 (colliders_tower.json); 环廊地面高的兜底值与 rides/tower.js 一致
  const TX = place.x, TZ = place.z;
  const lift = park?.lift;
  const floor = () => (Number.isFinite(lift?.zTop) ? lift.zTop : 39.92) + (Number.isFinite(lift?.floorThk) ? lift.floorThk : 0.08);

  const st = { phase: "idle", t: 0, launched: 0, center: 0, plan: [], run: null, density: 1.5, layout: null };
  let density = 1.5;   // 设置「大秀密度」: 100% = WAVES 表里的发数 (用户 2026-11-28 看过这一档, 反馈偏稀 → 默认 150%)
  let next = 0;
  const _v = new THREE.Vector3();
  const rad = (deg) => (deg * Math.PI) / 180;
  const deg = (r) => (r * 180) / Math.PI;
  const wrap180 = (d) => (((d % 360) + 540) % 360) - 180;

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

  // 触发瞬间的视线: 扇心方位 (app 方位: atan2(z, x), 东 0 / 南 90 / 西 180 / 北 270) 与抬头角度 (度)
  function facing() {
    camera.getWorldDirection(_v);
    let ax = _v.x, az = _v.z;
    const rx = player.pos.x - TX, rz = player.pos.z - TZ, rl = Math.hypot(rx, rz) || 1;
    // 朝着塔里 (灯室) 看: 扇面会落到塔身背后, 改用所在位置的径向朝外方向
    if (ax * rx + az * rz < 0.15 * Math.hypot(ax, az) * rl) { ax = rx / rl; az = rz / rl; }
    return { center: Math.atan2(az, ax), pitch: deg(Math.asin(clamp(_v.y, -1, 1))) };
  }

  // 园外的发射点与炸点: 炸点在离塔轴 D 米、高 H 米处; 发射点在同方位的地面上, 落在园内的话沿径向推到园外
  function offsite(a, D, H, T) {
    const bx = TX + Math.cos(a) * D, bz = TZ + Math.sin(a) * D;
    let sx = TX + Math.cos(a) * (D + (Math.random() - 0.5) * 24), sz = TZ + Math.sin(a) * (D + (Math.random() - 0.5) * 24);
    const r = Math.hypot(sx, sz) || 1;
    if (r < R_OUT) { sx *= R_OUT / r; sz *= R_OUT / r; }
    return {
      site: { x: sx, z: sz, mz: 0, kind: "A", dx: -sx / r, dz: -sz / r },
      aim: { x: bx, y: H, z: bz, T },
    };
  }

  // 排脚本。每一发的炸点时刻先定下来, 开火时刻 = 炸点时刻 − 飞行时长 (园内发射架的弹没有定向的飞行时长, 按出膛时刻放):
  //   开头的小波: 花型照 WAVES 表, 按花型归层;
  //   齐放波: 园外的弹按 TIER_SHARE 分给三层、按 TIER_W 抽花型; 每层在 9 个方位格里均匀铺开 (上层与下层错开半格, 每一波再转小半格),
  //            炸点在这一波的拉开时段里错开, 同一层里每发各占一个时刻; 下层先炸、中层晚 TIER_STACK[1]、上层晚 TIER_STACK[2]
  function buildPlan(view) {
    const plan = [];
    const eye = floor() + EYE;
    // ① 扇面: 半角 = 横向半视场 − 余量
    const hfovHalf = deg(Math.atan(Math.tan(rad(camera.fov) / 2) * camera.aspect));
    const half = clamp(hfovHalf - FAN_MARGIN, FAN_MIN, FAN_MAX);
    const slotW = (2 * half) / N_SLOTS;
    // ② 三层的仰角: 抬头超过 TIER_LIFT[0] 的部分跟着上移 (最多 TIER_LIFT[1])
    const shift = clamp(view.pitch - TIER_LIFT[0], 0, TIER_LIFT[1]);
    const tierEl = TIER_EL.map((e) => e + shift);
    st.layout = { half, hfovHalf, shift, pitch: view.pitch, tiers: tierEl.slice(), eye, slots: N_SLOTS };
    // 园内发射架: 只用扇面里的, 按离扇心的远近排
    const off = (a) => wrap180(deg(Math.atan2(a.z - TZ, a.x - TX) - view.center));
    const nearOrder = fireworks.getLaunchers()
      .map((l, lid) => ({ lid, o: off(l) }))
      .filter((q) => Math.abs(q.o) <= half + NEAR_SLACK)
      .sort((a, b) => Math.abs(a.o) - Math.abs(b.o));
    let nearUsed = 0;
    const slotAz = (i) => -half + ((i + 0.5) / N_SLOTS) * 2 * half + (Math.random() - 0.5) * 0.25 * slotW;
    // 一发园外的弹: 在第 tier 层、第 slot 个方位格里 (sub = 在格里再错开半个格子), 炸点时刻 burst
    const addOff = (burst, tier, recipe, slot, sub, waveIdx) => {
      const far = Math.random() < 0.5, Lr = far ? LAYER.far : LAYER.mid;
      const D = rand(Lr.d), T = rand(Lr.t);
      const el = tierEl[tier] + (Math.random() - 0.5) * 2 * TIER_MIX;
      const az = slotAz(slot) + sub * slotW;
      const { site, aim } = offsite(view.center + rad(az), D, eye + D * Math.tan(rad(el)), T);
      plan.push({ t: +(burst - T).toFixed(3), tb: +burst.toFixed(3), layer: far ? "far" : "mid", tier, recipe, site, aim, a: view.center + rad(az), az, el, slot, wave: waveIdx });
    };
    // 每一层在每一波里从哪个格子起数 (错开半格到一格, 每一波再转小半格): 上层与下层错开, 同一格里有上有下
    const TIER_PHASE = [0.5, 0, 0.2];
    WAVES.forEach((w, waveIdx) => {
      const [t0, , spread] = w, comp = composition(w, density), base = LEAD + t0;
      const byTier = [[], [], []];
      if (typeof w[1] === "function") {
        const nLow = Math.round(TIER_SHARE[0] * comp.offN), nTop = Math.round(TIER_SHARE[2] * comp.offN), nMid = comp.offN - nLow - nTop;
        [[nLow, 0], [nMid, 1], [nTop, 2]].forEach(([n, tier]) => { for (const [type, k] of Object.entries(count(n, TIER_W[tier]))) for (let j = 0; j < k; j++) byTier[tier].push(type); });
      } else {
        for (const type of comp.off) byTier[TIER_OF[type]].push(type);
      }
      // 园内发射架: 这一波的名额 —— 开头的小波照波次表的花型, 齐放波按 NEAR_W 抽; 每波最多用 NEAR_MAX 发 (扇面里没有发射架就一发不用)
      const nearTypes = comp.near ?? shuffle(Object.entries(count(comp.nearN, NEAR_W)).flatMap(([type, k]) => Array(k).fill(type)));
      const useNear = Math.min(nearTypes.length, NEAR_MAX, nearOrder.length ? nearTypes.length : 0);
      // 用不完的名额由园外的虚拟发射点补: 齐放波挪给下层 (金 / 银雨帘、金椰, 和这一波下层的园外弹一起分格子);
      // 开头的小波照原来的花型、放在这种花型该在的层 (金椰独奏里不能冒出雨帘)
      const rainShare = TIER_W[0].rain / (TIER_W[0].rain + TIER_W[0].palm);
      for (const type of nearTypes.slice(useNear)) {
        byTier[comp.near ? TIER_OF[type] : 0].push(comp.near ? type : Math.random() < rainShare ? "rain" : "palm");
      }
      for (const type of nearTypes.slice(0, useNear)) {
        const q = nearOrder[nearUsed++ % nearOrder.length];
        const tb = base + spread * Math.random();   // 和园外的弹用同一个炸点时钟: 出膛 = 炸点 − NEAR_T
        plan.push({ t: +(tb - NEAR_T).toFixed(3), tb: +tb.toFixed(3), layer: "near", tier: -1, recipe: Math.random() < NEAR_OWN ? null : type, lid: q.lid, az: q.o, wave: waveIdx });
      }
      // 每一层: 不超过 9 发时各占一格、均匀铺开; 超过 9 发时前 9 发把 9 个格子占满 (打乱顺序), 多出的叠进已有的格子 (错开半格)
      byTier.forEach((types, tier) => {
        const k = types.length;
        if (!k) return;
        const us = shuffle(types.map((_, j) => j)), order = shuffle([...Array(N_SLOTS).keys()]);
        shuffle(types).forEach((type, i) => {
          let slot, sub = 0;
          if (k > N_SLOTS) { slot = order[i % N_SLOTS]; sub = i >= N_SLOTS ? 0.5 : 0; }
          // 不超过 9 发: 各占一格、均匀铺开 (相位取余到 1 以内 —— 否则 (最后一发 + 相位) 会数到第 10 格, 被钳回最后一格后和前一发撞在一起)
          else slot = Math.floor(((i + ((TIER_PHASE[tier] + waveIdx * 0.34) % 1)) * N_SLOTS) / k);
          if (sub > 0 && slot === N_SLOTS - 1) sub = -0.5;   // 最右边那一格只往里错: 扇面之外就是画面之外
          addOff(base + (spread * (us[i] + 0.5)) / k + TIER_STACK[tier], tier, type, slot, sub, waveIdx);
        });
      });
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
    const view = facing();
    st.center = view.center;
    st.plan = buildPlan(view);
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

  // 塔轴 / 环廊眼位 (取证用)
  st.tower = { x: TX, z: TZ, eye: floor() + EYE };
  return { update, trigger, prompt, applySettings, state: st };
}
