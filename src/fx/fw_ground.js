// 地面烟花件 (烟花 v2.6, 2026-11-30): 和风大秀「菊」的地面喷泉 (开场的金扇 / 橙扇、中段与收尾的金喷泉) 与大弹的升空亮柱。
// 由第 0 期沙盒对照参考 video/fire2.mp4、经用户三轮定调 (shots/fw_open/boards), 规则如下:
//   ① 颗粒沿直线发散 (用户 2026-11-30: 实际中的颗粒都是直线发散): 火星几乎只受阻尼, 路径就是从喷口出发的射线; 不打卷、不蜿蜒。
//   ② 任何时刻只有一段亮 (与七彩雨帘 / 拖尾花型同一条原理): 每颗粒子只亮头身后一小段走过的路, 再往回是暗的; 喷口上方留一道暗缝。
//   ③ 到尽头就熄, 不往回垂: 速度减到 vDie 就熄 (射程 ≈ (v − vDie) / drag = 「最高处」)。
//   ④ 颗粒感: 一束火星 = 几颗速度略不同的粒子, 亮划再断成一颗颗; 快 = 划长而淡, 慢 = 短而亮 (曝光轨迹)。
//   ⑤ 不画尾梢的亮点端点; 线根根分明。
// 画法: 每颗粒子 / 每根亮柱一条实例化面片带, 位置在顶点着色器里按「初速 + 重力 + 线性阻尼」的解析解求 (阻尼 0 = 抛物线), CPU 只在出生时写一次。
//   自带渲染器, 不动 fx/fw_trails.js (那边的巨菊 / 银柳按「沉积」画, 规则不同, 已单独定调)。
// 另有: 喷口火光 (实例化加色面片) / 地面点光 ×4 (启动时建好, 一盏照一组相邻的喷泉) / 被火光照亮的烟 (实例化半透明面片, 火灭后散掉) /
//   喷泉收尾的白闪余烬 / 大弹的弹头光与升空亮柱 (接在 fireworks.onAscent 上)。
// 接线: fx/fw_show_jp.js 的脚本项到手后调 ignite(); 层序: 星空 (-1) → 这里的烟 (-0.55) → 七彩雨帘的烟尾 (-0.5) → 拖尾带 / 这里的亮划 (-0.2) → 火星 (0) → 火光 (0.05)
import * as THREE from "three";

// ---------- 花型 (长度单位米: 地面件按真实尺寸给, 不走「口径」) ----------
// v 初速 / drag 阻尼率 (1/秒) / g 重力 (米/秒², 只给一点点) / vDie 速度减到这么多就熄 / rate 每秒几束 (150% 密度)
// packet = 一束几颗粒子 / spread = 最慢的一颗是头速的多少 (1 − spread) / jitter = 粒子间的角度抖动 (度)
// half = 扇面最大半张角 (度, 自竖直方向) / thick = 扇面厚度 (度, 扇面法向两侧; 360 = 圆锥)
// dir = [{ w 权重, a [|角| 范围 (度)], v 速度倍率, colAt 变色成数, life [寿命倍率], bright 亮度倍率, wmul 线宽倍率 }]: 缺省 = 整个扇面里铺开 (两侧略密, 那里寿命短)
// col → col2 粒子从出生到熄灭的颜色 (colAt = 活到寿命的几成时变到 col2) / w 芯线宽 (设备像素) / bright 峰值 / glow 喷口火光倍率
// tail [hold, tau, 头部提亮, 头部提亮的时长 (秒)] / win = 每颗粒子亮划的时长上限 (秒)
// nozzle [喷口光晕半径 (米), 芯半径 (米)] / light 地面点光强度 (cd) / smoke 每秒出几团烟
export const GROUND_RECIPES = {
  fanG: {   // 金扇 (开场一排里的大扇): 中间一束近乎竖直的白划 + 两侧翻出去的两翼 (参考 4.0s 的大扇); 高度倍率 2 时约 7.2 米
    name: "金扇", half: 44, thick: 10, v: 10.0, drag: 2.4, g: 0.6, vDie: 1.4, rate: 150, packet: 5, spread: 0.26, jitter: 2.2,
    dir: [{ w: 0.62, a: [0, 24], v: 1.0, colAt: 0.9 }, { w: 0.38, a: [25, 42], v: 0.58, colAt: 0.5, life: [0.85, 1.0], bright: 0.7, wmul: 0.85 }],
    win: 0.08, col: "#FFF4E0", col2: "#FFB870", colAt: 0.9, w: 1.0, bright: 2.2, tail: [0.03, 0.035, 1.3, 0.022],
    nozzle: [1.0, 0.14], light: 30, smoke: 15,
  },
  fanS: {   // 橙扇 (开场一排里的小扇): 又宽又低, 细而暗的长橙线 (参考 4.5s 左侧那一组)
    name: "橙扇", half: 62, thick: 14, v: 7.2, drag: 2.4, g: 0.6, vDie: 1.4, rate: 72, packet: 4, spread: 0.26, jitter: 2.4, win: 0.3, glow: 0.4,
    col: "#FFB050", col2: "#FF7A28", colAt: 0.55, w: 0.8, bright: 1.15, tail: [0.04, 0.1, 1.25, 0.02],
    nozzle: [0.6, 0.09], light: 18, smoke: 12,
  },
  geyser: { // 金喷泉 (12.4 秒那朵巨菊旁边的地面喷柱, 收尾也用): 窄圆锥, 喷得高
    name: "金喷泉", half: 11, thick: 360, v: 19.5, drag: 2.4, g: 0.6, vDie: 1.4, rate: 120, packet: 4, spread: 0.2, jitter: 2.0,
    col: "#FFF4E0", col2: "#FFB060", colAt: 0.85, w: 1.4, bright: 2.3, tail: [0.03, 0.035, 1.3, 0.022],
    nozzle: [1.2, 0.17], light: 40, smoke: 22,
  },
};
export const GROUND_RECIPE_NAME = Object.fromEntries(Object.entries(GROUND_RECIPES).map(([k, v]) => [k, v.name]));

