// 和风大秀「菊」(烟花 v2.4 第 2 期, 2026-11-29): 第二种塔顶大秀 —— 照用户给的实拍 video/fire2.mp4 排的约 72 秒脚本秀。
// 站位 / 朝向 / 园外发射点 / 互斥状态机 / 提示都在 fw_show_core.js (与经典大秀共用); 这里只有这一场的编排与出弹方式。
// 结构照视频 (时间从点火算起, 视频的 1.2 秒 = 0; 段号见 JP_SEGMENTS):
//   0–5.4    开场: 8 个地面喷泉排成一行, 喷 4 秒
//   5.4      双朵巨菊 (芯先开 0.35 秒, 巨菊从同一点盖过它) → 12.4 单朵巨菊 + 地面金喷泉 → 17.5 双色牡丹 + 金菊
//            → 20.0 最大的一朵巨菊 → 22.5 中号金菊
//   24–27    起势: 银柳、金椰束、红星带、银雨一层层加进来
//   27–63    墙: 上层银柳 (两头窄中间厚、彼此重叠) / 中层金椰束 (从地面线升约 6°) / 下层红星带 + 银雨。
//            27–39 金多的一段, 39–51 银多的一段, 51 起顶上再叠双巨菊, 59 高潮 (顶上双巨菊 + 低空一排白闪)
//   63–64    金瀑布 ×9 垂落 → 69.5–71.6 地面金喷泉收尾 → 停弹, 等条带烧完
// 布局: 以触发瞬间的视线为扇心, 整场按角度摆 (相对环廊眼位): 巨菊圆心 +8.5° (双朵各 15° 半径, 圆心相距约 0.84 × 横向半视场)、
//       墙顶约 +12°、金椰束从 −4.5° 升约 6°、红星带 −8°; 抬头按下 F 时整体上移 (同经典大秀: 超过 6° 的部分, 最多 +8°)。
//       距离: 巨菊 250m, 墙 190–310m, 金瀑布 270m, 地面喷泉 200m (都在园外的虚拟发射点)。
// 密度: 设置「大秀密度」150% = 视频的密度 (50% 约 1/3, 200% 约 1.33 倍): 缩放墙的发弹频率与喷泉的出弹频率;
//       一朵一朵的大弹 (巨菊 / 双色牡丹 / 金瀑布) 不随密度变。
// 声音: 沿用三种爆裂音色; 墙的发弹频率高, 花型带 voice 字段的每 n 发只响一发 (fireworks.js), 否则会糊成一片
import { createShowRunner, rad, deg, clamp, rand } from "./fw_show_core.js";
import { REF_D } from "./fw_trails.js";

const LIFT = [6, 8];           // 抬头超过 6° 的部分整体上移, 最多 8° (与经典大秀同一条规则)
const D = { kiku: 250, wall: 250, kamuro: 270, ground: 200 };   // 离塔轴的水平距离 (米)
// 各层的仰角 (度, 相对环廊眼位)
const EL = { kiku: 8.5, double: 8.0, finale: 10.7, pistilBelow: 1.5, silver: [2.5, 6.5], brush: [-5, -3], red: -8, rain: [-3, -2], kamuro: 4, flash: -4, color: 6 };
// 各层的飞行时长 (秒): 炸点越高飞得越久
const FT = { hi: [2.9, 3.2], mid: [2.5, 2.8], low: [2.1, 2.4], red: [1.7, 1.9], rain: [2.0, 2.3], kam: [2.7, 3.0] };
// 墙的发弹频率 (发 / 秒, 150% 密度): 分段线性, [时刻, 频率]
const RATE = {
  yanagi: [[24.05, 0], [27, 7.5], [30, 15], [38, 15], [40, 16], [50, 16], [51, 14], [62.5, 14], [62.6, 0]],
  brush: [[27, 5], [39, 5], [39.01, 2], [51, 2], [51.01, 3], [58, 3], [58.01, 8], [61.5, 8], [61.6, 0]],
  reds: [[27, 2.5], [63, 2.5], [63.1, 0]],
  srain: [[27, 5], [39, 5], [39.01, 6], [63, 6], [63.1, 0]],
};
const WALL0 = 24, WALL1 = 63;   // 墙的时段
export const JP_SEGMENTS = ["开场喷泉", "双朵巨菊", "单朵巨菊 + 金喷泉", "双色牡丹 + 金菊", "最大的巨菊", "起势",
  "墙 I (金多)", "墙 II (银多)", "起势 II", "高潮", "金瀑布", "收尾金喷泉"];
