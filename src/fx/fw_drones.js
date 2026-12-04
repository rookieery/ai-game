// 无人机环 (烟花 v2.10 第 1 期, 2026-12-04; 画面与参数是 2026-12-03 第 0 期沙盒三轮定调的结果, 用户逐项确认过): 第三种大秀「无人机」的画面,
//   照实拍 video/fire.mp4 的无人机段 (6.4–46s, 约 40 秒) 做。这一期只落画面 (本文件 + main.js 建实例); 编排与接入 (挂在 fw_show_core 的外壳上、
//   设置「大秀曲目」里选「无人机」) 是第 2 期的 fw_show_drone.js —— 在那之前这个模块在游戏里不亮 (空闲时整组不画, 0 开销)。
// 编队画在一个「环平面」的局部坐标里 (x 右 / y 上 / z 朝观众, 单位 = 环半径 R): plan() 把它摆到世界里 (竖直面, 正对环廊)。
// 一个实例化四边形网格 = 1 个 draw call、不加灯: 圆点 (蜂群 / 彩珠 / 内圈白点 / 彗星尾珠) + 胶囊条 (亮划) + 火苗 (彗星亮头)。
// 所有实例的位置 / 颜色 / 闪烁 / 长短都在顶点着色器里按演出时钟 uT 解析求出 —— 时钟不动画面就不动 (setTime 可以定格, 取证可复现), CPU 每帧只推一个数。
// 两套画面 (视频 37.48s 一瞬换装 = 开关灯, 无人机不飞):
//   A 斜刻度环: 约 187 根刻度沿「半径方向再朝逆时针偏 33°」排, 外侧 6 个灯位连成一根实心亮划 + 内侧 2–4 颗彩色暗珠 (约 10 次/秒变色); 内圈三圈同心环上成对的白色小点
// 整个画面 (刻度 + 内点 + 彗星) 从点火起绕环心缓慢逆时针转 (视频实测 0.82–0.86°/秒, 约 7 分钟一圈; 用户 2026-12-03 指出「光圈在缓慢逆时针转动」):
//   位置跟着环走; 火苗的朝向不跟着转 —— 头始终朝上、尾巴始终朝下 (重力), 斜度按「此刻在画面里的方位」查实测表 (运动拖尾: 上半圈偏左、下半圈偏右、右侧长左侧短)
//   B 彗星刻度环: 同样间距的一圈「正在烧的小火苗」—— 头朝上 (随方位略倾: 上半圈偏左、下半圈偏右), 尾巴受重力一律朝下垂, 逐簇跳动; 内圈灭
// 进场 (A 的圆点): 9 点钟位里侧的一小方阵按网格次序点亮 → 顺时针沿环扫开 → 散开铺满盘面 → 收成位 → 环缘由外梢向里长成亮划
// 亮度跟着设置「烟花亮度」(applySettings); 尺寸沿用 fireworks.js 的「定标画布 CSS 像素」口径 (换窗口大小, 对应的视角不变)。
// 接口: plan (摆位) / begin · stop (演出起止) / setTime · resume (手动时钟, 取证) / show (整组开关, 拍「有 − 无」用) / update (每帧) / applySettings / setTune (调参) / stats
import * as THREE from "three";

