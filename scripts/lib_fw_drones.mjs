// 无人机环取证公共库 (烟花 v2.10; 配合 scripts/verify_fw_drones.mjs, 只在取证脚本里使用, 不改游戏源码)
//   Node 侧: 开页面 / 站上环廊 / 取证台 (冻结相机、按住天穹时钟、摆位) / 拍「有 − 无」差值图
//   页面侧 LIB: 差值图上的量法 —— 环平面的坐标映射、径向剖面、环缘刻度计数与倾角、亮划长短宽窄、内圈三环、亮点的分布、旋转相关、彗星火苗的头与尾
//     LIB 里的函数会被 toString() 送进页面求值: 不能引用闭包变量和 import, 要什么都从入参或 window.__img / window.__geo 拿; 同组函数用 this.xxx 调
//   坐标: 环平面上的点用 (u, v) 给 (环半径 R 为单位, u 右 / v 上), 经 proj() 换算成画面像素 —— 相机在环心下方 12° 往上看, 环在画面里是
//     「上短下长」的椭圆 (顶上比正圆短 4.6%), 不能按正圆取样; 平面上的直线映射成画面上的直线, 环心到环缘的线段按比例分点不变, 所以 (u, v) 映射是精确的
import { chromium } from "playwright";

export const BASE_URL = process.env.GAME_URL ?? "http://127.0.0.1:8765";
export const TOWER = { x: 17.5, z: -30.5 };    // 缠魂塔轴 (colliders_tower.json 的 place; 与 fx/fw_show_core.js 取的是同一个数)
export const FLOOR = 40.0, EYE = 1.65;          // 环廊地面高 (39.92 + 0.08) / 眼高 (player/controller.js 的 EYE)
export const TAU = Math.PI * 2;
const D2R = Math.PI / 180;

