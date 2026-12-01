// 和风大秀「菊」(烟花 v2.4 第 2 期建; v2.5 / 2026-11-30 搬到园区门口): 第二种塔顶大秀 —— 照实拍 video/fire2.mp4 排的约 72 秒脚本秀。
// v2.6 (2026-11-30) 开场重构: 地面喷泉与金喷泉改由 fx/fw_ground.js 画 —— 颗粒沿直线发散、任何时刻只有一段亮、到尽头就熄 (用户三轮定调, 规则见那边)。
//   开场一排自西向东「橙扇 金扇 橙扇 金扇 金扇 橙扇 金扇 橙扇」大小相间, 高度是第一版的 2 倍 (约 7.2 米); 出束频率 / 喷口火光 / 地面照明 / 烟 / 收尾白闪
//   都在那边按花型给, 这里只排「几点点着哪个、喷多久」。一朵一朵的大弹出膛时带升空亮柱 (fireworks.js 的花型带 tracer, 经 onAscent 交给那边)。
// v2.5: 发射点从「园外的虚拟发射点」改成大门口的实体发射阵 (v2.8 起资产在 model/firework_launchers → launchers.glb + 清单):
//   主路两侧各一翼, 9 种发射器 90 根管, 每一发从看得见的管口沿管轴出膛, 升到最高点炸。固定场地, 不再随视线转。
//   两个点火台: 大门里侧 (固定放这一场) + 缠魂塔环廊 (设置「大秀曲目」选它时)。站位 / 互斥状态机 / 提示在 fw_show_core.js。
// 结构照视频 (时间从点火算起, 视频的 1.2 秒 = 0):
//   0–5.4    开场: 8 个地面喷泉排成一行, 喷 4 秒 (停火星后约 1.5 秒烟散尽, 再撒一把白闪余烬)
//   5.4      双朵巨菊 (芯先开 0.35 秒, 巨菊从同一点盖过它) → 12.4 单朵巨菊 + 地面金喷泉 → 17.5 双色牡丹 + 金菊
//            → 20.0 最大的一朵巨菊 → 22.5 中号金菊
//   24–27    起势: 银柳、金椰束、红星带、银雨一层层加进来
//   27–63    墙: 上层银柳 (两头窄中间厚、彼此重叠) / 中层金椰束 / 下层红星带与银雨。先金多、后银多, 51 起顶上再叠双巨菊, 59 高潮 (顶上双巨菊 + 低空一排白闪)
//   63–64    金瀑布 ×9 垂落 → 69.5–71.6 地面金喷泉收尾 → 停弹, 等条带烧完
// 弹道 (fireworks.launchTube): 只受重力 (SHELL_G = 7.5), 竖直速度减到 0 时炸 —— 上升 T 秒, 炸点比管口高 g·T²/2 (与仰角无关),
//   水平射程 = 2 × 升高 × cot(仰角), 初速 = g·T / sin(仰角)。所以飞行时长定炸高、管的仰角定远近: 大弹 5 秒 → 90–110 米,
//   墙 3–4.5 秒 → 35–80 米, 落在主路中段 (二道门与发射阵之间) 的上空。芯 = 与巨菊同速、早 0.35 秒从旁边的管出膛 (同高、同时长)。
// 管的分工 (清单里的 role): 巨菊 / 芯 / 牡丹·金菊 / 小金菊 各有自己的管; 墙里每一发按「从大门看过去的方位」挑一根离目标方位最近的空管
//   (同一根管两发之间至少隔 CD 秒, 看着是轮流点火), 方位按两头窄中间厚抽 → 墙还是中间密两边疏。金瀑布 / 白闪排成排: 按方位排好队一对一。
// 密度: 设置「大秀密度」150% = 视频的密度 (50% 约 1/3, 200% 约 1.33 倍): 缩放墙的发弹频率与地面喷泉的出束频率; 一朵一朵的大弹不随密度变。
//   150% 一场 1037 项 (1024 发 + 13 个发射器)。地面喷泉按真实尺寸给 (米), 不走「口径」。
// 声音: 沿用三种爆裂音色; 墙的发弹频率高, 花型带 voice 字段的每 n 发只响一发 (fireworks.js)。地面喷泉这版没有自己的声音 (参考视频静音)
import { createShowRunner, rand } from "./fw_show_core.js";
import { GROUND_RECIPES } from "./fw_ground.js";

