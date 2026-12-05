// 无人机环 v2 —— 第四轮重做的沙盒 (2026-12-04; 仓库外, shots/ 已 gitignore)。在落盘版 (src/fx/fw_drones.js) 的骨架上重写画面:
//   用户 2026-12-04 实机看过第 2 期后定的三条: ① 整场只有「火苗圆环」一种状态 (斜刻度环 + 内圈白点那个状态不要) ② 圆环要闭合 ③ 尾巴要是「火星顺着尾巴流、烧完熄掉」,
//   不是元素原地抖。进场段保留 (方阵点亮 → 顺时针扫开 → 铺满盘面 → 收成一个圆), 收到环上是一圈亮点 → 依次点火成火苗圆环 → 保持到约 40 秒熄灭。
// 编队画在「环平面」的局部坐标里 (x 右 / y 上 / z 朝观众, 单位 = 环半径 R); plan() 把它摆到世界里 (竖直面, 正对环廊)。
// 一个实例化四边形网格 = 1 个 draw call: 进场的圆点 + 火团 + 火星。所有位置 / 颜色 / 闪烁都在着色器里按演出时钟 uT 解析求出 (setTime 可定格)。
//   火舌 (role 11): 细而尖的暖白火舌 (全长 0.054R、最粗 0.0068R + 金橙的边 + 逐帧乱翻的湍流轮廓 + 底下一小团灰烟。头朝上, 按画面方位略倾 33° 左右 (COMET_DIR 实测表)。
//   火星 (role 3): 每簇按尾长开 N 个粒子槽, 槽的周期相同、相位错开 → 火星从火团底部连续掉出来, 沿尾巴方向匀速下落 (横向有乱流),
//     每颗粒子寿命随机 (尾长越远越稀) → 按年龄 白热 → 金 → 橙 → 红 → 熄, 由大变小, 带 24Hz 的通断 (参考里火星是快速明灭的, 流速只有 0.07 R/s)。尾长随画面方位: 右侧约 0.24R、其余 0.045R (参考实测)。
//   尾巴方向: 重力朝下 (用户 2026-12-03 定的规则), 斜度取实测倾角的八成。整个画面从点火起绕环心缓慢逆时针转 (0.84°/秒)。
import * as THREE from "three";

