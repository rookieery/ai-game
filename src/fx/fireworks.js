// 烟花系统 v2: 三型发射器 × 全弹道可见 × 6 站布点（+ 过山车顶旁第 7 座垂柳塔）+ 自动秀编排 + F 点射 + 地标礼花
// v2.8 园内发射架从管口出膛 (2026-12-01, 发射器资产合一): 清单里每座带 tubes (管口 / 管轴), 常规弹与 F 点射严格沿管轴出膛 ——
//       竖直初速不变 (v.y 降到 V_BURST 即爆 → 升空时长与相对管口的炸点高度同以前), 水平分量 = v0y / tan(仰角); 多管的每次轮换一根;
//       地标礼花保留定向弹道 (落点不变), 只把出膛点挪到管口。园外虚拟发射点 (fx/fw_show.js) 与兜底表没有管, 仍从发射点正中出膛
// v2.6 地面烟花件 (2026-11-30, 和风大秀「开场」重构): 带 tracer 的花型出膛时经专用钩子 onAscent 把初速交给 fx/fw_ground.js —— 那边画升空亮柱与弹头光
//       (墙里的小弹不带, 照旧只有细尾迹); 开场的地面喷泉 / 金喷泉也由那边画 (大秀脚本直接调它的 ignite), 不再走 fx/fw_trails.js 的 fan / geyser 配方
// v2.4 第二种大秀「和风·菊」的花型 (2026-11-29): 线型的 (巨菊 / 银柳 / 金椰束 / 金瀑布 / 银雨 / 金菊 / 小金菊) 每根彗星是一条面片带,
//       爆裂时经专用钩子 onRibbons 交给 fx/fw_trails.js 画; 点状星的 (芯 / 红星带 / 双色牡丹) 出在星体池里。
//       都放在 SHOW_RECIPES, 只有大秀 B 与调试接口用 —— 不进常规秀 / 终曲的轮换 (配方表 RECIPES 没动)
// v2.3 七彩雨帘 (2026-11-28 第 3 期): 花型「彩叶」换成「七彩雨帘」—— 每发一色, 枝条与同色的烟尾由 fx/fw_curtain.js 画,
//       爆裂时经专用钩子 onCurtain 把炸点 / 口径 / 颜色 / 每根枝的初速交过去 (没接那个模块时退回一把同色细枝的兜底画法, 和雨帘同一种散开方式)
//       2026-11-29 按用户反馈: 枝条的轮廓改成和普通雨帘 (金 / 银) 一致 —— 以炸点为中心朝四周均匀散开的一把圆伞, 约 1.4 倍大; 颜色整体加深一档
// v2.2 大秀接口 (2026-11-28 第 2 期): 壳体可从任意发射点出膛 (launchShow / launchShowFrom), 亮头槽 16 → 64 (首版 32;
//       「大秀密度」拉到 200% 时一波 32–40 发, 加上一波还没到点的会超过 32), 出膛与爆裂事件带 show 标记;
//       脚本、三层纵深、与普通烟花的互斥状态机都在 fx/fw_show.js
// v2.1 尾迹与闪星 (2026-11-28 第 1 期): 五种新花型进常规秀轮换 + 升空亮头渐亮 + 「普通烟花」总开关; 参数由第 0 期沙盒按
//       塔顶环廊机位 4K@150% 对照用户提供的实拍视频定调 (shots/fw_reference/phase0)
// 弹道五段全程可读: 管口点火闪光 → 亮彗星头 + 密集尾迹 → 顶点白热爆闪 → 花型展开 → 余烬闪烁熄灭
// 花型: A 牡丹(三层球壳) / B 垂柳(金瀑长垂+滴烬) / C 椰芯(大火星二次炸裂)
//       + 金椰(粗叶瓣) / 银冠(珠串线, 之后转闪星) / 七彩雨帘(每发一色, 拖着同色烟尾) / 闪星 / 雨帘 (配方见 RECIPES; 只进常规秀与终曲的轮换)
// 架构: 两个 Points 池共用同一套着色器画法, CPU 积分。星体池(容量 MAX)放火星 / 亮头 / 闪星, 彗星头占池首专用槽位;
//       余烬池(容量 EMAX)放星体边飞边掉下来的小粒子(珠串尾迹 / 升空尾迹 / 亮头光晕); 星体池环形覆写,
//       余烬池先复用烧完的槽位、全活着才覆写 (活着的集中在池子前段, 每帧只积分、只上传这一段)
// 声音: 升空 / 爆裂 / 火星分裂三个触发点把事件位置换算成「距离 + 方位」交给 audio;
//       音色合成、声延迟(343m/s)、距离衰减、声像都在 core/fw_sound.js
// 主题色板与品牌色一致; 零外部素材
// 火星画法 (2026-11-25 细锐化): 高斯亮核 + 屏幕尺寸上限 + 能量补偿, 亮度滑杆 100% = BRIGHT_BASE (见常量区)
// 地标礼花 (2026-11-25): 缠魂塔环廊 / 摩天轮顶舱 / 过山车提升顶 旁的三处定向炸点 —— 壳体飞满固定时长恰好落在炸点,
//       炸点高度 = 该处观景眼位 + 设置「地标炸点高度」(相对值); 发射架/炸点表/到顶触发见 fx/fw_director.js
import * as THREE from "three";
import { CURTAIN_COLORS, CURTAIN_DEFAULTS, curtainPlan } from "./fw_curtain.js";

const MAX = 20480;       // 星体池容量（7 站终曲 + 地标礼花逐帧实测峰值约 7300; 塔顶大秀 200% 密度时闪星会跨波累积, 峰值约 1.2 万; stats().overflow 应为 0）
const HEAD_MAX = 256;    // 池首保留槽位: 彗星头专用, 最多 256 发同时在飞（常规粒子从 HEAD_MAX 起环形覆写, 不会侵占头部）
                         // v2.1 是 16, v2.2 是 64, v2.4 是 160; v2.5 是 256: 门口花火阵 (实体发射管) 的弹飞 3–5.6 秒才到最高点,
                         // 200% 密度下墙每秒约 40 发, 在飞峰值约 173 发 (槽位不够时先来的壳体让出亮头, 只剩尾迹)
const GRAV = 3.2;        // 余烬重力（远小于真实 g, 梦幻缓坠）
const DRAG_PER_S = 0.6;  // vel *= DRAG_PER_S^dt 的大气阻尼
const SHELL_G = 7.5;     // 壳体升空重力（v0y 由炸点高度反解: v0y = sqrt(2·SHELL_G·h)）
const V_BURST = 2.5;     // 壳体竖直速度降到此值即爆（常规弹; 定向弹按同一口径反解飞行时长, 到点时也是这个速度）
const PAN_SPREAD = 0.85; // 炸点在相机右侧 → pan = +0.85, 左侧 → -0.85（等功率声像的方位系数）

// ---- 火星画法: 把火星当「点光源」画——亮核很小、个头几乎不随距离变, 距离感靠亮度 ----
// 精灵尺寸 = 世界尺寸投影(随 1/距离) 再钳到屏幕上下限。没有上限时近看(缠魂塔上 26-46m)一颗火星
// 是 20-50px 的软圆片, 满屏散景; 11-17 的颗粒语言是按地面 47-57m 标定的, 当时没有这么近的机位。
const SIZE_CAP = 0.0157;  // 精灵屏幕上限 / uScale(画布 CSS 半高): 1271px 高的画布上, aSize=SIZE_REF 的火星约 10px
const SIZE_REF = 2.1;     // 「普通火星」的 aSize(牡丹均值); 上限按 sqrt(aSize/SIZE_REF) 浮动, 保住 大火星 > 火星 > 尾迹 的个头差
const SIZE_MIN = 1.5;     // 精灵屏幕下限(像素), 防远处亚像素闪烁
const CAP_BOOST = 0.25;   // 被上限截断时的能量补偿: vColor × (原尺寸/钳后尺寸)^(2×CAP_BOOST)。0 = 不补(近处不更亮); 0.5 = 按直径比补(近处炸点糊成光团)
const BRIGHT_BASE = 0.2;  // 亮度滑杆 100% 对应的系数: 与高斯亮核配套标定(0.6 时爆裂后 0.5s 内辉光会把炸点周围的天空冲灰)

// ---- 余烬池 / 口径 / 闪星 (v2.1) ----
const EMAX = 131072;     // 余烬池容量: 塔顶大秀 100% 密度时一波的余烬峰值实测约 5 万, 200% 时约 10–11 万 (每波抽到哪些花型有波动,
                         // 雨帘 / 银冠最吃余烬); stats().emberOverflow 应为 0 (溢出 = 最老的余烬被提前抹掉, 尾迹凭空消失)
const REF_D = 140;       // 花型参数的标定距离（米）: 配方里的 px 尺寸与珠距在这个距离上成立
const REF_US = 635.3;    // 定调画布的 uScale（2560×1271 CSS 画布的半高）: 配方里的 px 按「相对画布半高的角度」生效, 换窗口大小观感不变
const CAL_MIN = 0.5;     // 口径下限: 炸点近于 CAL_MIN×REF_D = 70m 时整发弹不再缩小 —— 靠近只会让它在屏幕上更大更亮 (与原有火星同一行为)
const CAL_MAX = 2.4;     // 口径上限（约 340 米）
const SPACE_D = 45;      // 珠距的截止距离（米）: 炸点近于它时余烬的间距不再随距离变密
const MIN_SPACE = 0.25;  // 相邻两颗余烬的最小间距（米）: 贴脸的弹不至于掉落频率失控
const WIND = new THREE.Vector3(1.5, 0, 0.35); // 闪星随风漂移的速度（米/秒）
// 余烬亮度衰减查表: (余寿/寿命)^1.25 取 1024 档。每帧要对所有活着的余烬算一遍衰减 (200% 密度时峰值近 10 万颗),
// 两次开方在这一步上是最贵的运算; 查表一次访存, 精度 1‰ 对亮度没有可见影响
const FADE_N = 1024;
const FADE = new Float32Array(FADE_N + 1);
for (let i = 0; i <= FADE_N; i++) FADE[i] = Math.pow(i / FADE_N, 1.25);
const DK_N = 160;        // 阻尼档位数（档位 = 阻尼率 × 20, 最大 8/秒）; 每帧只算一张 exp 表, 粒子查表。
                         // v2.4 (2026-11-29): 64 → 160 —— 大秀 B 的「芯」要 7.5/秒的阻尼 (0.3 秒撑开, 与实拍一致), 原上限 3.2/秒不够; 0–63 档的值不变
const dk = new Float32Array(DK_N);

export const KIND_NAME = { A: "牡丹发射架", B: "垂柳塔", C: "椰芯连环炮" };