export const DRONE_DEFAULTS = Object.freeze({
  ticks: 187,                 // 环缘刻度数 (视频实测 186–188)
  tilt: 33,                   // 刻度相对半径方向朝逆时针的偏角 (度; 视频 30–35)
  tipR: 1.029,                // 亮划外梢的半径 (R; 视频 676 / 657)
  beadStep: 0.0134,           // 亮划里相邻两个灯位的间距 (R; 视频 8.8 / 657)
  bright: 6,                  // 亮划里的灯位数 (视频 5–6)
  tailStep: 0.017,            // 彩珠间距 (R)
  barW: 3.9,                  // 亮划宽度 (CSS px @4K@150%)
  rings: [0.910, 0.815, 0.712],   // 内圈三环半径 (R; 视频 38.5s 前成对白点的中心 597 / 535 / 468 ÷ 657)
  gridX: 0.0259, gridY: 0.0662, band: 0.034,    // 内圈白点 = 细直角网格 ∩ 三条环带 (成对出现; 视频 26s 画面上半检出约 250 颗)
  // ---- 亮度 / 尺寸 (尺寸 = 4K@150% 画布上的 CSS 像素, 与 fireworks.js 同一口径; 圆点给的是亮核半径) ----
  brightI: 3.0, tailI: 0.85, latI: 0.5, swarmI: 0.75, cometI: 3.2,
  beadR: 1.5, tailR: 1.15, latR: 1.25, cometR: 0.75, cometW: 2.9,
  flick: 15, spark: 14,        // 彗星火苗 / 尾珠每秒跳变的次数 (视频里相邻帧就在变)
  leanHead: 1.0, leanTail: 0.8, // 火苗头 / 尾巴各取实测倾角的几成 (用户 2026-12-03: 火苗要更接近视频 → 头取满、尾巴八成, 仍然一律朝下)
  spin: 0.84,                  // 整个画面逆时针转动的角速度 (度 / 秒; 视频: 成形后 +0.82、换装后 +0.86)
  tailLag: 0.62, tailLagAxis: -25,   // 运动拖尾: 尾长 = |重力 + lag·(逆时针运动的反向)|, 重力记 1; 右侧长 (≈1.6)、左侧短 (≈0.5); 轴 = 拖尾方向相对方位表的相位
  twinkle: 10,                // 彩珠每秒变色次数
  stackDim: 0.34,             // 还叠在方阵里时压暗 (层数叠在一起)
  // ---- 摆位 (环廊眼位看过去) ----
  D: 250, elev: 12, rho: 19.4,   // 离塔轴的水平距离 (米) / 环心仰角 (度) / 角半径 (度)
  // ---- 时间线 (秒; 视频时刻 − 6.4) ----
  T: { sweep0: 0.6, sweep1: 3.3, move0: 0.7, settle: 1.4, litLead: 0.3, conv0: 3.8, conv1: 9.9, move1: 3.1, ignite: 9.9, grow0: 0.15, growStep: 0.18, switch: 31.08, off: 39.6 },
  block: { cx: -0.80, cy: 0.17, hx: 0.135, hy: 0.11, nx: 18, ny: 14, layers: 8, depth: 0.012 },   // 视频 7.0s: u −0.92…−0.67, v 0.07…0.27
});
// 换装后火苗的朝向 (度, 逆时针从 +x 起, 90 = 上), 按环心方位角每 30° 一档 (中心 15°, 45° … 345°) —— 视频 37.5–40s 实测、不随时间变:
//   上半圈头偏左 (最多约 35°)、下半圈偏右 (最多约 29°)、左右两侧竖直。这是视频里「头 + 尾」整条彗星的轴; 用户 2026-12-03 定: 尾巴受重力一律朝下 →
//   头取实测倾角的 leanHead (1.0 = 取满), 尾巴取 leanTail (0.8) 并以竖直向下为基准 —— 尾巴从火苗底部起往下垂 (与竖直最多差约 26°), 任何方位都朝下
export const COMET_DIR = [98, 106, 118, 123, 122, 119, 83, 73, 61, 69, 69, 90];
const REF_US = 635.3;         // 定标画布的 CSS 半高 (与 fireworks.js 一致): 上面的 CSS px 都是相对它的
const TAU = Math.PI * 2;

// 确定性随机 (同一个 seed 每次生成同一个编队 —— 取证可复现)
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// 生成编队: 返回实例表 (每个实例 = 一个圆点 / 一根条 / 一个火苗)
//   role 0 亮划里的灯位 (进场时是一颗蜂群圆点, 点火时并入条里) · 1 彩珠 · 2 内圈白点 · 3 彗星尾珠 · 10 亮划条 · 11 彗星火苗
export function buildFormation(cfg) {
  const R = rng(20261203), out = [];
  const N = cfg.ticks;
  for (let k = 0; k < N; k++) {
    const th = (TAU * k) / N, ax = th + (cfg.tilt * Math.PI) / 180, dx = Math.cos(ax), dy = Math.sin(ax);
    const at = (s) => [cfg.tipR * Math.cos(th) - dx * s, cfg.tipR * Math.sin(th) - dy * s];
    for (let j = 0; j < cfg.bright; j++) { const q = at(j * cfg.beadStep); out.push({ x: q[0], y: q[1], role: 0, j, k, th, seed: R() }); }
    const nt = 2 + Math.floor(R() * 3);                          // 彩珠 2–4 颗
    for (let m = 0; m < nt; m++) { const q = at(cfg.bright * cfg.beadStep + (m + 0.6) * cfg.tailStep); out.push({ x: q[0], y: q[1], role: 1, j: m, k, th, seed: R() }); }
    const len = (cfg.bright - 1) * cfg.beadStep;                 // 条长 = 首末两个灯位的间距 (两端再各补半个宽)
    const mid = at(len / 2);
    out.push({ x: mid[0], y: mid[1], role: 10, j: 0, k, th, seed: R(), len, ang: ax });
  }
  // 内圈白点: 细直角网格 ∩ 三条环带
  const ox = R() * cfg.gridX, oy = R() * cfg.gridY;
  for (let iy = -30; iy <= 30; iy++) for (let ix = -45; ix <= 45; ix++) {
    const x = ix * cfg.gridX + ox, y = iy * cfg.gridY + oy, r = Math.hypot(x, y);
    if (r <= 1.0 && cfg.rings.some((q) => Math.abs(r - q) < cfg.band * 0.5)) out.push({ x, y, role: 2, j: 0, k: ix, th: Math.atan2(y, x), seed: R() });
  }
  // 彗星刻度 (换装后): 火苗头 + 几颗尾珠; 朝向按方位查表
  const dirAt = (th) => {
    const u = (((th / (Math.PI / 6)) % 12) + 12) % 12, i0 = Math.floor(u), f = u - i0;
    const a0 = COMET_DIR[i0], a1 = COMET_DIR[(i0 + 1) % 12];
    return ((a0 + (a1 - a0) * (0.5 - 0.5 * Math.cos(Math.PI * f))) * Math.PI) / 180;
  };
  for (let k = 0; k < N; k++) {
    const th = (TAU * k) / N + Math.PI / N;                       // 与 A 的刻度错开半格 (换装的一瞬不会原地硬切)
    const rc = th > Math.PI * 1.11 && th < Math.PI * 1.89 ? 0.95 : 0.975;   // 下半圈的彗星略靠里
    const cx = rc * Math.cos(th), cy = rc * Math.sin(th), L = 0.050;       // 火苗全长 ≈ 0.05R (视频 38.3s 环顶实测: 亮头 26–36 px / 666 = 0.039–0.054R, 另加下段余烬)
    out.push({ x: cx, y: cy, role: 11, j: 0, k, th, seed: R(), len: L });  // 朝向在着色器里按「此刻在画面里的方位」查表 (COMET_DIR)
    const nt = 7 + Math.floor(R() * 3);                            // 尾 7–9 颗: 间距不匀、左右微抖 (一条断续的火星尾, 不是两排圆点)
    for (let m = 0; m < nt; m++) {                                  // 只存锚点 (= 火苗中心) 与序号 / 抖动; 位置 = 底部 + 朝下的尾方向 × 距离, 在着色器里算
      out.push({ x: cx, y: cy, role: 3, j: m, k, th, seed: R(), sf: (0.7 + 0.5 * R()) * Math.max(0.35, 1.15 - 0.1 * m), lat: (R() - 0.5) * 0.0026, jit: R(), len: L });
    }
  }
  return out;
}

