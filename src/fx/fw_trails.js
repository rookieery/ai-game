// 拖尾花型 (烟花 v2.4, 2026-11-29 第二种大秀「和风·菊」): 巨菊 / 银柳 / 金椰束 / 金瀑布 / 银雨 / 金菊 / 小金菊, 以及地面喷泉的火星。
// 参考 video/fire2.mp4 (实拍, 无人机远景): 主角是「拖长尾的菊花」—— 一朵几百根彗星, 每根 = 外缘一截亮而弯的钩 + 细而暗、走过多久就暗多少的长尾。
// 参数由第 0 期沙盒对照参考、经用户三轮定调 (shots/fw_show2/sb/boards_r3), 规则如下:
//   ① 亮区跟着燃料走 (与七彩雨帘同一条原理): 尾是仍在燃烧的拖尾星, 每一点的亮度只看「星体走过多久」—— hold 秒内全亮, 之后按 tau 秒
//      的时间常数变暗, 到 end 秒归零。没有亮度底线; 金瀑布、地面喷泉这些「走过的路很快暗下去」的花型同一条规则。
//   ② 沉积: 星体飞得越慢, 每米留下的燃料越多 → 那一段越亮、越粗 (沉积系数 = 参考速度 / 星体速度, 钳在下限..上限)。
//      菊花外缘那截「弯钩」就是这么来的: 朝上的星体升到顶点几乎停下 → 粗而亮; 朝下的星体一直比终速快 → 下半圈只有细线。不是单独画的亮头。
//   ③ 不画尾梢的亮点端点 (用户: 和实际不符); 密集的东西不糊成团 —— 参考里「亮」多半是单根线更粗更亮, 而不是根数更多。
// 画法照搬 fx/fw_curtain.js: 每根彗星一条实例化面片带, 位置在顶点着色器里按「初速 + 重力 + 线性阻尼」的解析解求, CPU 只在出生时写一次。
//   线宽按能量守恒: 比 uSigmaMin (设备像素) 还细的线不画更细, 而是降低峰值 —— 远处的细线平滑, 不会闪成虚线。
// 接线: fireworks.js 的花型带 ribbons 字段时, 爆裂经专用钩子 onRibbons 把 { x, y, z, t, k, id } 交过来 (同七彩雨帘的 onCurtain);
//   地面喷泉由大秀脚本按频率直接调 spawn。层序: 星空 (-1) → 七彩雨帘的烟尾 (-0.5) → 拖尾带 (-0.2) → 火星 (0)。
import * as THREE from "three";

// 口径与定调画布 (与 fireworks.js 同口径): 配方里的速度 / 重力 / 位置都是炸点在 REF_D 米时的米数, 线宽是定调画布 (半高 REF_US) 上的 CSS 像素;
// 口径 k = 炸点距离 / REF_D: 速度、重力 ×k → 同一种花型在多远都是同一个角度大小
export const REF_D = 140;
export const REF_US = 635.3;