export const DRONE_DEFAULTS = Object.freeze({
  ticks: 187,                   // 圆环上的无人机数 (视频实测)
  ringR: 0.985,                 // 圆环半径 (R; 参考火团中心 0.99R) —— 全部同一个半径, 圆环闭合
  spin: 0.84,                   // 整个画面逆时针转动的角速度 (度 / 秒; 视频: 成形后 +0.82、换装后 +0.86)
  // ---- 进场 (与第 0 期相同, 用户认可过) ----
  swarmI: 0.75, beadR: 1.5, stackDim: 0.34, stackEnd: 2.4,   // 蜂群点的亮度 / 亮核半径 (CSS px @4K@150%) / 方阵里叠着时的压暗 / 收成圆后一叠点的亮度倍率
  block: { cx: -0.80, cy: 0.17, hx: 0.135, hy: 0.11, nx: 18, ny: 14, layers: 8, depth: 0.012 },
  // ---- 时间线 (秒; 视频时刻 − 6.4) ----
  T: { sweep0: 0.6, sweep1: 3.3, move0: 0.7, settle: 1.4, litLead: 0.3, conv0: 3.8, conv1: 9.9, move1: 3.1,
       ignite: 9.9, wave: 1.4, flameUp: 0.35, dotOut: 0.3, emitEnd: 39.2, off: 39.6 },
  // ignite 起从 9 点钟位顺时针一圈依次点火 (wave 秒); 每簇火苗 flameUp 秒长起来、亮点 dotOut 秒让位; emitEnd 之后不再出生新火星; off 起 0.3 秒淡出
  // ---- 火舌 (完全不动, 只有随整环的缓慢逆时针旋转; 长度照参考约 0.028R, 给底下的斑驳尾巴留出空间) ----
  headI: 3.6,                   // 亮度 (线性, 色调映射后饱和成暖白)
  headBase: 0.010, headLen: 0.028, headThk: 0.0024,   // 火舌: 底部离簇中心 0.010R、全长 0.028R、最粗处半宽 0.0024R
  headQW: 0.028, headQH: 0.052, // 四边形的大小 (R)
  headQOff: 0.0,
  smokeI: 0.0,                  // 不画灰烟, 保持尾巴干净
  // ---- 火星流 (细、碎、疏、暗; 环顶比环底密; 右侧保留长尾; 流速 0.10 R/s) ----
  sparkV: 0.10,                 // 下落速度 (R / 秒, 用户确认 0.10)
  tailBase: 0.068, tailAmp: 0.195, tailCtr: 12, tailHalf: 35, tailPow: 1.6,
  sparkDensTop: 280, sparkDensBot: 140, sparkDensFar: 160,  // 槽密度 (槽/R): 环顶约 19 颗 / 环底约 10 颗 / 右侧长尾 160
  sparkR0: 0.0014, sparkR1: 0.0009, sparkMinPx: 0.65,       // 火星亮核半径 (R): 小而脆的点, 去掉大光晕
  sparkI: 1.35,                 // 火星基准亮度 (以暗金 / 橙红暗点为主, 少数亮白)
  leanHead: 1.0, leanTail: 0.8, // 火团头 / 尾巴各取实测倾角的几成
  // ---- 摆位 (环廊眼位看过去) ----
  D: 250, elev: 12, rho: 19.4,
});
// 火团朝向 (度, 逆时针从 +x 起, 90 = 上), 按环心方位角每 30° 一档 (中心 15°, 45° … 345°) —— 视频 37.5–40s 实测、不随时间变:
//   上半圈头偏左 (最多约 35°)、下半圈偏右 (最多约 29°)、左右两侧竖直。头取实测倾角的 leanHead, 尾巴以竖直向下为基准取 leanTail → 任何方位尾巴都朝下
export const COMET_DIR = [98, 106, 118, 123, 122, 119, 83, 73, 61, 69, 69, 90];
const REF_US = 635.3;         // 定标画布的 CSS 半高 (与 fireworks.js 一致)
const TAU = Math.PI * 2;

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const tailLenOf = (cfg, thImg) => {
  const d = Math.abs((((thImg * 180) / Math.PI - cfg.tailCtr) % 360 + 540) % 360 - 180);
  return cfg.tailBase + cfg.tailAmp * Math.pow(Math.max(0, 1 - d / cfg.tailHalf), cfg.tailPow);
};

// 生成编队: role 0 进场的点 (终位 = 圆环上某一簇的位置, 叠成一叠) · 11 火团 · 3 火星
export function buildFormation(cfg) {
  const R = rng(20261203), out = [], N = cfg.ticks, T = cfg.T;
  const thS = Math.atan2(cfg.block.cy, cfg.block.cx), cw = (th) => ((thS - th) % TAU + TAU) % TAU;   // 从方阵方位顺时针走到 th 的路程
  const comets = Array.from({ length: N }, (_, c) => { const th = (TAU * c) / N + Math.PI / N; return { th, x: cfg.ringR * Math.cos(th), y: cfg.ringR * Math.sin(th) }; });
  const spinMid = ((cfg.spin * Math.PI) / 180) * (24 - T.ignite);       // 中段的转角: 尾长按画面方位定, 建编队时先按它估每簇的槽数
  comets.forEach((q, c) => out.push({ x: q.x, y: q.y, role: 11, k: c, th: q.th, seed: R(), ignite: T.ignite + T.wave * (cw(q.th) / TAU) }));
  comets.forEach((q, c) => {
    const thImg = q.th + spinMid, L = tailLenOf(cfg, thImg);
    const baseDens = cfg.sparkDensBot + (cfg.sparkDensTop - cfg.sparkDensBot) * (0.5 + 0.5 * Math.sin(thImg));   // 环顶密、环底疏 (照参考)
    const farK = Math.min(1, Math.max(0, (L - cfg.tailBase) / 0.15));
    const K = Math.max(4, Math.round(L * (baseDens + (cfg.sparkDensFar - baseDens) * farK)));
    for (let j = 0; j < K; j++) out.push({ x: q.x, y: q.y, role: 3, k: c, th: q.th, j, K, seed: R() });
  });
  // 进场的点: 2001 颗 (与第 0 期同数, 盘面铺满的疏密不变), 「家方位」均匀铺满一圈 → 各自收到离得最近的那一簇上
  const per = new Array(N).fill(0), home = [];
  for (let i = 0; i < 6 * N; i++) home.push((TAU * (i % N)) / N);
  for (let i = 0; i < 566; i++) home.push((TAU * (i % N)) / N + TAU / (2 * N));
  for (let i = 0; i < 313; i++) home.push(R() * TAU);
  for (const th of home) {
    const c = ((Math.round(th / (TAU / N) - 0.5) % N) + N) % N;
    out.push({ x: comets[c].x, y: comets[c].y, role: 0, k: c, th, seed: R(), layer: per[c]++ });
  }
  out.stacks = per;
  return out;
}

