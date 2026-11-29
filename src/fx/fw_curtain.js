// 七彩雨帘 (v2.3 第 3 期, 2026-11-28; 2026-11-29 按用户反馈改成伞形、颜色加深): 每发一种颜色的「雨帘」——
// 一百多根同色细枝以炸点为中心朝四周均匀散开, 被重力拉下来, 成一把左右对称的圆伞 (伞盖 + 伞沿垂下的帘子), 和普通雨帘 (金 / 银)
// 同一副轮廓、同一个节奏, 只是大约 1.4 倍大。每发都一样, 发与发之间只差颜色。整朵在炸开后约 5.5 秒内消失。只有这一种花型带烟。
// 烟不是独立的云, 是雨帘的枝条拖出来的 —— 留在枝条走过的地方, 与枝条同色 (形状也就跟着是伞盖 + 垂帘); 参考帧 shots/fw_reference/phase3。
// 亮区跟着燃料走 (用户 2026-11-28 指出并确认的原理): 发光的只有正在燃烧的枝头和它身后一小段尾; 走过的路上只剩不发光的烟,
//   烟只被附近的枝头照亮。所以炸开时根部亮 → 亮区沿枝条流到枝头、根部熄灭 → 头熄了烟就失去照明、散掉。
// 画法: 每根枝条一条面片带 (实例化, 1 次 draw call) + 枝头一个小面片。位置在顶点着色器里按枝条轨迹的解析解求出
//       (初速 + 重力 + 线性阻尼, 与普通雨帘星体的积分同解), CPU 只在出生时写一次数据, 每帧不再逐根积分。
//       面片带上「这一点是多久前走过的」决定它是亮线还是烟: 头身后 tail 秒内 = 亮的尾; 更早的 = 烟 (刚拖出的一截亮而偏白,
//       留下的只剩淡淡的本色, 越早走过的越淡)。
// 层序: 星空 / 月亮光晕 (-1) → 烟尾 (-0.5) → 火星 (0): 雾盖得住星星, 火星永远画在雾上面。
import * as THREE from "three";

// 七彩 = 红橙黄绿青蓝紫 (用户 2026-11-28 定: 不加粉、先只做这七色)。line = 枝的颜色; haze = 烟的颜色 (比枝色更灰一些)。
// 2026-11-29 按用户反馈整体加深了一档 (原先太鲜艳, 不适配夜晚): 深红 / 深橙 / 琥珀 / 深绿 / 深青 / 深蓝 / 深紫
export const CURTAIN_COLORS = [
  { id: "red", name: "红", line: "#C4242C", haze: "#B0624E" },
  { id: "orange", name: "橙", line: "#D2591C", haze: "#C07A48" },
  { id: "yellow", name: "黄", line: "#D9A526", haze: "#C29B5E" },
  { id: "green", name: "绿", line: "#2E9E50", haze: "#7A9668" },
  { id: "cyan", name: "青", line: "#23A89F", haze: "#68998E" },
  { id: "blue", name: "蓝", line: "#3272D6", haze: "#6C88B4" },
  { id: "purple", name: "紫", line: "#8A4BD4", haze: "#9578B0" },
];