// ---------- 花型 ----------
// n 条数 / dir: sphere = 全球面均匀, { cone: 半角度数, tilt: [最小, 最大]度 = 锥轴随机倾角 }, { spray: [最小, 最大]仰角弧度 } = 喷泉的锥形乱喷
// v 初速 米/秒 (REF_D 处) / drag 阻尼率 (1/秒) / g 重力 → 半径 = 初速 / 阻尼率, 撑到九成用时 ln10 / 阻尼率, 终速 = g / 阻尼率
// life 星体寿命 (秒) / tail: hold 尾的全亮时长 · tau 之后的衰减时间常数
// w 线宽 (CSS 像素, 半高全宽; REF_D 处, 沉积系数为 1 时) / col 尾的颜色 / cols 多色时每根随机取一色
// bright 亮度系数 / grain 颗粒感强度 / wobble [蜿蜒的幅度 (CSS 像素), 每秒扭几圈] (幅度随沉积系数: 快则直、慢则卷)
// depLo 沉积系数下限 (线最细有多粗) / s0 起点错开的范围 (秒: 这一段路径不画; 没飞完这一段的彗星整个不画) / floor = 落回发射点高度以下的火星熄掉
export const TRAIL_RECIPES = {
  // ---- 空中炸开的花型 (fireworks.js 爆裂时经 onRibbons 交过来) ----
  kiku: {   // 巨菊: 角半径约 15°, 约 1 秒撑到九成; 500 根 (用户 2026-11-29: 340 根显稀疏)
    name: "巨菊", n: 500, dir: "sphere", v: [96, 112], drag: 2.8, g: 14.0, life: [1.8, 2.4],
    tail: { hold: 1.5, tau: 0.6 }, w: 0.75, col: "#E4D0C6", bright: 1.4, grain: 1.0,
  },
  yanagi: { // 银柳 (墙的上层): 每朵角半径 6.5–9°, 大小不一; 星体活得久、尾走得久 → 整朵从圆心到垂梢都是线, 单线细而暗、偏暖,
            //   几十朵叠成毛发般的一层 (用户: 银层不能稀疏得像线描)
    name: "银柳", n: 300, dir: "sphere", v: [40, 60], drag: 2.6, g: 14.0, life: [2.2, 2.8],
    tail: { hold: 1.4, tau: 0.7 }, w: 0.6, col: "#DCC8B8", bright: 0.38, grain: 1.0,
  },
  brush: {  // 金椰束 (墙的中层): 一把十几根, 朝上的窄锥 (每把随机倾一点), 从地面线升约 6° 再垂下; 线粗, 最亮处在星体慢下来的顶点
    name: "金椰束", n: 14, dir: { cone: 13 }, tilt: [0, 14], v: [30, 38], drag: 1.4, g: 12.0, life: [3.4, 4.2],
    tail: { hold: 1.6, tau: 0.7 }, w: 1.8, depLo: 1.4, col: "#FFC878", bright: 1.0, grain: 0.6,
  },
  kamuro: { // 金瀑布 (锦冠): 每束一百根细金丝垂落约 20°; 亮区跟着星体往下走, 走过的路很快变暗 (用户: 不可能从根部一直亮到尾部)
    name: "金瀑布", n: 100, dir: { cone: 30 }, v: [8, 22], drag: 1.0, g: 10.0, life: [5.0, 7.0],
    tail: { hold: 0.5, tau: 1.2 }, w: 0.9, col: "#F8AE58", bright: 0.8, grain: 0.8,
  },
  srain: {  // 银雨 (墙的最下层): 细白线, 尾短, 落得快
    name: "银雨", n: 150, dir: { cone: 40 }, v: [20, 34], drag: 1.0, g: 12.0, life: [2.8, 3.4],
    tail: { hold: 0.8, tau: 0.5 }, w: 0.8, col: "#D6DCE4", bright: 0.7, grain: 0.6,
  },
  kikuG: {  // 金菊: 比巨菊小的金色菊花
    name: "金菊", n: 260, dir: "sphere", v: [58, 66], drag: 2.8, g: 14.0, life: [2.0, 2.6],
    tail: { hold: 1.3, tau: 0.6 }, w: 0.9, col: "#FFC06A", bright: 1.0, grain: 0.6,
  },
  ring: {   // 小金菊: 角半径约 4.5°
    name: "小金菊", n: 34, dir: "sphere", v: [30, 36], drag: 2.8, g: 14.0, life: [1.4, 1.8],
    tail: { hold: 0.9, tau: 0.5 }, w: 1.2, col: "#FFC870", bright: 1.0, grain: 0.4,
  },
  // ---- 地面发射器: 每次只出 1 根 (大秀脚本按频率连续调用 spawn) ----
  // 参考 4.7s 放大看: 每颗火星是一段粗而亮的短划 —— 只亮头身后约半秒走过的一段 (走过的路很快暗下去, 不会从喷口一直亮到头),
  // 飞得快时几乎笔直, 慢下来才拧成螺旋; 约 1/4 是金色。仰角下限 26°: 贴着水平朝镜头 (或背向镜头) 飞的火星在画面上几乎不离开喷口,
  // 它们的亮段会全叠在喷口那一个像素上 —— 下限再低, 喷口就亮成一团 (2026-11-29 验收 C5 抓到的)
  fan: {
    name: "地面喷泉", n: 1, dir: { spray: [0.45, 1.55] }, v: [12, 27], drag: 0.8, g: 10.0, life: [1.1, 1.9], s0: [0.18, 0.32], floor: true,
    tail: { hold: 0.45, tau: 0.18 }, w: 1.6, depLo: 1.0, cols: ["#F2EFE8", "#F2EFE8", "#F2EFE8", "#FFC070"], bright: 2.2, grain: 0.6, wobble: [0.9, 5],
  },
  geyser: { // 地面金喷泉: 又高又亮的白金喷柱 (同一种短划)
    name: "地面金喷泉", n: 1, dir: { spray: [1.25, 1.56] }, v: [30, 46], drag: 0.6, g: 10.0, life: [1.2, 1.8], s0: [0.15, 0.3], floor: true,
    tail: { hold: 0.45, tau: 0.18 }, w: 1.7, depLo: 1.0, col: "#FFD9A0", bright: 2.0, grain: 0.5, wobble: [0.9, 5],
  },
};
export const TRAIL_RECIPE_NAME = Object.fromEntries(Object.entries(TRAIL_RECIPES).map(([k, v]) => [k, v.name]));