// 给进场的点排动作 (着色器里按时刻解析): 方阵 (9 点钟位里侧, 谁先走谁先亮) → 顺时针沿环扫到自己的方位 → 停在环缘带 → 散到蜂群环 → 收到圆环上
export function choreograph(pts, cfg) {
  const R = rng(777), T = cfg.T, B = cfg.block, swarm = pts.filter((p) => p.role === 0);
  const n = swarm.length, cells = B.nx * B.ny, span = T.sweep1 - T.sweep0 - T.move0, thS = Math.atan2(B.cy, B.cx);
  const dcwOf = (p) => ((thS - p.th) % TAU + TAU) % TAU;
  const order = swarm.map((p, i) => [dcwOf(p), i]).sort((u, v) => u[0] - v[0]);
  const rings = Array.from({ length: 12 }, (_, m) => 0.08 + 0.08 * m), sum = rings.reduce((x, y) => x + y, 0);
  const pick = () => { let u = R() * sum; for (let m = 0; m < 12; m++) { if ((u -= rings[m]) < 0) return m; } return 11; };
  order.forEach(([dcw0, i], rank) => {
    const p = swarm[i], cell = Math.floor(rank / B.layers) % cells, layer = rank % B.layers, ix = cell % B.nx, iy = Math.floor(cell / B.nx);
    p.x0 = B.cx + ((ix / (B.nx - 1)) * 2 - 1) * B.hx + (R() - 0.5) * 0.006;
    p.y0 = B.cy + ((iy / (B.ny - 1)) * 2 - 1) * B.hy + (R() - 0.5) * 0.006;
    p.z0 = (layer - (B.layers - 1) / 2) * B.depth;
    p.bv = ix % 3 === 0 && iy % 3 === 0 ? 1 : 0;
    const dcw = dcwOf({ th: Math.atan2(p.y0, p.x0) });
    p.leave = T.sweep0 + (dcw / TAU) * span;
    p.on = p.bv ? 0.55 * ((ix + iy) / (B.nx + B.ny - 2)) + R() * 0.05 : Math.max(0, p.leave - T.litLead - R() * 0.4);
    const m = pick(), rm = rings[m], slot = (TAU * rm) / (0.0208 * (n / 1900));
    const th1 = p.th + (R() - 0.5) * (slot / rm) * 1.1;
    p.x1 = rm * Math.cos(th1); p.y1 = rm * Math.sin(th1);
    p.rFront = 0.86 + R() * 0.1;
    const free = Math.max(T.conv0, p.leave + T.move0 + T.settle);
    p.arrive = free + R() * (T.conv1 - T.move1 - free);
  });
}