const G = 7.5;             // 与 fireworks.js 的 SHELL_G 一致
const VIEW = { x: 0, z: 140 };   // 「从大门看过去的方位」的基点 (大门里侧主路正中); 只用来给墙排疏密
const CONSOLE_R = 2.4;     // 大门口点火台: 离它这么近出提示、能按 F
// 开场 8 个地面喷泉 (清单 fan1_W … fan4_E) 自西向东的花型: 橙扇 (小) 与金扇 (大) 相间 —— 对称, 靠主路的两个是金扇
const OPEN_ROW = ["fanS", "fanG", "fanS", "fanG", "fanG", "fanS", "fanG", "fanS"];
const MIX = 0.5;           // 这一发的音量倍率 (出膛声与爆裂声共用): 音效引擎按距离衰减、近处 +6dB 封顶 (参考距离 80m)。以前在塔顶听, 发射点在 165m 外;
                           // 现在站在点火台旁管子只有十几米、炸点 60–130m, 按 1 放比塔顶那场响约 11dB、限幅器被压满 (峰值 -0.57dBFS) → 收 6dB
// 各角色的飞行时长范围 (秒) → 炸高 = 管口高 + g·T²/2
const TR = { kiku: [5.0, 5.3], pistil: [5.0, 5.3], peony: [4.3, 4.7], ring: [3.3, 3.6], kamuro: [4.2, 4.5], yanagi: [3.9, 4.5], brush: [3.5, 3.9], srain: [3.6, 4.0], reds: [3.0, 3.4], wflash: [3.0, 3.0] };
const CD = { kiku: 4, pistil: 4, peony: 2, ring: 3, kamuro: 2.5, yanagi: 1.5, brush: 1.5, srain: 1.6, reds: 2.0, wflash: 1.0 };   // 同一根管两发的最短间隔
const SPAN = { yanagi: 32, brush: 27, srain: 34, reds: 26 };   // 墙里各层从大门看的方位半张角 (度)
const ROLE_OF = { kiku: "kiku", pistil: "pistil", peony2: "peony", kikuG: "peony", ring: "ring", kamuro: "kamuro", yanagi: "yanagi", brush: "brush", srain: "srain", reds: "reds", wflash: "wflash" };
export const JP_SEGMENTS = ["开场喷泉", "双朵巨菊", "单朵巨菊 + 金喷泉", "双色牡丹 + 金菊", "最大的巨菊", "起势",
  "墙 I (金多)", "墙 II (银多)", "起势 II", "高潮", "金瀑布", "收尾金喷泉"];
const SEG = { open: 0, double: 1, single: 2, color: 3, big: 4, ramp: 5, wallA: 6, wallB: 7, rise: 8, finale: 9, kamuro: 10, close: 11 };
const wallSeg = (tb) => (tb < 39 ? SEG.wallA : tb < 51 ? SEG.wallB : tb < 58 ? SEG.rise : SEG.finale);
// 墙的发弹频率 (发 / 秒, 150% 密度): 分段线性, [时刻, 频率]
const RATE = {
  yanagi: [[24.05, 0], [27, 7.5], [30, 15], [38, 15], [40, 16], [50, 16], [51, 14], [62.5, 14], [62.6, 0]],
  brush: [[27, 5], [39, 5], [39.01, 2], [51, 2], [51.01, 3], [58, 3], [58.01, 8], [61.5, 8], [61.6, 0]],
  reds: [[27, 2.5], [63, 2.5], [63.1, 0]],
  srain: [[27, 5], [39, 5], [39.01, 6], [63, 6], [63.1, 0]],
};
const WALL0 = 24, WALL1 = 63;   // 墙的时段
const piece = (pts, t) => {   // 分段线性频率
  if (t < pts[0][0] || t > pts[pts.length - 1][0]) return 0;
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) { const [t0, r0] = pts[i - 1], [t1, r1] = pts[i]; return r1 === r0 ? r0 : r0 + (r1 - r0) * ((t - t0) / (t1 - t0)); }
  }
  return 0;
};
// 清单里的管 → 排脚本用的管 (角度: 仰角 / 方位, 度; az = 这一管的炸点在大门看来的方位)
// ax / ay / az = 管轴 (单位向量, fireworks.launchTube 认这三个字段); baz = 这一管的炸点在大门看来的方位 (度, 排墙的疏密用)
function mkTube(q) {
  const tilt = Math.asin(Math.max(-1, Math.min(1, q.axis[1]))), yaw = Math.atan2(q.axis[0], -q.axis[2]);
  // x / z / mz = 管口位置 (fireworks.launchTube 认这三个字段名 —— 第一版写成了 h, 校验不过、静默返回 false, 1024 发一发没出去, 验收 C1 抓到)
  return { id: q.id, role: q.role, x: q.muzzle[0], z: q.muzzle[2], mz: q.muzzle[1], tilt, yaw, ax: q.axis[0], ay: q.axis[1], az: q.axis[2], baz: 0, last: -99, fired: 0 };
}
const burstAz = (t, T) => {   // 从这根管飞 T 秒的炸点, 在大门看来偏多少度 (正 = 东)
  const reach = G * T * T / Math.tan(t.tilt);
  return (Math.atan2(t.x + reach * Math.sin(t.yaw) - VIEW.x, VIEW.z - (t.z - reach * Math.cos(t.yaw))) * 180) / Math.PI;
};