export const LIB = {
  async decode(b64) {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/png" }));
    const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext("2d"); x.drawImage(bmp, 0, 0);
    return x.getImageData(0, 0, c.width, c.height);
  },
  // 「有 − 无」差值图: 每个通道取 max(有 − 无, 0), 只留无人机自己的光 (星空 / 天穹 / 园里的灯在两张里抵消)。
  //   存成 window.__img = { d (RGBA), lum, w, h, inv (画面 → 环平面的单应矩阵的逆) }, 原点是裁剪框的左上角 (设备像素)
  mkDiff(on, off) {
    const A = on.data, B = off.data, w = on.width, h = on.height, n = w * h, d = new Float32Array(n * 4), lum = new Float32Array(n), mn = new Float32Array(n);
    let sum = 0, mx = 0;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const r = Math.max(A[j] - B[j], 0), g = Math.max(A[j + 1] - B[j + 1], 0), b = Math.max(A[j + 2] - B[j + 2], 0);
      d[j] = r; d[j + 1] = g; d[j + 2] = b;
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      lum[i] = l; mn[i] = Math.min(r, g, b); sum += l; if (l > mx) mx = l;   // mn = 三个通道里最小的那个: 白点高、彩色珠低
    }
    window.__img = { d, lum, mn, w, h, sum: Math.round(sum), max: +mx.toFixed(1), inv: window.__an.homography() };
    return { w, h, sum: Math.round(sum), max: +mx.toFixed(1) };
  },
  // 环平面 (u, v) → 画面 CSS 像素。window.__geo = { m 编队矩阵, c 相机逆世界矩阵, p 投影矩阵, vw / vh 视口 (CSS px) } (取证台 rig 里存)
  projCss(u, v) {
    const G = window.__geo, m = G.m, c = G.c, p = G.p;
    const x = m[0] * u + m[4] * v + m[12], y = m[1] * u + m[5] * v + m[13], z = m[2] * u + m[6] * v + m[14];
    const cx = c[0] * x + c[4] * y + c[8] * z + c[12], cy = c[1] * x + c[5] * y + c[9] * z + c[13], cz = c[2] * x + c[6] * y + c[10] * z + c[14], w = -cz;
    return [((p[0] * cx + p[8] * cz) / w + 1) * 0.5 * G.vw, (1 - (p[5] * cy + p[9] * cz) / w) * 0.5 * G.vh];
  },
  // 环平面 (u, v) → 裁剪框里的设备像素
  // 不用 this: 这个函数常被拆出来单独调
  proj(u, v) { const G = window.__geo, q = window.__an.projCss(u, v); return [(q[0] - G.clipX) * G.dpr, (q[1] - G.clipY) * G.dpr]; },
  // 画面 (NDC) → 环平面 的 3×3 矩阵的逆: 逐像素统计 (regions / colors) 要把像素换回 (u, v)
  homography() {
    const G = window.__geo, m = G.m, c = G.c, p = G.p;
    const g = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];   // g[i] = 相机空间里 u / v / 平移 各自的 (x, y, z)
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const ca = a === 2 ? 12 : a * 4;   // a = 0 / 1 是 u / v 基向量 (矩阵第 0 / 1 列), a = 2 是平移 (第 3 列)
      g[a][b] = c[b] * m[ca] + c[4 + b] * m[ca + 1] + c[8 + b] * m[ca + 2] + (a === 2 ? c[12 + b] : 0); }   // 平移那一列的齐次分量是 1 → 加上相机位置   // 相机空间分量 b = c[0/4/8 + b] 分别乘 world 的 x / y / z
    const H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let k = 0; k < 3; k++) { H[0][k] = p[0] * g[k][0] + p[8] * g[k][2]; H[1][k] = p[5] * g[k][1] + p[9] * g[k][2]; H[2][k] = -g[k][2]; }
    const det = H[0][0] * (H[1][1] * H[2][2] - H[1][2] * H[2][1]) - H[0][1] * (H[1][0] * H[2][2] - H[1][2] * H[2][0]) + H[0][2] * (H[1][0] * H[2][1] - H[1][1] * H[2][0]);
    const I = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const rs = [0, 1, 2].filter((x) => x !== j), cs = [0, 1, 2].filter((x) => x !== i);   // 伴随矩阵: I[i][j] = (−1)^(i+j) · 去掉第 j 行第 i 列的余子式 / 行列式 (行、列都要按自然顺序留)
      I[i][j] = ((i + j) % 2 ? -1 : 1) * (H[rs[0]][cs[0]] * H[rs[1]][cs[1]] - H[rs[0]][cs[1]] * H[rs[1]][cs[0]]) / det; }
    return { I, vw: G.vw, vh: G.vh, clipX: G.clipX, clipY: G.clipY, dpr: G.dpr };
  },
  // 裁剪框里的像素 (x 右 / y 下, 设备像素) → 环平面 (u, v)
  uv(x, y) {
    const Q = window.__img.inv, X = (x / Q.dpr + Q.clipX) / Q.vw, Y = (y / Q.dpr + Q.clipY) / Q.vh, sx = 2 * X - 1, sy = 1 - 2 * Y, I = Q.I;
    const w = I[2][0] * sx + I[2][1] * sy + I[2][2];
    return [(I[0][0] * sx + I[0][1] * sy + I[0][2]) / w, (I[1][0] * sx + I[1][1] * sy + I[1][2]) / w];
  },
  // 差值图上的亮度 (双线性), 裁剪框里的设备像素; 出画 = 0
  at(x, y) {
    const I = window.__img, x0 = Math.floor(x), y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 + 1 >= I.w || y0 + 1 >= I.h) return 0;
    const fx = x - x0, fy = y - y0, L = I.lum, w = I.w, k = y0 * w + x0;
    return (L[k] * (1 - fx) + L[k + 1] * fx) * (1 - fy) + (L[k + w] * (1 - fx) + L[k + w + 1] * fx) * fy;
  },
  // 差值图上的「白度」= 三个通道里最小的那个 (双线性): 白点 / 亮划高, 彩珠低 —— 内圈三环的剖面用它, 彩珠的余光进不来
  atN(x, y) {
    const I = window.__img, x0 = Math.floor(x), y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 + 1 >= I.w || y0 + 1 >= I.h) return 0;
    const fx = x - x0, fy = y - y0, L = I.mn, w = I.w, k = y0 * w + x0;
    return (L[k] * (1 - fx) + L[k + 1] * fx) * (1 - fy) + (L[k + w] * (1 - fx) + L[k + w + 1] * fx) * fy;
  },
  // 环平面上一点的原色 (三个通道, 最近像素)
  rgb(u, v) { const I = window.__img, [x, y] = this.proj(u, v), xi = Math.round(x), yi = Math.round(y); if (xi < 0 || yi < 0 || xi >= I.w || yi >= I.h) return [0, 0, 0]; const j = (yi * I.w + xi) * 4; return [I.d[j], I.d[j + 1], I.d[j + 2]]; },
  // 差值图上一批环平面坐标点的原色: 每点在 (2·rad + 1)² 的像素里取各通道的最大值 (rad = 0 = 只取最近的一个像素)
  rgbM(pts, rad = 1) {
    const I = window.__img, pr = this.proj;
    return pts.map(([u, v]) => {
      const [x, y] = pr(u, v), cx = Math.round(x), cy = Math.round(y); let r = 0, g = 0, b = 0;
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= I.w || Y >= I.h) continue; const j = (Y * I.w + X) * 4; if (I.d[j] > r) r = I.d[j]; if (I.d[j + 1] > g) g = I.d[j + 1]; if (I.d[j + 2] > b) b = I.d[j + 2]; }
      return [r, g, b];
    });
  },
  // 径向剖面: 每个半径上绕一圈 nTh 个采样 (环平面坐标) 的平均亮度
  ringProfile(r0, r1, nR, nTh, neutral = false) {
    const pr = this.proj, at = neutral ? this.atN : this.at, rr = new Array(nR), pp = new Array(nR);
    for (let i = 0; i < nR; i++) {
      const r = r0 + ((r1 - r0) * i) / (nR - 1); let s = 0;
      for (let j = 0; j < nTh; j++) { const th = (j / nTh) * 6.283185307, [x, y] = pr(r * Math.cos(th), r * Math.sin(th)); s += at(x, y); }
      rr[i] = +r.toFixed(5); pp[i] = +(s / nTh).toFixed(3);
    }
    return { r: rr, p: pp };
  },
  // 环缘刻度: 半径 r 的圆上一圈亮度是一把梳子 (每根刻度穿过这个圆一次) → 数峰、定每个峰的方位 (度, 逆时针从右起; 环平面坐标)。prom = 每个峰的凸出高度
  ticks(r) {
    const pr = this.proj, at = this.at, N = 187 * 32, s = new Float32Array(N);
    for (let j = 0; j < N; j++) { const th = (j / N) * 6.283185307, [x, y] = pr(r * Math.cos(th), r * Math.sin(th)); s[j] = at(x, y); }
    // 按「凸出高度」找峰: 峰比两侧 (各半个刻度间距内) 的谷底高出峰值的 35% 以上才算 —— 夜色亮的地方色调映射会把差值压小 (亮划 105–160 而不是 201), 固定门槛会漏
    const sm = new Float32Array(N);   // 3 点平滑: 压掉像素级的锯齿
    for (let j = 0; j < N; j++) sm[j] = (s[(j + N - 1) % N] + s[j] + s[(j + 1) % N]) / 3;
    const H = 16, pk = [];
    for (let j = 0; j < N; j++) {
      const v = sm[j]; if (v < 60 || v < sm[(j + N - 1) % N] || v <= sm[(j + 1) % N]) continue;
      let a = 9, b = 9;
      for (let k = 1; k <= H; k++) { a = Math.min(a, s[(j - k + N) % N]); b = Math.min(b, s[(j + k) % N]); }
      const base = Math.max(a, b);
      if (v - base >= 0.35 * v) pk.push({ j, v, base });
    }
    pk.sort((p, q) => q.v - p.v);
    const keep = [];   // 从高到低留峰: 离已留的峰不到 19 个采样 (0.57°, 约三个刻度间距的三成) 的不要
    for (const q of pk) if (!keep.some((k) => Math.min((k.j - q.j + N) % N, (q.j - k.j + N) % N) < 19)) keep.push(q);
    keep.sort((p, q) => p.j - q.j);
    const th = [], prom = [];
    for (const q of keep) {
      let acc = 0, w = 0;
      for (let k = -12; k <= 12; k++) { const m = (q.j + k + N) % N, ww = Math.max(s[m] - q.base, 0); acc += ww * k; w += ww; }
      th.push(+(((q.j + (w > 0 ? acc / w : 0)) * 360 / N) % 360).toFixed(3)); prom.push(+(q.v - q.base).toFixed(0));
    }
    const sorted = Float32Array.from(s).sort();
    return { n: th.length, th, prom, hi: +sorted[Math.floor(N * 0.985)].toFixed(1), lo: +sorted[Math.floor(N * 0.1)].toFixed(1) };
  },
  // 每根刻度的倾角 (度; 正 = 沿刻度向外走方位角增大 = 朝逆时针偏): 在 r0…r1 的每一行上找这根刻度的亮度重心方位, 对半径做直线拟合。
  //   刻度是不过环心的直线, 倾角随半径略变 (名义 33° 在外梢, r = 1.0 处 34.1°, 0.97 处 35.3°) —— 这里量到的是 r0…r1 上的局部倾角
  tilts(thList, r0, r1) {
    const pr = this.proj, at = this.at, out = [], rows = 30, cols = 61, half = 0.9;
    for (const thk of thList) {
      let sw = 0, sr = 0, sth = 0, srr = 0, srth = 0;
      for (let i = 0; i < rows; i++) {
        const r = r0 + ((r1 - r0) * i) / (rows - 1), a = new Float64Array(cols); let mx = 0;
        for (let m = 0; m < cols; m++) { const th = (thk - half + (2 * half * m) / (cols - 1)) * 0.017453293, [x, y] = pr(r * Math.cos(th), r * Math.sin(th)); const v = at(x, y); a[m] = v; if (v > mx) mx = v; }
        if (mx < 60) continue;                                           // 这一行上没有亮划
        const bg = Math.min(a[0], a[cols - 1]); let w = 0, c = 0;
        for (let m = 0; m < cols; m++) { const ww = Math.max(a[m] - bg, 0); w += ww; c += ww * (thk - half + (2 * half * m) / (cols - 1)); }
        if (w <= 0) continue;
        const t = c / w; sw += w; sr += w * r; sth += w * t; srr += w * r * r; srth += w * r * t;
      }
      if (sw <= 0) { out.push(NaN); continue; }
      const slope = (sw * srth - sr * sth) / Math.max(1e-12, sw * srr - sr * sr);   // 度 / R
      out.push(+(Math.atan(slope * 0.017453293 * 0.5 * (r0 + r1)) * 57.29578).toFixed(2));
    }
    return out;
  },
  // 亮划: 沿刻度轴的剖面 (相对 r = 1 的交点, 负 = 向里) → 半高全宽 = 长 (R)、85% 峰高处 = 核心长; 中点横着切一刀 → 半高全宽 = 宽 (含光晕), 85% 峰高处 = 核心宽 (设备像素)
  bars(thList, tiltList) {
    const pr = this.proj, at = this.at, res = [], n = 641, step = 0.00025;
    const fwhm = (f, pk) => { let a0 = 0, a1 = 0; while (a0 > -9 && f(a0) >= pk) a0 -= 0.05; while (a1 < 9 && f(a1) >= pk) a1 += 0.05; return a1 - a0; };
    thList.forEach((thk, i) => {
      const t = (thk + tiltList[i]) * 0.017453293, ux = Math.cos(t), uy = Math.sin(t), X = Math.cos(thk * 0.017453293), Y = Math.sin(thk * 0.017453293);
      const prof = new Float32Array(n); let pk = 0, pkAt = 0;
      for (let m = 0; m < n; m++) { const s = -0.08 + step * m, [x, y] = pr(X + ux * s, Y + uy * s); const v = at(x, y); prof[m] = v; if (v > pk) { pk = v; pkAt = m; } }
      const ext = (lev) => { let i0 = pkAt, i1 = pkAt; while (i0 > 0 && prof[i0] >= lev * pk) i0--; while (i1 < n - 1 && prof[i1] >= lev * pk) i1++; return [i0, i1]; };
      const [a0, a1] = ext(0.5), [b0, b1] = ext(0.85), s0 = -0.08 + step * 0.5 * (b0 + b1);   // 核心段的中点
      const [px, py] = pr(X + ux * s0, Y + uy * s0), [qx, qy] = pr(X + ux * s0 - uy * 0.01, Y + uy * s0 + ux * 0.01), k = Math.hypot(qx - px, qy - py) / 0.01;   // k = 每单位 R 多少像素
      const cross = (o) => { const [x, y] = pr(X + ux * s0 + (-uy) * (o / k), Y + uy * s0 + ux * (o / k)); return at(x, y); };
      const cp = cross(0);
      res.push({ len: +(step * (a1 - a0)).toFixed(4), lenCore: +(step * (b1 - b0)).toFixed(4), wid: +fwhm(cross, 0.5 * cp).toFixed(2), widCore: +fwhm(cross, 0.85 * cp).toFixed(2), sIn: -0.08 + step * b0, sOut: -0.08 + step * b1, pk: +pk.toFixed(0) });
    });
    return res;
  },
  // 内圈三环: r ∈ [0.55, 0.97] 的径向剖面 (2880 个方位平均) 上, 每条环带里找一个峰; 再看环心区与环与环之间的谷有多亮
  innerRings(rings) {
    // 剖面用「白度」(最小通道): 彩珠 (红 / 粉 / 金 …) 的余光进不来, 只剩白点
    const g = this.ringProfile(0.55, 0.97, 525, 2880, true), p = g.p, at = (r) => p[Math.min(p.length - 1, Math.max(0, Math.round(((r - 0.55) / 0.42) * (p.length - 1))))];
    const mx = (r0, r1) => { let m = 0; for (let r = r0; r <= r1 + 1e-9; r += 0.0008) { const v = at(r); if (v > m) m = v; } return +m.toFixed(2); };
    const peaks = rings.map((q) => {
      let best = 0, br = q;
      for (let r = q - 0.018; r <= q + 0.018 + 1e-9; r += 0.0008) { const v = at(r); if (v > best) { best = v; br = r; } }
      return { r: +br.toFixed(4), h: +best.toFixed(2), off: +(br - q).toFixed(4) };
    });
    const base = at(0.60);
    const valleys = [];   // 环与环之间 (由外往里): 外侧那环往里 0.028 … 内侧那环往外 0.028; 最里面一道 = 环心区边沿到第三环
    for (let i = 0; i < peaks.length; i++) valleys.push(i + 1 < peaks.length ? mx(peaks[i + 1].r + 0.028, peaks[i].r - 0.028) : mx(0.655, peaks[i].r - 0.028));
    return { peaks: peaks.map((q) => ({ ...q, h: +(q.h - base).toFixed(2) })), valleys: valleys.map((v) => +(v - base).toFixed(2)), centerMax: +(mx(0.55, 0.655) - base).toFixed(2), base: +base.toFixed(2) };
  },
  // 亮点的分布: 差值图上亮度 ≥ thr 的像素, 数在方阵框里 / 环缘带里 (r ∈ [a0, a1]) / 盘心 (r ≤ c0) 的个数, 以及环缘带里按方位 (5° 一格) 的分布
  regions(box, a0, a1, c0, thr) {
    const I = window.__img, o = { total: 0, block: 0, ann: 0, center: 0, inner: 0, band: new Array(72).fill(0), hist: new Array(72).fill(0) };
    for (let y = 0; y < I.h; y++) for (let x = 0; x < I.w; x++) {
      const l = I.lum[y * I.w + x]; if (l < thr) continue;
      const [u, v] = this.uv(x, y), r = Math.hypot(u, v);
      let th = Math.atan2(v, u) * 57.29578; if (th < 0) th += 360;
      const b = Math.floor(th / 5);
      o.total++; o.hist[b]++;
      if (Math.abs(u - box.cx) <= box.hx && Math.abs(v - box.cy) <= box.hy) o.block++;
      if (r >= a0 && r <= a1) o.ann++;
      if (r <= c0) o.center++;
      if (r >= 0.80 && r <= 1.05) o.band[b]++;
    }
    o.blockFrac = +(o.block / Math.max(1, o.total)).toFixed(4);
    o.annFrac = +(o.ann / Math.max(1, o.total)).toFixed(4);
    o.centerFrac = +(o.center / Math.max(1, o.total)).toFixed(4);
    return o;
  },
  // 颜色: r ∈ [r0, r1] 里亮度 ≥ thr 的像素, 「有彩色」= (最大 − 最小通道) / 最大通道 ≥ sat
  colors(r0, r1, thr, sat) {
    const I = window.__img; let lit = 0, col = 0;
    for (let y = 0; y < I.h; y++) for (let x = 0; x < I.w; x++) {
      const i = y * I.w + x; if (I.lum[i] < thr) continue;
      const [u, v] = this.uv(x, y), r = Math.hypot(u, v);
      if (r < r0 || r > r1) continue;
      const j = i * 4, R = I.d[j], G = I.d[j + 1], B = I.d[j + 2], mx = Math.max(R, G, B);
      lit++; if ((mx - Math.min(R, G, B)) / Math.max(1, mx) >= sat) col++;
    }
    return { lit, col, frac: +(col / Math.max(1, lit)).toFixed(4) };
  },
  // 极坐标网格 (nr 行半径 × nth 列方位) 的亮度, 用来做两张图之间的旋转相关
  grid(r0, r1, nr, nth) {
    const pr = this.proj, at = this.at, out = new Float32Array(nr * nth);
    for (let i = 0; i < nr; i++) { const r = r0 + ((r1 - r0) * i) / (nr - 1);
      for (let j = 0; j < nth; j++) { const th = (j / nth) * 6.283185307, [x, y] = pr(r * Math.cos(th), r * Math.sin(th)); out[i * nth + j] = at(x, y); } }
    return out;
  },
  // A (较早) 与 B (较晚) 两张的旋转相关: 找 φ 使 B 在「θ + φ」处与 A 在 θ 处最像 → φ = 这段时间里画面逆时针转过的角度 (度)
  rotCorr(A, B, nr, nth, phi0, phi1, dphi) {
    const n = A.length; let ma = 0, mb = 0;
    for (let i = 0; i < n; i++) { ma += A[i]; mb += B[i]; } ma /= n; mb /= n;
    let va = 0, vb = 0; for (let i = 0; i < n; i++) { va += (A[i] - ma) * (A[i] - ma); vb += (B[i] - mb) * (B[i] - mb); }
    const den = Math.sqrt(va * vb) || 1, res = [];
    for (let phi = phi0; phi <= phi1 + 1e-9; phi += dphi) {
      const sh = (phi / 360) * nth, j0 = ((Math.floor(sh) % nth) + nth) % nth, f = sh - Math.floor(sh); let s = 0;
      for (let i = 0; i < nr; i++) { const base = i * nth;
        for (let j = 0; j < nth; j++) { const jb = (j + j0) % nth; s += (A[base + j] - ma) * ((1 - f) * B[base + jb] + f * B[base + ((jb + 1) % nth)] - mb); } }
      res.push([+phi.toFixed(3), s / den]);
    }
    let k = 0; for (let i = 1; i < res.length; i++) if (res[i][1] > res[k][1]) k = i;
    let phi = res[k][0];
    if (k > 0 && k < res.length - 1) { const y0 = res[k - 1][1], y1 = res[k][1], y2 = res[k + 1][1], d = y0 - 2 * y1 + y2; if (d < -1e-9) phi += 0.5 * ((y0 - y2) / d) * dphi; }
    const at = {}; for (const q of res) if (Math.abs(q[0] / 5 - Math.round(q[0] / 5)) < 1e-6) at[q[0]] = +q[1].toFixed(3);
    return { phi: +phi.toFixed(3), best: +res[k][1].toFixed(3), at };
  },
  // 彗星火苗的头与尾: list = [{ u, v (火苗中心, 环平面坐标), pt (尾巴朝向, 度, 逆时针从右起; 270 = 竖直向下), half (横向半宽, R) }]
  //   沿尾巴方向在画面上建立坐标: x' = 离尾轴的横向偏移 (R), y' = 沿尾巴方向向下的距离 (R) (火苗底在 +0.025, 尖在 −0.025, 尾珠从 +0.03 往下)
  //   头 = y' ∈ [−0.03, +0.018] 的亮点 → 重心 (相对火苗中心的 u / v);  尾 = y' ∈ [+0.04, +0.22] 的亮点 → 重心与个数
  comets(list, thr) {
    const I = window.__img, out = [];
    for (const q of list) {
      const [ax, ay] = this.proj(q.u, q.v), [bx, by] = this.proj(q.u + 0.01, q.v), k = Math.hypot(bx - ax, by - ay) / 0.01;   // k = 每单位 R 的像素数
      const t = q.pt * 0.017453293, tx = Math.cos(t), ty = -Math.sin(t), nx = -ty, ny = tx;   // (tx, ty) = 尾巴方向 (图像坐标 y 向下)
      const ext = 0.26 * k, hx = (q.half + 0.012) * k, x0 = Math.max(0, Math.floor(ax - Math.max(hx, ext))), x1 = Math.min(I.w - 1, Math.ceil(ax + Math.max(hx, ext)));
      const y0 = Math.max(0, Math.floor(ay - 0.08 * k)), y1 = Math.min(I.h - 1, Math.ceil(ay + 0.26 * k));
      let hn = 0, hu = 0, hv = 0, tn = 0, tu = 0, tv = 0, tl = 0, hl = 0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const l = I.lum[y * I.w + x]; if (l < thr) continue;
        const dx = (x + 0.5 - ax) / k, dy = (y + 0.5 - ay) / k, xp = dx * nx + dy * ny, yp = dx * tx + dy * ty;   // dx 右 / dy 下 (图像坐标, 与尾轴同一套)
        if (Math.abs(xp) > q.half) continue;
        if (yp >= -0.03 && yp <= 0.018) { hn++; hu += dx; hv += -dy; hl += l; }          // 重心报成「右 / 上」为正
        else if (yp >= 0.04 && yp <= 0.22) { tn++; tu += dx; tv += -dy; tl += l; }
      }
      out.push({ hn, hu: hn ? +(hu / hn).toFixed(4) : null, hv: hn ? +(hv / hn).toFixed(4) : null, hl: Math.round(hl), tn, tu: tn ? +(tu / tn).toFixed(4) : null, tv: tn ? +(tv / tn).toFixed(4) : null, tl: Math.round(tl) });
    }
    return out;
  },
  // 留住当前差值图的亮度, 与之后另一张比 (时钟定格在同一个时刻拍两张, 应当一模一样)
  keepLum() { window.__lumA = Float32Array.from(window.__img.lum); },
  cmpLum() {
    const A = window.__lumA, B = window.__img.lum; let mx = 0, big = 0, sum = 0, dsum = 0, litN = 0;
    for (let i = 0; i < A.length; i++) {
      if (A[i] <= 40) continue;                     // 只看第一张上亮着的像素 (无人机的光): 园里漂雾 / 幽灵火的走动落在暗处的不算
      litN++; sum += A[i];
      const d = Math.abs(A[i] - B[i]); dsum += d; if (d > mx) mx = d; if (d > 3) big++;
    }
    return { max: +mx.toFixed(1), big, litN, ratio: +(dsum / Math.max(1, sum)).toFixed(6) };
  },
  // 24 个 15° 扇区里, 环缘带 r ∈ [r0, r1] 上的最大亮度 (差值图 = 减掉了背景: 默认夜色下看每个方向的环缘读不读得出)
  sectors(r0, r1) {
    const pr = this.proj, at = this.at, out = new Array(24).fill(0);
    for (let s = 0; s < 24; s++) for (let th = s * 15; th < s * 15 + 15; th += 0.05) for (let r = r0; r <= r1 + 1e-9; r += 0.002) { const t = th * 0.017453293, [x, y] = pr(r * Math.cos(t), r * Math.sin(t)); const v = at(x, y); if (v > out[s]) out[s] = v; }
    return out.map((v) => +v.toFixed(0));
  },
  // 一张截图里若干个方窗的亮度: wins = [{ x, y, w, h (设备像素) }] → 每窗 { n (亮度 ≥ thr 的像素数), sum, white (三个通道都 ≥ wmin 的像素数) }
  windows(img, wins, thr, wmin) {
    const d = img.data, w = img.width;
    return wins.map((q) => {
      const x0 = Math.max(0, Math.floor(q.x)), y0 = Math.max(0, Math.floor(q.y)), x1 = Math.min(w - 1, Math.ceil(q.x + q.w)), y1 = Math.min(img.height - 1, Math.ceil(q.y + q.h));
      let n = 0, sum = 0, white = 0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const j = (y * w + x) * 4, l = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]; if (l >= thr) n++; sum += l; if (d[j] >= wmin && d[j + 1] >= wmin && d[j + 2] >= wmin) white++; }
      return { n, sum: Math.round(sum), white };
    });
  },
  // 一张截图里若干个点上的颜色: 每点取 3×3 里各通道的最大值
  dots(img, pts) {
    const d = img.data, w = img.width, h = img.height;
    return pts.map(([x, y]) => {
      const cx = Math.round(x), cy = Math.round(y); let r = 0, g = 0, b = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = (Y * w + X) * 4; if (d[j] > r) r = d[j]; if (d[j + 1] > g) g = d[j + 1]; if (d[j + 2] > b) b = d[j + 2]; }
      return [r, g, b];
    });
  },
  // 当前差值图存成 PNG (data URL; 取证看图用): mode = "lum" 灰度 | "rgb" 原色
  async png(mode = "lum") {
    const I = window.__img, c = document.createElement("canvas"); c.width = I.w; c.height = I.h;
    const x = c.getContext("2d"), im = x.createImageData(c.width, c.height);
    for (let i = 0, j = 0, o = 0; i < I.w * I.h; i++, j += 4, o += 4) {
      if (mode === "lum") { im.data[o] = im.data[o + 1] = im.data[o + 2] = Math.min(255, I.lum[i]); } else { im.data[o] = I.d[j]; im.data[o + 1] = I.d[j + 1]; im.data[o + 2] = I.d[j + 2]; }
      im.data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    return c.toDataURL("image/png");
  },
};