// 全局观感
export const TRAIL_DEFAULTS = {
  bright: 1.0,       // 整体亮度 (设置「烟花亮度」再乘上去; 用户 2026-11-29 定 ×1.0)
  widthMul: 1.0,     // 整体线宽倍率
  grain: 1.0,        // 颗粒感总倍率
  sigmaMin: 0.45,    // 线的截面标准差下限 (设备像素): 再细画不出抗锯齿的线
  grainLen: 0.22,    // 颗粒的间距 (米, REF_D 处)
  end: 3.8,          // 尾走过这么久后归零 (秒; 参考里 3.5 秒后只剩残点)
  depRef: 5,         // 沉积的参考速度 (米/秒, REF_D 处; 约等于巨菊星体的终速): 星体慢于它 → 更粗更亮
  depLo: 0.3, depHi: 4.0,   // 沉积系数的下限 / 上限
  depW: 0.2, depB: 0.6,    // 沉积系数 → 线宽 / 亮度的指数
};

const NP = 65536;      // 条带池 (环形): 和风大秀的墙是连着放的, 200% 密度下同屏约 5 万条 (银柳每发 300 根、每根活 6–6.6 秒);
                       //   一朵一朵的快照只有 2.4 万条 (第三轮沙盒实测), 按「在飞的都算」要给到 6.5 万; stats().overflow 应为 0
const SEG = 28;        // 每条面片带的段数 (沿时间不均匀: 靠星体那一端密, 弯钩才圆滑)
const WRAP = 4096;     // 着色器里的时间基准绕回周期 (秒): float32 在 4096 秒内分辨率 0.24ms; 每 68 分钟绕回一次
const rr = (a) => a[0] + Math.random() * (a[1] - a[0]);