// 全局观感
export const GROUND_DEFAULTS = {
  height: 2.0,      // 扇面高度倍率 (速度与重力同比缩放 → 轨迹是 1 倍时的相似形; 用户 2026-11-30: 再高一些, 1.5 或 2 倍 → 选了 2 倍)
  win: 0.06,        // 每颗粒子亮划的时长上限 (秒; 花型可以另给)
  bead: 0.11,       // 亮划断成颗粒: 路上每隔这么多米一颗 (米, 乘高度倍率)
  beadA: 0.6,       // 颗粒之间最暗到几成 (0 = 实心线)
  litRef: 4.0,      // 亮度按速度反比的参考速度 (米/秒)
  litLo: 0.62, litHi: 1.9,   // 按速度变亮的下限 / 上限
  halo: 0.22,       // 光晕占线能量的比例 (没开辉光时全靠它出「发光」的观感)
  s0: 0.03,         // 出喷口最初这么久的路不画 (喷口那一团交给喷口火光, 上面留一道暗缝)
  lights: 4,        // 地面点光的盏数 (常驻场景, 每盏都占所有受光材质的开销: 4K@DPR2 实测 4 盏 +0.3ms / 12 盏 +0.7ms)
  twinkle: 16,      // 喷泉收尾的白闪余烬颗数
  // 升空亮柱: 一根细而亮的白芯 + 两根宽而淡的金晕; 亮区跟着弹头走 (头身后 hold 秒全亮, 之后按 tau 变暗)
  tracer: { w: 2.2, bright: 3.0, haloW: 9, haloBright: 0.22, hold: 0.35, tau: 0.75, col: "#FFFFFF", col2: "#FFD98A", haloCol: "#FFD9A0", haloCol2: "#FFC070", meander: 0.07 },
  // 烟: 升速 (米/秒) / 阻尼 / 漂移 (米/秒, x 东 / z 南) / 没被照到的灰色 / 被火光照亮的琥珀色 (线性)
  smoke: { rise: 0.62, drag: 0.9, wind: [1.0, 0.15], gray: [0.013, 0.013, 0.014], amber: [0.24, 0.105, 0.008], alpha: 0.34 },
};
// 清单里的地面发射器的管口高 (model/gate_launchers/gate_launchers.py: b_fan 噴筒 / b_geyser 泉筒)
export const NOZZLE_Y = { fan: 0.68, geyser: 1.10 };
// 发射器的包络: 起势 (0.45 秒内长满) / 收尾 (最后 0.8 秒稀下去); 出束频率 = rate × k × (0.3 + 0.7 × env)
export function groundEnvelope(age, rem) {
  return smooth(0, 0.45, age) * (0.22 + 0.78 * smooth(0, 0.8, rem));
}
const rad = (d) => (d * Math.PI) / 180;
function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
// 只受阻尼时速度减到 vDie 的时刻 = 粒子的寿命
const dieTime = (v0, kd, vDie) => (v0 > vDie && kd > 1e-4 ? Math.log(v0 / vDie) / kd : 0.5);

// ---------- 面片带: 每颗粒子 / 每根亮柱一条实例 ----------
const NP = 32768;     // 池 (环形): 同屏的峰值不高 (开场 8 个喷泉约 5100 条, 200% 密度约 6900 条), 但环是按「累计出了多少条」绕的 —— 开场 200% 密度 6 秒里要出 2.1 万条,
                     //   池 16384 时 4.7 秒就绕回头, 把最早出生、要活 5 秒多的升空亮柱提前覆写 (验收 F1 抓到: 溢出 6 次); 32768 + 遇到活着的槽位往后找, stats().overflow 应为 0
const SEG = 24;       // 每条面片带的段数 (靠头那一端密)
const WRAP = 4096;    // 着色器里的时间基准绕回周期 (秒): float32 在 4096 秒内分辨率 0.24ms; 每 68 分钟绕回一次
const VERT = /* glsl */ `
  attribute vec3 aP0;      // 喷口 / 管口
  attribute vec3 aV0;      // 初速 (米/秒)
  attribute vec4 aT;       // 出生时刻 (绕回) / 寿命 / 芯线宽 (设备像素) / (未用)
  attribute vec4 aSim;     // 阻尼率 / 重力 / (未用) / (未用)
  attribute vec3 aCol;     // 出生时的颜色 (线性)
  attribute vec3 aCol2;    // 熄灭前的颜色 (线性)
  attribute vec4 aOpt;     // (未用) / 亮划时长的上限 (秒, 99 = 不限) / 头部提亮 / 头部提亮的时长
  attribute vec4 aTail;    // hold / tau / 峰值 / 亮度随机 (0.75–1.25, 兼作颗粒的相位)
  attribute float aLit;    // 亮度按速度反比的参考速度 (米/秒); 0 = 不变
  attribute float aColAt;  // 颜色从 col 变到 col2 的时刻: > 0 = 寿命的这个成数 (按粒子年龄变色); < 0 = 头身后这么多秒 (亮柱用)
  uniform float uNow, uPx, uSigmaMin, uHaloMin, uS0, uLitLo, uLitHi, uBead;
  varying float vSide, vSc, vAP, vFade, vPeak, vLit, vHead, vHT, vRamp, vBead;
  varying vec3 vCol, vCol2;
  void main() {
    float age = uNow - aT.x;
    if (age < -2048.0) age += ${WRAP}.0;
    float life = aT.y;
    if (age < uS0 || age > life + aTail.x + 5.0 * aTail.y) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // 还没出生 (或刚出喷口、还没飞完 uS0 秒) / 已经消失: 顶点推到裁剪空间外
      vSide = 0.0; vSc = 1.0; vAP = 9.0; vFade = 0.0; vPeak = 0.0; vLit = 0.0; vHead = 0.0; vHT = 1.0; vRamp = 1.0; vBead = 1.0; vCol = vec3(0.0); vCol2 = vec3(0.0);
      return;
    }
    float s1 = min(age, life);                         // 粒子此刻在路径上的时刻 (熄后亮划不再延长)
    float win = min(aOpt.y, aTail.x + 5.0 * aTail.y);  // 面片带只铺头身后的一小段 (任何时刻只有这一段是亮的)
    float s = mix(max(s1 - win, uS0), s1, position.x); // 这一点是粒子在第几秒走过的
    // 轨迹 (三个方向都受线性阻尼, 竖直方向再有重力): e = ∫e^(-kt) = (1 − e^(-ks))/k, q = e^(-ks), drop = ∫(s−t)e^(-kt) = (s − e)/k
    //   p = p0 + v0·e − (0, g·drop, 0);  v = v0·q − (0, g·e, 0)。  k 很小时按泰勒展开 (k = 0 即抛物线: e = s, drop = s²/2)
    float kd = aSim.x, x = kd * s;
    float e, q, drop;
    if (x < 1e-3) { q = 1.0 - x; e = s * (1.0 - x * 0.5 + x * x / 6.0); drop = s * s * (0.5 - x / 6.0 + x * x / 24.0); }
    else { q = exp(-x); e = (1.0 - q) / kd; drop = (s - e) / kd; }
    vec3 wp = aP0 + aV0 * e; wp.y -= aSim.y * drop;
    vec3 vel = aV0 * q; vel.y -= aSim.y * e;
    vec4 vp = viewMatrix * vec4(wp, 1.0);
    vec3 tv = (viewMatrix * vec4(vel, 0.0)).xyz;
    vec2 nrm = cross(tv, vp.xyz).xy;                   // 横向 = 同时垂直于速度和视线的方向
    float nl = length(nrm);
    nrm = nl > 1e-9 ? nrm / nl : vec2(1.0, 0.0);
    float wpx = max(-vp.z, 0.5) * uPx;                 // 1 个设备像素在这个距离上的世界长度
    float sp = length(vel);
    vLit = aLit > 0.0 ? clamp(aLit / max(sp, 1e-3), uLitLo, uLitHi) : 1.0;   // 快 = 划长而淡, 慢 = 短而亮 (曝光轨迹的能量摊在走过的长度上)
    float fw = aT.z * sqrt(vLit);                      // 慢的粒子线也粗一点
    float sc = max(fw / 2.355, uSigmaMin);             // 芯的截面标准差 (不细过 uSigmaMin: 再细画不出抗锯齿的线, 按能量守恒降峰值)
    float sh = max(sc * 2.6, uHaloMin);                // 光晕的截面标准差 (芯的 2.6 倍)
    vp.xy += nrm * (position.y * (2.2 * sh * wpx));
    vSide = position.y; vSc = sc / sh;
    vAP = age - s;                                     // 粒子走过多久
    vFade = vAP < aTail.x ? 1.0 : exp(-(vAP - aTail.x) / aTail.y);   // 头身后 hold 秒全亮, 之后按 tau 变暗, 没有底线
    vFade *= smoothstep(-0.04, 0.14, wp.y);            // 落到地面以下的粒子熄掉 (这一头渐隐, 不会穿进地里)
    vPeak = aTail.z * aTail.w * (fw / 2.355) / sc;     // 峰值: 线宽 × 亮度守恒
    vHead = aOpt.z; vHT = aOpt.w;
    vBead = 0.5 + 0.5 * cos(6.2832 * length(aV0) * e / uBead + fract(aTail.w * 3.77) * 6.2832);   // 颗粒的相位: 按走过的路程, 固定在路上
    vRamp = aColAt > 0.0 ? clamp(s / life / aColAt, 0.0, 1.0) : clamp(vAP / max(-aColAt, 1e-3), 0.0, 1.0);
    vCol = aCol; vCol2 = aCol2;
    gl_Position = projectionMatrix * vp;
  }
`;
const FRAG = /* glsl */ `
  uniform float uHalo, uBright, uBeadA;
  varying float vSide, vSc, vAP, vFade, vPeak, vLit, vHead, vHT, vRamp, vBead;
  varying vec3 vCol, vCol2;
  void main() {
    float x = abs(vSide) * 2.2;                        // 0 中线 .. 2.2 光晕的标准差
    float core = exp(-0.5 * x * x / (vSc * vSc));
    float halo = exp(-0.5 * x * x);
    float prof = core * (1.0 - uHalo) + halo * uHalo * vSc;   // 光晕更宽, 峰值按能量守恒降下去
    vec3 col = mix(vCol, vCol2, vRamp * vRamp * (3.0 - 2.0 * vRamp));   // 出膛时白热, 越老越冷 → 金 → 橙
    float grain = 1.0 - uBeadA * (1.0 - pow(vBead, 1.6));   // 颗粒感: 亮划不是实心线, 是一颗颗
    float a = prof * vPeak * vFade * vLit * (1.0 + vHead * exp(-vAP / vHT)) * grain * uBright;
    if (a < 0.0006) discard;
    gl_FragColor = vec4(col * a, 1.0);                 // 纯加色 (混合 One/One)
  }
`;