export async function installLib(pg) {
  // 方法简写的 toString() 是「async decode(b64) {…}」这种没有 function 的写法, 放回对象字面量要补全
  const src = `({${Object.entries(LIB).map(([k, f]) => { const s = f.toString().replace(/^\s*async\s+/, ""); return `${k}: ${f.constructor.name === "AsyncFunction" ? "async " : ""}function ${s}`; }).join(",")}})`;
  await pg.evaluate((src) => { window.__an = new Function(`return (${src})`)(); }, src);
}

export const frames = (pg, n) => pg.evaluate((n) => new Promise((r) => { let k = 0; const tick = () => (++k >= n ? r() : requestAnimationFrame(tick)); requestAnimationFrame(tick); }), n);

// 开页面并进园。一进园立刻关掉自动烟花 / 到顶礼花 / 普通烟花 (入园后 8s 首秀按页面时钟计, 等一会儿再关会被抢先), 再等烟花两池烧干净
export async function openPage(browser, { width = 2560, height = 1271, dpr = 1.5, night = 10, bloom = 0 } = {}, { mutate = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  const pg = await ctx.newPage();
  const errors = [];
  if (mutate) {
    // 变异测试: 用 page.route 把 dev 服务器吐出的 fw_drones.js 改几处 (不动仓库里的文件)
    const mod = await (await fetch(`${BASE_URL}/src/fx/fw_drones.js`)).text();
    let body = mod;
    for (const [a, b] of mutate) {
      if (!body.includes(a)) throw new Error(`变异的原文没找到: ${a}`);
      body = body.replace(a, b);
    }
    await pg.route("**/src/fx/fw_drones.js*", (route) => route.fulfill({ status: 200, contentType: "application/javascript", body }));
  }
  pg.on("console", (m) => { if (m.type() === "error" && !m.text().includes("favicon")) errors.push(m.text()); });
  pg.on("pageerror", (e) => errors.push(String(e)));
  await pg.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => { const b = document.getElementById("enter-btn"); return b && !b.disabled; }, { timeout: 180000 });
  await pg.click("#enter-btn");
  await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 10000 }).catch(async () => {
    await pg.evaluate(() => document.getElementById("enter-btn").click());
    await pg.waitForFunction(() => window.__game && window.__game.state === "walk", { timeout: 8000 });
  });
  await pg.evaluate(([bloom, night]) => {
    window.scrollTo(0, 0);
    const stl = document.createElement("style"); stl.textContent = "#hud, #hud *{visibility:hidden !important}"; document.head.appendChild(stl);
    const S = window.__settings.store;
    S.set("fireworkPeriod", 0); S.set("fireworkSalute", false); S.set("fireworkRegular", false);
    S.set("bloomStrength", bloom);   // 像素判据要干净: 关掉辉光 (用户实机的辉光也是 0)
    S.set("nightBrightness", night);   // 夜色调到很黑 (与第 0 期沙盒定调的板子同一底子): 天空亮的地方色调映射会把「有 − 无」的差值压小
  }, [bloom, night]);
  const settled = await pg.waitForFunction(() => { const s = window.__game.fireworks.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers === 0; }, null, { timeout: 40000 }).then(() => true).catch(() => false);
  return { pg, errors, settled };
}
export const closePage = (pg) => pg.context().close();