// 取方向: 全球面均匀 / 朝上的锥 (锥轴可随机倾斜) / 喷泉的锥形乱喷
const _ax = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();
function dirOf(spec, out, tilt) {
  if (spec && spec.spray) {
    const th = rr(spec.spray), ph = Math.random() * Math.PI * 2;   // 仰角在范围内, 方位四面八方随机, 没有规律
    return out.set(Math.cos(th) * Math.cos(ph), Math.sin(th), Math.cos(th) * Math.sin(ph));
  }
  if (spec === "sphere") {
    const ct = Math.random() * 2 - 1, st = Math.sqrt(1 - ct * ct), ph = Math.random() * Math.PI * 2;
    return out.set(st * Math.cos(ph), ct, st * Math.sin(ph));
  }
  const half = (spec.cone * Math.PI) / 180;
  const ct = Math.cos(half) + Math.random() * (1 - Math.cos(half));
  const st = Math.sqrt(1 - ct * ct), ph = Math.random() * Math.PI * 2;
  out.set(st * Math.cos(ph), ct, st * Math.sin(ph));
  if (tilt) {   // 锥轴随机倾斜: 每一把的朝向不同
    const t = (rr(tilt) * Math.PI) / 180, q = Math.random() * Math.PI * 2;
    _ax.set(Math.sin(t) * Math.cos(q), Math.cos(t), Math.sin(t) * Math.sin(q));
    _e1.set(-Math.sin(q), 0, Math.cos(q)); _e2.crossVectors(_ax, _e1).normalize();
    return out.copy(_ax).multiplyScalar(ct).addScaledVector(_e1, st * Math.cos(ph)).addScaledVector(_e2, st * Math.sin(ph));
  }
  return out;
}