function makeStrands(scene, T) {
  const uni = {
    uNow: { value: 0 }, uPx: { value: 0.001 }, uSigmaMin: { value: 0.45 }, uHaloMin: { value: 1.0 }, uHalo: { value: T.halo }, uBright: { value: 1 },
    uS0: { value: T.s0 }, uLitLo: { value: T.litLo }, uLitHi: { value: T.litHi }, uBead: { value: T.bead * T.height }, uBeadA: { value: T.beadA },
  };
  // 基准几何: position.x = 段内参数 (0..1; 靠头那一端密), position.y = 横向 (-1 / +1)
  const pos = [], idx = [];
  for (let j = 0; j <= SEG; j++) { const u = 1 - Math.pow(1 - j / SEG, 1.5); pos.push(u, -1, 0, u, 1, 0); }
  for (let j = 0; j < SEG; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.instanceCount = 0;
  const A = { aP0: new Float32Array(NP * 3), aV0: new Float32Array(NP * 3), aT: new Float32Array(NP * 4), aSim: new Float32Array(NP * 4),
    aCol: new Float32Array(NP * 3), aCol2: new Float32Array(NP * 3), aOpt: new Float32Array(NP * 4), aTail: new Float32Array(NP * 4), aLit: new Float32Array(NP), aColAt: new Float32Array(NP) };
  const SIZE = { aP0: 3, aV0: 3, aT: 4, aSim: 4, aCol: 3, aCol2: 3, aOpt: 4, aTail: 4, aLit: 1, aColAt: 1 };
  const attrs = {};
  for (const [nm, arr] of Object.entries(A)) { const at = new THREE.InstancedBufferAttribute(arr, SIZE[nm]); at.setUsage(THREE.DynamicDrawUsage); attrs[nm] = at; geo.setAttribute(nm, at); }
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: uni, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -0.2;   // 与拖尾带同一层 (都是加色, 先后无关): 烟 (-0.55 / -0.5) 之上、火星 (0) 之下
  mesh.visible = false;
  scene.add(mesh);

  let cur = 0, total = 0, overflow = 0, busyUntil = -1, nowFull = 0;
  const dirty = [];
  const born = new Float64Array(NP);       // 出生时刻 (不绕回; CPU 判存活用)
  const lifeA = new Float32Array(NP), holdA = new Float32Array(NP), tauA = new Float32Array(NP);
  const kindA = new Uint8Array(NP);        // 0 = 地面件的粒子 / 1 = 升空亮柱 (取证用)
  const colCache = {};
  const lin = (h) => colCache[h] ?? (colCache[h] = new THREE.Color(h));
  const aliveAt = (i, t = nowFull) => born[i] + lifeA[i] + holdA[i] + 5 * tauA[i] > t;   // 还没消失 (含尾)

  return {
    uni, mesh, geo, attrs, born, lifeA, kindA,
    get now() { return nowFull; },
    // 一条: { x, y, z, vx, vy, vz, life, drag (0 = 抛物线), g, w, bright, col, col2, colAt, hold, tau, head, headT, lit, winCap, kind, t }
    spawn(e) {
      let j = cur;
      if (aliveAt(j)) {   // 环形的下一格还活着 (寿命长的亮柱挡在路上) → 往后找空位; 扫完一整圈都活着 = 池子真满, 才覆写
        let n = 0;
        do { j = (j + 1) % NP; n++; } while (aliveAt(j) && n < NP);
        if (aliveAt(j)) overflow++;
      }
      cur = (j + 1) % NP; total++;
      const t0 = Number.isFinite(e.t) ? e.t : nowFull;
      A.aP0[j * 3] = e.x; A.aP0[j * 3 + 1] = e.y; A.aP0[j * 3 + 2] = e.z;
      A.aV0[j * 3] = e.vx; A.aV0[j * 3 + 1] = e.vy; A.aV0[j * 3 + 2] = e.vz;
      A.aT[j * 4] = t0 % WRAP; A.aT[j * 4 + 1] = e.life; A.aT[j * 4 + 2] = e.w; A.aT[j * 4 + 3] = 0;
      A.aSim[j * 4] = e.drag ?? 0; A.aSim[j * 4 + 1] = e.g; A.aSim[j * 4 + 2] = 0; A.aSim[j * 4 + 3] = 0;
      const c = lin(e.col), c2 = lin(e.col2 ?? e.col);
      A.aCol[j * 3] = c.r; A.aCol[j * 3 + 1] = c.g; A.aCol[j * 3 + 2] = c.b;
      A.aCol2[j * 3] = c2.r; A.aCol2[j * 3 + 1] = c2.g; A.aCol2[j * 3 + 2] = c2.b;
      A.aOpt[j * 4] = 0; A.aOpt[j * 4 + 1] = e.winCap ?? 99; A.aOpt[j * 4 + 2] = e.head ?? 0; A.aOpt[j * 4 + 3] = e.headT ?? 0.1;
      A.aTail[j * 4] = e.hold ?? 0.1; A.aTail[j * 4 + 1] = e.tau ?? 0.3; A.aTail[j * 4 + 2] = e.bright ?? 1; A.aTail[j * 4 + 3] = 0.75 + Math.random() * 0.5;
      A.aLit[j] = e.lit ?? 0; A.aColAt[j] = e.colAt ?? -0.3;
      born[j] = t0; lifeA[j] = e.life; holdA[j] = e.hold ?? 0.1; tauA[j] = e.tau ?? 0.3; kindA[j] = e.kind === "tracer" ? 1 : 0;
      busyUntil = Math.max(busyUntil, t0 + e.life + 5 * (e.tau ?? 0.3) + (e.hold ?? 0.1));
      dirty.push(j);
      return j;
    },
    present(elapsed, camera, renderer) {
      nowFull = elapsed;
      if (total === 0 || elapsed > busyUntil) {   // 全部消失: 池子从头紧凑排
        mesh.visible = false; geo.instanceCount = 0; cur = 0; total = 0; busyUntil = -1; dirty.length = 0; return;
      }
      uni.uNow.value = elapsed % WRAP;
      if (camera && renderer) uni.uPx.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, renderer.domElement.height);   // 1 / 焦距 (设备像素)
      geo.instanceCount = Math.min(total, NP);
      mesh.visible = true;
      if (dirty.length) {          // 只上传新出生的条带 (连续下标并成段)
        dirty.sort((a, b) => a - b);
        const runs = [];
        for (const q of dirty) { const l = runs[runs.length - 1]; if (l && q === l[0] + l[1]) l[1]++; else runs.push([q, 1]); }
        dirty.length = 0;
        for (const at of Object.values(attrs)) {
          at.clearUpdateRanges();
          for (const [s, n] of runs) at.addUpdateRange(s * at.itemSize, n * at.itemSize);
          at.needsUpdate = true;
        }
      }
    },
    // 取证: 把池里的实例属性整份重传 (手动时钟一次推很多步时用 —— 每帧的局部上传只认上次 present 之后出生的条带)
    flush() { for (const at of Object.values(attrs)) { at.clearUpdateRanges(); at.needsUpdate = true; } },
    clear() {   // 取证用: 池子清空后每个槽位都要算「已消失」—— 不清掉旧数据的话, 下面 spawn 的「下一格还活着就往后找」会把新的条带排到 instanceCount 之外 (画不出来)
      total = 0; cur = 0; busyUntil = -1; dirty.length = 0; geo.instanceCount = 0; mesh.visible = false;
      lifeA.fill(0); holdA.fill(0); tauA.fill(0);
    },
    // alive = 还在场的条带, burning = 粒子还亮着的
    stats(t = nowFull) {
      let alive = 0, burning = 0;
      for (let i = 0; i < Math.min(total, NP); i++) {
        if (born[i] > t || t >= born[i] + lifeA[i] + holdA[i] + 5 * tauA[i]) continue;
        alive++; if (t < born[i] + lifeA[i]) burning++;
      }
      return { alive, burning, spawned: total, overflow, cap: NP, inst: geo.instanceCount };
    },
    // 取证: 在场条带的原始数据 —— 轨迹: e = (1 − e^(−drag·s))/drag (drag = 0 时 e = s), x = x0 + vx·e, y = y0 + vy·e − g·(s − e)/drag
    strands(t = nowFull) {
      const out = [], high = Math.min(total, NP);
      for (let i = 0; i < high; i++) {
        if (born[i] > t || t >= born[i] + lifeA[i] + holdA[i] + 5 * tauA[i]) continue;
        out.push({ i, kind: kindA[i] ? "tracer" : "particle", age: +(t - born[i]).toFixed(4), life: +lifeA[i].toFixed(4), w: +A.aT[i * 4 + 2].toFixed(3),
          x: A.aP0[i * 3], y: A.aP0[i * 3 + 1], z: A.aP0[i * 3 + 2], vx: +A.aV0[i * 3].toFixed(4), vy: +A.aV0[i * 3 + 1].toFixed(4), vz: +A.aV0[i * 3 + 2].toFixed(4),
          drag: A.aSim[i * 4], g: +A.aSim[i * 4 + 1].toFixed(4), hold: holdA[i], tau: +tauA[i].toFixed(4), winCap: +A.aOpt[i * 4 + 1].toFixed(3) });
      }
      return out;
    },
  };
}