export function createFireworkDrones(scene, { camera, renderer, tune }) {
  const cfg = { ...DRONE_DEFAULTS, ...tune, T: { ...DRONE_DEFAULTS.T, ...(tune?.T ?? {}) }, block: { ...DRONE_DEFAULTS.block, ...(tune?.block ?? {}) } };
  const pts = buildFormation(cfg);
  choreograph(pts, cfg);
  const n = pts.length, T = cfg.T, byRole = {};
  const I3 = new Float32Array(n * 3), I3b = new Float32Array(n * 3), I3c = new Float32Array(n * 3), AT = new Float32Array(n * 4), AI = new Float32Array(n * 4), AX = new Float32Array(n * 4);
  const ign = Array.from({ length: cfg.ticks }, (_, c) => pts.find((q) => q.role === 11 && q.k === c).ignite);
  pts.forEach((p, i) => {
    byRole[p.role] = (byRole[p.role] ?? 0) + 1;
    I3c.set([p.x, p.y, 0], i * 3);
    if (p.role === 0) { I3.set([p.x0, p.y0, p.z0], i * 3); I3b.set([p.x1, p.y1, p.rFront], i * 3); AT.set([p.on, p.leave, T.move0, p.arrive], i * 4); }
    const size = p.role === 0 ? cfg.beadR : 1;           // 圆点 = 亮核半径 (CSS px); 火团 / 火星的尺寸按环半径给
    AI.set([p.role, size, p.seed, ign[p.k]], i * 4);     // (角色, 尺寸, 随机种子, 这一簇的点火时刻)
    AX.set([p.j ?? p.layer ?? 0, p.K ?? (p.role === 0 ? pts.stacks[p.k] : 1), p.bv ?? 0, 0], i * 4);   // (序号, 每簇的粒子槽数 / 这一叠的点数, 方阵里可见)
  });
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  geo.setAttribute("aP0", new THREE.InstancedBufferAttribute(I3, 3));
  geo.setAttribute("aP1", new THREE.InstancedBufferAttribute(I3b, 3));
  geo.setAttribute("aP2", new THREE.InstancedBufferAttribute(I3c, 3));
  geo.setAttribute("aT", new THREE.InstancedBufferAttribute(AT, 4));
  geo.setAttribute("aInfo", new THREE.InstancedBufferAttribute(AI, 4));
  geo.setAttribute("aAux", new THREE.InstancedBufferAttribute(AX, 4));
  geo.instanceCount = n;
  const uni = { uT: { value: 0 }, uScale: { value: 720 }, uPxScale: { value: 1 }, uTanHalf: { value: Math.tan((Math.PI / 180) * 30) }, uBright: { value: 1 }, uOn: { value: 0 }, uSpin: { value: 0 }, uDir: { value: Float32Array.from(COMET_DIR) } };
  const F = (v) => Number(v).toFixed(4);
  const mat = new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: /* glsl */ `
      attribute vec3 aP0; attribute vec3 aP1; attribute vec3 aP2; attribute vec4 aT; attribute vec4 aInfo; attribute vec4 aAux;
      uniform float uT; uniform float uScale; uniform float uPxScale; uniform float uTanHalf;
      uniform float uBright; uniform float uOn; uniform float uSpin; uniform float uDir[12];
      varying vec2 vLocal;            // px, 相对四边形中心; 火团: x 沿轴 (指向尖), y 垂直
      varying vec3 vColor;
      varying vec4 vForm;             // (形状 0 圆点 / 2 火团, 尺寸参数, 空, 环半径在这一深度上的像素数 Rp)
      varying float vSeed; varying float vTime;
      const float PI = 3.1415926536;
      const float T_IGN = ${F(T.ignite)}; const float T_EMIT = ${F(T.emitEnd)}; const float T_OFF = ${F(T.off)};
      const float FLAME_UP = ${F(T.flameUp)}; const float DOT_OUT = ${F(T.dotOut)};
      const float SETTLE = ${F(T.settle)};
      const float HEAD_BASE = ${F(cfg.headBase)}; const float HEAD_QW = ${F(cfg.headQW)}; const float HEAD_QH = ${F(cfg.headQH)}; const float HEAD_QOFF = ${F(cfg.headQOff)};
      const float SPARK_V = ${F(cfg.sparkV)}; const float TAIL_B = ${F(cfg.tailBase)}; const float TAIL_A = ${F(cfg.tailAmp)}; const float TAIL_C = ${F(cfg.tailCtr)}; const float TAIL_H = ${F(cfg.tailHalf)}; const float TAIL_P = ${F(cfg.tailPow)};
      const float SPARK_R0 = ${F(cfg.sparkR0)}; const float SPARK_R1 = ${F(cfg.sparkR1)}; const float SPARK_MIN = ${F(cfg.sparkMinPx)};
      #define SWARM_I ${F(cfg.swarmI)}
      #define STACK_DIM ${F(cfg.stackDim)}
      #define STACK_END ${F(cfg.stackEnd)}
      #define HEAD_I ${F(cfg.headI)}
      #define SPARK_I ${F(cfg.sparkI)}
      #define LEAN_H ${F(cfg.leanHead)}
      #define LEAN_T ${F(cfg.leanTail)}
      const vec3 WARM = vec3(1.0, 0.93, 0.84);
      float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
      float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float cometDirDeg(float th) {          // 火团实测朝向表 (度; 档位中心 15°, 45° … 345°), 余弦插值; th = 此刻在画面里的环心方位角 (弧度)
        float a = mod(degrees(th) - 15.0, 360.0);
        float u = a / 30.0; int i0 = int(floor(u)); int i1 = (i0 + 1) % 12; float f = fract(u);
        return uDir[i0] + (uDir[i1] - uDir[i0]) * (0.5 - 0.5 * cos(PI * f));
      }
      float tailLen(float th) { float d = abs(mod(degrees(th) - TAIL_C + 540.0, 360.0) - 180.0); return TAIL_B + TAIL_A * pow(clamp(1.0 - d / TAIL_H, 0.0, 1.0), TAIL_P); }   // 这一簇的尾长 (R)
      void main() {
        float role = aInfo.x, seed = aInfo.z, tIg = aInfo.w;
        float off = 1.0 - smoothstep(T_OFF, T_OFF + 0.3, uT);
        vec3 p = aP2;
        vec3 col = vec3(0.0);
        float shape = 0.0, hw = aInfo.y * uPxScale, ang = 0.0, lenPx = hw, up = 0.0, sAge = 0.0, shiftPx = 0.0;   // sAge = 火星的年龄比 (0 … 1); shiftPx = 四边形沿轴的挪动 (只挪位置, 不挪坐标)
        vec2 halfPx;
        if (role < 0.5) {                    // 进场的点: 方阵 → 沿环顺时针扫到自己的方位 (环缘带) → 散到蜂群环 → 收到圆环上 (叠成一叠)
          float th0 = atan(aP0.y, aP0.x), thF = atan(aP2.y, aP2.x), th1 = atan(aP1.y, aP1.x);
          float d = mod(thF - th0 + 6.2831853, 6.2831853) - 6.2831853;          // 顺时针路程 (负)
          float k0 = smoothstep(0.0, 1.0, (uT - aT.y) / max(aT.z, 1e-3));
          float k1 = smoothstep(0.0, 1.0, (uT - aT.w) / max(aT.z, 1e-3));
          float kS = smoothstep(0.0, 1.0, (uT - (aT.y + aT.z)) / SETTLE);
          float th = mix(th0 + d * k0, th1, kS);
          float r = mix(mix(length(aP0.xy), aP1.z, k0), length(aP1.xy), kS);
          float csD = cos(uSpin), snD = sin(uSpin);
          p = vec3(mix(vec2(cos(th), sin(th)) * r, vec2(aP2.x * csD - aP2.y * snD, aP2.x * snD + aP2.y * csD), k1), aP0.z * (1.0 - k0));   // 终位跟着环转
          float stack = mix(STACK_DIM, 1.0, max(max(k0, k1), aAux.z));       // 粗格上的点 (只有它一颗亮着) 不压暗
          float endK = k1 * k1 * (3.0 - 2.0 * k1);
          col = WARM * SWARM_I * stack * mix(1.0, 2.0 * STACK_END / aAux.y, endK) * mix(step(0.001, k0), 1.0, aAux.z)
                * (1.0 - smoothstep(tIg, tIg + DOT_OUT, uT)) * step(aT.x, uT);
        } else if (role < 3.5) {             // 火星: 从火舌底部连续掉出, 沿尾巴匀速下落, 平滑渐暗烧完 (无硬通断)
          shape = 1.0;
          float thImg = atan(aP2.y, aP2.x) + uSpin, meas = cometDirDeg(thImg);
          float ph = radians(90.0 + (meas - 90.0) * LEAN_H), pt = radians(270.0 + (meas - 90.0) * LEAN_T);
          float tmax = tailLen(thImg) / SPARK_V;                                // 走完整条尾巴要多久 = 粒子槽的周期
          float h1 = hash11(seed * 3.1 + 0.5), h2 = hash11(seed * 5.7 + 0.2), h3 = hash11(seed * 9.3 + 0.8), h4 = hash11(seed * 13.7 + 0.1);
          float tr = max(0.0, uT - tIg);
          float stray = step(0.85, h4);                                         // 15% 当飞散火星 (略宽、寿命略长)
          float age = mod(tr + h1 * tmax, tmax), life = tmax * mix(0.45, 1.0, h2) * mix(1.0, 1.25, stray), u = age / life;   // 近密远疏
          float born = tr - age; sAge = u;
          float alive = step(age, life) * step(born, T_EMIT - tIg) * step(tIg, uT);
          float cs = cos(uSpin), sn = sin(uSpin);
          vec2 anchor = vec2(aP2.x * cs - aP2.y * sn, aP2.x * sn + aP2.y * cs), base = anchor - vec2(cos(ph), sin(ph)) * HEAD_BASE;
          vec2 ut = vec2(cos(pt), sin(pt));
          float wSpread = mix(0.0062, 0.014, stray);                            // 主体收窄到火舌宽度, 飞散火星略宽
          float lat = (h3 - 0.5) * wSpread + (h4 - 0.5) * 0.003 * min(age, 1.0) * sin(age * (6.0 + 5.0 * h1) + h2 * 40.0);
          p = vec3(base + ut * (SPARK_V * age) + vec2(-ut.y, ut.x) * lat, 0.0);
          float flick = 0.85 + 0.30 * hash21(vec2(seed * 11.0, floor(uT * 18.0)));   // 只留 ±15% 轻噼啪, 取消硬通断
          float burn = smoothstep(0.0, 0.08, u) * pow(1.0 - u, 1.15);                // 平滑渐暗至熄灭
          float ty = hash11(seed * 17.3 + 0.3);                                      // 多数暗金 / 橙 / 红, 少数亮白
          vec3 c = ty < 0.16 ? vec3(1.0, 0.96, 0.90) * 1.45 : ty < 0.45 ? vec3(1.0, 0.78, 0.42) : ty < 0.72 ? vec3(1.0, 0.56, 0.30) : ty < 0.88 ? vec3(0.95, 0.45, 0.48) : vec3(0.92, 0.28, 0.24);
          c = mix(c, vec3(0.90, 0.26, 0.20), smoothstep(0.55, 1.0, u) * 0.65);
          col = c * SPARK_I * flick * burn * alive;
        } else {                             // 火舌: 完全不动 (只有随环的逆时针旋转), 点火后 flameUp 秒长起来
          shape = 2.0;
          float csF = cos(uSpin), snF = sin(uSpin);
          p.xy = vec2(aP2.x * csF - aP2.y * snF, aP2.x * snF + aP2.y * csF);
          ang = radians(90.0 + (cometDirDeg(atan(aP2.y, aP2.x) + uSpin) - 90.0) * LEAN_H);
          up = smoothstep(tIg, tIg + FLAME_UP, uT) * (1.0 - smoothstep(T_OFF - 0.05, T_OFF + 0.25, uT) * 0.5);
          lenPx = 1.0;
          hw = 1.0;
          col = WARM * HEAD_I * up;
        }
        col *= uBright * uOn * off;
        vec4 mv0 = modelViewMatrix * vec4(p, 1.0);
        float wpp = uTanHalf * max(1.0, -mv0.z) / uScale;                   // 这个深度上 1 CSS px 的世界尺寸 (米)
        float Rm = max(1e-3, length(modelMatrix[0].xyz)), Rp = Rm / wpp;     // Rp = 环半径 R 在这个深度上的 CSS px 数
        vec2 c = position.xy * 2.0;
        float sr = SPARK_R1;                                       // 火星 / 火舌: 尺寸按环半径给 (火舌: hw = 宽窄抖动, sr = 1)
        if (role > 2.5 && role < 3.5) sr = mix(SPARK_R0, SPARK_R1, sAge) * (0.7 + 0.6 * hash11(seed * 23.9 + 0.6));
        if (shape > 1.5) { halfPx = vec2(HEAD_QH, HEAD_QW) * 0.5 * Rp * vec2(lenPx, hw); shiftPx = -HEAD_QOFF * Rp * lenPx; }
        else if (role > 0.5) { lenPx = max(sr * Rp, SPARK_MIN); halfPx = vec2(lenPx * 2.6 + 1.0); col *= pow(min(1.0, sr * Rp / lenPx), 2.0); }   // 火星: 亮核半径有下限, 放大时按面积把亮度还回去
        else halfPx = vec2(hw * 2.6 + 1.0);
        vLocal = c * halfPx;
        vForm = vec4(shape, lenPx, up, Rp); vColor = col; vSeed = seed; vTime = uT;
        vec2 qr = vLocal + vec2(shiftPx, 0.0);
        vec2 ql = vec2(qr.x * cos(ang) - qr.y * sin(ang), qr.x * sin(ang) + qr.y * cos(ang)) * (wpp / Rm);
        vec4 mv = mv0 + modelViewMatrix * vec4(ql, 0.0, 0.0);
        gl_Position = dot(col, col) > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);   // 没亮的丢到裁剪区外
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vLocal; varying vec3 vColor; varying vec4 vForm; varying float vSeed; varying float vTime;
      #define SMOKE_I ${F(cfg.smokeI)}
      float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
      float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y); }
      float ss(float e0, float e1, float x) { float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
      void main() {
        float shape = vForm.x, hw = vForm.y, Rp = vForm.w;
        float a = 0.0;
        vec3 col = vColor;
        if (shape < 0.5) {                   // 圆点: 硬边亮核 + 柔光
          float r = length(vLocal) / hw;
          a = r >= 2.6 ? 0.0 : 0.82 * (1.0 - ss(0.78, 1.0, r)) + 0.18 * exp(-((r / 1.5) * (r / 1.5)));
        } else if (shape < 1.5) {            // 火星: 小而脆的硬边亮点, 去掉外圈大光晕
          float r = length(vLocal) / hw;
          a = r >= 1.45 ? 0.0 : 1.0 - ss(0.45, 1.15, r);
        } else {                             // 火舌: 完全固定 (不抖动), 以 R 为单位的轴向 / 横向坐标
          float x = vLocal.x / Rp, y = vLocal.y / Rp, sd = vSeed * 53.0;
          float n = (vnoise(vec2(x / 0.005 + sd, y / 0.005)) - 0.5) * 0.5;   // 每簇微弱的固定自然轮廓, 不随时间变
          float dBody = length(vec2(x - clamp(x, -0.008, -0.004), y)) - 0.0018;
          float tt = clamp((x + 0.004) / 0.024, 0.0, 1.0);
          float wT = 0.0024 * (0.65 + 0.35 * ss(0.0, 0.22, tt)) * pow(1.0 - tt, 0.72) + 0.00015;
          float dTip = max(abs(y) - wT, max(-0.004 - x, x - 0.020));
          float d = min(dBody, dTip) - 0.0003 * n;
          float inside = (1.0 - ss(-0.0005, 0.0005, d)) * (1.0 - 0.25 * ss(0.7, 1.0, tt));
          float core = 1.0 - ss(-0.0010, -0.0002, d);
          vec3 ember = mix(vec3(1.00, 0.66, 0.40), vec3(1.00, 0.84, 0.58), ss(-0.008, 0.0, x));
          float glow = exp(-((max(d, 0.0) / 0.0024) * (max(d, 0.0) / 0.0024)));
          gl_FragColor = vec4(vColor * mix(ember, vec3(1.0), core) * (0.97 * inside + 0.11 * glow), 1.0);
          return;
        }
        gl_FragColor = vec4(col * a, 1.0);
      }
    `,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -0.6;
  mesh.name = "FW_Drones";
  const group = new THREE.Group();
  group.name = "FW_DronesGroup";
  group.add(mesh);
  group.visible = false;
  scene.add(group);
  const st = { active: false, t: 0, layout: null, manual: false };
  function present() {
    uni.uScale.value = Math.max(1, renderer.domElement.height / (renderer.getPixelRatio() || 1) / 2);
    uni.uPxScale.value = uni.uScale.value / REF_US;
    uni.uTanHalf.value = Math.tan(((Math.PI / 180) * (camera?.fov ?? 60)) / 2);
  }
  mesh.onBeforeRender = present;
  function plan({ center, tower, eye }, o = {}) {
    const D = o.D ?? cfg.D, elev = ((o.elev ?? cfg.elev) * Math.PI) / 180, rho = ((o.rho ?? cfg.rho) * Math.PI) / 180;
    const Rm = D * Math.tan(rho), Hc = eye + D * Math.tan(elev), tx = tower?.x ?? 17.5, tz = tower?.z ?? -30.5;
    const cx = tx + Math.cos(center) * D, cz = tz + Math.sin(center) * D;
    group.matrix.makeBasis(new THREE.Vector3(-Math.sin(center), 0, Math.cos(center)), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-Math.cos(center), 0, -Math.sin(center)))
      .setPosition(cx, Hc, cz).multiply(new THREE.Matrix4().makeScale(Rm, Rm, Rm));
    group.matrixAutoUpdate = false;
    group.matrixWorldNeedsUpdate = true;
    present();
    st.layout = { center, D, elev: (elev * 180) / Math.PI, rho: (rho * 180) / Math.PI, R: Rm, Hc, cx, cz, viewDist: Math.hypot(D, Hc - eye) };
    return st.layout;
  }
  function syncTime() { uni.uT.value = st.t; uni.uSpin.value = ((cfg.spin * Math.PI) / 180) * Math.max(0, st.t - T.ignite); mesh.visible = st.t < T.off + 0.4; }
  function update(dt) { if (st.active && !st.manual) { st.t += dt; syncTime(); } }
  return {
    group, mesh, cfg, ignite: ign,
    get state() { return st; },
    plan,
    begin() { if (!st.layout) return false; st.t = 0; st.manual = false; st.active = true; uni.uOn.value = 1; group.visible = true; syncTime(); return true; },
    stop() { st.active = false; uni.uOn.value = 0; group.visible = false; },
    setTime(t) { st.t = t; st.manual = true; syncTime(); },
    resume() { st.manual = false; },
    setTune(o = {}) {
      if (o.spin !== undefined) cfg.spin = o.spin;
      syncTime();
    },
    show(on = true) { group.visible = !!on; uni.uOn.value = on ? 1 : 0; },
    update,
    applySettings(s) { uni.uBright.value = Math.min(2, Math.max(0, (s.fireworkBright ?? 100) / 100)); },
    stats() {
      const t = st.t, L = st.layout;
      const phase = t < T.sweep0 ? "lightup" : t < T.sweep1 ? "sweep" : t < T.ignite ? "converge" : t < T.ignite + T.wave + T.flameUp ? "ignite" : t < T.off ? "burn" : "off";
      return { n, byRole: { ...byRole }, t, phase, active: st.active, manual: st.manual, layout: L, spinDeg: +((uni.uSpin.value * 180) / Math.PI).toFixed(2), drawing: group.visible && mesh.visible, bright: uni.uBright.value, pxScale: uni.uPxScale.value, sparks: byRole[3] ?? 0, stacks: pts.stacks.length };
    },
    dispose() { scene.remove(group); geo.dispose(); mat.dispose(); },
  };
}