// site = 门口花火阵的清单 (model/firework_launchers/colliders_launchers.json, 烟花 v2.8 起园内 7 座也在这一份里; main.js 并进 park.gate); 不传就从 park.gate 取
export function createFireworkShowJp({ fireworks, fwTrails, fwGround, player, park, camera, getState, hud, site: siteIn }) {
  const site = siteIn ?? park?.gate ?? null;
  const noop = { update() {}, prompt: () => null, trigger: () => false, applySettings() {}, at: () => false, state: { phase: "idle" },
    preview: () => ({ plan: [], counts: [], emitterCues: 0, layout: {} }) };
  if (!site?.tubes?.length || !site?.consoles?.length) return noop;   // 没建起来 (清单没加载到): 门口没有花火阵, 这一场点不了
  if (!fwGround) return noop;                                          // 地面烟花件没建起来: 开场的喷泉点不了, 这一场不放
  let density = 1.5;   // 设置「大秀密度」: 这一场 150% = 视频的密度
  const gateConsole = site.consoles.find((c) => c.id === "gate") ?? site.consoles[0];
  const atGate = () => getState() === "walk" && Math.abs(player.pos.y - (gateConsole.y ?? 0)) < 1.5 && Math.hypot(player.pos.x - gateConsole.x, player.pos.z - gateConsole.z) <= CONSOLE_R;
  const core = createShowRunner({ fireworks, player, park, camera, getState, hud, name: "和风大秀", buildPlan, waves: () => JP_SEGMENTS.length,
    fire, tick, holding, spentExtra, stations: [{ id: "gate", at: atGate }] });
  if (!core.state.tower) return noop;   // 没建起来 (缺烟花 / 玩家 / 相机 / 塔轴)
  const st = core.state;
  st.density = density;
  const tubes = site.tubes.map(mkTube);   // 90 根实体发射管
  st.tubes = tubes;
  const byRole = {};
  for (const t of tubes) {
    t.baz = burstAz(t, (TR[t.role][0] + TR[t.role][1]) / 2);
    (byRole[t.role] ??= []).push(t);
  }
  let warned = false;    // 出膛 / 点火失败只提示一次
  // 点着了的地面发射器 { id, type, kind, t0 (大秀时钟的点火时刻), dur, rate, k, x, z, h }: h = fx/fw_ground.js 的句柄 (出束 / 火光 / 烟都在那边按它自己的时钟走)
  const emitters = [];
  st.sparks = 0;         // 这一场地面喷泉出了多少束火星 (取证用; 每束 = 几颗粒子)
  st.emitters = emitters;

  function applySettings(s) {
    density = Math.max(0.5, Math.min(2, (s.fireworkShowDensity ?? 150) / 100));
    st.density = density;
  }

  // ---- 排脚本 (触发那一刻): 弹按「出膛时刻」排, 发射器按「点火时刻」排 ----
  // 炸点 = 管口 + v·T − ½g·T² (v 沿管轴); 竖直速度到 0 时炸 → v = g·T / sin(仰角)
  const launch = (tb, t, T, recipe, wave, v) => {
    const speed = v ?? G * T / Math.sin(t.tilt);
    const at = +(tb - T).toFixed(3);
    t.last = at;   // 按出膛时刻预留: 同一时刻的两发不会挤到同一根管上
    return { t: at, tb: +tb.toFixed(3), tube: t.id, recipe, T, v: speed, wave, side: t.x < 0 ? -1 : 1,
      burst: [t.x + t.ax * speed * T, t.mz + t.ay * speed * T - 0.5 * G * T * T, t.z + t.az * speed * T] };
  };
  // 这根管此刻能不能用 (距上一发 ≥ CD 秒)
  const cool = (t, at) => at - t.last >= CD[t.role];
  // 一朵一朵的大弹: 从脚本指定的那一侧 (西 / 东) 的管出膛; 都没空时用另一侧, 再没有就用最久没放的那根
  const pickSide = (role, side, at) => {
    const L = byRole[role] ?? [];
    return L.find((t) => Math.sign(t.x) === side && cool(t, at)) ?? L.find((t) => cool(t, at))
      ?? [...L].sort((a, b) => a.last - b.last).find((t) => Math.sign(t.x) === side) ?? L[0] ?? null;
  };
  // 墙里的一发: 先按「两头窄中间厚」抽一个目标方位 (× spread), 再找离它最近的空管; 都没空时用最久没放的那根
  const pickWall = (role, at, spread) => {
    const L = byRole[role] ?? [];
    const u = Math.random() * 2 - 1, want = SPAN[role] * spread * Math.sign(u) * Math.pow(Math.abs(u), 1.5);
    const sorted = [...L].sort((a, b) => Math.abs(a.baz - want) - Math.abs(b.baz - want));
    return sorted.find((t) => cool(t, at)) ?? [...L].sort((a, b) => a.last - b.last)[0] ?? null;
  };
  // 成排的 (m 发, 第 i 发): 管按方位排好队 (西 → 东), 一对一; 多出来的管跳着用
  const pickRow = (role, i, m, shift = 0) => {
    const L = (byRole[role] ?? []).slice().sort((a, b) => a.baz - b.baz);
    if (!L.length) return null;
    return L[(Math.round((i * (L.length - 1)) / Math.max(1, m - 1)) + shift) % L.length];
  };
  // 地面发射器的脚本项: kind = fx/fw_ground.js 的花型 (fanG 金扇 / fanS 橙扇 / geyser 金喷泉); rate = 那边的出束频率 (150% 密度, 每秒几束)
  // 金喷泉的编号 (烟花 v2.7, 2026-12-01): 清单里原来 geyser2_W 实际在东翼 (6.2, 128)、geyser3_E 在西翼 (−6.2, 116) —— 摆位表混了负坐标又被镜像。
  // 造型重做时编号改成与所在那一侧一致 (geyser2_E / geyser3_W), 这里的三个脚本项跟着改名; 哪一侧、第几秒都没变
  // (geyser1_E / geyser3_W 的位置各挪了不到 1 米, 离孔雀屏架远一点)。
  const emit = (plan, t0, id, kind, dur, wave) => plan.push({ t: +t0.toFixed(3), tb: +t0.toFixed(3), emit: site.emitters.find((e) => e.id === id) ?? null, kind, dur, rate: GROUND_RECIPES[kind].rate, wave });

  function buildPlan(view, st) {
    const plan = [];
    const k = density / 1.5;
    for (const t of tubes) t.last = -99;
    if (st === core.state) emitters.length = 0;   // 真点火: 清掉上一场的发射器 (preview 排在草稿上, 不碰)
    st.sparks = 0;
    st.layout = { site: "gate", k, tubes: tubes.length, fans: 8 };
    // ---- 0 开场: 8 个地面喷泉排成一行 (主路每侧 4 个), 喷 4 秒; 自西向东按 OPEN_ROW 大小相间 ----
    const fans = site.emitters.filter((e) => e.type === "fan").slice().sort((a, b) => a.x - b.x);
    fans.forEach((e, i) => emit(plan, 0, e.id, OPEN_ROW[i % OPEN_ROW.length], 4.0, SEG.open));
    // ---- 1 双朵巨菊: 芯先开 0.35 秒 (同速、早 0.35 秒从旁边的管出膛), 巨菊从同一点盖过它 ----
    const pair = (tbPistil, tbKiku, wave) => {
      for (const side of [-1, 1]) {
        const tk = pickSide("kiku", side, tbKiku - TR.kiku[1]);
        if (!tk) continue;
        const T = rand(TR.kiku);
        const pistil = pickSide("pistil", side, tbPistil - T);
        plan.push(launch(tbKiku, tk, T, "kiku", wave));
        if (pistil) plan.push(launch(tbPistil, pistil, T, "pistil", wave, G * T / Math.sin(pistil.tilt)));   // 同一个竖直速度 → 同高、同时长
      }
    };
    pair(5.4, 5.75, SEG.double);
    // ---- 2 单朵巨菊 (西) + 地面金喷泉 (左右换着喷) ----
    { const tk = pickSide("kiku", -1, 12.75 - TR.kiku[1]), T = tk ? rand(TR.kiku) : 0;
      const tp = pickSide("pistil", -1, 12.4 - T);
      if (tk) plan.push(launch(12.75, tk, T, "kiku", SEG.single));
      if (tk && tp) plan.push(launch(12.4, tp, T, "pistil", SEG.single, G * T / Math.sin(tp.tilt))); }
    emit(plan, 13.7, "geyser1_E", "geyser", 1.3, SEG.single);
    emit(plan, 15.0, "geyser2_E", "geyser", 1.3, SEG.single);
    emit(plan, 16.6, "geyser3_W", "geyser", 1.0, SEG.single);
    // ---- 3 双色牡丹 (西) + 金菊 (东) ----
    for (const [id, side] of [["peony2", -1], ["kikuG", 1]]) {
      const t = pickSide("peony", side, 17.5 - TR.peony[1]);
      if (t) plan.push(launch(17.5, t, rand(TR.peony), id, SEG.color));
    }
    // ---- 4 最大的一朵巨菊 (东) → 中号金菊 (西) ----
    { const t = pickSide("kiku", 1, 20.0 - TR.kiku[1]);
      if (t) plan.push(launch(20.0, t, rand(TR.kiku), "kiku", SEG.big)); }
    { const t = pickSide("peony", -1, 22.5 - TR.peony[1]);
      if (t) plan.push(launch(22.5, t, rand(TR.peony), "kikuG", SEG.big)); }
    // ---- 5 起势: 一朵银柳, 然后金椰束、红星带、银雨一层层加进来 (都往中间收) ----
    { const t = pickWall("yanagi", 24.0 - TR.yanagi[1], 0.2);
      if (t) plan.push(launch(24.0, t, rand(TR.yanagi), "yanagi", SEG.ramp)); }
    for (const [role, recipe, n, t0, t1, sp] of [["brush", "brush", 8, 24.3, 25.0, 0.7], ["reds", "reds", 5, 25.3, 25.8, 0.9], ["srain", "srain", 5, 25.5, 26.0, 0.95]]) {
      for (let i = 0; i < n; i++) {
        const tb = t0 + Math.random() * (t1 - t0), t = pickWall(role, tb - TR[role][1], sp);
        if (t) plan.push(launch(tb, t, rand(TR[role]), recipe, SEG.ramp));
      }
    }
    // ---- 6–9 墙 (27–63): 按频率连着放, 每 0.25 秒结一次账 (频率 × 密度 × 时长, 不足一发的小数留到下一段) ----
    for (const role of ["yanagi", "brush", "reds", "srain"]) {
      let acc = 0;
      for (let t = WALL0; t < WALL1; t += 0.25) {
        acc += piece(RATE[role], t + 0.125) * k * 0.25;
        while (acc >= 1) {
          acc -= 1;
          const tb = t + Math.random() * 0.25, tu = pickWall(role, tb - TR[role][1], role === "brush" ? 0.9 : role === "reds" ? 0.9 : role === "srain" ? 0.95 : 1);
          if (tu) plan.push(launch(tb, tu, rand(TR[role]), role, wallSeg(tb)));
        }
      }
    }
    // 金多的那一段里点缀几发小金菊 / 金菊
    for (const [role, recipe, n, t0, t1, sp] of [["ring", "ring", 2, 29, 36, 0.6], ["peony", "kikuG", 2, 30, 37, 0.7]]) {
      for (let i = 0; i < n; i++) {
        const tb = t0 + Math.random() * (t1 - t0), t = pickWall(role, tb - TR[role][1], sp);
        if (t) plan.push(launch(tb, t, rand(TR[role]), recipe, SEG.wallA));
      }
    }
    // ---- 8 起势 II: 顶上再叠双巨菊 ----
    pair(51.3, 51.65, SEG.rise);
    // ---- 9 高潮: 顶上双巨菊 + 低空一排白闪 (两排错一根管) ----
    pair(58.6, 59.0, SEG.finale);
    for (const [tb, shift] of [[59.8, 0], [61.2, 1]]) {
      for (let i = 0; i < 8; i++) {
        const t = pickRow("wflash", i, 8, shift);
        if (t) plan.push(launch(tb + (i % 2) * 0.12, t, TR.wflash[0], "wflash", SEG.finale));
      }
    }
    // ---- 10 金瀑布 ×9 (成一排) ----
    for (let i = 0; i < 9; i++) {
      const t = pickRow("kamuro", i, 9);
      if (t) plan.push(launch(63.0 + (i % 2) * 0.12, t, rand(TR.kamuro), "kamuro", SEG.kamuro));
    }
    // ---- 11 收尾: 地面金喷泉 ----
    emit(plan, 69.5, "geyser2_E", "geyser", 1.5, SEG.close);
    emit(plan, 70.3, "geyser1_E", "geyser", 1.3, SEG.close);
    st.counts = JP_SEGMENTS.map((_, i) => plan.filter((c) => c.wave === i && !c.emit).length);
    st.emitterCues = plan.filter((c) => c.emit).length;
    return plan.sort((a, b) => a.t - b.t);
  }

  // 脚本表的一项到手: 地面发射器 = 交给 fx/fw_ground.js 点着 (记下句柄; 出束 / 火光 / 烟都在那边走); 其余 = 从这一根管出膛
  function fire(c) {
    if (c.emit) {
      const k = st.layout?.k ?? 1;   // 密度用点火那一刻的值
      const h = fwGround.ignite({ id: c.emit.id, type: c.emit.type, kind: c.kind, x: c.emit.x, z: c.emit.z, dur: c.dur, k });
      if (!h) {
        if (!warned) { warned = true; console.warn(`[fwShowJp] 这个地面发射器点不着 (后面的不再提示): ${c.emit.id} 花型 ${c.kind}`); }
        return false;
      }
      emitters.push({ id: c.emit.id, type: c.emit.type, kind: c.kind, t0: st.t, dur: c.dur, rate: c.rate, k, x: c.emit.x, z: c.emit.z, h });
      return true;
    }
    const t = tubes.find((q) => q.id === c.tube);
    if (!t) return false;
    t.gain = MIX;
    const ok = fireworks.launchTube(t, c.v, c.T, c.recipe, c);   // c 随爆裂事件带回 (onBurst.aid): 取证逐发核对炸点
    if (ok) t.fired++;
    else if (!warned) { warned = true; console.warn(`[fwShowJp] 这一发出膛失败 (后面的不再提示): 管 ${t?.id ?? c.tube} 花型 ${c.recipe}`); }
    return ok;
  }

  // 放映中每帧: 把各地面发射器已出的束数加起来 (取证用; 出束本身在 fx/fw_ground.js 里按它自己的时钟走, 密度倍率点火时已经交给它)
  function tick() {
    let n = 0;
    for (const em of emitters) n += em.h.n;
    st.sparks = n;
  }
  // 脚本放完之后还有发射器在喷 → 先不进收尾; 收尾还要等条带池与地面件里的粒子都熄了 (金瀑布的星体比烟花的星体池活得久)
  function holding() { return emitters.some((em) => st.t < em.t0 + em.dur); }
  function spentExtra() {
    return (!fwTrails || fwTrails.stats().burning === 0) && (!fwGround || fwGround.stats().burning === 0);
  }

  const label = () => `点燃和风大秀 · 密度 ${Math.round(density * 100)}%`;
  return {
    update: core.update,
    trigger: (station) => core.trigger(station),
    prompt: (station) => core.prompt(label(), station),
    at: core.at,
    applySettings,
    state: st,
    // 取证: 只排脚本不点火 (固定场地, 不用给视线)。排在一张草稿上, 不动正在放的那一场; 返回脚本表与各段发数
    preview: () => {
      const draft = {};
      const plan = buildPlan(null, draft);
      return { plan, counts: draft.counts.slice(), emitterCues: draft.emitterCues, layout: { ...draft.layout } };
    },
  };
}