// ---------- 喷口火光 + 弹头光 + 白闪余烬: 实例化的加色面片 (每帧在 CPU 上重排, 几十个) ----------
const GLOW_VERT = /* glsl */ `
  attribute vec3 aPos; attribute vec3 aPar;   // aPar = 光晕半径 (米) / 芯半径 (米) / 芯的锐度
  attribute vec2 aInt;                        // 光晕强度 / 芯强度
  attribute vec3 aCol;                        // 光晕的颜色 (线性); 芯 = 推向白热
  uniform float uPx, uBright;
  varying vec2 vUv; varying vec3 vPar; varying vec2 vInt; varying vec3 vCol;
  void main() {
    vec4 vp = viewMatrix * vec4(aPos, 1.0);
    float r = max(aPar.x, 5.0 * max(-vp.z, 0.5) * uPx);
    vp.xy += position.xy * r;
    vUv = position.xy * 2.0; vPar = vec3(aPar.y / r, aPar.z, 1.0); vInt = aInt * uBright; vCol = aCol;
    gl_Position = projectionMatrix * vp;
  }
`;
const GLOW_FRAG = /* glsl */ `
  varying vec2 vUv; varying vec3 vPar; varying vec2 vInt; varying vec3 vCol;
  void main() {
    float r2 = dot(vUv, vUv);                               // 0 中心 .. 1 边
    float glow = exp(-r2 * 3.2);
    float core = exp(-r2 * vPar.y / max(vPar.x * vPar.x, 1e-5));
    vec3 hot = mix(vCol, vec3(1.0, 0.98, 0.94), 0.8);
    gl_FragColor = vec4(vCol * glow * vInt.x + hot * core * vInt.y, 1.0);
  }
`;
const GMAX = 256;
function makeGlows(scene) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1));
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  geo.instanceCount = 0;
  const mk = (n) => { const at = new THREE.InstancedBufferAttribute(new Float32Array(GMAX * n), n); at.setUsage(THREE.DynamicDrawUsage); return at; };
  const aPos = mk(3), aPar = mk(3), aInt = mk(2), aCol = mk(3);
  geo.setAttribute("aPos", aPos); geo.setAttribute("aPar", aPar); geo.setAttribute("aInt", aInt); geo.setAttribute("aCol", aCol);
  const uni = { uPx: { value: 0.001 }, uBright: { value: 1 } };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: uni, vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 0.05;   // 画在火星之上 (喷口是最亮的东西)
  mesh.visible = false;
  scene.add(mesh);
  const _c = new THREE.Color();
  return {
    uni, mesh,
    // list = [{ x, y, z, r (光晕半径 米), core (芯半径 米), sharp, glow (光晕强度), intensity (芯强度), color }]: 全量重写
    write(list) {
      const n = Math.min(list.length, GMAX);
      geo.instanceCount = n; mesh.visible = n > 0;
      for (let i = 0; i < n; i++) {
        const g = list[i]; _c.set(g.color);
        aPos.set([g.x, g.y, g.z], i * 3); aPar.set([g.r, g.core, g.sharp], i * 3); aInt.set([g.glow, g.intensity], i * 2); aCol.set([_c.r, _c.g, _c.b], i * 3);
      }
      for (const at of [aPos, aPar, aInt, aCol]) { at.clearUpdateRanges(); if (n) at.addUpdateRange(0, n * at.itemSize); at.needsUpdate = true; }
    },
  };
}