const SEG = { open: 0, double: 1, single: 2, color: 3, big: 4, ramp: 5, wallA: 6, wallB: 7, rise: 8, finale: 9, kamuro: 10, close: 11 };
const wallSeg = (tb) => (tb < 39 ? SEG.wallA : tb < 51 ? SEG.wallB : tb < 58 ? SEG.rise : SEG.finale);
const piece = (pts, t) => {   // 分段线性频率
  if (t < pts[0][0] || t > pts[pts.length - 1][0]) return 0;
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) { const [t0, r0] = pts[i - 1], [t1, r1] = pts[i]; return r1 === r0 ? r0 : r0 + (r1 - r0) * ((t - t0) / (t1 - t0)); }
  }
  return 0;
};

export function createFireworkShowJp({ fireworks, fwTrails, player, park, camera, getState, hud }) {
  let density = 1.5;   // 设置「大秀密度」: 这一场 150% = 视频的密度 (经典大秀也是以 150% 为设计密度, 两张波次表在滑杆默认位置都是设计密度)
  const core = createShowRunner({ fireworks, player, park, camera, getState, hud, name: "和风大秀", buildPlan: (view, s) => buildPlan(view, s, emitters), waves: () => JP_SEGMENTS.length,
    fire, tick, holding, spentExtra });
  const noop = { update() {}, prompt: () => null, trigger: () => false, applySettings() {}, state: { phase: "idle" } };
  if (!core.state.tower) return noop;   // 没建起来 (缺烟花 / 玩家 / 相机 / 塔轴)
  const st = core.state;
  st.density = density;
  const emitters = [];   // 点着了的地面发射器 { id, t0 (点火时刻), dur, rate, x, y, z, k, acc, n }
  st.sparks = 0;         // 这一场喷泉出了多少颗火星 (取证用)
  st.emitters = emitters;

  function applySettings(s) {
    density = Math.max(0.5, Math.min(2, (s.fireworkShowDensity ?? 150) / 100));
    st.density = density;
  }

  // 排脚本 (触发那一刻): 弹按「出膛时刻」排, 地面发射器按「点火时刻」排, 外壳按时刻逐项交给 fire。
  // emitters = 这一场的地面发射器表, 排脚本时清空 (真点火传正在用的那张; preview 传一张一次性的)
  function buildPlan(view, st, emitters) {
    const plan = [];
    emitters.length = 0;
    st.sparks = 0;
    const k = density / 1.5;
    const hfovHalf = deg(Math.atan(Math.tan(rad(camera.fov) / 2) * camera.aspect));   // 横向半视场
    const shift = clamp(view.pitch - LIFT[0], 0, LIFT[1]);
    const span = hfovHalf - 3;   // 墙铺到离画面边缘 3° (参考里墙是铺满画宽的; 经典大秀留 8° 是因为每发伞有宽度)
    const eye = core.eye();
    st.layout = { hfovHalf, span, shift, pitch: view.pitch, k, eye, fans: 8 };
    // 一发定向弹: 炸点在扇心偏 x°、高出眼位 el° (+ 随抬头整体上移)、离塔轴 d 米处
    const shell = (tb, recipe, x, el, d, ft, tier, wave) => {
      const { site, aim } = core.offsite(view.center + rad(x), d, eye + d * Math.tan(rad(el + shift)), rand(ft));
      plan.push({ t: +(tb - aim.T).toFixed(3), tb: +tb.toFixed(3), layer: "off", tier, recipe, site, aim, az: x, el: el + shift, wave });
    };
    // 「两头窄中间厚」地铺 n 发: 方位 × |u|^1.5 (越靠中间越多, 彼此重叠), 仰角在范围内随机, 距离 ±60m
    const lens = (n, tb0, tb1, recipe, elr, d, ft, tier, wave, sp = span) => {
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1;
        shell(tb0 + Math.random() * (tb1 - tb0), recipe, sp * Math.sign(u) * Math.pow(Math.abs(u), 1.5), rand(elr), d + (Math.random() - 0.5) * 120, ft, tier, wave);
      }
    };
    // 一排放得开的 (奇数发时正中有一发)
    const row = (n, tb, recipe, el, d, ft, tier, wave, sp = span) => {
      for (let i = 0; i < n; i++) shell(tb + (i % 2) * 0.12, recipe, n > 1 ? (i / (n - 1) - 0.5) * 2 * sp : 0, el, d, ft, tier, wave);
    };
    // 一个地面发射器: t0 点火, 喷 dur 秒, 每秒 rate 颗 (150% 密度)
    const emit = (t0, id, dur, rate, x, wave) => plan.push({ t: +t0.toFixed(3), emit: { id, dur, rate, x, d: D.ground }, wave });
    // 按频率连着放的一段墙: 每 0.25 秒结一次账 (频率 × 密度 × 时长, 不足一发的小数留到下一段)
    const stream = (recipe, elr, d, ft, tier, sp) => {
      let acc = 0;
      for (let t = WALL0; t < WALL1; t += 0.25) {
        acc += piece(RATE[recipe], t + 0.125) * k * 0.25;
        while (acc >= 1) { acc -= 1; const tb = t + Math.random() * 0.25; lens(1, tb, tb, recipe, elr, d, ft, tier, wallSeg(tb), sp); }
      }
    };
    const H = hfovHalf;

    // ---- 0 开场: 8 个地面喷泉排成一行 (占画宽约九成的一半), 喷 4 秒 ----
    const step = (0.92 * H) / 8;
    for (let i = 0; i < 8; i++) emit(0, "fan", 4.0, 70, (i - 3.5) * step, SEG.open);
    // ---- 1 双朵巨菊: 芯先开 0.35 秒, 巨菊从同一点盖过它 ----
    [-0.42 * H, 0.42 * H].forEach((x) => shell(5.4, "pistil", x, EL.double - EL.pistilBelow, D.kiku, FT.hi, 2, SEG.double));
    [-0.42 * H, 0.42 * H].forEach((x) => shell(5.75, "kiku", x, EL.double, D.kiku, FT.hi, 2, SEG.double));
    // ---- 2 单朵巨菊 + 地面金喷泉 (左右换着喷) ----
    shell(12.4, "pistil", -0.3 * H, EL.kiku - EL.pistilBelow, D.kiku, FT.hi, 2, SEG.single);
    shell(12.75, "kiku", -0.3 * H, EL.kiku, D.kiku, FT.hi, 2, SEG.single);
    emit(13.7, "geyser", 1.3, 110, 0.33 * H, SEG.single);
    emit(15.0, "geyser", 1.3, 110, -0.1 * H, SEG.single);
    emit(16.6, "geyser", 1.0, 110, 0.15 * H, SEG.single);
    // ---- 3 双色牡丹 + 金菊 ----
    shell(17.5, "peony2", -0.45 * H, EL.color, D.kiku, FT.hi, 2, SEG.color);
    shell(17.5, "kikuG", -0.12 * H, EL.color, D.kiku, FT.hi, 2, SEG.color);
    // ---- 4 最大的一朵巨菊 → 中号金菊 ----
    shell(20.0, "kiku", 0.34 * H, EL.kiku, D.kiku, FT.hi, 2, SEG.big);
    shell(22.5, "kikuG", -0.3 * H, EL.color, D.kiku, FT.hi, 2, SEG.big);
    // ---- 5 起势: 一朵银柳, 然后金椰束、红星带、银雨一层层加进来 ----
    shell(24.0, "yanagi", -0.1 * H, 5, D.wall + 20, FT.mid, 1, SEG.ramp);
    lens(8, 24.3, 25.0, "brush", EL.brush, D.wall, FT.low, 0, SEG.ramp, 0.7 * span);
    lens(5, 25.3, 25.8, "reds", [EL.red, EL.red], D.wall, FT.red, 0, SEG.ramp, 0.9 * span);
    lens(5, 25.5, 26.0, "srain", EL.rain, D.wall, FT.rain, 0, SEG.ramp, 0.95 * span);
    // ---- 6–9 墙 (27–63) ----
    stream("yanagi", EL.silver, D.wall, FT.mid, 1, span);
    stream("brush", EL.brush, D.wall, FT.low, 0, 0.9 * span);
    stream("reds", [EL.red, EL.red], D.wall, FT.red, 0, 0.9 * span);
    stream("srain", EL.rain, D.wall, FT.rain, 0, 0.95 * span);
    // 金多的那一段里点缀几发小金菊 / 金菊
    lens(2, 29, 36, "ring", [-2.5, -0.5], D.wall, FT.low, 0, SEG.wallA, 0.6 * span);
    lens(2, 30, 37, "kikuG", [-0.5, 1.5], D.wall, FT.mid, 1, SEG.wallA, 0.7 * span);
    // ---- 8 起势 II: 顶上再叠双巨菊 ----
    [-0.42 * H, 0.42 * H].forEach((x) => shell(51.3, "pistil", x, EL.finale - EL.pistilBelow, D.kiku, FT.hi, 2, SEG.rise));
    [-0.42 * H, 0.42 * H].forEach((x) => shell(51.65, "kiku", x, EL.finale, D.kiku, FT.hi, 2, SEG.rise));
    // ---- 9 高潮: 顶上双巨菊 + 低空一排白闪 ----
    [-0.42 * H, 0.42 * H].forEach((x) => shell(58.6, "pistil", x, EL.finale - EL.pistilBelow, D.kiku, FT.hi, 2, SEG.finale));
    [-0.42 * H, 0.42 * H].forEach((x) => shell(59.0, "kiku", x, EL.finale, D.kiku, FT.hi, 2, SEG.finale));
    row(8, 59.8, "wflash", EL.flash, D.wall, FT.low, 0, SEG.finale, 0.85 * span);
    row(8, 61.2, "wflash", EL.flash, D.wall, FT.low, 0, SEG.finale, 0.85 * span);
    // ---- 10 金瀑布 ×9 ----
    row(9, 63.0, "kamuro", EL.kamuro, D.kamuro, FT.kam, 1, SEG.kamuro, 0.56 * H);
    // ---- 11 收尾: 地面金喷泉 ----
    emit(69.5, "geyser", 1.5, 110, -0.2 * H, SEG.close);
    emit(70.3, "geyser", 1.3, 110, 0.1 * H, SEG.close);
    // 各段的发数 (取证用)
    st.counts = JP_SEGMENTS.map((_, i) => plan.filter((c) => c.wave === i && !c.emit).length);
    st.emitterCues = plan.filter((c) => c.emit).length;
    return plan.sort((a, b) => a.t - b.t);
  }

  // 脚本表的一项到手: 地面发射器 = 点火 (记下位置, 之后每帧在 tick 里出火星); 其余 = 从园外的虚拟发射点打一发定向弹
  function fire(c) {
    if (c.emit) {
      const T = st.tower, a = st.center + rad(c.emit.x);
      emitters.push({ id: c.emit.id, t0: st.t, dur: c.emit.dur, rate: c.emit.rate, k: c.emit.d / REF_D, acc: 0, n: 0,
        x: T.x + Math.cos(a) * c.emit.d, y: 0, z: T.z + Math.sin(a) * c.emit.d });
      return true;
    }
    return fireworks.launchShow(c.site, c.aim, c.recipe);
  }

  // 放映中每帧: 点着的地面发射器按频率出火星 (直接交给 fw_trails, 不是弹)。密度用点火那一刻的 (st.layout.k): 放映中改滑杆不影响这一场
  function tick(dt, t) {
    if (!fwTrails) return;
    const k = st.layout?.k ?? density / 1.5;
    for (const em of emitters) {
      if (t < em.t0 || t >= em.t0 + em.dur) continue;
      em.acc += em.rate * k * dt;
      for (let n = Math.min(12, Math.floor(em.acc)); n > 0; n--) {
        em.acc -= 1;
        fwTrails.spawn({ id: em.id, x: em.x, y: em.y, z: em.z, k: em.k });
        em.n++; st.sparks++;
      }
    }
  }
  // 脚本表放完之后还有发射器在喷 → 先不进收尾; 收尾还要等条带池里的星体都熄了 (金瀑布的星体比烟花的星体池活得久)
  // (写成函数声明: createShowRunner 建的时候就要拿到它们)
  function holding() { return emitters.some((em) => st.t < em.t0 + em.dur); }
  function spentExtra() { return !fwTrails || fwTrails.stats().burning === 0; }

  return {
    update: core.update,
    trigger: core.trigger,
    prompt: () => core.prompt(`点燃和风大秀 · 密度 ${Math.round(density * 100)}%`),
    applySettings,
    state: st,
    // 取证: 只排脚本不点火 —— 按给定的视线 (center 扇心弧度 / pitch 抬角度数) 和当前的密度排一遍, 返回脚本表与各段发数。
    // 排在一张草稿上: 不动正在放的这一场 (排脚本会清空发射器表、把火星计数归零、改写布局 —— 放映中来问 preview, 这些都不能跟着变)
    preview: (view) => {
      const draft = {};
      const plan = buildPlan(view, draft, []);
      return { plan, counts: draft.counts.slice(), emitterCues: draft.emitterCues, layout: { ...draft.layout } };
    },
  };
}