// 默认参数 (口径 140m; 长度与速度按炸点距离 / 140m 缩放, 屏幕上的大小与 140m 处一致; 沙盒可用 tune 整体覆盖)
export const CURTAIN_DEFAULTS = {
  strands: 140,       // 每发的细枝数 (普通雨帘是 200 颗星; 这里每根还带一条烟带, 140 根的疏密与它相当)
  life: 3.3,          // 枝头寿命 (秒; 每发 ±5%, 每根再乘 0.86–1.12 → 2.7–3.9 秒; 普通雨帘的星体是 3.0–3.6 秒)
  linger: 1.6,        // 枝头熄完后烟再留多久 → 整朵最晚 5.5 秒散尽 (视频里约 4.5–5 秒)
  scale: 1.4,         // 相对普通雨帘的放大倍率: 径向初速 / 竖直初速 / 重力同比放大, 阻尼不变 → 轮廓与普通雨帘相同、只是更大
  radial: [3, 9],     // 径向初速 (米/秒, 普通雨帘的配方, 乘 scale): 朝四周均匀散开
  up: [1, 3],         // 竖直初速 (米/秒, 普通雨帘的配方, 乘 scale): 只微微向上
  g: 14,              // 重力 (米/秒², 普通雨帘的配方, 乘 scale)
  drag: 0.5,          // 线性阻尼 (1/秒, 与普通雨帘相同)
  hazeW: 6.5,         // 烟尾走过 1.5 秒后的半宽 (米)
  hazeA: 0.045,       // 每根烟尾中线处的透明度 (几十根叠成半透明的雾); 设置「烟花烟雾」按比例缩放这一项
  lineW: 0.14,        // 亮线的半宽 (米; 不细于 0.7 像素)
  lineA: 1.0,         // 亮线的透明度
  tail: 0.4,          // 头的尾: 头身后这么多秒内走过的那一段发光 (再往回只剩烟)
  slow: 14,           // 沉积参考速度 (米/秒): 枝头快于它时每米留下的烟按反比变薄 (帘子越往下垂得越快, 烟也越薄)
  smokeLife: 2.2,     // 留下的烟变淡的时间常数 (秒): 走过 3 秒后剩约四分之一 → 伞盖先消失
  tipA: 1.21,         // 枝头的亮度
};

const rr = (a) => a[0] + Math.random() * (a[1] - a[0]);

// 一发的构成: 颜色 / 每根枝的初速 (口径 140m, 由 spawn 按口径缩放) / 寿命。
// fireworks.js 排这种弹时调用它, 把结果交给 createFireworkCurtain().spawn()。color 给了就用它 (壳体的颜色下标), 没给就随机
// 初速 = 普通雨帘的配方 (RECIPES.rain: 横向 3–9 米/秒、竖直只 1–3 米/秒) × scale: 枝条朝四周均匀散开, 几乎不上升, 被重力拉下来
export function curtainPlan(T = CURTAIN_DEFAULTS, color = -1) {
  const n = T.strands, v = new Float32Array(n * 3), sc = T.scale;
  for (let i = 0; i < n; i++) {
    const a = ((i + Math.random()) / n) * Math.PI * 2;   // 方位均匀铺满一圈 (格内随机, 不出辐条): 每发都是同一副左右对称的轮廓
    const h = rr(T.radial) * sc;
    v[i * 3] = Math.cos(a) * h;
    v[i * 3 + 1] = rr(T.up) * sc;
    v[i * 3 + 2] = Math.sin(a) * h;
  }
  const c = color >= 0 && color < CURTAIN_COLORS.length ? color : (Math.random() * CURTAIN_COLORS.length) | 0;
  return { color: c, life: T.life * (0.95 + Math.random() * 0.1), v };
}

// 可平铺的 fbm 噪声贴图 (128²): 打散烟与亮线的均匀感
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

const NP = 8192;      // 枝条池 (环形): 200% 密度的大秀同屏约 30 发 × 140 根 ≈ 4200 根, 留近一倍余量
const SEG = 40;       // 每条面片带的段数: 枝条从水平散开弯到竖直下落的那一段, 段数少了四边形的边会露出来
const WRAP = 4096;    // 着色器里的时间基准绕回周期 (秒): float32 在 4096 秒内分辨率 0.24ms; 每 68 分钟绕回一次

// 轨迹: 三个方向都受线性阻尼, 竖直方向再有重力 (与普通雨帘星体的积分同解) ——
//       v(t) = v0·e^(−kt) − (0, G/k·(1 − e^(−kt)), 0),   p(t) = p0 + v0·(1 − e^(−kt))/k − (0, G/k·(t − (1 − e^(−kt))/k), 0)
//       横向也必须受阻尼: 横向匀速的话枝条会一直往外撇, 成了喇叭口; 受阻尼时横向速度很快耗掉, 枝条后来近乎竖直地下落, 才是伞盖 + 垂帘
const COMMON = /* glsl */ `
  uniform float uNow, uG, uK;
  vec3 posAt(vec3 p0, vec3 v0, float gk, float s) {
    float e = (1.0 - exp(-uK * s)) / uK;
    return vec3(p0.x + v0.x * e, p0.y + v0.y * e + gk * (e - s), p0.z + v0.z * e);
  }
`;