// 给进场的圆点 (role 0–2) 排动作 (着色器里按时刻解析):
//   方阵 (9 点钟位里侧, 谁先走谁先亮、占靠角落的格位) → 出发后沿环顺时针扫 (出发时刻按顺时针路程排: 近的先走) →
//   到了自己的方位先停在环缘带里 → 散到蜂群环上 (12 圈同心环, 盘面铺满) → 收到位
export function choreograph(pts, cfg) {
  const R = rng(777), T = cfg.T, B = cfg.block, swarm = pts.filter((p) => p.role < 2.5);
  const n = swarm.length, cells = B.nx * B.ny, span = T.sweep1 - T.sweep0 - T.move0;
  const thS = Math.atan2(B.cy, B.cx);
  const dcwOf = (p, th0) => ((th0 - p.th) % TAU + TAU) % TAU;          // 从 th0 顺时针走到终位方位的路程 (0…2π)
  const order = swarm.map((p, i) => [dcwOf(p, thS), i]).sort((u, v) => u[0] - v[0]);
  const rings = Array.from({ length: 12 }, (_, m) => 0.08 + 0.08 * m), sum = rings.reduce((x, y) => x + y, 0);
  const pick = () => { let u = R() * sum; for (let m = 0; m < 12; m++) { if ((u -= rings[m]) < 0) return m; } return 11; };
  order.forEach(([dcw0, i], rank) => {
    const p = swarm[i], cell = Math.floor(rank / B.layers) % cells, layer = rank % B.layers;   // 先把一个格位的几层填满再开下一格 → 方阵里的点始终是叠着的
    const ix = cell % B.nx, iy = Math.floor(cell / B.nx);                 // 先走的占左下角
    p.x0 = B.cx + ((ix / (B.nx - 1)) * 2 - 1) * B.hx + (R() - 0.5) * 0.006;
    p.y0 = B.cy + ((iy / (B.ny - 1)) * 2 - 1) * B.hy + (R() - 0.5) * 0.006;
    p.z0 = (layer - (B.layers - 1) / 2) * B.depth;
    p.bv = ix % 3 === 0 && iy % 3 === 0 ? 1 : 0;                  // 粗格上的点: 还在方阵里时就亮
    const dcw = dcwOf(p, Math.atan2(p.y0, p.x0));
    p.leave = T.sweep0 + (dcw / TAU) * span;
    // 粗格上的点按网格次序 (左下角起) 在出发前亮完 → 方阵是一张约 6×5 的稀疏网格; 其余的点起飞前一小会儿才亮 → 扫出去的弧由细变密
    p.on = p.bv ? 0.55 * ((ix + iy) / (B.nx + B.ny - 2)) + R() * 0.05 : Math.max(0, p.leave - T.litLead - R() * 0.4);
    const m = pick(), rm = rings[m], slot = (TAU * rm) / (0.0208 * (n / 1900));
    const th1 = p.th + (R() - 0.5) * (slot / rm) * 1.1;
    p.x1 = rm * Math.cos(th1); p.y1 = rm * Math.sin(th1);
    p.rFront = 0.86 + R() * 0.1;                                          // 扫的时候贴着环缘带走
    const free = Math.max(T.conv0, p.leave + T.move0 + T.settle);
    p.arrive = free + R() * (T.conv1 - T.move1 - free);
  });
}