const PAL_A = ["#FFA53B", "#9B5BFF", "#8CFF4A", "#C43B3B", "#FFE9C4", "#8FE3D9"]; // 牡丹: 品牌六色
const PAL_B = ["#FFC46B", "#FFE9C4", "#FFA53B", "#FFD9A0"];                        // 垂柳: 金瀑系
const PAL_C = ["#8CFF4A", "#9B5BFF", "#8FE3D9", "#C4FF5A"];                        // 椰芯: 磷光系
const COL_TRAIL = "#FFD9A0";   // 尾迹暖金
const COL_WHITE = "#FFF6E0";   // 白热
// manifest 缺失时的兜底 6 站（与 model/park_env/park_env.py LAUNCHER_SITES 同步; dx/dz = 朝园心单位向量）
const FALLBACK = [
  { id: "L1", kind: "A", x: 22,   z: 22, dx: -0.707, dz: -0.707, mz: 1.63 },
  { id: "L2", kind: "A", x: 56,   z: -30, dx: -0.882, dz: 0.473, mz: 1.63 },
  { id: "L3", kind: "B", x: 43.5, z: 45,  dx: -0.695, dz: -0.719, mz: 2.92 },
  { id: "L4", kind: "B", x: -55,  z: -30, dx: 0.878,  dz: 0.479,  mz: 2.92 },
  { id: "L5", kind: "C", x: -30,  z: 24,  dx: 0.781,  dz: -0.625, mz: 1.28 },
  { id: "L6", kind: "C", x: 11,   z: 84,  dx: -0.13,  dz: -0.991, mz: 1.28 },
];

// 火星纹理: 高斯亮核 + 弱晕。片元按 alpha² 落地(加色混合写法见片元着色器), 所以这里画的是
// alpha = exp(-½(r/σ)²), σ = 0.52 个渐变半径 → 实际亮度半高全宽约为精灵直径的 41%。
// (旧纹理是 55% 半径内全亮的平顶圆片: 远看是光点, 近看就是一张软边圆片——没有亮核, 变暗时只剩灰色平圆片)
const GLOW_SIGMA = 0.52;
function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  for (let i = 0; i < 24; i++) {
    const t = i / 24;
    grad.addColorStop(t, `rgba(255,255,255,${Math.exp(-0.5 * (t / GLOW_SIGMA) ** 2).toFixed(4)})`);
  }
  grad.addColorStop(1, "rgba(255,255,255,0)"); // 渐变圆外(精灵四角)取末档颜色, 末档必须归零, 否则四角带一层淡光
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const _pal = {};
function pal(kind) {
  if (!_pal[kind]) _pal[kind] = { A: PAL_A, B: PAL_B, C: PAL_C }[kind].map((h) => new THREE.Color(h));
  return _pal[kind];
}

// ---------- 新花型配方 (v2.1) ----------
// px = 定调画布 (半高 REF_US) 上、距离 dm 处的 CSS 像素: aSize = px·dm/REF_US, 与当前画布无关 ——
//      着色器按当前 uScale 投影, 换窗口大小对应的角度不变; 炸点近于 70m 时 dm 停在 70m (靠近只会更大更亮, 同原有火星)
// sp = 星体初速 米/秒 / life = 寿命秒 / g 重力 / drag 阻尼率(每秒) / boost 亮度系数(与原有火星同口径, 再乘 BRIGHT_BASE)
// trail = 尾迹: sp 屏幕珠距(px) / life 余烬寿命 / px 余烬大小 / eb 余烬亮度系数; 缺 col = 与星体同色
// 每一发的口径 k = 炸点到相机的距离 / REF_D（钳在 CAL_MIN..CAL_MAX）: 速度、重力 ×k, 数量 ×√k —— 远处的弹屏幕大小与 140m 一致
const NEW_PAL = {
  rain: ["#FFB347", "#F4F8FF"],                                   // 雨帘: 金 / 银
};
const RECIPES = {
  palm: {
    name: "金椰", cone: 78, n: 26, sp: [16, 22], px: 17, col: "#FFF3DC", boost: 4.2, life: [2.7, 3.2], g: 4.0, drag: 0.45,
    trail: { sp: 2.6, life: 1.1, px: 22, eb: 0.55, col: "#FFA030" },            // 粗叶瓣: 密而大的橙金余烬
    glow: { every: 4, px: 44, eb: 0.14, life: 1.2, col: "#FF8A28" },            // 叶瓣外圈柔光: 每掉 4 颗余烬补一颗又大又淡的
    rain: { from: 0.55, rate: 10, life: 1.8, px: 3.0, eb: 1.4, col: "#FFA53B", g: 2.5 }, // 寿命过半后掉金雨
    sound: "B", flash: 60,
  },
  crown: {
    name: "银冠", n: 130, sp: [15, 21], px: 13, col: "#FFFFFF", boost: 5.0, life: [2.3, 2.7], g: 3.4, drag: 0.6,
    trail: { sp: 5.5, life: 2.2, px: 3.6, eb: 3.4, col: "#F4F8FF", g: 0.6, drag: 1.2 },                     // 珠串线
    strobe: { freq: [5, 9], duty: 0.42, life: [5, 7], g: 0.9, boost: 5.5, px: 8, col: "#FFFFFF" },         // 线熄灭后亮头转闪星
    sound: "A", flash: 60,
  },
  // 七彩雨帘 (v2.3, 取代彩叶; 2026-11-29 按用户反馈改成和普通雨帘同一副轮廓): 每发一色 (红橙黄绿青蓝紫, 颜色下标 = 壳体的 ci,
  //   爆裂闪光与升空亮头同色)。枝条与烟尾交给 fx/fw_curtain.js 画 —— 那边照 RECIPES.rain 的运动参数 (横向低速、竖直只微微向上) × 1.4
  //   生成枝条, 轮廓是和雨帘同一把左右对称的圆伞。下面是没有接那个模块时的兜底画法: 和雨帘同一种散开方式 (带 up, 走 rain 那条分支),
  //   一把同色细枝、不带珠串; 接了就不用
  curtain: {
    name: "七彩雨帘", curtain: true, cols: CURTAIN_COLORS.map((c) => c.line),
    n: 140, sp: [4.2, 12.6], up: [1.4, 4.2], px: 6, boost: 4.5, life: [2.7, 3.9], g: 19.6, drag: 0.5,
    sound: "A", flash: 50,
  },
  strobe: {
    name: "闪星", n: 240, sp: [8, 26], px: [6, 10], col: "#FFFFFF", boost: 5.0, freq: [4, 9], duty: 0.45, life: [5, 8], g: 1.3, drag: 0.4,
    sound: "C", flash: 50,
  },
  rain: {
    name: "雨帘", n: 200, sp: [3, 9], up: [1, 3], px: 6, cols: NEW_PAL.rain, boost: 4.5, life: [3.0, 3.6], g: 14, drag: 0.5,
    trail: { sp: 3.0, life: 1.1, px: 5, eb: 3.0, g: 6.0, drag: 0.6 },                                          // 终速 28 m/s, 约 3.5s 落 50 多米
    sound: "B", flash: 50,
  },
};
export const RECIPE_NAME = Object.fromEntries(Object.entries(RECIPES).map(([k, v]) => [k, v.name]));
// 常规秀 / 终曲里新花型的占比与权重（F 点射与地标礼花仍用发射架自己的型号, 行为不变）
const NEW_MIX = 0.45;
const NEW_MIX_FINALE = 0.35;
const NEW_WEIGHTS = [["palm", 30], ["curtain", 25], ["crown", 20], ["rain", 15], ["strobe", 10]];

// ---------- 第二种大秀「和风·菊」专用的花型 (v2.4, 2026-11-29) ----------
// 只有大秀 B (fx/fw_show_jp.js) 与调试接口用, 不进常规秀 / 终曲的轮换 (NEW_WEIGHTS 里没有它们; RECIPES 也没动 —— 那边还是五种)。
//   ribbons = fx/fw_trails.js 里的花型 id: 每根彗星是一条面片带, 由那边的顶点着色器画; 这里只管爆裂闪光与音色, 没接那个模块时兜底成牡丹
//   其余是点状星, 出在星体池里 (口径 / 尺寸 / 珠距与上面五种新花型同口径); splitEl = [上半球的颜色, 下半球的颜色]
const SHOW_RECIPES = {
  // voice = n: 每 n 发只有一发出声 (出膛与爆裂各算各的, 见 voiced) —— 和风大秀的墙每秒二三十发, 每发都响会糊成一片; 不写 = 每发都响
  // tracer = true: 出膛后带升空亮柱 (fx/fw_ground.js) —— 一朵一朵的大弹才有 (用户 2026-11-30: 这场所有大弹都带); 芯与墙里的小弹不带
  kiku:   { name: "巨菊", ribbons: "kiku", col: "#FFF4EC", sound: "B", flash: 70, tracer: true },
  yanagi: { name: "银柳", ribbons: "yanagi", col: "#FFF4EC", sound: "A", flash: 30, voice: 5 },
  brush:  { name: "金椰束", ribbons: "brush", col: "#FFE9C4", sound: "B", flash: 30, voice: 4 },
  kamuro: { name: "金瀑布", ribbons: "kamuro", col: "#FFD9A0", sound: "B", flash: 30, tracer: true },
  srain:  { name: "银雨", ribbons: "srain", col: "#F4F8FF", sound: "C", flash: 20, voice: 6 },
  kikuG:  { name: "金菊", ribbons: "kikuG", col: "#FFE0A0", sound: "A", flash: 40, tracer: true },
  ring:   { name: "小金菊", ribbons: "ring", col: "#FFE9C4", sound: "C", flash: 30, voice: 2 },
  // 芯: 巨菊开口前 0.35 秒先开的小菊 (红 / 金) —— 一团密实的彩色点, 角半径约 5°, 约 0.3 秒就撑到九成 (实拍: 红球一出现就是全尺寸)
  pistil: { name: "芯", n: 320, sp: [88, 95], px: 9, cols: ["#FF3B30", "#FFB45A"], boost: 5.0, life: [0.9, 1.2], g: 6, drag: 7.5,
            trail: { sp: 3.0, life: 0.35, px: 6, eb: 2.2, g: 0.5, drag: 6.0 }, sound: "C", flash: 50 },
  // 红星带: 贴地横带里的一小簇红点, 只有很短的尾
  reds:   { name: "红星带", n: 60, sp: [10, 16], px: 11, col: "#FF3B30", boost: 4.6, life: [1.6, 2.2], g: 4, drag: 2.0,
            trail: { sp: 2.4, life: 0.3, px: 6, eb: 1.2 }, sound: "C", flash: 20, voice: 5 },
  // 双色牡丹: 上红下蓝的点状星
  peony2: { name: "双色牡丹", n: 420, sp: [56, 64], px: 9, col: "#FFFFFF", splitEl: ["#FF3045", "#5AD8FF"], boost: 3.2, life: [1.7, 2.1], g: 9, drag: 2.9,   // 整朵都是彩色: 提亮过度红蓝会被冲成白, 比「牡丹」的 5.5 低一档
            trail: { sp: 2.4, life: 0.28, px: 5, eb: 1.5 }, sound: "A", flash: 60, tracer: true },
  // 白闪排: 低空一排明灭的白点 (和风大秀的高潮; strobe: true = 一出生就是闪星, 走「闪星」那条分支)
  wflash: { name: "白闪排", strobe: true, n: 90, sp: [6, 12], px: [13, 17], col: "#FFFFFF", boost: 5.0, freq: [4, 9], duty: 0.45, life: [1.6, 2.6], g: 1.3, drag: 0.4,
            sound: "C", flash: 50, voice: 2 },
};
// 出声节流 (v2.4): 花型带 voice = n 的, 每 n 发只有一发出声; 按花型分开计数 (出膛 / 爆裂各一张表)
const voiceN = { launch: new WeakMap(), burst: new WeakMap() };
const voiced = (kind, R) => {
  const n = R?.voice;
  if (!n) return true;
  const m = voiceN[kind], c = ((m.get(R) ?? 0) + 1) % n;
  m.set(R, c);
  return c === 1;
};
const recipeOf = (id) => RECIPES[id] ?? SHOW_RECIPES[id] ?? null;