const VERT = /* glsl */ `
  attribute vec3 aP0;      // 炸点
  attribute vec3 aV0;      // 初速 (已按口径缩放)
  attribute vec3 aT;       // 出生时刻 / 枝的寿命 / 口径
  attribute vec3 aLine;    // 枝的颜色 (线性)
  attribute vec3 aHaze;    // 烟的颜色 (线性)
  attribute vec4 aSeed;    // 宽度 / 噪声 u / 噪声 v / 透明度 的个体差异
  uniform float uPx, uHazeW, uLineW, uLinger, uSlow;
  varying float vSide, vAP, vAge, vLife, vLR, vJ, vSlow;
  varying vec2 vNz;
  varying vec3 vLine, vHaze;
  ${COMMON}
  void main() {
    float age = uNow - aT.x;
    if (age < -2048.0) age += ${WRAP}.0;
    float life = aT.y;
    if (age < 0.0 || age > life + uLinger) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // 已消失: 顶点推到裁剪空间外
      vSide = 0.0; vAP = 0.0; vAge = 0.0; vLife = 0.0; vLR = 0.0; vJ = 0.0; vSlow = 0.0; vNz = vec2(0.0); vLine = vec3(0.0); vHaze = vec3(0.0);
      return;
    }
    float k = aT.z, gk = uG * k / uK;
    float s = position.x * min(age, life);      // 这一点是枝条在第几秒走过的
    float q = exp(-uK * s);
    vec3 wp = posAt(aP0, aV0, gk, s);
    vec3 vel = vec3(aV0.x, aV0.y * q - gk * (1.0 - q), aV0.z);
    vec4 vp = viewMatrix * vec4(wp, 1.0);
    vec3 tv = (viewMatrix * vec4(vel, 0.0)).xyz;
    // 面片带的横向 = 同时垂直于枝条速度和视线的方向 (速度 × 视线 的叉积), 投到屏幕上。
    // 不能拿屏幕上的运动方向转 90°: 朝镜头飞来的枝条在竖直速度过零的一瞬屏幕方向翻转, 相邻两段的横向一正一反, 伞盖正中会拧出一道缝
    vec2 nrm = cross(tv, vp.xyz).xy;
    float nl = length(nrm);
    nrm = nl > 1e-6 ? nrm / nl : vec2(1.0, 0.0);
    float wpx = max(-vp.z, 0.5) * uPx;           // 1 像素在这个距离上的世界长度
    float aP = age - s;                          // 离枝头走过这里多久了
    float hw = max(uHazeW * k * (0.35 + 0.65 * smoothstep(0.0, 1.5, aP)) * aSeed.x, 2.2 * wpx);   // 烟尾: 枝头处窄, 走过 1.5 秒后到全宽
    vp.xy += nrm * position.y * hw;
    vSide = position.y; vAP = aP; vAge = age; vLife = life;
    vLR = max(uLineW * k, 0.7 * wpx) / hw;       // 亮线半宽占面片半宽的比例 (不细于 0.7 像素)
    vNz = vec2(s * 1.3 + aSeed.y, aSeed.z);
    vJ = aSeed.w;
    vSlow = clamp(uSlow * k / max(length(vel), 1e-4), 0.0, 1.2);                 // 沉积系数: 枝头越快, 每米留下的烟越薄
    vLine = aLine; vHaze = aHaze;
    gl_Position = projectionMatrix * vp;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uHazeA, uLineA, uLinger, uTail, uSmokeLife;
  varying float vSide, vAP, vAge, vLife, vLR, vJ, vSlow;
  varying vec2 vNz;
  varying vec3 vLine, vHaze;
  void main() {
    float x = abs(vSide);
    float n1 = texture2D(uNoise, vec2(vNz.x, vSide * 0.5 + vNz.y)).r;              // 沿路径的大结构
    float n2 = texture2D(uNoise, vec2(vNz.x * 3.1 + 0.37, vSide * 1.3 + vNz.y * 0.7)).r;   // 细碎的絮
    float fade = 1.0 - smoothstep(vLife, vLife + uLinger, vAge);   // 头熄了: 烟失去照明, 一两秒内散掉
    float alive = 1.0 - smoothstep(vLife * 0.85, vLife, vAge);
    // 亮线 = 头的尾: 只有头身后 uTail 秒内走过的那一段发光 (vAP = 这一点是多久前走过的), 再往回一律不发光
    float tl = clamp(1.0 - vAP / uTail, 0.0, 1.0);
    float aL = uLineA * alive * tl * tl * exp(-x * x / max(vLR * vLR, 1e-5)) * (0.7 + 0.6 * n2);
    // 烟 (自己不发光, 只被头照亮): ① 头刚拖出的一截 —— 亮、偏白、窄; ② 留下的 —— 淡淡的本色, 越早走过的越淡,
    //    头还活着时它身后 0.6 秒内的烟被照亮 (照亮的那份随头熄灭而消失)。
    //    两道闸: 头 0.2–0.7 秒不出烟 (炸开时根部只有亮闪和亮线); 枝头越快每米留下的越薄 (vSlow)。
    //    (原先还有一道「过了顶点才出烟」: 伞形的枝条都从炸点出发, 那道闸会在伞盖正中留下一个没烟的洞, 顶上看是一道缝 —— 2026-11-29 去掉)
    float lit = exp(-vAP / 0.25);
    float gate = vSlow * smoothstep(0.2, 0.7, vAge);
    float aF = uHazeA * 0.7 * lit;
    float aR = uHazeA * vJ * smoothstep(0.15, 0.9, vAP) * exp(-vAP / uSmokeLife)
             * (0.35 + 0.65 * exp(-vAP / 0.6) * alive);
    float aH = (aF + aR) * gate * exp(-x * x * 1.8) * (0.3 + 1.3 * n1 * (0.4 + n2)) * fade;
    vec3 hz = mix(vHaze, vec3(1.0, 0.98, 0.94), 0.6 * lit);
    float a = min(aH + aL, 1.0);
    gl_FragColor = vec4(hz * aH + vLine * aL, a);   // 预乘 alpha (材质 premultipliedAlpha)
  }
`;