// ---------- 被火光照亮的烟: 实例化的半透明面片 (普通混合, 画在亮划之前) ----------
const SMAX = 1024;
// 可平铺的 fbm 噪声贴图 (128²): 打散烟的均匀感
function makeNoise() {
  const N = 128, data = new Uint8Array(N * N * 4);
  const hash = (x, y, p) => { let h = (x % p) * 374761393 + (y % p) * 668265263; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const sm = (t) => t * t * (3 - 2 * t);
  const val = new Float32Array(N * N);
  for (const [p, w] of [[4, 0.5], [8, 0.25], [16, 0.125], [32, 0.0625], [64, 0.03125]]) {
    for (let y = 0; y < N; y++) {
      const fy = (y * p) / N, y0 = Math.floor(fy), ty = sm(fy - y0);
      for (let x = 0; x < N; x++) {
        const fx = (x * p) / N, x0 = Math.floor(fx), tx = sm(fx - x0);
        const a = hash(x0, y0, p), b = hash(x0 + 1, y0, p), c = hash(x0, y0 + 1, p), d = hash(x0 + 1, y0 + 1, p);
        val[y * N + x] += w * ((a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty);
      }
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of val) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < N * N; i++) { const b = Math.round(((val[i] - lo) / (hi - lo)) * 255); data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = b; data[i * 4 + 3] = 255; }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.needsUpdate = true;
  return tex;
}
const SMOKE_VERT = /* glsl */ `
  attribute vec3 aPos; attribute vec4 aPar;   // aPar = 半径 (米) / 旋转角 / 噪声缩放 / 种子
  attribute vec3 aCol;                        // 预乘后的颜色
  attribute float aA;                         // 中心不透明度
  uniform float uPx;
  varying vec2 vUv; varying vec4 vPar; varying vec3 vCol; varying float vA;
  void main() {
    vec4 vp = viewMatrix * vec4(aPos, 1.0);
    float r = max(aPar.x, 3.0 * max(-vp.z, 0.5) * uPx);
    vp.xy += position.xy * r;
    vUv = position.xy; vPar = aPar; vCol = aCol; vA = aA;
    gl_Position = projectionMatrix * vp;
  }
`;
const SMOKE_FRAG = /* glsl */ `
  uniform sampler2D uNoise; uniform float uNow;
  varying vec2 vUv; varying vec4 vPar; varying vec3 vCol; varying float vA;
  void main() {
    float c = cos(vPar.y), s = sin(vPar.y);
    vec2 p = mat2(c, -s, s, c) * vUv;
    float r2 = dot(p, p) * 4.0;
    vec2 sc = vec2(vPar.z, vPar.z * 0.37) + vec2(vPar.w * 3.1, vPar.w * 1.7);
    float n1 = texture2D(uNoise, p * vPar.z * 1.3 + sc + vec2(uNow * 0.004, 0.0)).r;
    float n2 = texture2D(uNoise, p * vPar.z * 3.6 + sc.yx * 0.73).r;
    float dens = (1.0 - smoothstep(0.2, 1.0, r2)) * smoothstep(0.10, 0.74, n1 * 0.72 + n2 * 0.28) * (0.45 + 0.75 * n2);
    gl_FragColor = vec4(vCol * dens, dens * vA);   // 预乘 alpha
  }
`;
function makeSmoke(scene) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1));
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  geo.instanceCount = 0;
  const mk = (n) => { const at = new THREE.InstancedBufferAttribute(new Float32Array(SMAX * n), n); at.setUsage(THREE.DynamicDrawUsage); return at; };
  const aPos = mk(3), aPar = mk(4), aCol = mk(3), aA = mk(1);
  geo.setAttribute("aPos", aPos); geo.setAttribute("aPar", aPar); geo.setAttribute("aCol", aCol); geo.setAttribute("aA", aA);
  const uni = { uPx: { value: 0.001 }, uNow: { value: 0 }, uNoise: { value: makeNoise() } };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: uni, vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG, transparent: true, depthWrite: false, premultipliedAlpha: true,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -0.55;   // 星空 (-1) → 这里的烟 (-0.55) → 七彩雨帘的烟尾 (-0.5) → 拖尾带 / 亮划 (-0.2) → 火星 (0)
  mesh.visible = false;
  scene.add(mesh);
  const puffs = [];   // { x, y, z, vx, vy, vz, t0, life, r0, grow, seed, home }
  return {
    uni, mesh, puffs,
    // 每帧: 按 (灯 = 各处火光) 重排全部在场的烟并上传。lit = [{ x, y, z, on, warm (1 = 琥珀色的火光, 0 = 金白的弹头) }]
    write(now, camera, renderer, lit, P, amount) {
      uni.uNow.value = now % 1000;
      if (camera && renderer) uni.uPx.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, renderer.domElement.height);
      let n = 0;
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i], a = now - p.t0;
        let fade = 1;
        if (p.home && p.home.offAt !== undefined) fade = 1 - smooth(p.home.offAt + 0.25, p.home.offAt + 1.7, now);   // 火灭了: 烟失去照明, 1.5 秒内散掉
        if (a > p.life || fade <= 0.002) { puffs.splice(i, 1); continue; }
        if (a < 0 || n >= SMAX) continue;
        const e = (1 - Math.exp(-P.drag * a)) / P.drag;
        const x = p.x + p.vx * e + P.wind[0] * a, y = p.y + p.vy * e + P.rise * (a - e), z = p.z + p.vz * e + P.wind[1] * a;
        const r = (p.r0 + p.grow * Math.sqrt(a)) * (1 + 0.9 * (1 - fade));   // 散的时候胀大
        const env = smooth(0, 0.45, a) * (1 - smooth(p.life * 0.45, p.life, a)) * fade;
        let L = 0, W = 0;
        for (const f of lit) {   // 被火光照亮: 离喷口越高暗得越快
          if (f.on <= 0.001) continue;
          const dx = x - f.x, dy = (y - f.y) * 1.9, dz = z - f.z;
          const q = f.on / (1 + (dx * dx + dy * dy + dz * dz) / 2.8);
          L += q * f.warm; W += q * (1 - f.warm);
        }
        const al = P.alpha * env * amount;   // 中心不透明度; 颜色预乘它
        aPos.set([x, y, z], n * 3); aPar.set([r, p.seed * 6.28 + a * 0.12, 1.3 + p.seed, p.seed * 7.0], n * 4);
        aCol.set([(P.gray[0] + P.amber[0] * L + 0.16 * W) * al, (P.gray[1] + P.amber[1] * L + 0.15 * W) * al, (P.gray[2] + P.amber[2] * L + 0.13 * W) * al], n * 3);
        aA.setX(al, n);
        n++;
      }
      geo.instanceCount = n; mesh.visible = n > 0;
      for (const at of [aPos, aPar, aCol, aA]) { at.clearUpdateRanges(); if (n) at.addUpdateRange(0, n * at.itemSize); at.needsUpdate = true; }
      return n;
    },
  };
}