// 站上环廊南侧 (离塔轴 4.6m) 朝南看, pitch = 抬头度数 (2.8 = 视频构图: 环心高出视轴 9.2°, 整环都在画面里且留边)
export async function stand(pg, pitch = 2.8) {
  await pg.evaluate(([TOWER, FLOOR, pitch]) => {
    const p = window.__game.player;
    p.teleport(TOWER.x, TOWER.z + 4.6, FLOOR);
    p.setView(Math.atan2(0, -1), (pitch * Math.PI) / 180);
  }, [TOWER, FLOOR, pitch]);
  await pg.waitForTimeout(700);   // setView 只改控制器里的朝向, 相机要下一帧才转过去
}
// 取证台: 冻结相机、按住天穹时钟 (两张之间极光不漂, 差值图里只剩无人机)、摆位; 把编队矩阵 / 相机矩阵 / 投影矩阵交给页面里的 LIB (window.__geo)。
//   返回 clip = 环周围一圈的裁剪框 (CSS px, pad 个环半径的半宽) 与摆位结果
export async function rig(pg, { az = 90, pitch = 2.8, opts = {}, pad = 1.3 } = {}) {
  return pg.evaluate(([TOWER, FLOOR, EYE, az, opts, pad]) => {
    const g = window.__game, d = g.fwDrones, cam = g.camera;
    g.player.update = () => {};
    cam.updateMatrixWorld(true);
    let sky = null; g.scene.traverse((o) => { const u = o.material?.uniforms; if (!sky && u?.uAurora && u?.uTime) sky = u; });
    if (sky) { const T = sky.uTime.value; Object.defineProperty(sky.uTime, "value", { get: () => T, set() {}, configurable: true }); }
    const a = (az * Math.PI) / 180, L = d.plan({ center: a, tower: TOWER, eye: FLOOR + EYE }, opts);
    d.group.updateMatrixWorld(true);   // matrixAutoUpdate 关着: 手动把世界矩阵标成最新 (子网格的 modelViewMatrix 每帧由渲染器算)
    const geo = (window.__geo = { m: d.group.matrix.elements, c: cam.matrixWorldInverse.elements, p: cam.projectionMatrix.elements, vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio, clipX: 0, clipY: 0 });
    const css = (u, v) => window.__an.projCss(u, v);
    const pts = [css(0, 0), css(1, 0), css(-1, 0), css(0, 1), css(0, -1)];
    const cx = pts[0][0], cy = pts[0][1], Rx = Math.hypot(pts[1][0] - pts[2][0], pts[1][1] - pts[2][1]) / 2, Ry = Math.hypot(pts[3][0] - pts[4][0], pts[3][1] - pts[4][1]) / 2;
    const half = pad * Math.max(Rx, Ry);
    const clip = { x: Math.max(0, cx - half), y: Math.max(0, cy - half) };
    clip.width = Math.min(innerWidth, cx + half) - clip.x; clip.height = Math.min(innerHeight, cy + half) - clip.y;
    geo.clipX = clip.x; geo.clipY = clip.y;
    return { clip, css: { cx: +cx.toFixed(1), cy: +cy.toFixed(1), Rx: +Rx.toFixed(1), Ry: +Ry.toFixed(1), w: innerWidth, h: innerHeight, fov: cam.fov }, layout: L };
  }, [TOWER, FLOOR, EYE, az, opts, pad]);
}
// 重新设裁剪框 (逐帧的小截图用): uc / vc = 框中心 (环平面坐标, R 为单位), hw / hh = 半宽半高 (R); 同步到页面里的 __geo
export async function setClip(pg, uc, vc, hw, hh) {
  return pg.evaluate(([uc, vc, hw, hh]) => {
    const geo = window.__geo, [cx, cy] = window.__an.projCss(uc, vc), [x1, y1] = window.__an.projCss(uc + hw, vc + hh), half = Math.max(Math.abs(x1 - cx), Math.abs(y1 - cy));
    const clip = { x: Math.max(0, cx - half), y: Math.max(0, cy - half) };
    clip.width = Math.min(innerWidth, cx + half) - clip.x; clip.height = Math.min(innerHeight, cy + half) - clip.y;
    geo.clipX = clip.x; geo.clipY = clip.y;
    return clip;
  }, [uc, vc, hw, hh]);
}
// 环平面坐标 (R 为单位) 的点 → 当前裁剪框里的设备像素 (一次一批)
export const projClip = (pg, pts) => pg.evaluate((pts) => { const geo = window.__geo; return pts.map(([u, v]) => { const q = window.__an.projCss(u, v); return [(q[0] - geo.clipX) * geo.dpr, (q[1] - geo.clipY) * geo.dpr]; }); }, pts);
export const shot = async (pg, clip) => { await frames(pg, 2); return (await pg.screenshot(clip ? { clip } : {})).toString("base64"); };
// 「有 − 无」差值图: 整组关掉拍一张, 亮着、时钟定格在 t 拍一张 → window.__img
export async function grabDiff(pg, t, clip) {
  if (clip) await pg.evaluate((clip) => { window.__geo.clipX = clip.x; window.__geo.clipY = clip.y; }, clip);   // 环平面 → 像素的映射跟着裁剪框走 (逐帧的小框会改掉它)
  await pg.evaluate(() => window.__game.fwDrones.show(false));
  const off = await shot(pg, clip);
  await pg.evaluate((t) => { const d = window.__game.fwDrones; d.show(true); d.setTime(t); }, t);
  const on = await shot(pg, clip);
  return pg.evaluate(async ([on, off]) => window.__an.mkDiff(await window.__an.decode(on), await window.__an.decode(off)), [on, off]);
}
// 定格在 t 的一张普通截图 (裁剪框 clip) 解码后留在页面里 (window.__im), 供 windows / dots 采样
export async function grabOn(pg, t, clip) {
  await pg.evaluate((t) => { const d = window.__game.fwDrones; d.show(true); d.setTime(t); }, t);
  const on = await shot(pg, clip);
  await pg.evaluate(async (on) => { window.__im = await window.__an.decode(on); }, on);
  return on;
}
export const an = (pg, fn, ...args) => pg.evaluate(([fn, args]) => window.__an[fn](...args), [fn, args]);
export const fstat = (dt) => { const s = Float64Array.from(dt).sort(); return { avg: dt.reduce((a, b) => a + b, 0) / dt.length, p95: s[Math.floor(s.length * 0.95)], max: s[s.length - 1], n: dt.length }; };
export const med = (arr) => { const s = Float64Array.from(arr.filter(Number.isFinite)).sort(), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : 0.5 * (s[n / 2 - 1] + s[n / 2])) : NaN; };
export const q = (arr, p) => { const s = Float64Array.from(arr.filter(Number.isFinite)).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN; };