const TIP_VERT = /* glsl */ `
  attribute vec3 aP0;
  attribute vec3 aV0;
  attribute vec3 aT;
  attribute vec3 aLine;
  attribute vec4 aSeed;
  uniform float uPx, uTipA;
  varying vec2 vUv;
  varying vec3 vCol;
  ${COMMON}
  void main() {
    float age = uNow - aT.x;
    if (age < -2048.0) age += ${WRAP}.0;
    float life = aT.y;
    vec3 wp = posAt(aP0, aV0, uG * aT.z / uK, min(max(age, 0.0), life));
    vec4 vp = viewMatrix * vec4(wp, 1.0);
    float on = step(0.0, age) * (1.0 - step(life, age));
    float alive = (1.0 - smoothstep(life * 0.85, life, age)) * on;
    // 炸开的一瞬所有头都挤在炸点上: 头短时间放大 → 一个亮团 (根部亮), 随头散开而收缩
    float flash = pow(max(0.0, 1.0 - age / 0.3), 2.0);
    float flick = 0.85 + 0.3 * sin(uNow * 47.0 + aSeed.x * 61.0);   // 每颗头各自的轻微闪动
    vp.xy += position.xy * max(0.45 * aT.z, 2.4 * max(-vp.z, 0.5) * uPx) * (1.0 + 7.0 * flash);
    vUv = position.xy + 0.5;
    vCol = aLine * uTipA * alive * flick * (1.0 + 2.0 * flash);
    gl_Position = projectionMatrix * vp;
  }
`;

const TIP_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vCol;
  void main() {
    vec2 d = vUv - 0.5;
    float a = exp(-dot(d, d) * 14.0);
    gl_FragColor = vec4(vCol * a, a);             // 加色混合: 只看 rgb
  }