export function createFireworkDrones(scene, { camera, renderer, tune }) {
  const cfg = { ...DRONE_DEFAULTS, ...tune, rings: tune?.rings ?? DRONE_DEFAULTS.rings, T: { ...DRONE_DEFAULTS.T, ...(tune?.T ?? {}) }, block: { ...DRONE_DEFAULTS.block, ...(tune?.block ?? {}) } };
  const pts = buildFormation(cfg);
  choreograph(pts, cfg);
  const n = pts.length, T = cfg.T, M0 = T.move0, M1 = T.move1;
  const I3 = new Float32Array(n * 3), I3b = new Float32Array(n * 3), I3c = new Float32Array(n * 3);
  const AT = new Float32Array(n * 4), AI = new Float32Array(n * 4), AX = new Float32Array(n * 4), AL = new Float32Array(n * 4);
  const byRole = {};
  pts.forEach((p, i) => {
    byRole[p.role] = (byRole[p.role] ?? 0) + 1;
    I3c.set([p.x, p.y, 0], i * 3);                                        // 终位
    if (p.role < 2.5) { I3.set([p.x0, p.y0, p.z0], i * 3); I3b.set([p.x1, p.y1, p.rFront], i * 3); AT.set([p.on, p.leave, M0, p.arrive], i * 4); }
    const size = p.role === 0 ? cfg.beadR : p.role === 1 ? cfg.tailR : p.role === 2 ? cfg.latR : p.role === 3 ? cfg.cometR : p.role === 10 ? cfg.barW / 2 : cfg.cometW / 2;   // 圆点 = 亮核半径; 条 / 火苗 = 半宽
    AI.set([p.role, size, p.seed, M1], i * 4);
    AX.set([p.j, p.sf ?? p.bv ?? 1, p.lat ?? 0, p.jit ?? 0], i * 4);       // (序号, 尺寸倍率 / 方阵里可见, 彗星尾珠横向抖动 (R), 沿尾抖动)
    AL.set([p.len ?? 0, p.ang ?? 0, 0, 0], i * 4);                         // 条 / 火苗: 长度 (R) 与朝向 (弧度)
  });
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));   // 四角
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  geo.setAttribute("aP0", new THREE.InstancedBufferAttribute(I3, 3));
  geo.setAttribute("aP1", new THREE.InstancedBufferAttribute(I3b, 3));
  geo.setAttribute("aP2", new THREE.InstancedBufferAttribute(I3c, 3));
  geo.setAttribute("aT", new THREE.InstancedBufferAttribute(AT, 4));
  geo.setAttribute("aInfo", new THREE.InstancedBufferAttribute(AI, 4));
  geo.setAttribute("aAux", new THREE.InstancedBufferAttribute(AX, 4));
  geo.setAttribute("aLen", new THREE.InstancedBufferAttribute(AL, 4));
  geo.instanceCount = n;
  const uni = {
    uT: { value: 0 }, uScale: { value: 720 }, uPxScale: { value: 1 }, uTanHalf: { value: Math.tan((Math.PI / 180) * 30) },
    uBright: { value: 1 }, uTwinkle: { value: cfg.twinkle }, uOn: { value: 0 },
    uSpin: { value: 0 }, uDir: { value: Float32Array.from(COMET_DIR) }, uLeanH: { value: cfg.leanHead }, uLeanT: { value: cfg.leanTail },
    uLag: { value: cfg.tailLag }, uLagAxis: { value: (cfg.tailLagAxis * Math.PI) / 180 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: /* glsl */ `
      attribute vec3 aP0; attribute vec3 aP1; attribute vec3 aP2; attribute vec4 aT; attribute vec4 aInfo; attribute vec4 aAux; attribute vec4 aLen;
      uniform float uT; uniform float uScale; uniform float uPxScale; uniform float uTanHalf;
      uniform float uBright; uniform float uTwinkle; uniform float uOn;
      uniform float uSpin; uniform float uDir[12]; uniform float uLeanH; uniform float uLeanT; uniform float uLag; uniform float uLagAxis;
      varying vec2 vLocal;            // CSS px, 相对四边形中心; 条 / 火苗: x 沿轴 (指向头), y 垂直
      varying vec3 vColor;
      varying float vSeed; varying float vTime;
      varying vec4 vForm;             // (形状 0 圆点 / 1 条 / 2 火苗, 亮核半径或半宽, 条: 可见段中心相对全长的偏移, 条 / 火苗: 半长)
      const float T_IGN = ${T.ignite.toFixed(3)}; const float T_SW = ${T.switch.toFixed(3)}; const float T_OFF = ${T.off.toFixed(3)};
      const float GROW0 = ${T.grow0.toFixed(3)}; const float GROW_STEP = ${T.growStep.toFixed(3)};
      const vec3 WARM = vec3(1.0, 0.93, 0.84);
      const vec3 PINK = vec3(1.0, 0.90, 0.85);
      #define SWARM_I ${cfg.swarmI.toFixed(3)}
      #define BRIGHT_I ${cfg.brightI.toFixed(3)}
      #define TAIL_I ${cfg.tailI.toFixed(3)}
      #define LAT_I ${cfg.latI.toFixed(3)}
      #define COMET_I ${cfg.cometI.toFixed(3)}
      #define STACK_DIM ${cfg.stackDim.toFixed(3)}
      #define SETTLE ${T.settle.toFixed(3)}
      #define GROW_N ${(cfg.bright - 1).toFixed(1)}
      #define FLICK ${cfg.flick.toFixed(1)}
      #define SPARK ${cfg.spark.toFixed(1)}
      float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
      float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      const vec3 C_RED = vec3(1.00, 0.16, 0.10), C_PINK = vec3(1.00, 0.36, 0.62), C_WHITE = vec3(1.00, 1.00, 1.00), C_GOLD = vec3(1.00, 0.72, 0.22);
      vec3 pal(float h, float kind) {          // 色板: kind 0 = 亮划尾部的彩珠 (红 / 粉为主, 兼有绿 / 青 / 紫); 1 = 彗星尾珠 (几乎只有红 / 粉 / 白 / 金)
        if (kind < 0.5) {
          if (h < 0.30) return C_RED;
          if (h < 0.52) return C_PINK;
          if (h < 0.68) return C_WHITE;
          if (h < 0.78) return C_GOLD;
          if (h < 0.85) return vec3(0.25, 1.00, 0.45);
          if (h < 0.92) return vec3(0.25, 0.90, 1.00);
          return vec3(0.62, 0.32, 1.00);
        }
        if (h < 0.36) return C_RED;
        if (h < 0.70) return C_PINK;
        if (h < 0.90) return C_WHITE;
        return C_GOLD;
      }
      const float PI = 3.1415926536;
      float cometDirDeg(float th) {          // 火苗实测朝向表 (度; 档位中心 15°, 45° … 345°), 余弦插值; th = 此刻在画面里的环心方位角 (弧度)
        float a = mod(degrees(th) - 15.0, 360.0);
        float u = a / 30.0; int i0 = int(floor(u)); int i1 = (i0 + 1) % 12; float f = fract(u);
        return uDir[i0] + (uDir[i1] - uDir[i0]) * (0.5 - 0.5 * cos(PI * f));
      }
      float tailLenK(float th) {            // 运动拖尾的长度: 重力 (1) + lag·(逆时针运动的反向); 右侧长、左侧短
        float tp = th + uLagAxis;
        return clamp(length(vec2(uLag * sin(tp), uLag * cos(tp) + 1.0)), 0.30, 1.7);
      }
      vec3 sparkCol(float h) {            // 彗星尾珠: 白 30% / 粉 36% / 红 18% / 金 16%
        if (h < 0.30) return C_WHITE;
        if (h < 0.66) return C_PINK;
        if (h < 0.84) return C_RED;
        return C_GOLD;
      }
      vec3 twinkle(float seed, float t, float kind) {      // 每颗按自己的节奏变色, 偶尔灭一颗
        float f = uTwinkle * (0.7 + 0.6 * hash11(seed * 3.7 + 0.5));
        float nn = floor(t * f + hash11(seed * 9.3) * 100.0);
        if (hash21(vec2(nn + 3.1, seed * 5.0)) < 0.12) return vec3(0.0);
        return pal(hash21(vec2(seed * 17.0, nn)), kind);
      }
      void main() {
        float role = aInfo.x, seed = aInfo.z;
        float on = step(aT.x, uT) * uOn;
        float off = 1.0 - smoothstep(T_OFF, T_OFF + 0.3, uT);
        float k0 = smoothstep(0.0, 1.0, (uT - aT.y) / max(aT.z, 1e-3));
        float k1 = smoothstep(0.0, 1.0, (uT - aT.w) / max(aInfo.w, 1e-3));
        vec3 p = aP2;
        vec3 col = vec3(0.0);
        float shape = 0.0, hw = aInfo.y * uPxScale, ang = 0.0, lenPx = 0.0, shiftPx = 0.0, fr = 0.0, flLen = 1.0;   // hw = 圆点亮核半径 / 条的半宽 (CSS px)
        float stack = 1.0;
        if (role < 2.5) {                      // 进场的点: 方阵 → 沿环顺时针扫到自己的方位 (环缘带) → 散到蜂群环 → 收到位
          float th0 = atan(aP0.y, aP0.x), thF = atan(aP2.y, aP2.x), th1 = atan(aP1.y, aP1.x);
          float d = mod(thF - th0 + 6.2831853, 6.2831853) - 6.2831853;          // 顺时针路程 (负)
          float kS = smoothstep(0.0, 1.0, (uT - (aT.y + aT.z)) / SETTLE);
          float th = mix(th0 + d * k0, th1, kS);
          float r = mix(mix(length(aP0.xy), aP1.z, k0), length(aP1.xy), kS);
          p = vec3(mix(vec2(cos(th), sin(th)) * r, aP2.xy, k1), aP0.z * (1.0 - k0));
          stack = mix(STACK_DIM, 1.0, max(max(k0, k1), aAux.y));         // 粗格上的点 (只有它一颗亮着) 不压暗
        }
        if (role < 2.5 || role > 9.5) {                                      // 点火后整个画面绕环心逆时针转 (刚体转动: 位置跟着环走)
          float cs = cos(uSpin), sn = sin(uSpin);
          p.xy = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
        }
        vec3 swarm = WARM * SWARM_I * stack * mix(step(0.001, k0), 1.0, aAux.y);   // 不在粗格上的点: 起飞后才亮
        if (role < 0.5) {                      // 亮划里的灯位: 蜂群段是暗白点, 点火时由外梢向里逐颗并入条里
          float g = smoothstep(0.0, 1.0, (uT - (T_IGN + GROW0 + aAux.x * GROW_STEP)) / 0.12);
          col = swarm * (1.0 - g) * (1.0 - step(T_SW, uT));
          hw *= 1.0 - 0.5 * g;
        } else if (role < 1.5) {               // 彩珠: 变色闪烁
          float tw = smoothstep(T_IGN + 0.9, T_IGN + 1.3, uT);
          col = mix(swarm, twinkle(seed, uT, 0.0) * TAIL_I, tw) * (1.0 - step(T_SW, uT));
        } else if (role < 2.5) {               // 内圈白点: 固定白, 偶尔闪一下颜色
          float lit = smoothstep(T_IGN + 0.6, T_IGN + 1.6, uT);
          float flash = step(0.93, hash21(vec2(seed, floor(uT * 2.0))));
          vec3 lat = mix(vec3(1.0, 0.98, 0.95), twinkle(seed + 11.0, uT, 1.0), flash);
          col = mix(swarm, lat * LAT_I, lit) * (1.0 - step(T_SW, uT));
        } else if (role < 3.5) {               // 彗星尾珠 (换装后出现): 从火苗底部沿「朝下」的尾方向排开; 环在转, 尾方向按画面里的方位算
          float thImg = atan(aP2.y, aP2.x) + uSpin;
          float meas = cometDirDeg(thImg);
          float ph = radians(90.0 + (meas - 90.0) * uLeanH), pt = radians(270.0 + (meas - 90.0) * uLeanT);
          float cs = cos(uSpin), sn = sin(uSpin);
          vec2 anchor = vec2(aP2.x * cs - aP2.y * sn, aP2.x * sn + aP2.y * cs);
          vec2 base = anchor - vec2(cos(ph), sin(ph)) * aLen.x * 0.5;
          vec2 ut = vec2(cos(pt), sin(pt));
          float dist = (aAux.x + 0.5 + aAux.w) * 0.010 * tailLenK(thImg);
          p = vec3(base + ut * dist + vec2(-ut.y, ut.x) * aAux.z, 0.0);
          float fr = floor(uT * SPARK + hash11(seed * 9.1) * 64.0 - aAux.x * 0.45);   // 相位沿尾巴错开 → 亮暗顺着尾巴跑
          col = sparkCol(hash21(vec2(seed * 17.0, fr))) * TAIL_I * 0.95 * step(T_SW, uT) * step(0.22, hash21(vec2(seed, fr))) * (0.30 + 0.70 * hash21(vec2(seed + 1.7, fr))) * aAux.y;
          hw *= 0.8 + 0.4 * hash21(vec2(seed + 2.9, fr));
        } else if (role < 10.5) {              // 亮划条: 由外梢向里长 (盖住 GROW_N + 1 个灯位)
          float g = clamp((uT - (T_IGN + GROW0)) / (GROW_N * GROW_STEP), 0.0, 1.0);
          shape = 1.0; ang = aLen.y + uSpin;                             // 朝向也跟着环转 (刚体转动; 朝向必须在位置之后赋值 —— 沙盒里先加了转角、又被这一句盖掉, 亮划会随环转动渐渐变直)
          col = WARM * BRIGHT_I * step(T_IGN + GROW0, uT) * (1.0 - step(T_SW, uT));
        } else {                              // 彗星火苗 (换装后一瞬出现)
          shape = 2.0; ang = radians(90.0 + (cometDirDeg(atan(aP2.y, aP2.x) + uSpin) - 90.0) * uLeanH);   // 头朝上, 按画面方位略倾 (不随环转)
          // 逐簇随机跳动: 每簇按自己的相位每秒变 FLICK 次, 长 / 宽 / 亮各抽各的
          fr = floor(uT * FLICK + hash11(seed * 5.0) * 64.0);
          flLen = 0.82 + 0.34 * hash21(vec2(seed, fr));
          hw *= 0.90 + 0.20 * hash21(vec2(seed + 7.7, fr));
          col = WARM * COMET_I * (0.72 + 0.45 * hash21(vec2(seed + 3.3, fr))) * step(T_SW, uT);
        }
        col *= uBright * on * off;
        // 像素 → 环平面局部坐标: 这个深度上 1 CSS px 的世界尺寸 (米) = uTanHalf·深度/uScale; 模型的 x 轴长 = 环半径 (米)
        vec4 mv0 = modelViewMatrix * vec4(p, 1.0);
        float wpp = uTanHalf * max(1.0, -mv0.z) / uScale;
        float Rm = max(1e-3, length(modelMatrix[0].xyz));
        float fullHalf = aLen.x * Rm / (2.0 * wpp);                      // 条 / 火苗的半长 (CSS px, 按世界长度换算)
        if (shape > 0.5) lenPx = shape < 1.5 ? mix(hw, fullHalf, clamp((uT - (T_IGN + GROW0)) / (GROW_N * GROW_STEP), 0.0, 1.0)) : fullHalf * flLen;
        if (shape > 0.5 && shape < 1.5) shiftPx = fullHalf - lenPx;       // 条: 外梢钉住, 向里长
        if (shape > 1.5) shiftPx = (lenPx - fullHalf) * 0.5;              // 火苗: 底部钉住, 长短在尖端变
        vec2 c = position.xy * 2.0;                                      // 四角 (-1…1)
        vec2 halfPx = shape < 0.5 ? vec2(hw * 2.6 + 1.0) : vec2(lenPx + hw * 2.6 + 1.0, hw * 2.6 + 1.0);
        vLocal = c * halfPx;
        vForm = vec4(shape, hw, shiftPx, lenPx);
        vColor = col; vSeed = seed; vTime = uT;
        vec2 qr = vLocal + vec2(shape > 0.5 ? shiftPx : 0.0, 0.0);      // 条: 四边形跟着可见段走 —— 外梢钉住、向里长 (中心偏了 shiftPx); 火苗: 底部钉住
        vec2 ql = vec2(qr.x * cos(ang) - qr.y * sin(ang), qr.x * sin(ang) + qr.y * cos(ang)) * (wpp / Rm);
        vec4 mv = mv0 + modelViewMatrix * vec4(ql, 0.0, 0.0);
        gl_Position = dot(col, col) > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);   // 没亮的丢到裁剪区外
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vLocal; varying vec3 vColor; varying vec4 vForm; varying float vSeed; varying float vTime;
      #define FLICK ${cfg.flick.toFixed(1)}
      float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
      float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float ss(float e0, float e1, float x) { float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
      void main() {
        float shape = vForm.x, hw = vForm.y;
        float a = 0.0;
        vec3 col = vColor;
        if (shape < 0.5) {                                   // 圆点: 硬边亮核 + 柔光
          float r = length(vLocal) / hw;
          a = r >= 2.6 ? 0.0 : 0.82 * (1.0 - ss(0.78, 1.0, r)) + 0.18 * exp(-((r / 1.5) * (r / 1.5)));
        } else if (shape < 1.5) {                            // 胶囊条: 外梢白亮, 内端略收窄、偏金、略暗
          float x = vLocal.x, y = vLocal.y, hl = vForm.w;             // 胶囊盖住整个四边形: 四边形的中心在顶点里已经外移了 shiftPx (外梢钉在全长时的外梢上), 这里以它为中心。
                                                                     // (沙盒里这里又减了一次 shiftPx: 位移翻倍, 亮划是从环外约 0.03R 处滑进来的 —— 落盘验收沿刻度轴取色时抓到)
          float fade = clamp(0.5 - x / (2.0 * hl), 0.0, 1.0);           // 0 = 外梢 … 1 = 内端
          float w = hw * (1.0 - 0.16 * fade);
          float d = length(vec2(max(abs(x) - (hl - w), 0.0), y * hw / w)) - w;
          a = 0.84 * (1.0 - ss(-0.7, 0.7, d)) + 0.16 * exp(-((max(d, 0.0) / 2.8) * (max(d, 0.0) / 2.8)));
          col = mix(col, vec3(1.0, 0.80, 0.42) * col.r, fade * fade * 0.55) * (1.0 - 0.28 * fade);
        } else {                                             // 火苗: 细长水滴 (约 40% 高处最宽, 收成尖); 上段白热, 下段橙红余烬 (斑驳、逐帧变); 边缘暖色, 外面只有一层很淡的光
          float x = vLocal.x, y = vLocal.y, hl = max(vForm.w, 1.0);
          float u = clamp((x + hl) / (2.0 * hl), 0.0, 1.0);             // 0 = 底 … 1 = 尖
          float f = pow(u, 0.38) * pow(max(1.0 - u, 0.0), 0.92) / 0.456;    // 约 30% 高处最宽, 往上收成细长的尖
          // 每簇火苗自己的形状: 往一侧微微弯、边缘参差 (逐簇不同, 缓慢变化) —— 不是一模一样的滴形
          float bend = (hash11(vSeed * 3.1) - 0.5) * 2.0 + (hash21(vec2(vSeed, floor(vTime * 5.0))) - 0.5) * 1.2;
          float rag = 0.80 + 0.40 * hash21(vec2(floor(u * 8.0 + 0.5), vSeed * 29.0 + floor(vTime * 6.0)));
          float w = max(hw * f * rag, 0.0), ay = abs(y - bend * hw * f * ss(0.0, 1.0, u));
          float d = max(ay - w, -hl - x);
          float inside = 1.0 - ss(-0.6, 0.6, d);
          float rn = ay / max(w, 1e-3);
          float core = 1.0 - ss(0.70, 1.0, rn);                         // 轴心大半是白热芯, 只有外沿一圈略暖 (用户定: 偏白)
          float nz = 0.22 + 0.78 * hash21(vec2(floor(u * 9.0 + 0.5) + floor(rn * 2.0) * 0.41, vSeed * 13.0 + floor(vTime * FLICK)));
          float em = ss(0.26, 0.05, u);
          vec3 ember = mix(vec3(1.00, 0.50, 0.26), vec3(0.96, 0.20, 0.28), em) * nz;
          vec3 body = mix(ember, vec3(1.0, 0.985, 0.96), ss(0.28, 0.44, u));
          col = mix(vec3(1.0, 0.82, 0.62), body, core);
          a = 0.96 * inside + 0.04 * exp(-((max(d, 0.0) / 1.2) * (max(d, 0.0) / 1.2)));
        }
        gl_FragColor = vec4(col * a, 1.0);
      }`,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -0.6;          // 星空 (-1) 之后、漂雾的烟团 (-0.55) 之前: 园里的雾在无人机前面, 该盖住它
  mesh.name = "FW_Drones";
  const group = new THREE.Group();
  group.name = "FW_DronesGroup";
  group.add(mesh);
  group.visible = false;
  scene.add(group);

  const st = { active: false, t: 0, layout: null, manual: false };

  // 每帧渲染前: 画布口径 (CSS 半高) 与视场 —— 条 / 火苗的长度按世界长度换算, 宽度与圆点按「定标画布的 CSS px」随画布等比缩放
  function present() {
    uni.uScale.value = Math.max(1, renderer.domElement.height / (renderer.getPixelRatio() || 1) / 2);
    uni.uPxScale.value = uni.uScale.value / REF_US;
    uni.uTanHalf.value = Math.tan(((Math.PI / 180) * (camera?.fov ?? 60)) / 2);
  }
  mesh.onBeforeRender = present;

  // 摆位: 环心在塔轴外 D 米、方位 center (app 方位 atan2(z, x))、高出眼位 D·tan(elev); 竖直面正对塔 (x 轴 = 观众看到的右)。
  //   tower = 塔轴 { x, z } (缺省 = 缠魂塔), eye = 观众眼高 (米); o 可临时改 D / elev / rho (取证用)
  function plan({ center, tower, eye }, o = {}) {
    const D = o.D ?? cfg.D, elev = ((o.elev ?? cfg.elev) * Math.PI) / 180, rho = ((o.rho ?? cfg.rho) * Math.PI) / 180;
    const Rm = D * Math.tan(rho), Hc = eye + D * Math.tan(elev);
    const tx = tower?.x ?? 17.5, tz = tower?.z ?? -30.5;
    const cx = tx + Math.cos(center) * D, cz = tz + Math.sin(center) * D;
    group.matrix.makeBasis(
      new THREE.Vector3(-Math.sin(center), 0, Math.cos(center)),     // x: 观众看到的右
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(-Math.cos(center), 0, -Math.sin(center)),    // z: 朝观众
    ).setPosition(cx, Hc, cz).multiply(new THREE.Matrix4().makeScale(Rm, Rm, Rm));
    group.matrixAutoUpdate = false;
    group.matrixWorldNeedsUpdate = true;
    present();
    st.layout = { center, D, elev: (elev * 180) / Math.PI, rho: (rho * 180) / Math.PI, R: Rm, Hc, cx, cz, viewDist: Math.hypot(D, Hc - eye) };
    return st.layout;
  }

  // 时钟 → uT 与画面转角 (点火起转; 取证定格时两者一致)。熄灭并淡完之后网格不再画:
  // 第 2 期的大秀外壳要到收尾完才 stop, 中间这一段 (以及取证把时钟拨过尾) 不留 draw call
  function syncTime() {
    uni.uT.value = st.t;
    uni.uSpin.value = ((cfg.spin * Math.PI) / 180) * Math.max(0, st.t - T.ignite);
    mesh.visible = st.t < T.off + 0.4;
  }
  // 每帧 (main.js 的 updates): 演出中且不是手动时钟才推时钟; 空闲时什么都不做
  function update(dt) {
    if (st.active && !st.manual) { st.t += dt; syncTime(); }
  }

  return {
    group, mesh, cfg,
    get state() { return st; },
    plan,
    begin() {   // 开演 (时钟归零, 回到真实时钟): 没摆位 (plan) 就不亮, 返回 false
      if (!st.layout) return false;
      st.t = 0; st.manual = false; st.active = true; uni.uOn.value = 1; group.visible = true; syncTime();
      return true;
    },
    stop() { st.active = false; uni.uOn.value = 0; group.visible = false; },
    setTime(t) { st.t = t; st.manual = true; syncTime(); },            // 取证: 手动时钟 (定格; resume 之前 update 不再推时钟)
    resume() { st.manual = false; },
    setTune(o = {}) {   // 调参 / 取证: 运行中改可调项
      if (o.twinkle !== undefined) { cfg.twinkle = o.twinkle; uni.uTwinkle.value = o.twinkle; }
      if (o.spin !== undefined) cfg.spin = o.spin;        // 度 / 秒 (0 = 不转)
      if (o.leanHead !== undefined) uni.uLeanH.value = o.leanHead;
      if (o.leanTail !== undefined) uni.uLeanT.value = o.leanTail;
      syncTime();
    },
    show(on = true) { group.visible = !!on; uni.uOn.value = on ? 1 : 0; },   // 整组开关 (拍「有 − 无」的对照用)
    update,
    applySettings(s) { uni.uBright.value = Math.min(2, Math.max(0, (s.fireworkBright ?? 100) / 100)); },   // 跟着设置「烟花亮度」(先除 100 再钳 0–2)
    stats() {
      const t = st.t, L = st.layout;
      const phase = t < T.sweep0 ? "lightup" : t < T.sweep1 ? "sweep" : t < T.ignite ? "converge" : t < T.ignite + 1.6 ? "ignite" : t < T.switch ? "hold" : t < T.off ? "comets" : "off";
      return { n, byRole: { ...byRole }, t, phase, active: st.active, manual: st.manual, layout: L, spinDeg: +((uni.uSpin.value * 180) / Math.PI).toFixed(2),
        drawing: group.visible && mesh.visible, bright: uni.uBright.value, pxScale: uni.uPxScale.value };
    },
    dispose() { scene.remove(group); geo.dispose(); mat.dispose(); },
  };
}