const _hex = {};
function hexCol(h) {
  if (!_hex[h]) _hex[h] = new THREE.Color(h);
  return _hex[h];
}
const dragLv = (rate) => Math.max(0, Math.min(DK_N - 1, Math.round(rate * 20)));
const rr = (a) => a[0] + Math.random() * (a[1] - a[0]);
// 锥内均匀采样（+Y 为轴, half = 半角弧度）与全球面均匀采样
function coneDir(half, out) {
  const ct = Math.cos(half) + Math.random() * (1 - Math.cos(half));
  const st = Math.sqrt(1 - ct * ct), ph = Math.random() * Math.PI * 2;
  return out.set(st * Math.cos(ph), ct, st * Math.sin(ph));
}
function sphereDir(out) {
  const ct = Math.random() * 2 - 1, st = Math.sqrt(1 - ct * ct), ph = Math.random() * Math.PI * 2;
  return out.set(st * Math.cos(ph), ct, st * Math.sin(ph));
}
function pickRecipe() {
  let u = Math.random() * NEW_WEIGHTS.reduce((s, w) => s + w[1], 0);
  for (const [id, w] of NEW_WEIGHTS) { if ((u -= w) < 0) return id; }
  return NEW_WEIGHTS[0][0];
}

export function createFireworks(scene, { camera, audio, renderer }) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(MAX * 3).fill(-9999);
  const colA = new Float32Array(MAX * 3);
  const sizeA = new Float32Array(MAX);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(colA, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizeA, 1));
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: makeGlowTexture() }, uScale: { value: 720 },
        uMaxPx: { value: 720 }, uMinPx: { value: SIZE_MIN }, uBoostExp: { value: CAP_BOOST },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        uniform float uScale;
        uniform float uMaxPx;
        uniform float uMinPx;
        uniform float uBoostExp;
        varying vec3 vColor;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // 世界尺寸投影(与 three 内置 points 同式) → 钳到屏幕上下限; 上下限随 aSize 浮动
          float s = aSize * (uScale / max(1.0, -mv.z));
          float rel = clamp(sqrt(aSize / ${SIZE_REF}), 0.5, 1.45);
          float px = clamp(s, uMinPx * rel, uMaxPx * rel);
          // 被钳掉的尺寸补成亮度: 近处的火星更亮, 而不是更大
          vColor = aColor * pow(s / px, 2.0 * uBoostExp);
          gl_PointSize = px;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).a;
          // 加色混合按 src×srcAlpha 累加, 而 rgb 已乘过一次 a → 实际落地的亮度按 a² 衰减
          gl_FragColor = vec4(vColor * a, a);
        }`,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })
  );
  points.frustumCulled = false;
  points.renderOrder = 0;   // 透明层序 (v2.3): 星空 / 月亮光晕 (-1) → 七彩雨帘的烟尾 (-0.5, fx/fw_curtain.js) → 火星 (0): 雾盖得住星星, 火星永远画在雾上面
  scene.add(points);

  // 余烬池: 星体边飞边掉下来的小粒子（珠串尾迹 / 升空尾迹 / 亮头光晕）。与星体池同一套着色器源码和画法,
  // 共用同一组 uniforms; 颜色属性叫 aTint —— 取证脚本按 aColor 找星体池、数「爆裂后首批粒子的质心」, 余烬不该混进去
  const egeo = new THREE.BufferGeometry();
  const ePos = new Float32Array(EMAX * 3).fill(-9999);
  const eCol = new Float32Array(EMAX * 3);
  const eSize = new Float32Array(EMAX);
  egeo.setAttribute("position", new THREE.BufferAttribute(ePos, 3));
  egeo.setAttribute("aTint", new THREE.BufferAttribute(eCol, 3));
  egeo.setAttribute("aSize", new THREE.BufferAttribute(eSize, 1));
  const eAttrs = [egeo.attributes.position, egeo.attributes.aTint, egeo.attributes.aSize];   // 每帧按区间局部上传 (见 update 末尾)
  const emat = points.material.clone();
  emat.vertexShader = emat.vertexShader.replace("attribute vec3 aColor;", "attribute vec3 aTint;").replace("vColor = aColor *", "vColor = aTint *");
  Object.assign(emat.uniforms, points.material.uniforms);   // 两池共用同一组 uniform 对象, 每帧只更新一处
  const embers = new THREE.Points(egeo, emat);
  embers.frustumCulled = false;
  scene.add(embers);
  const eVel = new Float32Array(EMAX * 3);
  const eLife = new Float32Array(EMAX), eLife0 = new Float32Array(EMAX);
  const eBase = new Float32Array(EMAX * 3); // 余烬本色（已乘亮度系数）
  const eG = new Float32Array(EMAX), eD = new Uint8Array(EMAX);
  let eCursor = 0, eAlive = 0, emberOverflow = 0;
  // 槽位分配: 先复用烧完的槽位 (eFree 栈), 不够再往后扩 (eHigh)。活着的余烬因此始终集中在池子前段 [0, eHigh) ——
  // 每帧只积分、只上传这一段 (环形分配绕一圈后前段后段全是碰过的, 整池都得传: 4K@150% 下 13 万槽 × 28B ≈ 3.7MB/帧)
  const eFree = new Int32Array(EMAX);
  let eFreeN = 0, eHigh = 0;

  const vel = new Float32Array(MAX * 3);
  const life = new Float32Array(MAX);      // <=0 视为空闲（头部槽位不参与积分, 每帧直写）
  const life0 = new Float32Array(MAX);
  const base = new Float32Array(MAX * 3);  // 粒子本色（×2.2 提亮后写入 aColor）
  const gravA = new Float32Array(MAX);     // 每粒子重力（垂柳更强下垂）
  const twA = new Float32Array(MAX);       // 微闪烁幅度（0 = 不闪）
  const phA = new Float32Array(MAX);       // 微闪烁相位
  const splitA = new Float32Array(MAX);    // >0: 剩余寿命到达此值时二次炸裂（椰芯）
  // v2.1 星体模式: 0 = 原有粒子（下面的定式不变）/ 1 = 带尾迹的星体 / 2 = 闪星
  const modeA = new Uint8Array(MAX);
  const dLvA = new Uint8Array(MAX);         // 每颗星体的阻尼档（模式 1 / 2 用; 原有粒子仍用全局 DRAG_PER_S）
  const tStyA = new Array(MAX).fill(null);  // 尾迹样式 { life, kSize, boost, col, g, drag }
  const tAccA = new Float32Array(MAX), tRateA = new Float32Array(MAX);    // 掉落累计 / 频率（颗每秒）
  const gStyA = new Array(MAX).fill(null), gCntA = new Uint8Array(MAX);   // 叶瓣柔光样式与计数
  const rStyA = new Array(MAX).fill(null), rAccA = new Float32Array(MAX); // 金雨样式与累计
  const sStyA = new Array(MAX).fill(null);  // 闪星样式 { freq, duty, life, g, boost, kSize, col }（星体转闪星时全用; 直接出生的闪星只取 duty）
  const sFreqA = new Float32Array(MAX), sT0A = new Float32Array(MAX);     // 明灭频率 / 开始明灭的时刻（之前全亮）
  let cursor = HEAD_MAX;

  // 爆裂闪光 + 管口点火闪光（强度指数衰减, 归零后无开销感知）
  const flash = new THREE.PointLight("#ffffff", 0, 240, 1.8);
  const mflash = new THREE.PointLight("#ffd9a0", 0, 30, 2.0);
  scene.add(flash, mflash);

  let launchers = FALLBACK;
  let cdUntil = new Float64Array(FALLBACK.length).fill(-1);   // 各发射架的装填截止时刻（随 setLaunchers 重建）
  const tubeCursor = {};   // v2.8: 园内每座发射架下一发从哪根管出 (多管的轮换); 键 = 发射架 id
  const shells = [];    // 升空壳体 { p, v, kind, color, head, acc, T?, p0?, aid? }; T>0 = 定向弹
  const pending = [];   // 齐射队列 { at, lid, aim? }; aim = 定向弹的炸点 { x, y, z, T, aid }
  let period = 30;      // 自动秀间隔（秒, 0 = 关闭）
  let bright = 1;
  let height = 55;      // 地面炸点高度（米, 设置项「地面炸点高度」; 花型内再叠 ±8% 自然变化）
  // 地标礼花: anchors = [{ id, lid, x, z, eye }] 由 fx/fw_director.js 按实际地标几何登记;
  // 炸点 = (x, eye + saluteDy, z), 设置项「到顶礼花」是总开关
  let anchors = [];
  let saluteOn = true;
  let saluteDy = 0;       // 「地标炸点高度」: 相对各处观景眼位的高度差（米, 0 = 平视）
  const saluteAt = {};    // 各炸点上一发的发射时刻（导演据此给塔顶驻留留间隔）
  let onBurst = null;     // 取证钩子: 每次爆裂回调 { kind, x, y, z, t, aimed, aid, recipe, show }
  let onCurtain = null;  // 七彩雨帘的钩子 (v2.3, fx/fw_curtain.js): 验收脚本会改写上面的 onBurst, 所以雨帘单独走这一个
  let onRibbons = null;  // 拖尾花型的钩子 (v2.4, fx/fw_trails.js): 线型花型爆裂时把炸点 / 口径 / 花型交过去 (同上, 单独走这一个)
  let onLaunch = null;    // 取证钩子: 每次出膛回调 { t, x, y, z, kind, recipe, aimed, show, T }
  let onAscent = null;    // 升空亮柱的钩子 (v2.6, fx/fw_ground.js): 定向弹出膛时回调 { t, x, y, z, vx, vy, vz, T, recipe, tracer, show } (单独走这一个, 验收会改写上面的 onLaunch)
  let onMuzzle = null;    // 状态环的钩子 (v2.9, fx/fw_status.js): 每根管出膛时回调 { t, tid, lid, x, y, z } —— tid = 管号, lid = 园内发射架的下标 (门口的管 / 没有管 = null)。
                          //   也单独走这一个: 取证要出膛事件请用 onLaunch, 别改写它 (改写了发射器的状态环就不亮了)
  let overflow = 0;       // 池子真满时覆写存活粒子的累计数（取证用, 正常为 0）
  let salutesQueued = 0;  // 已入列的地标礼花累计数（取证用: 每轮秀后排了几发）
  let regularOn = true;   // 设置「普通烟花」: 自动烟花 / F 点射 / 到顶礼花的总开关（在飞的弹照常烧完; 不影响大秀）
  let showLock = false;   // 大秀放映期间压住普通烟花（由大秀置位）, 两边不会同时放
  const blocked = () => (showLock ? "show" : !regularOn ? "off" : "");   // "" = 放行; 否则返回拒绝原因
  let nextShow = 8;     // 入园后 8s 首秀
  let showCount = 0;
  let now = 0;
  let headCursor = 0;
  const headOwner = new Array(HEAD_MAX).fill(null);   // 每个亮头槽位此刻属于哪一颗在飞的壳体

  const _c = new THREE.Color();
  const _c2 = new THREE.Color();
  const _v = new THREE.Vector3();
  const _tp = new THREE.Vector3();
  const _prev = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _bp = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _trailCol = hexCol(COL_TRAIL);

  // 声学参数: 事件位置 → 到相机的距离 + 相对相机右方的方位（-1 左 .. 1 右）
  function acoustics(p) {
    if (!camera) return { dist: 60, pan: 0 };
    _v.set(p.x - camera.position.x, p.y - camera.position.y, p.z - camera.position.z);
    const d = _v.length() || 1;
    _right.setFromMatrixColumn(camera.matrixWorld, 0);
    return { dist: d, pan: PAN_SPREAD * Math.max(-1, Math.min(1, _v.dot(_right) / d)) };
  }

  function spawn(p, v, color, l, size, opt = {}) {
    let i = cursor;
    if (life[i] > 0) {
      // 环形的下一格还活着 → 往后找空位（扫完一整圈），池子真的满了才覆写。
      // 纯环形在终曲里会追上还没烧完的第一波火星（垂柳寿命 3–4s 比绕池一圈的时间长），让它们提前消失;
      // 同一场爆裂的几百颗火星在池里连成一片, 所以要扫到圈底, 不能只探一小段。
      // 常规秀下一格总是空的, 走不到这里, 与逐格环形完全一致
      const nMax = MAX - HEAD_MAX;
      let n = 0;
      do {
        i = HEAD_MAX + ((i - HEAD_MAX + 1) % nMax);
        n++;
      } while (life[i] > 0 && n < nMax);
      if (life[i] > 0) overflow++;   // 池子真满: 只能覆写（取证用, 正常为 0）
    }
    cursor = HEAD_MAX + ((i - HEAD_MAX + 1) % (MAX - HEAD_MAX));
    const i3 = i * 3;
    pos[i3] = p.x; pos[i3 + 1] = p.y; pos[i3 + 2] = p.z;
    vel[i3] = v.x; vel[i3 + 1] = v.y; vel[i3 + 2] = v.z;
    life[i] = l; life0[i] = l;
    sizeA[i] = size;
    gravA[i] = opt.g ?? GRAV;
    twA[i] = opt.tw ?? 0;
    phA[i] = Math.random() * Math.PI * 2;
    splitA[i] = opt.splitAt ?? 0;
    // v2.1 模式 1 / 2: 带尾迹的星体与闪星（原有粒子一律是模式 0, 不走这里）
    const m = opt.mode ?? 0;
    modeA[i] = m;
    if (m) {
      dLvA[i] = dragLv(opt.drag ?? 0.5);
      tStyA[i] = opt.trail ?? null; tRateA[i] = opt.rate ?? 0; tAccA[i] = Math.random();
      gStyA[i] = opt.glow ?? null; gCntA[i] = 0;
      rStyA[i] = opt.rain ?? null; rAccA[i] = 0;
      sStyA[i] = opt.strobe ?? null;
      sFreqA[i] = opt.strobe ? rr(opt.strobe.freq) : 0;
      sT0A[i] = m === 2 ? now + (opt.delay ?? 0) : 0;   // 直接出生的闪星: 先全亮一会儿再开始明灭
    }
    // 固有色提亮: 补 ACES 中调压缩, 重叠处推过 bloom 阈值; bvar = 亮度随机分层 (颗粒分明)
    const boost = (opt.boost ?? 2.2) * (opt.bvar ? 0.5 + Math.random() : 1);
    base[i3] = color.r * boost; base[i3 + 1] = color.g * boost; base[i3 + 2] = color.b * boost;
  }

  function kill(i) {
    if (i < 0) return;   // 取证的 debugBurst 没有升空亮头
    life[i] = 0;
    const i3 = i * 3;
    colA[i3] = colA[i3 + 1] = colA[i3 + 2] = 0;
    pos[i3 + 1] = -9999;
  }

  // 余烬: 留在原地慢慢变暗的小粒子, 进余烬池（先复用烧完的槽位, 再往后扩; 整池都活着才覆写）
  function ember(x, y, z, vx, vy, vz, c, boost, l, size, g = 0.5, drag = 1.5) {
    let i;
    if (eFreeN > 0) i = eFree[--eFreeN];
    else if (eHigh < EMAX) i = eHigh++;
    else {
      // 余烬池真满: 没有空槽, 只能覆写 (环形指针扫过去的第一颗; 取证用, 正常为 0 —— 溢出 = 被覆写的尾迹凭空消失)
      i = eCursor;
      let n = 0;
      while (eLife[i] <= 0 && n < EMAX) { i = (i + 1) % EMAX; n++; }
      emberOverflow++;
      eCursor = (i + 1) % EMAX;
    }
    if (eLife[i] > 0) eAlive--;   // 被覆写的那颗
    eAlive++;
    const i3 = i * 3;
    ePos[i3] = x; ePos[i3 + 1] = y; ePos[i3 + 2] = z;
    eVel[i3] = vx; eVel[i3 + 1] = vy; eVel[i3 + 2] = vz;
    eLife[i] = eLife0[i] = l;
    eSize[i] = size;
    eG[i] = g; eD[i] = dragLv(drag);
    const r = c.r * boost, gg = c.g * boost, b = c.b * boost;
    eBase[i3] = r; eBase[i3 + 1] = gg; eBase[i3 + 2] = b;
    eCol[i3] = r * bright; eCol[i3 + 1] = gg * bright; eCol[i3 + 2] = b * bright;
  }

  // 常规弹的升空秒数: 竖直速度从 v0y 降到 V_BURST。定向弹拿它当飞行时长 —— 到点时竖直速度恰为 V_BURST
  // (近顶点, 与常规弹同观感), 哨音长度也与常规弹同口径
  function ascentTime(dy) {
    const h = Math.max(3, dy);
    return Math.min(3.6, Math.max(1.6, (-V_BURST + Math.sqrt(V_BURST * V_BURST + 2 * SHELL_G * h)) / SHELL_G));
  }

  // ---------- 发射 ----------
  // aim 省略 = 常规弹: 园内发射架 (L 带 tubes, v2.8) 从管口严格沿管轴出膛, v.y 降到 V_BURST 即爆;
  //              园外虚拟发射点 / 兜底表 (没有管) 仍是竖直上升 + 朝发射方向漂移
  // aim = { x, y, z, T } = 定向弹（地标礼花）: 飞满 T 秒恰好落在 (x, y, z)
  // aim = { tube: true, v: [vx, vy, vz], T, tid } = 管口出膛（门口花火阵的实体发射管, 见 launchTube）: L 带 ax/ay/az 管轴
  // 发射架的弹: recipeId 省略 = 发射架自己的型号（F 点射 / 地标礼花 / 常规秀里没抽到新花型的弹）; 给了 = 用新花型炸开
  function launchShell(lid, aim, recipeId) {
    const L = launchers[lid];
    if (L) launchFrom(L, aim, recipeId, false, lid);
  }

  // 园内发射架的这一发从哪根管出 (v2.8): 清单里每座带 tubes [{ id, muzzle, axis, r }], 多管的每次轮换一根;
  // 园外虚拟发射点 (fx/fw_show.js) 与兜底表没有 tubes → null (仍从发射点正中出膛)
  function nextTube(L) {
    const n = L?.tubes?.length;
    if (!n) return null;
    const k = tubeCursor[L.id] ?? 0;
    tubeCursor[L.id] = (k + 1) % n;
    return L.tubes[k];
  }

  // 发一发: L = 发射架表里的一项, 或大秀的园外虚拟发射点 (fx/fw_show.js; 没有模型, 只用它的位置);
  // aim = 定向炸点 (省略 = 发射架的常规弹道); show = 大秀的弹 (不受「普通烟花」开关约束, 互斥由大秀的状态机保证)
  function launchFrom(L, aim, recipeId, show, lid = null) {   // lid = 园内发射架的下标 (只带给状态环的钩子, 可以没有)
    const kind = L.kind;
    const colors = pal(kind);
    const color = colors[(Math.random() * colors.length) | 0];
    const recipe = recipeId && recipeOf(recipeId) ? recipeId : null;
    const ci = (Math.random() * (recipe ? recipeOf(recipe).cols?.length ?? 1 : 1)) | 0;   // 新花型的配色下标
    // 常规弹: 炸点高度 -> 反解初速（v.y 降到 V_BURST 时爆, 高度补回 V_BURST²/2g）
    const h = Math.max(20, height * (1 + (Math.random() - 0.5) * 0.16));
    const v0y = Math.sqrt(2 * SHELL_G * (h + 0.42));
    // 管口出膛 (v2.5, 门口花火阵的实体发射管): 初速沿管轴, 管口不抖、炸点不散布 —— 弹看得见是从哪根管里出来的
    const tube = !!aim?.tube;
    // 园内发射架 (v2.8): 从自己的一根管的管口出膛 —— 常规弹严格沿管轴 (下面 mt 分支); 地标礼花保留定向弹道, 只是把出膛点挪到管口
    // (aim 分支按 p = 管口反解初速)。门口的管由 launchTube 直接给定 (aim.tube), 不走这里
    const mt = tube ? null : nextTube(L);
    const along = tube || !!mt;                                     // 管口点火: 火花顺着管轴喷
    const kx = mt ? mt.axis[0] : L.ax, ky = mt ? mt.axis[1] : L.ay, kz = mt ? mt.axis[2] : L.az;   // 管轴
    const jr = along ? 0 : 0.12;
    if (mt) _tp.set(mt.muzzle[0], mt.muzzle[1], mt.muzzle[2]);
    else _tp.set(L.x + (Math.random() - 0.5) * 2 * jr, L.mz, L.z + (Math.random() - 0.5) * 2 * jr);
    // 管口点火: 迸火花 + 光脉冲（升空声在壳体入列后触发, 需要用到初速算升空时长）
    for (let k = 0; k < 10; k++) {
      if (along) _v.set(kx * 3 + (Math.random() - 0.5) * 2.4, ky * 3 + 0.8 + Math.random() * 2, kz * 3 + (Math.random() - 0.5) * 2.4);
      else _v.set((Math.random() - 0.5) * 3.4, 0.8 + Math.random() * 2.2, (Math.random() - 0.5) * 3.4);
      spawn(_tp, _v, _c.set(COL_TRAIL), 0.22 + Math.random() * 0.22, 1.5 + Math.random() * 0.5);
    }
    mflash.position.copy(_tp);
    mflash.intensity = 14 * bright;
    const p = _tp.clone();
    let v, asc;
    if (tube) {
      // v = 给定初速 × 管轴 (由调用方算好), 飞满 T 秒在 p + v·T − ½g·T² 炸 (大秀脚本按「升到最高点炸」给定 v 和 T)
      v = new THREE.Vector3(aim.v[0], aim.v[1], aim.v[2]);
      asc = aim.T;
      _bp.copy(p).addScaledVector(v, asc);
      _bp.y -= 0.5 * SHELL_G * asc * asc;
    } else if (aim) {
      // 定向: 炸点加少量散布（垂直于射向 ±1m / 高度 ±2%）;
      // p(T) = q → v = (q − o)/T + ½·g·T（竖直）; T 由 ascentTime 按炸点高度给出
      const T = aim.T ?? ascentTime(aim.y - L.mz);
      const ddx = aim.x - p.x, ddz = aim.z - p.z;
      const dl = Math.hypot(ddx, ddz) || 1;
      const lat = (Math.random() - 0.5) * 2;
      const q = new THREE.Vector3(
        aim.x + (-ddz / dl) * lat,
        aim.y * (1 + (Math.random() - 0.5) * 0.04),
        aim.z + (ddx / dl) * lat
      );
      _bp.copy(q);                                    // 炸点（升空声收尾用）
      v = q.sub(p).divideScalar(T);
      v.y += 0.5 * SHELL_G * T;
      asc = T;
    } else if (mt) {
      // 园内发射架的常规弹 (v2.8): 严格沿管轴出膛。竖直初速同上 —— v.y 降到 V_BURST 即爆, 升空时长与相对管口的炸点高度都和以前一样;
      // 水平分量 = v0y / tan(仰角): 炸点离管口 v0y × 升空时长 / tan(仰角) 米 (仰角 74° / 78° / 80° → 约 29 / 22 / 18 m), 落在管口指的方向上
      const sp = v0y / mt.axis[1];
      v = new THREE.Vector3(mt.axis[0] * sp, v0y, mt.axis[2] * sp);
      asc = (v0y - V_BURST) / SHELL_G;
      _bp.copy(_tp).addScaledVector(v, asc);
      _bp.y = _tp.y + v0y * asc - 0.5 * SHELL_G * asc * asc;
    } else {
      // 壳体: 沿发射方向漂移 + 少量横向散布 (园外虚拟发射点 / 没带管的兜底表)
      const hs = 2.0 + Math.random() * 2.0;
      const px = -L.dz, pz = L.dx; // 横向单位向量
      v = new THREE.Vector3(
        L.dx * hs + px * (Math.random() - 0.5) * 1.4,
        v0y,
        L.dz * hs + pz * (Math.random() - 0.5) * 1.4
      );
      asc = (v0y - V_BURST) / SHELL_G;
      _bp.copy(_tp).addScaledVector(v, asc);
      _bp.y = _tp.y + v0y * asc - 0.5 * SHELL_G * asc * asc;
    }
    const head = headCursor;
    // 槽位还让上一颗在飞的壳体占着 (32 个亮头槽全满): 先来的那颗让出亮头 (只剩尾迹), 到点照常炸
    if (headOwner[head]) headOwner[head].head = -1;
    headCursor = (headCursor + 1) % HEAD_MAX;
    const sh = aim
      ? { p, v, kind, color, head, acc: 0, T: asc, p0: p.clone(), aid: aim.aid ?? null, recipe, ci, sg: L.gain ?? 1 }   // sg = 这一发的音量倍率 (随发射点给)
      : { p, v, kind, color, head, acc: 0, T: 0, v0y: v.y, recipe, ci, sg: L.gain ?? 1 };
    sh.show = !!show;
    headOwner[head] = sh;
    shells.push(sh);
    // 升空声: 管口闷响 + 连续哨音。哨音响到炸点为止, 时长 = 实际升空时间（与壳体积分同口径）;
    // endDist = 炸点到听者的距离, 哨音收尾落在「炸点时刻 + 炸点声延迟」
    // 升空亮柱 (v2.6): 飞行时长已知的弹 (定向 / 管口出膛) 把初速交给 fx/fw_ground.js —— 位置按同一个闭式解算, 亮柱的头与彗星头重合
    if (aim) onAscent?.({ t: now, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, T: asc, recipe, tracer: !!(recipe && recipeOf(recipe).tracer), show: !!show });
    if (audio && voiced("launch", recipe ? recipeOf(recipe) : null)) audio.fireworkLaunch({ ...acoustics(_tp), ascent: asc, endDist: acoustics(_bp).dist, gain: L.gain ?? 1 });
    onLaunch?.({ t: now, x: p.x, y: p.y, z: p.z, kind, recipe, aimed: !!aim, show: !!show, T: asc,
      vx: v.x, vy: v.y, vz: v.z, tid: aim?.tid ?? mt?.id ?? null });   // v2.5: 初速 (取证核对「沿管轴出膛」) 与管号 (v2.8: 园内的管也带)
    const tid = aim?.tid ?? mt?.id ?? null;
    if (tid !== null) onMuzzle?.({ t: now, tid, lid: mt ? lid : null, x: p.x, y: p.y, z: p.z });   // 状态环 (v2.9): 这根管出膛了。门口的管 (aim.tube) 没有发射架
  }

  // 白热爆闪帧: 数颗超大短命白粒子, 爆裂瞬间的"裂"感
  function flashFrame(p, n, size) {
    _c.set(COL_WHITE);
    for (let k = 0; k < n; k++) {
      _v.set((Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 2.4);
      spawn(p, _v, _c, 0.08 + Math.random() * 0.05, size * (0.8 + Math.random() * 0.5), { boost: 3.2 });
    }
  }

  function burstPeony(sh) {
    // 颗粒语言 (用户确认 2026-11-17): ~820 颗细粒锐利光点, 22% 型色 + 78% 金白, 亮度随机分层
    const n = 760 + ((Math.random() * 160) | 0);
    for (let k = 0; k < n; k++) {
      const u = Math.random() * 2 - 1;
      const phi = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const r = Math.random();
      // 三层速度: 内芯 / 中层 / 外壳 —— 外壳 16-24 m/s 快速撑开
      const sp = r < 0.3 ? 5 + Math.random() * 3 : r < 0.7 ? 10 + Math.random() * 6 : 16 + Math.random() * 8;
      _v.set(s * Math.cos(phi) * sp, u * sp * 0.92, s * Math.sin(phi) * sp);
      const cr = Math.random();
      const c = cr < 0.22 ? sh.color : cr < 0.55 ? _c.set("#FFE9C4") : _c2.set(COL_WHITE);
      spawn(sh.p, _v, c, 1.4 + Math.random() * 0.8, 1.6 + Math.random() * 1.0,
        { bvar: true, tw: 0.25 + Math.random() * 0.2, boost: 5.5 });
    }
    flashFrame(sh.p, 3, 5);
  }

  function burstWillow(sh) {
    // 金瀑颗粒雨: ~420 颗金粒长寿命强重力下垂
    const n = 380 + ((Math.random() * 80) | 0);
    for (let k = 0; k < n; k++) {
      const u = Math.random() * 2 - 1;
      const phi = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const sp = 6 + Math.random() * 5;
      _v.set(s * Math.cos(phi) * sp, u * sp, s * Math.sin(phi) * sp);
      const c = pal("B")[(Math.random() * 4) | 0];
      spawn(sh.p, _v, c, 3.0 + Math.random(), 1.25 + Math.random() * 0.85,
        { g: 5.0, bvar: true, tw: 0.35, boost: 5.8 });
    }
    flashFrame(sh.p, 3, 5);
  }

  function burstCrossette(sh) {
    // 16-20 颗大火星, 0.8-1.2s 后二次炸裂成微星簇
    const n = 16 + ((Math.random() * 5) | 0);
    for (let k = 0; k < n; k++) {
      const u = Math.random() * 2 - 1;
      const phi = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const sp = 9 + Math.random() * 4;
      _v.set(s * Math.cos(phi) * sp, u * sp, s * Math.sin(phi) * sp);
      const splitAt = 0.8 + Math.random() * 0.4;
      // 星体寿命 = 分裂时刻, 到点让位给微星簇
      spawn(sh.p, _v, sh.color, splitAt + 0.05, 2.4 + Math.random() * 1.0,
        { bvar: true, tw: 0.3, splitAt, boost: 5.0 });
    }
    flashFrame(sh.p, 3, 5);
  }

  // 椰芯二次炸裂: 大火星裂为微星簇 + 微闪
  function splitStar(i) {
    _tp.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    _c.setRGB(base[i * 3] / 2.2, base[i * 3 + 1] / 2.2, base[i * 3 + 2] / 2.2);
    const n = 24 + ((Math.random() * 8) | 0);
    for (let k = 0; k < n; k++) {
      const u = Math.random() * 2 - 1;
      const phi = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const sp = 3 + Math.random() * 3;
      _v.set(s * Math.cos(phi) * sp, u * sp, s * Math.sin(phi) * sp);
      const c = Math.random() < 0.35 ? _c2.set(COL_WHITE) : _c;
      spawn(_tp, _v, c, 0.7 + Math.random() * 0.35, 1.35 + Math.random() * 0.75,
        { g: 4.2, bvar: true, tw: 0.25, boost: 6.0 });
    }
    flashFrame(_tp, 1, 8);
    // 分裂脆响: 按这颗火星自己的位置做声延迟 / 衰减 / 声像
    audio?.fireworkCrack(acoustics(_tp));
    kill(i);
  }

  // ---------- 新花型 (v2.1) ----------
  // 口径 k = 炸点到相机的距离 / REF_D: 速度、重力 ×k, 数量 ×√k —— 屏幕上的大小与第 0 期标定的 140 米机位一致。
  // 配方里的 px 尺寸按炸点距离换算成 aSize（与星体着色器同式）; 余烬的 aSize = 星体 aSize × kSize, 随同一个口径缩放
  function burstRecipe(sh) {
    const R = recipeOf(sh.recipe);
    const d = camera ? Math.max(1, camera.position.distanceTo(sh.p)) : REF_D;
    const k = Math.max(CAL_MIN, Math.min(CAL_MAX, d / REF_D));
    // 远处的弹 (口径 > 1.15, 即炸点 160m 以外 —— 大秀的远层): 每颗星的掉落频率 × √(1.15/k)。那个距离上只是珠子略稀,
    // 余烬数却少两三成 —— 余烬池的容量是大秀齐放的瓶颈 (常规秀的弹都在 140m 以内, 不受影响)
    const lod = k > 1.15 ? Math.sqrt(1.15 / k) : 1;
    // 配方里的 px 是定调画布 (半高 REF_US) 上的 CSS 像素: aSize / 珠距按炸点距离换算, 与当前画布无关 ——
    // 着色器按当前 uScale 投影, 窗口变大一倍这些像素也大一倍, 对应的角度不变。
    // dm = 取尺寸用的距离: 近于 70m 不再缩 (缩下去会撞着色器的近处上限, 被压成又小又暗的针尖; 停在 70m 的尺寸上才会顶着上限变亮)
    const dm = Math.max(d, CAL_MIN * REF_D);
    const ds = Math.max(d, SPACE_D);   // 珠距的截止距离更近: 近处的尾迹排得更密, 叶瓣才连得成绒 (代价是余烬多几成)
    const px = (v) => v * dm / REF_US;
    const space = (sp) => Math.max(MIN_SPACE, sp * ds / REF_US);   // 屏幕珠距 → 米
    if (R.ribbons) {
      // 线型花型 (v2.4): 每根彗星交给 fx/fw_trails.js 画 —— 这里只补一撮爆裂白闪; 没接那个模块时兜底成牡丹 (不空爆)
      if (!onRibbons) { burstPeony(sh); return; }
      onRibbons({ x: sh.p.x, y: sh.p.y, z: sh.p.z, t: now, k, id: R.ribbons });
      flashFrame(sh.p, 3, px(40));
      return;
    }
    const col = hexCol(R.col ?? R.cols[sh.ci % R.cols.length]);
    const n = Math.round(R.n * Math.sqrt(k));
    const T = R.trail && {
      life: R.trail.life, kSize: R.trail.px / R.px, boost: R.trail.eb, col: R.trail.col ? hexCol(R.trail.col) : col,
      g: (R.trail.g ?? 0.5) * k, drag: R.trail.drag ?? 1.5,
    };
    const head = px(R.px);
    if (R.curtain && onCurtain) {
      // 七彩雨帘: 枝条与烟尾交给 fx/fw_curtain.js 画 (CPU 那边只在出生时写一次数据)。颜色下标 = 这一发的 ci, 与爆裂闪光同色;
      // 每根枝的初速按口径 140m 给, 由那边乘口径。星体池里不留枝条 (亮线 / 烟都在面片带里), 只补一撮爆裂白闪
      const plan = curtainPlan(CURTAIN_DEFAULTS, sh.ci % R.cols.length);
      onCurtain({ x: sh.p.x, y: sh.p.y, z: sh.p.z, t: now, k, color: plan.color, life: plan.life, v: plan.v });
      flashFrame(sh.p, 3, px(40));
      return;
    }
    if (sh.recipe === "strobe" || R.strobe === true) {   // 「闪星」与「白闪排」(strobe: true): 一出生就是闪星
      // 闪星: 直接以闪星模式出生, 白 85% / 红 10% / 绿 5%
      const S = { freq: R.freq, duty: R.duty };
      for (let i = 0; i < n; i++) {
        sphereDir(_dir);
        const u = Math.random();
        _c.copy(hexCol(u < 0.85 ? "#FFFFFF" : u < 0.95 ? "#FF3B2E" : "#8CFF4A"));
        spawn(sh.p, _dir.multiplyScalar(rr(R.sp) * k), _c, rr(R.life), px(R.px[0] + Math.random() * (R.px[1] - R.px[0])),
          { mode: 2, drag: R.drag, g: R.g * k, boost: R.boost * (0.8 + Math.random() * 0.4), strobe: S, delay: 0.2 });
      }
    } else if (R.up) {
      // 雨帘 (以及没接 fx/fw_curtain.js 时的七彩雨帘兜底): 横向低速散开, 重力把星体加速到终速 28 m/s; 雨帘边落边留珠串
      for (let i = 0; i < n; i++) {
        const ph = Math.random() * Math.PI * 2, sp = rr(R.sp) * k;
        _v.set(Math.cos(ph) * sp, rr(R.up) * k, Math.sin(ph) * sp);
        spawn(sh.p, _v, col, rr(R.life), head,
          { mode: 1, drag: R.drag, g: R.g * k, boost: R.boost * (0.85 + Math.random() * 0.3), trail: T, rate: T ? (14 * k * lod) / space(R.trail.sp) : 0 });
      }
    } else {
      // 金椰: 朝上的锥形叶瓣; 银冠: 全球面均匀的线
      const cone = R.cone * Math.PI / 180;
      const S = R.strobe && { freq: R.strobe.freq, duty: R.strobe.duty, life: R.strobe.life, g: R.strobe.g * k, boost: R.strobe.boost, kSize: R.strobe.px / R.px, col: hexCol(R.strobe.col) };
      const G = R.glow && { every: R.glow.every, kSize: R.glow.px / R.px, boost: R.glow.eb, life: R.glow.life, col: hexCol(R.glow.col) };
      const RN = R.rain && { from: R.rain.from, rate: R.rain.rate, life: R.rain.life, kSize: R.rain.px / R.px, boost: R.rain.eb, col: hexCol(R.rain.col), g: R.rain.g * k };
      for (let i = 0; i < n; i++) {
        if (cone) coneDir(cone, _dir); else sphereDir(_dir);
        const sp = rr(R.sp) * k;
        // 双色牡丹: 上半球的星一种颜色、下半球另一种
        spawn(sh.p, _dir.multiplyScalar(sp), R.splitEl ? hexCol(R.splitEl[_dir.y > 0 ? 0 : 1]) : col, rr(R.life), head,
          { mode: 1, drag: R.drag, g: R.g * k, boost: R.boost * (0.85 + Math.random() * 0.3),
            trail: T, rate: sp * lod / space(R.trail.sp), glow: G, rain: RN, strobe: S });
      }
    }
    flashFrame(sh.p, 3, px(40));
  }

  function burstShell(sh) {
    const R = sh.recipe ? recipeOf(sh.recipe) : null;
    onBurst?.({ kind: sh.kind, x: sh.p.x, y: sh.p.y, z: sh.p.z, t: now, aimed: sh.T > 0, aid: sh.aid, recipe: R ? sh.recipe : null, show: !!sh.show }); // 取证钩子
    if (headOwner[sh.head] === sh) headOwner[sh.head] = null;
    kill(sh.head);
    if (R) burstRecipe(sh);
    else if (sh.kind === "A") burstPeony(sh);
    else if (sh.kind === "B") burstWillow(sh);
    else burstCrossette(sh);
    flash.position.copy(sh.p);
    flash.color.copy(R ? hexCol(R.col ?? R.cols[sh.ci % R.cols.length]) : sh.color);
    flash.intensity = (R ? R.flash : sh.kind === "A" ? 60 : sh.kind === "B" ? 38 : 50) * bright;
    // 爆裂声: 声延迟 / 距离衰减 / 空气吸声 / 声像由播放引擎按炸点位置处理（新花型借用最接近的原有音色）
    if (audio && voiced("burst", R)) audio.fireworkBurst(R ? R.sound : sh.kind, { ...acoustics(sh.p), gain: sh.sg ?? 1 });
  }

  // ---------- 星体模式 1 / 2 的每帧行为 ----------
  // 模式 1: 带尾迹的星体。按频率在原地掉余烬（尾迹 / 叶瓣柔光 / 金雨）; 寿命走完 → 有后段样式就转闪星, 否则熄灭
  function trailStar(i, i3, dt) {
    if (life[i] <= 0) {
      const S = sStyA[i];
      if (!S) { kill(i); return; }
      modeA[i] = 2; tStyA[i] = gStyA[i] = rStyA[i] = null;
      life[i] = life0[i] = rr(S.life);
      gravA[i] = S.g; dLvA[i] = dragLv(0.7); sizeA[i] *= S.kSize;
      base[i3] = S.col.r * S.boost; base[i3 + 1] = S.col.g * S.boost; base[i3 + 2] = S.col.b * S.boost;
      sFreqA[i] = rr(S.freq); sT0A[i] = now; phA[i] = Math.random();
      return;
    }
    vel[i3 + 1] -= gravA[i] * dt;
    const k = dk[dLvA[i]];
    vel[i3] *= k; vel[i3 + 1] *= k; vel[i3 + 2] *= k;
    pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
    const fr = life[i] / life0[i];
    const T = tStyA[i];
    if (T) {
      const G = gStyA[i], RN = rStyA[i], sz = sizeA[i];
      tAccA[i] += tRateA[i] * dt;
      while (tAccA[i] >= 1) {
        tAccA[i] -= 1;
        ember(pos[i3] + (Math.random() - 0.5) * 0.2, pos[i3 + 1] + (Math.random() - 0.5) * 0.2, pos[i3 + 2] + (Math.random() - 0.5) * 0.2,
          vel[i3] * 0.03 + (Math.random() - 0.5) * 0.5, vel[i3 + 1] * 0.03 + (Math.random() - 0.5) * 0.5, vel[i3 + 2] * 0.03 + (Math.random() - 0.5) * 0.5,
          T.col, T.boost, T.life, sz * T.kSize, T.g, T.drag);
        if (G && ++gCntA[i] % G.every === 0) {
          ember(pos[i3], pos[i3 + 1], pos[i3 + 2], vel[i3] * 0.03, vel[i3 + 1] * 0.03, vel[i3 + 2] * 0.03, G.col, G.boost, G.life, sz * G.kSize, 0.4, 1.5);
        }
      }
      if (RN && fr < RN.from) {
        rAccA[i] += RN.rate * dt;
        while (rAccA[i] >= 1) {
          rAccA[i] -= 1;
          ember(pos[i3], pos[i3 + 1], pos[i3 + 2], (Math.random() - 0.5) * 0.8, -0.5 - Math.random(), (Math.random() - 0.5) * 0.8,
            RN.col, RN.boost, RN.life, sz * RN.kSize, RN.g, 0.8);
        }
      }
    }
    const f = Math.min(1, fr / 0.15) * bright;   // 只在寿命末段 15% 熄灭, 全程保持亮度
    colA[i3] = base[i3] * f; colA[i3 + 1] = base[i3 + 1] * f; colA[i3 + 2] = base[i3 + 2] * f;
  }

  // 模式 2: 闪星。方波式明灭（每颗频率 / 相位不同）, 随风慢漂; 开始明灭之前全亮, 寿命末段 25% 渐隐
  function strobeStar(i, i3, dt) {
    if (life[i] <= 0) { kill(i); return; }
    vel[i3 + 1] -= gravA[i] * dt;
    const k = dk[dLvA[i]];
    vel[i3] *= k; vel[i3 + 1] *= k; vel[i3 + 2] *= k;
    pos[i3] += (vel[i3] + WIND.x) * dt; pos[i3 + 1] += (vel[i3 + 1] + WIND.y) * dt; pos[i3 + 2] += (vel[i3 + 2] + WIND.z) * dt;
    let f = 1;
    if (now >= sT0A[i]) {
      const ph = (now - sT0A[i]) * sFreqA[i] + phA[i];
      f = (ph - Math.floor(ph) < sStyA[i].duty ? 1 : 0.04) * Math.min(1, life[i] / life0[i] / 0.25);
    }
    f *= bright;
    colA[i3] = base[i3] * f; colA[i3 + 1] = base[i3 + 1] * f; colA[i3 + 2] = base[i3 + 2] * f;
  }

  // ---------- 编排 ----------
  // 地标礼花入列: 常规秀穿插 / 终曲收尾用。开关关闭或炸点表为空时不排
  function queueSalute(at, a) {
    if (!saluteOn || !a) return;
    pending.push({ at, lid: a.lid, aim: { ...flightOf(a), aid: a.id } });
    saluteAt[a.id] = now + at;
    salutesQueued++;
  }

  // 常规秀 / 终曲的一发: 按占比抽新花型, 没抽到就用发射架自己的型号
  function queueShell(at, lid, mix) {
    const recipe = Math.random() < mix ? pickRecipe() : null;
    pending.push(recipe ? { at, lid, recipe } : { at, lid });
  }

  function scheduleShow() {
    if (blocked() || !launchers.length) return;
    showCount++;
    if (showCount % 4 === 0) {
      // 终曲: 全部发射架 × 两波错落, 收尾每处地标炸点各一发
      let t = 0.2;
      for (let w = 0; w < 2; w++) {
        for (let i = 0; i < launchers.length; i++) {
          queueShell(t, i, NEW_MIX_FINALE);
          if (Math.random() < 0.5) queueShell(t + 0.25 + Math.random() * 0.3, i, NEW_MIX_FINALE);
          t += 0.3 + Math.random() * 0.4;
        }
      }
      for (const a of anchors) queueSalute(t + Math.random() * 0.8, a);
    } else {
      // 常规场: 随机 2-3 台错落
      const idx = launchers.map((_, i) => i);
      for (let k = idx.length - 1; k > 0; k--) {
        const j = (Math.random() * (k + 1)) | 0;
        [idx[k], idx[j]] = [idx[j], idx[k]];
      }
      let t = 0.1;
      for (const i of idx.slice(0, 2 + ((Math.random() * 2) | 0))) {
        queueShell(t, i, NEW_MIX);
        if (Math.random() < 0.6) queueShell(t + 0.3 + Math.random() * 0.4, i, NEW_MIX);
        t += 0.5 + Math.random() * 0.7;
      }
      // 一半概率补一发地标礼花: 没人在顶上时, 地面也看得到地标烟花
      if (anchors.length && Math.random() < 0.5) {
        queueSalute(t + Math.random() * 0.8, anchors[(Math.random() * anchors.length) | 0]);
      }
    }
  }

  // F 点射: 单发, 每台独立 0.6s 装填（「普通烟花」关着或大秀放映中: 拒绝, 不入列）
  function fire(lid) {
    if (blocked() || now < cdUntil[lid] || !launchers[lid]) return false;
    cdUntil[lid] = now + 0.6;
    pending.push({ at: 0.02, lid });
    return true;
  }

  function isReady(lid) {
    return now >= (cdUntil[lid] ?? -1);
  }

  function setLaunchers(list) {
    if (Array.isArray(list) && list.length) {
      launchers = list;
      cdUntil = new Float64Array(list.length).fill(-1);   // 装填冷却随发射架数量重建（原为按兜底 6 座定长, 加站会写不进）
      for (const k in tubeCursor) delete tubeCursor[k];   // v2.8: 每座从第一根管起轮换
    }
  }

  // ---------- 地标礼花 ----------
  const anchorById = (aid) => anchors.find((a) => a.id === aid);

  // 当前设置下某炸点的落点与飞行时长 { x, y, z, T }
  function flightOf(a) {
    const L = a && launchers[a.lid];
    if (!L || !Number.isFinite(a.eye)) return null;
    const y = a.eye + saluteDy;
    return { x: a.x, y, z: a.z, T: ascentTime(y - L.mz) };
  }

  // 朝炸点打一发（0.02s 后出膛）。返回是否已入列; 开关关闭 / 炸点或发射架缺失时为 false
  function salute(aid) {
    const a = !blocked() && saluteOn ? anchorById(aid) : null;
    const f = flightOf(a);
    if (!f) return false;
    pending.push({ at: 0.02, lid: a.lid, aim: { ...f, aid } });
    saluteAt[aid] = now;
    salutesQueued++;
    return true;
  }

  function setAnchors(list) {
    anchors = (Array.isArray(list) ? list : []).filter((a) => a && flightOf(a));
  }

  function update(dt, elapsed) {
    now = elapsed;
    // 自动秀调度（「普通烟花」关着或大秀放映中不排; 重新放行时由 applySettings / setLock 重新计时, 不补放）
    if (period > 0 && !blocked() && elapsed >= nextShow) {
      scheduleShow();
      nextShow = elapsed + period * (0.75 + Math.random() * 0.5);
    }
    // 齐射队列
    for (let k = pending.length - 1; k >= 0; k--) {
      pending[k].at -= dt;
      if (pending[k].at <= 0) {
        launchShell(pending[k].lid, pending[k].aim, pending[k].recipe);
        pending.splice(k, 1);
      }
    }
    // 壳体升空: 彗星头直写 + 密集尾迹 + 起爆
    for (let k = shells.length - 1; k >= 0; k--) {
      const sh = shells[k];
      _prev.copy(sh.p);
      let vy; // 本帧竖直速度（尾迹撒星用）
      if (sh.T > 0) {
        // 定向弹: 位置取闭式解 p(t) = p0 + v·t − ½g t²（半隐式欧拉的累计和会随帧率低 0.1–0.35m, 定点起爆不能用它）
        sh.acc = Math.min(sh.acc + dt, sh.T);
        sh.p.copy(sh.p0).addScaledVector(sh.v, sh.acc);
        sh.p.y -= 0.5 * SHELL_G * sh.acc * sh.acc;
        vy = sh.v.y - SHELL_G * sh.acc;
      } else {
        sh.v.y -= SHELL_G * dt;
        sh.p.addScaledVector(sh.v, dt);
        sh.acc += dt;
        vy = sh.v.y;
      }
      // 彗星头（池首专用槽位, 每帧直写位置/亮度/尺寸闪烁）; head < 0 = 槽位被后来者占走, 这一颗只剩尾迹
      // v2.1: 越接近顶点越亮、由暖橙转奶白（实拍视频里升空弹是近顶点才亮成一枚白胶囊）, 并掉一颗短命的大余烬当光晕
      const ramp = sh.T > 0 ? Math.min(1, sh.acc / sh.T)
        : Math.max(0, Math.min(1, 1 - (vy - V_BURST) / ((sh.v0y ?? V_BURST * 2) - V_BURST)));
      if (sh.head >= 0) {
        const hi3 = sh.head * 3;
        pos[hi3] = sh.p.x; pos[hi3 + 1] = sh.p.y; pos[hi3 + 2] = sh.p.z;
        sizeA[sh.head] = 1.6 + Math.random() * 0.7;
        const hf = 2.6 * bright * (0.85 + Math.random() * 0.5) * (1 + 0.8 * ramp * ramp);
        colA[hi3] = hf; colA[hi3 + 1] = hf * (0.92 - 0.25 * (1 - ramp)); colA[hi3 + 2] = hf * (0.75 - 0.45 * (1 - ramp));
        if (ramp > 0.3) ember(sh.p.x, sh.p.y, sh.p.z, 0, 0, 0, _trailCol, 0.5 * ramp, 0.07, sizeA[sh.head] * 3.2, 0, 0);
      }
      // 尾迹: 沿本帧运动线段插值撒余烬（进余烬池）, 保证轨迹连续。余烬寿命 1.2-1.8s → 亮头身后拖着一条渐暗的金线。
      // 大秀的弹飞得远 (235–360m): 60m 以外按距离少撒 (tk < 1 时按概率跳过), 屏幕上的珠距不变、粒子省下来
      const tk = sh.show && camera ? Math.max(0.35, Math.min(1, 60 / camera.position.distanceTo(sh.p))) : 1;
      const n = Math.min(4, Math.max(1, Math.round(dt * 120)));
      for (let s = 1; s <= n; s++) {
        if (tk < 1 && Math.random() > tk) continue;
        _tp.lerpVectors(_prev, sh.p, s / (n + 1));
        ember(_tp.x, _tp.y, _tp.z,
          sh.v.x * 0.03 + (Math.random() - 0.5) * 0.5, vy * 0.03 + (Math.random() - 0.5) * 0.5, sh.v.z * 0.03 + (Math.random() - 0.5) * 0.5,
          _trailCol, 2.2, 1.2 + Math.random() * 0.6, 0.45 + Math.random() * 0.25, 0.5, 1.5);
      }
      // 常规弹: 竖直速度降到 V_BURST 即爆; 定向弹: 飞满 T 秒起爆（时刻误差 ≤ 1 帧）
      if (sh.T > 0 ? sh.acc >= sh.T : vy < V_BURST) {
        burstShell(sh);
        shells.splice(k, 1);
      }
    }
    // 本帧阻尼查表: 档位 l = 阻尼率 × 20（原有粒子仍用全局 drag; 模式 1 / 2 与余烬查这张表）
    dk[0] = 1;
    for (let l = 1; l < DK_N; l++) dk[l] = Math.exp(-(l / 20) * dt);
    // 粒子积分 + 花型特有行为 + 淡出着色。循环本来就要走遍全池, 顺手把存活数数出来 (stats() 不必再扫池:
    // 大秀的清场 / 收尾判定每帧都要读这三个数, 原先每次读都把 2 万槽扫三遍)
    const drag = Math.pow(DRAG_PER_S, dt);
    aliveN = 0; starN = 0; strobeN = 0;
    for (let i = HEAD_MAX; i < MAX; i++) {
      if (life[i] <= 0) continue;
      aliveN++;
      life[i] -= dt;
      const i3 = i * 3;
      // v2.1 带尾迹的星体 / 闪星走各自的定式; 以下是原有粒子（牡丹 / 垂柳 / 椰芯 / 点火火花 / 爆闪）, 一行没变
      const m = modeA[i];
      if (m === 1) { starN++; trailStar(i, i3, dt); continue; }
      if (m === 2) { strobeN++; strobeStar(i, i3, dt); continue; }
      // 椰芯大火星: 飞行 splitAt 秒后二次炸裂。寿命 = splitAt + 0.05, 余命降到那 0.05s 保险余量即到点
      // （原先拿余命直接比 splitAt, 结果爆裂后 0.05s 就分裂, 与注释和音效的 0.8-1.2s 都对不上）
      if (splitA[i] > 0 && life[i] <= life0[i] - splitA[i]) { splitStar(i); continue; }
      vel[i3 + 1] -= gravA[i] * dt;
      vel[i3] *= drag; vel[i3 + 1] *= drag; vel[i3 + 2] *= drag;
      pos[i3] += vel[i3] * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += vel[i3 + 2] * dt;
      let f = Math.max(0, life[i] / life0[i]);
      f = Math.pow(f, 1.35);   // 后段加速熄灭, 颗粒全程保持锐利
      if (twA[i] > 0) f *= 1 - twA[i] * (0.5 + 0.5 * Math.sin(now * 14 + phA[i]));
      const b = f * bright;
      colA[i3] = base[i3] * b;
      colA[i3 + 1] = base[i3 + 1] * b;
      colA[i3 + 2] = base[i3 + 2] * b;
      if (life[i] <= 0) kill(i);
    }
    // 余烬池积分: 小重力 + 查表阻尼, 亮度按 (余寿/寿命)^1.25 衰减（查 FADE 表）。只扫用到的前段 [0, eHigh)
    for (let i = 0; i < eHigh; i++) {
      if (eLife[i] <= 0) continue;
      eLife[i] -= dt;
      const i3 = i * 3;
      if (eLife[i] <= 0) {
        eLife[i] = 0;
        eCol[i3] = eCol[i3 + 1] = eCol[i3 + 2] = 0;
        ePos[i3 + 1] = -9999;
        eFree[eFreeN++] = i;   // 槽位空出来, 回收给下一颗 (余烬只在星体 / 壳体循环里生成, 那两段排在下面的积分之前)
        eAlive--;
        continue;
      }
      eVel[i3 + 1] -= eG[i] * dt;
      const k = dk[eD[i]];
      eVel[i3] *= k; eVel[i3 + 1] *= k; eVel[i3 + 2] *= k;
      ePos[i3] += eVel[i3] * dt; ePos[i3 + 1] += eVel[i3 + 1] * dt; ePos[i3 + 2] += eVel[i3 + 2] * dt;
      const f = FADE[((eLife[i] / eLife0[i]) * FADE_N) | 0] * bright;
      eCol[i3] = eBase[i3] * f; eCol[i3 + 1] = eBase[i3 + 1] * f; eCol[i3 + 2] = eBase[i3 + 2] * f;
    }
    if (renderer) {
      // uScale = 画布 CSS 半高: 精灵尺寸与上限都以它为基准, 同一视场角下各分辨率/缩放的火星视角大小一致
      const u = points.material.uniforms;
      u.uScale.value = Math.max(1, renderer.domElement.height / (renderer.getPixelRatio() || 1) / 2); // CSS 像素基准, Hi-DPI 不放大
      u.uMaxPx.value = Math.max(3, u.uScale.value * SIZE_CAP);
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    // 余烬池只上传用到的前段 [0, eHigh) (这一帧烧完的那几颗的「已熄」状态也在前段里, 照常传到显卡)。
    // 全部烧完时把池子归零: 下一场从槽位 0 重新紧凑排, 上传量跟着当前这一场的密度走
    const eUsed = eHigh;
    if (eUsed > 0) {
      for (const att of eAttrs) { att.clearUpdateRanges(); att.addUpdateRange(0, eUsed * att.itemSize); att.needsUpdate = true; }
      if (eAlive === 0) { eHigh = 0; eFreeN = 0; }
    }
    flash.intensity *= Math.exp(-dt * 7);
    if (flash.intensity < 0.05) flash.intensity = 0;
    mflash.intensity *= Math.exp(-dt * 10);
    if (mflash.intensity < 0.05) mflash.intensity = 0;
  }

  function applySettings(s) {
    period = Math.max(0, s.fireworkPeriod ?? 30);
    // 「普通烟花」总开关: 关 = 自动烟花 / F 点射 / 到顶礼花全停（在飞的照常烧完）; 重新打开后 2.5s 再排下一轮
    const on = s.fireworkRegular !== false;
    if (on && !regularOn) nextShow = now + 2.5;
    regularOn = on;
    // 先除 100 再钳 0–2。旧写法 Math.min(2, Math.max(0, 值)) / 100 是先钳后除: 滑杆 5–200 一律得 0.02,
    // 亮度设置自 f2703d2 起实际失效, 火星一直按设计亮度的 2% 渲染(灰平片、从不过辉光阈值)
    bright = Math.min(2, Math.max(0, (s.fireworkBright ?? 100) / 100)) * BRIGHT_BASE;
    height = Math.min(90, Math.max(25, s.fireworkHeight ?? 55));
    // 地标礼花: 总开关 + 炸点相对各处观景眼位的高度差（米）
    saluteOn = s.fireworkSalute !== false;
    saluteDy = Math.min(40, Math.max(-20, s.fireworkSaluteHeight ?? 0));
  }

  // 星体池的存活数 (总数 / 带尾迹的星体 / 闪星): update 的积分循环顺手数出来的, 读 stats() 不用再扫池。
  // 口径 = 这一帧积分开始时活着的粒子 (本帧里刚烧完的那几颗要下一帧才从计数里消失)
  let aliveN = 0, starN = 0, strobeN = 0;

  // 取证用: 在指定点立刻按新花型炸开一发（不经过升空; 口径按该点到相机的距离）
  function debugBurst(recipeId, x, y, z, ci = 0) {
    if (!recipeOf(recipeId)) return false;
    burstShell({ p: new THREE.Vector3(x, y, z), kind: recipeOf(recipeId).sound, color: hexCol("#FFFFFF"), head: -1, acc: 0, T: 0, recipe: recipeId, ci });
    return true;
  }

  return {
    update, applySettings, fire, isReady, setLaunchers,
    getLaunchers: () => launchers,
    // 地标礼花
    salute, setAnchors,
    saluteFlight: (aid) => flightOf(anchorById(aid)),   // { x, y, z, T }: 当前设置下的落点与飞行时长
    getAnchors: () => anchors,
    lastSalute: (aid) => saluteAt[aid] ?? -1e9,          // 某炸点上一发的发射时刻
    set onBurst(fn) { onBurst = fn; },
    get onCurtain() { return onCurtain; },             // v2.3: 七彩雨帘的枝条与烟尾 (fx/fw_curtain.js)
    set onCurtain(fn) { onCurtain = fn; },
    // v2.4 拖尾花型 (fx/fw_trails.js): 七种线型花型 (巨菊 / 银柳 / 金椰束 / 金瀑布 / 银雨 / 金菊 / 小金菊) 爆裂时回调 { x, y, z, t, k, id }
    get onRibbons() { return onRibbons; },
    set onRibbons(fn) { onRibbons = fn; },
    set onLaunch(fn) { onLaunch = fn; },
    set onMuzzle(fn) { onMuzzle = fn; },                 // 状态环的专用钩子 (v2.9, fx/fw_status.js): 验收别改写
    // v2.6 升空亮柱 (fx/fw_ground.js): 花型带 tracer 的定向弹出膛时回调
    get onAscent() { return onAscent; },
    set onAscent(fn) { onAscent = fn; },
    tracerRecipes: Object.keys(SHOW_RECIPES).filter((k) => SHOW_RECIPES[k].tracer),   // 带升空亮柱的花型 (取证用)
    showRecipes: Object.keys(SHOW_RECIPES),            // 第二种大秀专用的花型 (取证用; 不在 recipes 里, 不进常规秀的轮换)
    // v2.2 大秀 (fx/fw_show.js): 直接出膛, 不走齐射队列; 不受「普通烟花」开关约束 —— 与普通烟花的互斥由大秀的状态机保证
    //   launchShow: 园外虚拟发射点 site { x, z, mz, kind, dx, dz } 打一发定向弹 (recipeId 必填)
    //   launchShowFrom: 从发射架打一发 (园内常规弹道; recipeId 省略 = 发射架自己的型号)
    launchShow(site, aim, recipeId) {
      if (!recipeOf(recipeId)) return false;
      launchFrom(site, aim, recipeId, true);
      return true;
    },
    // 管口出膛 (v2.5, 门口花火阵): tube = 清单里的管 { id, x, z, mz (管口高), ax, ay, az (管轴单位向量) };
    // v = 初速大小 (米/秒, 沿管轴); T = 飞行时长 (秒)。只受重力, p(T) = 管口 + v·T − ½g·T², 闭式解、到点即炸。
    // aid = 调用方给这一发的标号 (大秀脚本传脚本表里的那一项), onBurst 原样带回 —— 取证时逐发核对「炸在脚本位置」
    launchTube(tube, v, T, recipeId, aid = null) {
      if (!recipeOf(recipeId) || !tube || ![tube.x, tube.z, tube.mz, tube.ax, tube.ay, tube.az, v, T].every(Number.isFinite)) return false;
      // 清单里的管没有发射架的型号 (kind): 出膛一开始就按型号取常规弹的配色, 不补上会 TypeError (验收 C1 抓到: 表面照常放, 1024 发一发没出膛)
      launchFrom({ x: tube.x, z: tube.z, mz: tube.mz, ax: tube.ax, ay: tube.ay, az: tube.az, kind: "A", gain: tube.gain ?? 1 },
        { tube: true, v: [tube.ax * v, tube.ay * v, tube.az * v], T, tid: tube.id ?? null, aid }, recipeId, true);
      return true;
    },
    launchShowFrom(lid, recipeId) {
      const L = launchers[lid];
      if (!L || (recipeId && !recipeOf(recipeId))) return false;
      launchFrom(L, null, recipeId, true);
      return true;
    },
    nextTube: (lid) => launchers[lid]?.tubes?.[tubeCursor[launchers[lid].id] ?? 0] ?? null,   // v2.8 取证: 这座发射架下一发从哪根管出 (没有管 = null)
    headMax: HEAD_MAX,
    // v2.1: 「普通烟花」总开关与大秀互斥
    get regularOn() { return regularOn; },
    blockReason: () => blocked(),                        // "" = 放行 / "off" = 普通烟花关着 / "show" = 大秀放映中
    setLock(on) {
      // 大秀置位: 放映期间压住普通烟花; 解除后自动秀重新计时（不立刻补一轮）
      if (!!on === showLock) return;
      showLock = !!on;
      if (!showLock) nextShow = now + period * (0.75 + Math.random() * 0.5);
    },
    // 取证辅助
    debugShow: scheduleShow,                             // 立即排一轮秀（终曲每 4 轮一次）
    debugBurst,                                          // 在指定点炸开一发新花型
    debugLaunch(lid, recipeId) {                         // 从发射架打一发指定新花型 (0.02s 后出膛; 取证用, 同样受总开关约束)
      if (blocked() || !launchers[lid] || !recipeOf(recipeId)) return false;
      pending.push({ at: 0.02, lid, recipe: recipeId });
      return true;
    },
    recipes: Object.keys(RECIPES),
    stats: () => ({
      overflow, salutesQueued, alive: aliveN, pending: pending.length, shells: shells.length,
      stars: starN, strobes: strobeN, embers: eAlive, emberOverflow,
      shows: showCount,                         // 已排过几轮常规秀 (每 4 轮一轮终曲): 取证按它对齐轮次, 别假设从 0 起 (v2.5)
      poolMax: MAX, emberMax: EMAX,                 // 两池容量 (取证打印用)
    }),
  };
}