`;

// scene / camera / renderer: 与其它 fx 同口径。tune: 覆盖 CURTAIN_DEFAULTS (沙盒定调用)
export function createFireworkCurtain(scene, { camera, renderer, tune } = {}) {
  const T = { ...CURTAIN_DEFAULTS, ...(tune ?? {}) };
  const linger = T.linger;
  const uni = {
    uNow: { value: 0 }, uG: { value: T.g }, uK: { value: T.drag }, uPx: { value: 0.001 }, uLinger: { value: linger },
    uHazeW: { value: T.hazeW }, uLineW: { value: T.lineW }, uHazeA: { value: T.hazeA }, uLineA: { value: T.lineA }, uTipA: { value: T.tipA },
    uTail: { value: T.tail }, uSmokeLife: { value: T.smokeLife }, uSlow: { value: T.slow },
    uNoise: { value: makeNoise() },
  };
  const colCache = CURTAIN_COLORS.map((c) => ({ line: new THREE.Color(c.line), haze: new THREE.Color(c.haze) }));

  // 面片带的基准几何: position.x = 沿路径的参数 (0..1), position.y = 横向 (-1 / +1)
  const pos = [], idx = [];
  for (let j = 0; j <= SEG; j++) pos.push(j / SEG, -1, 0, j / SEG, 1, 0);
  for (let j = 0; j < SEG; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = new THREE.BufferAttribute(new Uint16Array(idx), 1);
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.instanceCount = 0;
  const tipGeo = new THREE.InstancedBufferGeometry();
  tipGeo.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1);
  tipGeo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  tipGeo.instanceCount = 0;

  // 每根枝条一份实例数据 (出生时写一次, 之后只按段上传新出生的)
  const aP0 = new Float32Array(NP * 3), aV0 = new Float32Array(NP * 3), aT = new Float32Array(NP * 3);
  const aLine = new Float32Array(NP * 3), aHaze = new Float32Array(NP * 3), aSeed = new Float32Array(NP * 4);
  const born = new Float64Array(NP);       // 出生时刻 (不绕回; CPU 判存活用)
  const colNo = new Uint8Array(NP);       // 颜色下标 (取证用)
  const inst = (arr, n) => { const at = new THREE.InstancedBufferAttribute(arr, n); at.setUsage(THREE.DynamicDrawUsage); return at; };
  const attrs = [inst(aP0, 3), inst(aV0, 3), inst(aT, 3), inst(aLine, 3), inst(aHaze, 3), inst(aSeed, 4)];
  const names = ["aP0", "aV0", "aT", "aLine", "aHaze", "aSeed"];
  // 两套几何共用同一批实例缓冲 (面片带用全部; 枝头用位置 / 初速 / 时刻 / 枝色 / 个体差异)
  [0, 1, 2, 3, 5].forEach((i) => tipGeo.setAttribute(names[i], attrs[i]));
  attrs.forEach((at, i) => geo.setAttribute(names[i], at));

  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: uni, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -0.5;   // 星空 (-1) → 烟尾 (-0.5) → 火星 (0)
  mesh.visible = false;
  scene.add(mesh);
  const tips = new THREE.Mesh(tipGeo, new THREE.ShaderMaterial({
    uniforms: uni, vertexShader: TIP_VERT, fragmentShader: TIP_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  tips.frustumCulled = false;
  tips.renderOrder = 0;      // 枝头是火星: 画在雾上面
  tips.visible = false;
  scene.add(tips);

  let cur = 0, total = 0, overflow = 0, shells = 0, busyUntil = -1, nowFull = 0;
  const dirty = [];
  let amount = 1, bright = 1;

  // 一发七彩雨帘: e = { x, y, z (炸点), t (fireworks 的时间轴), k (口径), color (0–6), life, v (每根枝的初速, 口径 140m) }。返回出生的枝条数
  function spawn(e) {
    if (!e || !e.v || !e.v.length || !CURTAIN_COLORS[e.color]) return 0;
    const c = colCache[e.color], k = Number.isFinite(e.k) && e.k > 0 ? e.k : 1, t0 = Number.isFinite(e.t) ? e.t : nowFull;
    const base = t0 % WRAP;
    let n = 0;
    for (let i = 0; i + 2 < e.v.length; i += 3) {
      const j = cur;
      cur = (cur + 1) % NP; total++;
      if (total > NP && born[j] + aT[j * 3 + 1] + linger > t0) overflow++;   // 池子真满才覆写还没消失的枝条
      aP0[j * 3] = e.x; aP0[j * 3 + 1] = e.y; aP0[j * 3 + 2] = e.z;
      aV0[j * 3] = e.v[i] * k; aV0[j * 3 + 1] = e.v[i + 1] * k; aV0[j * 3 + 2] = e.v[i + 2] * k;
      aT[j * 3] = base; aT[j * 3 + 1] = e.life * (0.86 + Math.random() * 0.26); aT[j * 3 + 2] = k;
      aLine[j * 3] = c.line.r; aLine[j * 3 + 1] = c.line.g; aLine[j * 3 + 2] = c.line.b;
      aHaze[j * 3] = c.haze.r; aHaze[j * 3 + 1] = c.haze.g; aHaze[j * 3 + 2] = c.haze.b;
      aSeed[j * 4] = 0.75 + Math.random() * 0.6;
      aSeed[j * 4 + 1] = Math.random() * 8; aSeed[j * 4 + 2] = Math.random() * 8;
      aSeed[j * 4 + 3] = 0.7 + Math.random() * 0.6;
      born[j] = t0;
      colNo[j] = e.color;
      dirty.push(j);
      n++;
    }
    shells++;
    busyUntil = Math.max(busyUntil, t0 + e.life * 1.12 + linger);
    return n;
  }

  function update(dt, elapsed) {
    nowFull = elapsed;
    if (total === 0) return;
    if (elapsed > busyUntil) {   // 全部消失: 池子从头紧凑排
      if (mesh.visible) { mesh.visible = false; tips.visible = false; }
      geo.instanceCount = tipGeo.instanceCount = 0;
      cur = 0; total = 0; busyUntil = -1; dirty.length = 0;
      return;
    }
    uni.uNow.value = elapsed % WRAP;
    if (camera && renderer) uni.uPx.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / renderer.domElement.clientHeight;
    geo.instanceCount = tipGeo.instanceCount = Math.min(total, NP);
    // 「烟花烟雾」为 0 时烟的透明度已经是 0: 面片带上只剩亮的尾, 枝头照常 —— 这里不能提前返回 (否则亮线和枝头也没了)
    mesh.visible = true;
    tips.visible = true;
    if (dirty.length) {          // 只上传这一帧新出生的枝条 (连续下标并成段)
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

  function applySettings(s) {
    amount = Math.min(2, Math.max(0, (s.fireworkSmoke ?? 100) / 100));        // 设置「烟花烟雾」: 只管七彩雨帘的烟量 (0 = 没有烟, 枝条照常)
    bright = Math.min(2, Math.max(0, (s.fireworkBright ?? 100) / 100));       // 枝头与亮线跟着「烟花亮度」
    uni.uHazeA.value = T.hazeA * amount;
    uni.uLineA.value = T.lineA * bright;
    uni.uTipA.value = T.tipA * bright;
  }

  const aliveAt = (i, t) => born[i] <= t && born[i] + aT[i * 3 + 1] + linger > t;
  // 取证: alive = 还在场的枝条 (含烟没散完的), burning = 枝头还亮着的
  function stats() {
    const high = Math.min(total, NP);
    let alive = 0, burning = 0;
    for (let i = 0; i < high; i++) {
      if (!aliveAt(i, nowFull)) continue;
      alive++;
      if (nowFull < born[i] + aT[i * 3 + 1]) burning++;
    }
    return { alive, burning, spawned: total, shells, overflow, amount, cap: NP, inst: geo.instanceCount };
  }

  // 取证: 在场枝条的原始数据 { i, age, life, x, y, z (炸点), vx, vy, vz (初速, 已含口径), k, color } —— 轨迹公式见 COMMON 上方
  function strands() {
    const out = [], high = Math.min(total, NP);
    for (let i = 0; i < high; i++) {
      if (!aliveAt(i, nowFull)) continue;
      out.push({ i, age: +(nowFull - born[i]).toFixed(3), life: +aT[i * 3 + 1].toFixed(3), k: aT[i * 3 + 2],
        x: aP0[i * 3], y: aP0[i * 3 + 1], z: aP0[i * 3 + 2], vx: +aV0[i * 3].toFixed(4), vy: +aV0[i * 3 + 1].toFixed(4), vz: +aV0[i * 3 + 2].toFixed(4),
        color: colNo[i] });
    }
    return out;
  }

  return { update, spawn, applySettings, stats, strands, mesh, tips, tune: T };
}