// 可平铺的 fbm 噪声贴图 (128², 与 fw_curtain.js 同一张): 颗粒感
function makeNoise() {
  const N = 128, data = new Uint8Array(N * N * 4);
  const hash = (x, y, p) => { let h = (x % p) * 374761393 + (y % p) * 668265263; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const smooth = (t) => t * t * (3 - 2 * t);
  const val = new Float32Array(N * N);
  for (const [p, w] of [[4, 0.5], [8, 0.25], [16, 0.125], [32, 0.0625], [64, 0.03125]]) {
    for (let y = 0; y < N; y++) {
      const fy = (y * p) / N, y0 = Math.floor(fy), ty = smooth(fy - y0);
      for (let x = 0; x < N; x++) {
        const fx = (x * p) / N, x0 = Math.floor(fx), tx = smooth(fx - x0);
        const a = hash(x0, y0, p), b = hash(x0 + 1, y0, p), c = hash(x0, y0 + 1, p), d = hash(x0 + 1, y0 + 1, p);
        val[y * N + x] += w * ((a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty);
      }
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of val) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < N * N; i++) {
    const b = Math.round(((val[i] - lo) / (hi - lo)) * 255);
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

const COMMON = /* glsl */ `
  uniform float uNow, uPx, uEnd;
  // 轨迹: 三个方向都受线性阻尼, 竖直方向再有重力 —— v(t) = v0·e^(−kt) − (0, g/k·(1 − e^(−kt)), 0)
  //       p(t) = p0 + v0·(1 − e^(−kt))/k − (0, g/k·(t − (1 − e^(−kt))/k), 0);  gk = g/k 已在 CPU 上乘好口径
  vec3 posAt(vec3 p0, vec3 v0, float kd, float gk, float s) {
    float e = (1.0 - exp(-kd * s)) / kd;
    return vec3(p0.x + v0.x * e, p0.y + v0.y * e + gk * (e - s), p0.z + v0.z * e);
  }
`;

const VERT = /* glsl */ `
  attribute vec3 aP0;      // 炸点 / 喷口
  attribute vec3 aV0;      // 初速 (已乘口径)
  attribute vec4 aT;       // 出生时刻 (绕回) / 星体寿命 / 线宽 (设备像素, 半高全宽) / 口径
  attribute vec4 aSim;     // 阻尼率 / g·口径/阻尼率 / 尾的全亮时长 / 衰减时间常数
  attribute vec3 aCol;     // 尾的颜色 (线性, 已乘亮度系数)
  attribute vec4 aOpt;     // 沉积下限 / 蜿蜒幅度 (定调画布 CSS 像素) / 蜿蜒频率 (每秒圈数) / 1 = 落回发射点高度以下的火星熄掉 (地面发射器)
  attribute vec4 aSeed;    // 起点错开 (秒) / 相位 / 亮度随机 / 颗粒感强度 (花型)
  uniform float uSigmaMin, uGrainLen, uDepRef, uDepHi, uDepW, uDepB, uRef;
  varying float vAP, vSide, vHold, vTau, vPeak, vGrainA;
  varying vec2 vNz;
  varying vec3 vCol;
  ${COMMON}
  void main() {
    float age = uNow - aT.x;
    if (age < -2048.0) age += ${WRAP}.0;
    float life = aT.y, kd = aSim.x, gk = aSim.y;
    if (age < aSeed.x || age > life + uEnd) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // 还没出生 (或刚出生、还没飞完起点那一段 aSeed.x 秒) / 已经消失: 顶点推到裁剪空间外
      vAP = 0.0; vSide = 0.0; vHold = 0.0; vTau = 1.0; vPeak = 0.0; vGrainA = 0.0; vNz = vec2(0.0); vCol = vec3(0.0);
      return;
    }
    float s1 = min(age, life);                    // 星体此刻在路径上的时刻 (星体熄后尾不再延长)
    // 条带只铺「还看得见的那一段」: 尾的全亮时长 + 4 个衰减时间常数 (不超过 uEnd) —— 短尾的花型 (喷泉) 段数才够画蜿蜒
    float win = min(uEnd, aSim.z + 4.0 * aSim.w);
    // 这一点是星体在第几秒走过的; 起点错开 aSeed.x: 头 aSeed.x 秒走过的路径不画 —— 所有彗星都从同一个点出发, 不错开的话炸点 / 喷口会叠出一个亮点
    // (刚出生、还没飞完这一段的彗星整个不画, 见上: 否则它们会被画成从当前位置到起点的一小段, 最新的一批正好把喷口点亮)
    float s = mix(max(max(s1 - win, 0.0), aSeed.x), s1, position.x);
    vec3 wp = posAt(aP0, aV0, kd, gk, s);
    float q = exp(-kd * s);
    vec3 vel = vec3(aV0.x * q, aV0.y * q - gk * (1.0 - q), aV0.z * q);
    // 沉积系数: 星体越慢, 每米留下的燃料越多 → 这一段越粗越亮
    float raw = uDepRef * aT.w / max(length(vel), 1e-4);
    float dep = clamp(raw, aOpt.x, uDepHi);
    vec4 vp = viewMatrix * vec4(wp, 1.0);
    vec3 tv = (viewMatrix * vec4(vel, 0.0)).xyz;
    // 面片带的横向 = 同时垂直于速度和视线的方向 (速度 × 视线 的叉积)。
    // 不能拿屏幕上的运动方向转 90°: 朝镜头飞来的彗星在竖直速度过零的一瞬屏幕方向翻转, 相邻两段的横向一正一反
    vec2 nrm = cross(tv, vp.xyz).xy;
    float nl = length(nrm);
    nrm = nl > 1e-9 ? nrm / nl : vec2(1.0, 0.0);
    float wpx = max(-vp.z, 0.5) * uPx;            // 1 个设备像素在这个距离上的世界长度
    float fw = aT.z * pow(dep, uDepW);            // 想要的线宽 (设备像素, 半高全宽)
    float sig = max(fw / 2.355, uSigmaMin);       // 截面标准差: 不细过 uSigmaMin, 细了按能量守恒降峰值 (见片元)
    // 蜿蜒: 整条带沿横向按「走过的时间」正弦摆动; 幅度跟着没钳过的沉积系数走 —— 火星飞得快时几乎是直的, 慢下来才拧成螺旋
    float wob = aOpt.y > 0.0 ? sin(s * aOpt.z * 6.2832 + aSeed.y * 6.2832) * aOpt.y * wpx * uRef * clamp(raw * 0.8, 0.03, 2.5) : 0.0;
    vp.xy += nrm * (position.y * (2.2 * sig * wpx) + wob);
    vNz = vec2(length(aV0) * (1.0 - q) / kd / (uGrainLen * aT.w * 64.0) + aSeed.y * 7.0, aSeed.y);   // 颗粒按走过的路程分布
    vAP = age - s;                                // 星体走过多久
    vPeak = pow(dep, uDepB) * (fw / 2.355) / (2.5066 * sig);   // 峰值: 线宽 × 亮度守恒
    if (aOpt.w > 0.5 && wp.y < aP0.y) vPeak = 0.0;                // 地面发射器: 落回喷口以下的火星熄掉 (这一头的峰值归零, 相邻一段渐隐)
    vGrainA = aSeed.w;
    vSide = position.y; vHold = aSim.z; vTau = aSim.w;
    vCol = aCol * aSeed.z;
    gl_Position = projectionMatrix * vp;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uGrain, uBright, uEnd;
  varying float vAP, vSide, vHold, vTau, vPeak, vGrainA;
  varying vec2 vNz;
  varying vec3 vCol;
  void main() {
    float x = abs(vSide) * 2.2;                                   // 0 中线 .. 2.2 带边 (带半宽 = 2.2σ)
    float prof = exp(-0.5 * x * x);
    // 走过 hold 秒后按 tau 变暗, 到 uEnd 秒归零 —— 没有亮度底线
    float fade = (vAP < vHold ? 1.0 : exp(-(vAP - vHold) / vTau)) * (1.0 - smoothstep(uEnd - 1.0, uEnd, vAP));
    float g = 1.0;
    float ga = uGrain * vGrainA;
    if (ga > 0.001) g = 1.0 + ga * (texture2D(uNoise, vNz).r - 0.5) * 1.6;
    float a = prof * fade * g * vPeak * uBright;
    if (a < 0.0006) discard;
    gl_FragColor = vec4(vCol * a, 1.0);                           // 纯加色 (混合 One/One)
  }
`;


// scene / camera / renderer: 与其它 fx 同口径。tune / recipes: 覆盖默认观感 / 花型 (取证与沙盒用)
export function createFireworkTrails(scene, { camera, renderer, tune, recipes } = {}) {
  const T = { ...TRAIL_DEFAULTS, ...(tune ?? {}) };
  const REC = {};
  for (const [id, r] of Object.entries(TRAIL_RECIPES)) REC[id] = { ...r, ...(recipes?.[id] ?? {}) };
  const recIds = Object.keys(REC);

  const uni = {
    uNow: { value: 0 }, uPx: { value: 0.001 }, uSigmaMin: { value: T.sigmaMin }, uGrainLen: { value: T.grainLen },
    uGrain: { value: T.grain }, uBright: { value: T.bright }, uEnd: { value: T.end },
    uDepRef: { value: T.depRef }, uDepHi: { value: T.depHi }, uDepW: { value: T.depW }, uDepB: { value: T.depB },
    uRef: { value: 1 },          // 当前画布的焦距 (设备像素) / 定调画布半高: 把定调画布上的 CSS 像素换算成这里的设备像素
    uNoise: { value: makeNoise() },
  };

  // 基准几何: position.x = 段内参数 (0..1; 靠星体那一端密), position.y = 横向 (-1 / +1)
  const pos = [], idx = [];
  for (let j = 0; j <= SEG; j++) { const u = 1 - Math.pow(1 - j / SEG, 1.6); pos.push(u, -1, 0, u, 1, 0); }
  for (let j = 0; j < SEG; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.instanceCount = 0;

  // 每根彗星一份实例数据 (出生时写一次, 之后只按段上传新出生的)
  const aP0 = new Float32Array(NP * 3), aV0 = new Float32Array(NP * 3), aT = new Float32Array(NP * 4), aSim = new Float32Array(NP * 4);
  const aCol = new Float32Array(NP * 3), aOpt = new Float32Array(NP * 4), aSeed = new Float32Array(NP * 4);
  const born = new Float64Array(NP);       // 出生时刻 (不绕回; CPU 判存活用)
  const recOf = new Uint8Array(NP);        // 花型下标 (取证用)
  const inst = (arr, n) => { const at = new THREE.InstancedBufferAttribute(arr, n); at.setUsage(THREE.DynamicDrawUsage); return at; };
  const attrs = [inst(aP0, 3), inst(aV0, 3), inst(aT, 4), inst(aSim, 4), inst(aCol, 3), inst(aOpt, 4), inst(aSeed, 4)];
  ["aP0", "aV0", "aT", "aSim", "aCol", "aOpt", "aSeed"].forEach((nm, i) => geo.setAttribute(nm, attrs[i]));

  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: uni, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -0.2;   // 星空 (-1) → 七彩雨帘的烟尾 (-0.5) → 拖尾带 (-0.2) → 火星 (0)
  mesh.visible = false;
  scene.add(mesh);

  let cur = 0, total = 0, overflow = 0, shells = 0, busyUntil = -1, nowFull = 0;
  const dirty = [];
  const colCache = {};
  const lin = (h) => colCache[h] ?? (colCache[h] = new THREE.Color(h));
  const _d = new THREE.Vector3();

  // 一发: e = { x, y, z (炸点 / 喷口), id (花型), k (口径 = 炸点距离 / REF_D, 缺省 1), t (时间轴, 缺省当前时钟), ci (多色时的颜色下标; 缺省随机) }
  // 返回出生的条数
  function spawn(e) {
    const R = REC[e?.id];
    if (!R || ![e.x, e.y, e.z].every(Number.isFinite)) return 0;
    const k = Number.isFinite(e.k) && e.k > 0 ? e.k : 1, t0 = Number.isFinite(e.t) ? e.t : nowFull;
    const base = t0 % WRAP, ri = Math.max(0, recIds.indexOf(e.id));
    const cols = R.cols ?? [R.col];
    const ci = Number.isInteger(e.ci) && e.ci >= 0 && e.ci < cols.length ? e.ci : (Math.random() * cols.length) | 0;
    const c = lin(cols[ci]), b = R.bright ?? 1;
    let n = 0, last = 0;
    for (let i = 0; i < R.n; i++) {
      const j = cur;
      cur = (cur + 1) % NP; total++;
      const life = rr(R.life);
      if (total > NP && born[j] + aT[j * 4 + 1] + T.end > t0) overflow++;   // 池子真满才覆写还没消失的
      dirOf(R.dir, _d, R.tilt);
      const sp = rr(R.v) * k;
      aP0[j * 3] = e.x; aP0[j * 3 + 1] = e.y; aP0[j * 3 + 2] = e.z;
      aV0[j * 3] = _d.x * sp; aV0[j * 3 + 1] = _d.y * sp; aV0[j * 3 + 2] = _d.z * sp;
      aT[j * 4] = base; aT[j * 4 + 1] = life; aT[j * 4 + 2] = R.w * T.widthMul * (0.85 + Math.random() * 0.3); aT[j * 4 + 3] = k;
      aSim[j * 4] = R.drag; aSim[j * 4 + 1] = (R.g * k) / R.drag; aSim[j * 4 + 2] = R.tail.hold; aSim[j * 4 + 3] = R.tail.tau;
      aCol[j * 3] = c.r * b; aCol[j * 3 + 1] = c.g * b; aCol[j * 3 + 2] = c.b * b;
      aOpt[j * 4] = R.depLo ?? T.depLo; aOpt[j * 4 + 1] = R.wobble ? R.wobble[0] : 0;
      aOpt[j * 4 + 2] = R.wobble ? R.wobble[1] * (0.7 + Math.random() * 0.6) : 0; aOpt[j * 4 + 3] = R.floor ? 1 : 0;
      aSeed[j * 4] = rr(R.s0 ?? [0.03, 0.09]); aSeed[j * 4 + 1] = Math.random(); aSeed[j * 4 + 2] = 0.7 + Math.random() * 0.6; aSeed[j * 4 + 3] = R.grain ?? 0;
      born[j] = t0; recOf[j] = ri;
      dirty.push(j);
      n++;
      last = Math.max(last, life);
    }
    if (R.n > 1) shells++;   // 发数只数「炸开的一发」; 地面发射器每颗火星不算一发
    busyUntil = Math.max(busyUntil, t0 + last + T.end);
    return n;
  }

  function present(elapsed) {
    if (total === 0) { mesh.visible = false; geo.instanceCount = 0; return; }
    if (elapsed > busyUntil) {   // 全部消失: 池子从头紧凑排
      mesh.visible = false;
      geo.instanceCount = 0;
      cur = 0; total = 0; busyUntil = -1; dirty.length = 0;
      return;
    }
    uni.uNow.value = elapsed % WRAP;
    if (camera && renderer) {
      const f = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, renderer.domElement.height);   // 1 / 焦距 (设备像素)
      uni.uPx.value = f;
      uni.uRef.value = 1 / (f * REF_US);
    }
    geo.instanceCount = Math.min(total, NP);
    mesh.visible = true;
    if (dirty.length) {          // 只上传新出生的条带 (连续下标并成段)
      dirty.sort((a, b) => a - b);
      const runs = [];
      for (const q of dirty) { const l = runs[runs.length - 1]; if (l && q === l[0] + l[1]) l[1]++; else runs.push([q, 1]); }
      dirty.length = 0;
      for (const at of attrs) {
        at.clearUpdateRanges();
        for (const [s, n] of runs) at.addUpdateRange(s * at.itemSize, n * at.itemSize);
        at.needsUpdate = true;
      }
    }
  }

  const aliveAt = (i, t) => born[i] <= t && born[i] + aT[i * 4 + 1] + T.end > t;
  return {
    // 游戏主循环调用 (排在 fireworks 之后: 读的是本帧新发生的爆裂); 取证可以改成 setTime 定格
    update(dt, elapsed) { nowFull = elapsed; present(elapsed); },
    setTime(t) { nowFull = t; present(t); },
    spawn,
    applySettings(s) { uni.uBright.value = T.bright * Math.min(2, Math.max(0, (s.fireworkBright ?? 100) / 100)); },   // 跟着设置「烟花亮度」
    clear() { total = 0; cur = 0; busyUntil = -1; dirty.length = 0; geo.instanceCount = 0; mesh.visible = false; },
    mesh, tune: T, recipes: REC,
    // 取证: alive = 还在场的条带, burning = 星体还亮着的
    stats(t = nowFull) {
      const high = Math.min(total, NP);
      let alive = 0, burning = 0;
      for (let i = 0; i < high; i++) {
        if (!aliveAt(i, t)) continue;
        alive++;
        if (t < born[i] + aT[i * 4 + 1]) burning++;
      }
      return { alive, burning, spawned: total, shells, overflow, cap: NP, inst: geo.instanceCount };
    },
    // 取证: 在场条带的原始数据 —— 轨迹公式见 COMMON 上方 (posAt: e = (1 − e^(−drag·s)) / drag; x = x0 + vx·e, y = y0 + vy·e + gk·(e − s), z = z0 + vz·e)
    strands(t = nowFull) {
      const out = [], high = Math.min(total, NP);
      for (let i = 0; i < high; i++) {
        if (!aliveAt(i, t)) continue;
        out.push({ i, id: recIds[recOf[i]], age: +(t - born[i]).toFixed(3), life: +aT[i * 4 + 1].toFixed(3), w: +aT[i * 4 + 2].toFixed(3), k: +aT[i * 4 + 3].toFixed(3),
          x: aP0[i * 3], y: aP0[i * 3 + 1], z: aP0[i * 3 + 2], vx: +aV0[i * 3].toFixed(4), vy: +aV0[i * 3 + 1].toFixed(4), vz: +aV0[i * 3 + 2].toFixed(4),
          drag: aSim[i * 4], gk: +aSim[i * 4 + 1].toFixed(4), hold: aSim[i * 4 + 2], tau: aSim[i * 4 + 3] });
      }
      return out;
    },
  };
}