// ---------- 总装 ----------
// scene / camera / renderer: 与其它 fx 同口径。tune / recipes: 覆盖默认观感 / 花型 (取证与沙盒用)
export function createFireworkGround(scene, { camera, renderer, tune, recipes } = {}) {
  const T = { ...GROUND_DEFAULTS, ...(tune ?? {}) };
  const REC = {};
  for (const [id, r] of Object.entries(GROUND_RECIPES)) REC[id] = { ...r, ...(recipes?.[id] ?? {}) };
  const recIds = Object.keys(REC);
  const S = makeStrands(scene, T);
  const G = makeGlows(scene);
  const SM = makeSmoke(scene);
  // 地面点光: 必须在这里 (启动时) 建好 —— 运行时往场景里加灯会让所有受光材质重编译, 卡几秒一帧。常驻场景, 不点火时强度为 0
  const lights = [];
  for (let i = 0; i < Math.max(0, Math.round(T.lights)); i++) { const l = new THREE.PointLight("#FFB070", 0, 20, 2); scene.add(l); lights.push(l); }
  const emitters = [];    // 点着的地面发射器 { id, type, kind, K, x, y, z, t0, dur, k, rate, n (已出的束数), particles, env, on, spd, acc, sAcc, phase, hadOn, offAt, tw }
  const heads = [];       // 带亮柱的在飞壳体 { x, y, z, vx, vy, vz, t0, T, acc }
  const twinkles = [];    // 喷泉收尾的白闪余烬 { x, y, z, t0, life, f, ph, vy }
  let now = 0, packets = 0, particles = 0, tracers = 0, smokeK = 1, brightK = 1;
  const SHELL_G = 7.5;    // 与 fireworks.js 的 SHELL_G 一致 (弹头位置取闭式解)
  const TR = T.tracer, P = T.smoke;

  // 一束火星 = 几颗速度略不同的粒子 (颗粒感 + 「一段」): 一路走直线, 速度减到 vDie 就熄。ray = [与竖直的夹角 (度), 扇面法向的偏角 (度)]: 取证时让这一束走指定的射线
  function packet(f, tNow, ray) {
    const K = f.K, half = rad(K.half), cone = K.thick >= 360;
    const sc = T.height * f.spd;   // 高度倍率: 速度与重力同比 → 轨迹是 1 倍时的相似形
    const u = Math.random() * 2 - 1;
    let grp = null;
    if (!ray && K.dir) {   // 按权重抽一组角度
      let r = Math.random() * K.dir.reduce((a, g) => a + g.w, 0);
      for (const g of K.dir) { if ((r -= g.w) <= 0) { grp = g; break; } }
      grp ??= K.dir[0];
    }
    const mag = ray ? rad(ray[0]) : grp ? rad(grp.a[0] + Math.random() * (grp.a[1] - grp.a[0])) : cone ? half * Math.sqrt(Math.random()) : half * Math.pow(Math.abs(u), 0.72);
    const th0 = ray || cone ? mag : Math.sign(u) * mag, sv = grp ? grp.v : 1, lf = grp?.life ?? [0.9, 1.1], gb = grp?.bright ?? 1, gw = grp?.wmul ?? 1;
    const n = f.single ? 1 : Math.max(1, Math.round(K.packet ?? 1)), jit = rad(K.jitter ?? 0) * 0.5, vDie = K.vDie ?? 1.4;   // single (取证): 每束只出 1 颗
    const ph0 = ray ? rad(ray[1]) : cone ? Math.random() * Math.PI * 2 : (Math.random() * 2 - 1) * rad(K.thick) * 0.5;
    for (let i = 0; i < n; i++) {
      const sp = K.v * sc * sv * (0.92 + Math.random() * 0.16) * (1 - (K.spread ?? 0) * Math.pow(i / Math.max(1, n - 1), 1.3) * (0.8 + Math.random() * 0.4));
      const th = th0 + (Math.random() - 0.5) * jit * 2, ph = ray ? ph0 : ph0;
      S.spawn({
        x: f.x, y: f.y, z: f.z,
        vx: Math.sin(th) * Math.cos(ph) * sp, vy: Math.cos(th) * sp, vz: Math.sin(th) * Math.sin(ph) * sp,
        life: dieTime(sp, K.drag, vDie) * (lf[0] + Math.random() * (lf[1] - lf[0])),
        drag: K.drag, g: K.g * sc, w: K.w * gw, bright: K.bright * gb, col: K.col, col2: K.col2, colAt: grp?.colAt ?? K.colAt,
        hold: K.tail[0], tau: K.tail[1], head: K.tail[2], headT: K.tail[3], lit: T.litRef, winCap: K.win ?? T.win, kind: "particle", t: tNow,
      });
      particles++;
    }
    f.n++; packets++;
  }

  function update(dt, elapsed) {
    now = elapsed;
    S.present(elapsed, camera, renderer);
    const list = [], lit = [], litF = [];
    for (let i = emitters.length - 1; i >= 0; i--) {
      const f = emitters[i], K = f.K, age = now - f.t0, end = f.t0 + f.dur, rem = end - now;
      if (now > end + 9) { emitters.splice(i, 1); continue; }   // 烟也散完了
      if (age < 0) continue;
      f.env = groundEnvelope(age, rem);
      f.on = smooth(0, 0.35, age) * (1 - smooth(end - 0.2, end + 0.4, now));   // 喷口火光 / 照明: 停火星后 0.4 秒内熄掉
      f.spd = (0.62 + 0.38 * smooth(0, 0.5, age)) * (0.72 + 0.28 * smooth(-0.15, 0.6, rem));
      if (now > end && f.on < 0.02 && f.hadOn) f.offAt ??= now;
      if (f.on > 0.02) f.hadOn = true;
      if (now > end + 0.3 && !f.tw) {   // 停火星了: 扇面里撒一把白闪余烬
        f.tw = true;
        const reach = ((K.v - (K.vDie ?? 1.4)) / K.drag) * T.height;
        for (let q = 0; q < Math.round(T.twinkle); q++) {
          const th = (Math.random() * 2 - 1) * rad(K.half), d = (0.35 + Math.random() * 0.6) * reach;
          twinkles.push({ x: f.x + Math.sin(th) * d * 1.25, y: Math.max(0.15, f.y + Math.cos(th) * d), z: f.z + (Math.random() - 0.5) * 0.5, t0: now,
            life: 0.7 + Math.random() * 0.9, f: 5 + Math.random() * 4, ph: Math.random(), vy: -0.2 - Math.random() * 0.4 });
        }
      }
      if (now < end) {   // 出火星: 频率 = 花型的 rate × 大秀密度 × 包络
        f.acc += f.rate * f.k * (0.3 + 0.7 * f.env) * dt;
        for (let n = Math.min(48, Math.floor(f.acc)); n > 0; n--) { f.acc -= 1; packet(f, now); }
      }
      if (f.on > 0.001) {
        const flick = 0.88 + 0.12 * Math.sin(now * 43 + f.phase) * Math.sin(now * 29.7 + f.phase * 2.1), on = f.on * flick, gk = K.glow ?? 1;
        list.push({ x: f.x, y: f.y + 0.06, z: f.z, r: K.nozzle[0] * (0.75 + 0.25 * on), core: K.nozzle[1], sharp: 2.6, glow: 0.55 * on * gk, intensity: 3.2 * on * gk, color: "#FFB060" });
        list.push({ x: f.x, y: f.y + 0.9 * T.height, z: f.z, r: (f.kind === "geyser" ? 5.0 : 3.4) * (0.6 + 0.4 * T.height), core: 0.02, sharp: 3.0, glow: 0.032 * on, intensity: 0.0, color: "#FFA850" });   // 火光映在烟上
        lit.push({ x: f.x, y: f.y + 0.5, z: f.z, on: on * (f.kind === "fanS" ? 0.75 : 1.0), warm: 1 });
        if (K.light > 0) litF.push({ x: f.x, y: f.y, z: f.z, w: K.light * on, g: f.kind === "geyser" });
      }
      if (smokeK > 0 && now < end) {   // 出烟 (点着的时候才出; 之后只剩下被照亮的烟慢慢散)
        f.sAcc += (K.smoke ?? 0) * f.env * dt;
        for (let n = Math.min(8, Math.floor(f.sAcc)); n > 0; n--) {
          f.sAcc -= 1;
          if (SM.puffs.length >= SMAX) break;
          SM.puffs.push({ x: f.x + (Math.random() - 0.5) * 0.9, y: f.y + 0.2 + Math.random() * 0.9, z: f.z + (Math.random() - 0.5) * 0.6,
            vx: (Math.random() - 0.5) * 2.4, vy: 0.6 + Math.random() * 0.9, vz: (Math.random() - 0.5) * 1.8,
            t0: now, life: 4.0 + Math.random() * 2.2, r0: 0.2 + Math.random() * 0.3, grow: 1.0 + Math.random() * 0.7, seed: Math.random(), home: f });
        }
      }
    }
    if (lights.length) {   // 一盏灯照一组 (相邻的若干个) 喷泉: 放在质心上方, 强度相加
      litF.sort((a, b) => a.x - b.x);
      const per = Math.max(1, Math.ceil(litF.length / lights.length));
      for (let i = 0, li = 0; i < litF.length; i += per, li++) {
        const grp = litF.slice(i, i + per), l = lights[li];
        let w = 0, x = 0, z = 0, g = false;
        for (const q of grp) { w += q.w; x += q.x * q.w; z += q.z * q.w; g = g || q.g; }
        l.position.set(x / w, 1.9 * Math.sqrt(T.height) + 0.6, z / w); l.intensity = w * 1.35 * brightK; l.distance = g ? 30 : 21;
      }
      for (let li = Math.ceil(litF.length / per); li < lights.length; li++) lights[li].intensity = 0;
    }
    for (let i = heads.length - 1; i >= 0; i--) {   // 弹头的光: 越接近最高点越亮; 沿路留几小团烟 (走过的路上只剩烟)
      const h = heads[i], a = now - h.t0;
      if (a >= h.T) { heads.splice(i, 1); continue; }
      if (a < 0) continue;
      const ramp = Math.min(1, a / h.T), up = 0.35 + 0.65 * ramp * ramp;
      const hx = h.x + h.vx * a, hy = h.y + h.vy * a - 0.5 * SHELL_G * a * a, hz = h.z + h.vz * a;
      if (smokeK > 0) {
        h.acc += dt / 0.09;
        for (let n = Math.min(8, Math.floor(h.acc)); n > 0; n--) {
          h.acc -= 1;
          if (SM.puffs.length >= SMAX) break;
          SM.puffs.push({ x: hx + (Math.random() - 0.5) * 0.3, y: hy, z: hz + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 0.3, vy: 0.25 + Math.random() * 0.2, vz: (Math.random() - 0.5) * 0.3,
            t0: now, life: 2.6 + Math.random() * 1.2, r0: 0.25, grow: 0.55 + Math.random() * 0.2, seed: Math.random(), home: null });
        }
      }
      lit.push({ x: hx, y: hy, z: hz, on: 0.5 * up, warm: 0.15 });
      list.push({ x: hx, y: hy, z: hz, r: 1.5 * (0.6 + 0.6 * ramp), core: 0.26, sharp: 2.4, glow: 0.40 * up, intensity: 2.8 * up, color: "#FFD9A0" });
    }
    for (let i = twinkles.length - 1; i >= 0; i--) {   // 白闪余烬: 方波式一明一灭, 寿命末段渐隐, 慢慢往下掉
      const w = twinkles[i], a = now - w.t0;
      if (a > w.life) { twinkles.splice(i, 1); continue; }
      if (a < 0) continue;
      const ph = a * w.f + w.ph, on = (ph - Math.floor(ph) < 0.5 ? 1 : 0.04) * (1 - smooth(w.life * 0.55, w.life, a));
      list.push({ x: w.x, y: w.y + w.vy * a, z: w.z, r: 0.20, core: 0.035, sharp: 3.0, glow: 0.30 * on, intensity: 2.4 * on, color: "#FFF4E0" });
    }
    G.write(list);
    SM.write(now, camera, renderer, lit, P, smokeK);
  }

  return {
    update,
    // 点着一个地面发射器 (大秀脚本 / 取证): { id, type ("fan" | "geyser"), kind (花型 id, 缺省按 type), x, z, y (管口高, 缺省按 type), dur (秒), k (大秀密度倍率) } → 句柄
    ignite(e) {
      const kind = e?.kind ?? (e?.type === "geyser" ? "geyser" : "fanG"), K = REC[kind];
      if (!K || !Number.isFinite(e.x) || !Number.isFinite(e.z) || !(e.dur > 0)) return null;
      const f = { id: e.id ?? "", type: e.type ?? "fan", kind, K, x: e.x, y: Number.isFinite(e.y) ? e.y : (NOZZLE_Y[e.type] ?? 0), z: e.z,
        t0: now, dur: e.dur, k: Number.isFinite(e.k) && e.k > 0 ? e.k : 1, rate: K.rate, n: 0, particles: 0, env: 0, on: 0, spd: 0.6, acc: 0, sAcc: 0,
        phase: Math.random() * 6.28, hadOn: false };
      emitters.push(f);
      return f;
    },
    // 接在 fireworks.onAscent 上: 带亮柱的大弹出膛 (e = { t, x, y, z, vx, vy, vz, T, tracer })
    ascent(e) {
      if (!e?.tracer || !(TR.bright > 0)) return false;
      heads.push({ x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz, t0: now, T: e.T, acc: Math.random() });
      tracers++;
      // 垂直于弹道的一个单位向量 w = a × p (p 取不平行于轴的那个坐标轴): 两根光晕各偏一点
      const L = Math.hypot(e.vx, e.vy, e.vz) || 1, ax = e.vx / L, ay = e.vy / L, az = e.vz / L;
      const p = Math.abs(ax) > 0.9 ? [0, 1, 0] : [1, 0, 0];
      let wx = ay * p[2] - az * p[1], wy = az * p[0] - ax * p[2], wz = ax * p[1] - ay * p[0];
      const wl = Math.hypot(wx, wy, wz) || 1; wx /= wl; wy /= wl; wz /= wl;
      const base = { x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz, life: e.T, drag: 0, g: SHELL_G, t: now, colAt: -0.5, head: 1.4, headT: 0.14, hold: TR.hold, tau: TR.tau, kind: "tracer" };
      S.spawn({ ...base, w: TR.w, bright: TR.bright, col: TR.col, col2: TR.col2 });
      for (const i of [-1, 1]) S.spawn({ ...base, x: e.x + wx * i * 0.06, y: e.y + wy * i * 0.06, z: e.z + wz * i * 0.06, w: TR.haloW, bright: TR.haloBright, col: TR.haloCol, col2: TR.haloCol2 });
      return true;
    },
    // 取证 / 沙盒: 直接出 n 束粒子 (不经过发射器)。{ kind, x, y, z, n, t (出生时刻, 缺省当前时钟), spread (这 n 束在这么多秒里等距铺开), spd (速度倍率),
    //   rays = [[与竖直的夹角 (度), 扇面法向的偏角 (度)], ...]: 第 i 束走第 i % 条射线 (各束互不相扰; 不给就按花型的角度分布随机);
    //   single = true: 每束只出 1 颗粒子 } → 粒子数
    spawn(e) {
      const K = REC[e?.kind];
      if (!K || !Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.z)) return 0;
      const n = Math.max(1, Math.round(e.n ?? 1)), t0 = Number.isFinite(e.t) ? e.t : now, sp = e.spread ?? 0;
      const f = { K, x: e.x, y: e.y, z: e.z, spd: Number.isFinite(e.spd) ? e.spd : 1, n: 0, single: !!e.single }, p0 = particles;
      for (let i = 0; i < n; i++) packet(f, t0 - (sp * i) / n, Array.isArray(e.rays) && e.rays.length ? e.rays[i % e.rays.length] : null);
      return particles - p0;
    },
    applySettings(s) {
      smokeK = Math.min(2, Math.max(0, (s.fireworkSmoke ?? 100) / 100));      // 跟着设置「烟花烟雾」
      brightK = Math.min(2, Math.max(0, (s.fireworkBright ?? 100) / 100));    // 跟着设置「烟花亮度」(亮划 / 火光 / 地面照明)
      S.uni.uBright.value = brightK; G.uni.uBright.value = brightK;
    },
    clear() {
      emitters.length = 0; heads.length = 0; twinkles.length = 0; SM.puffs.length = 0;
      packets = 0; particles = 0; tracers = 0;
      S.clear(); G.write([]); SM.write(now, camera, renderer, [], P, 0);
      for (const l of lights) l.intensity = 0;
    },
    mesh: S.mesh, smokeMesh: SM.mesh, glowMesh: G.mesh, lights, emitters, tune: T, recipes: recIds,
    // 取证
    stats() {
      let on = 0;
      for (const f of emitters) if (f.on > 0.01) on++;
      return { ...S.stats(now), packets, particles, tracers, emitters: emitters.length, on, puffs: SM.puffs.length, heads: heads.length, twinkles: twinkles.length,
        lit: lights.filter((l) => l.intensity > 0).length, smokeK, brightK, smokeCap: SMAX, height: T.height };
    },
    strands: (t = now) => S.strands(t),
    flush: () => S.flush(),
    setTime(t) { now = t; S.present(t, camera, renderer); },
  };
}
