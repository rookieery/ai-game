// 发射器状态环 (烟花 v2.9, 2026-12-02): 全园 115 根管 (门口花火阵 90 + 园内 7 座 25) 每根一圈贴管身的环, 盖住资产里的「唇下发光箍」
// (model/firework_launchers/launcher_kit.py 的 mortar: 半径 r + 0.006 —— 端面上的环从地面看不清, 所以状态做在管身的竖直面上)。
// 一个 InstancedMesh = 1 个 draw call, 不加灯 (运行时加灯会让所有受光材质重编译, 冷启动 +0.7 秒 / 2 盏)。
//   待机    花型色 = 发光箍自己的自发光 (平时看不出多了东西; 2026-12-02 沙盒标定: 比现状亮 3.8% / 默认设置 1.9%)
//   装填中  园内点射后 0.6 秒内 (fireworks.isReady 为假), 这一座还没打的管变暗到 LOAD
//   刚发射  这根管白热 (纯白 × WHITE), AFTER 秒按 (1 − t / AFTER)^1.5 退回花型色 —— 门口的管在大秀里逐管留余辉
//   靠近    3.2 米内能按 F 的那一座 (interact 的就近判定), 整座转灵火青 CYAN
//   不可用  园内 7 座在「普通烟花」关着 / 大秀放映中 (F 点射被拒), 熄到 OFF。正在留余辉的管不受它压 (经典大秀近层就是从园内发射架打的);
//           门口的管不归玩家点, 不受这一条影响 (和风大秀里照常留余辉)
// 亮度口径 (用户 2026-12-02 定「跟烟花亮度滑杆」): 待机的花型色是场景的一部分, 固定; 白热 / 余辉是烟花的光, 跟「烟花亮度」(0 = 没有白热, 200% = 两倍)。
// 接在 fireworks.onMuzzle (专用钩子) 上 —— 取证的 onLaunch 会被验收脚本改写, 不能借用。
// 环用不受光的材质 + 每实例颜色 (three 的 instanceColor 只乘得到漫反射, 乘不到标准材质的自发光), 所以待机色的输出 = 发光箍的自发光。
import * as THREE from "three";

export const STATUS = Object.freeze({ AFTER: 1.5, WHITE: 2.4, LOAD: 0.35, OFF: 0.25, CYAN: "#8FE3D9", PAD_R: 0.004, PAD_H: 0.004 });
// 发光箍在管身上的位置 / 大小: 与 launcher_kit.mortar 同一组式子 (改了那边要同步改这里; scripts/verify_launchers.mjs 的 D1 / D2 按资产核对)
export const BAND = Object.freeze({ LIP0: 0.012, LIP1: 0.022, HG0: 0.045, HG1: 0.32, ZG0: 0.004, R: 0.006 });
// 花型色 = launcher_kit.py 的 ACC (发光箍材质 LK_Role_<role> 的自发光色 × 0.95)。资产到了之后改读材质自己的值; 这里是它没到 (加载失败) 时的兜底 ——
// 那种情况下环就是管子上唯一的花型色
export const ROLE_FALLBACK = Object.freeze({ kiku: "#FFF4EC", pistil: "#FF5A4F", peony: "#5AD8FF", ring: "#FFD27A", kamuro: "#FFC070", yanagi: "#DCE4F2", brush: "#FFB340",
  srain: "#8FB8FF", reds: "#FF3B2E", wflash: "#FFFFFF", warm: "#FFE9C4", peonyIn: "#FFA53B", willow: "#FFD9A0", crossette: "#8CFF4A" });

export function bandGeom(r) {
  // 发光箍 (静态, 资产里): 高 hg = max(HG0, HG1·r), 管口往下 zg = ZG0 + 2·唇厚 + hg/2 是它的中心, 半径 r + R。
  // 状态环: 同一个中心, 高 4 mm, 半径再大 4 mm —— 把静态那圈从外面盖住
  const lipT = BAND.LIP0 + BAND.LIP1 * r, hg = Math.max(BAND.HG0, BAND.HG1 * r);
  return { zg: BAND.ZG0 + 2 * lipT + hg / 2, hg, r: r + BAND.R + STATUS.PAD_R, h: hg + STATUS.PAD_H };
}

export function createLauncherStatus(scene, { fireworks, near } = {}) {
  let mesh = null, tubes = [], byTid = {}, n = 0, brightK = 1, ticks = 0, uploads = 0;
  const fired = new Map();                       // 管号 -> 出膛时刻 (游戏时钟)
  const roleEm = {};                             // 花型 -> 待机色 (线性, 已含自发光强度)
  for (const [k, hx] of Object.entries(ROLE_FALLBACK)) roleEm[k] = new THREE.Color(hx).multiplyScalar(0.95);
  const CYAN = new THREE.Color(STATUS.CYAN), WHITE = new THREE.Color("#FFFFFF");
  const state = { n, resolved: false, heatMax: 0, loading: [], near: -1, block: "", uploads };
  const UP = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _a = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion();
  const _c = new THREE.Color();
  let last = null;                               // 上一次写进实例颜色表的值 (只上传变了的)

  function setTubes(gate, launchers) {
    tubes = [];
    for (const t of gate?.tubes ?? []) tubes.push({ id: t.id, role: t.role, muzzle: t.muzzle, axis: t.axis, r: t.r, lid: null });
    (launchers ?? []).forEach((l, lid) => { for (const t of l.tubes ?? []) tubes.push({ id: t.id, role: t.role, muzzle: t.muzzle, axis: t.axis, r: t.r, lid }); });
    byTid = Object.fromEntries(tubes.map((t, i) => [t.id, i]));
    n = tubes.length;
    state.n = n;
    if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); mesh = null; }
    if (!n) { last = null; return 0; }
    mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 16, 1, true), new THREE.MeshBasicMaterial({ toneMapped: true }), n);
    mesh.name = "FW_StatusRing";                 // 别用 LK_ 前缀: 那是按材质合并的发射器网格 (验收数它的个数)
    mesh.frustumCulled = false;                  // 实例散在全园, 按包围球剔除没有意义; 一共 115 × 32 个面
    for (let i = 0; i < n; i++) {
      const t = tubes[i], g = bandGeom(t.r);
      _a.set(...t.axis).normalize();
      _p.set(...t.muzzle).addScaledVector(_a, -g.zg);
      _q.setFromUnitVectors(UP, _a);
      _s.set(g.r, g.h, g.r);
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
      mesh.setColorAt(i, roleEm[t.role] ?? WHITE);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    last = new Float32Array(n * 3).fill(-1);     // 颜色非负: -1 保证第一帧整份上传 (别填 NaN —— NaN 的比较恒为假, 一帧都不会上传)
    scene.add(mesh);
    return n;
  }

  // 资产到了之后: 花型色改读材质自己的值 (单一来源 = Blender 那边的 ACC 与自发光强度)。每 30 帧找一次, 找到为止
  function resolve() {
    if (state.resolved) return;
    if (++ticks % 30) return;
    const found = {};
    scene.traverse((o) => {
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        const mm = /^LK_Role_(\w+)$/.exec(m?.name ?? "");
        if (mm && m.emissive) found[mm[1]] = m.emissive.clone().multiplyScalar(m.emissiveIntensity ?? 1);
      }
    });
    if (!Object.keys(found).length) return;
    Object.assign(roleEm, found);
    state.resolved = true;
  }

  function heatOf(t, elapsed) {
    const f = fired.get(t.id);
    if (f === undefined) return 0;
    const h = 1 - (elapsed - f) / STATUS.AFTER;
    return h > 0 ? h ** 1.5 : 0;
  }

  // 这一根此刻的状态: h = 白热的程度 (1 → 0); loading = 装填中; dim = 暗度。near = 就近能点射的发射架下标, block = fireworks.blockReason()
  function statusOf(t, elapsed, nearLid, block) {
    const h = heatOf(t, elapsed);
    const park = t.lid !== null, idle = h <= 0;
    const loading = park && idle && block === "" && !(fireworks && fireworks.isReady(t.lid));
    const dim = park && idle && block !== "" ? STATUS.OFF : loading ? STATUS.LOAD : 1;
    return { h, loading, dim };
  }

  const _peak = new THREE.Color();
  function tint(t, st, nearLid, out) {
    // 待机色 (靠近 = 灵火青) → 向白热过渡 → 乘暗度。白热的峰值跟「烟花亮度」(brightK): 100% = 纯白 × WHITE,
    // 0 = 待机色本身 (滑杆拉到 0 就没有白热, 环不会先黑一下再回来), 200% = 待机色 + 2 × (白热 − 待机色)。待机色自己不跟滑杆
    out.copy(t.lid !== null && t.lid === nearLid ? CYAN : roleEm[t.role] ?? WHITE);
    _peak.copy(WHITE).multiplyScalar(STATUS.WHITE).sub(out).multiplyScalar(brightK).add(out);
    return out.lerp(_peak, st.h).multiplyScalar(st.dim);
  }

  function paint(elapsed, nearLid, block) {
    if (!mesh || !mesh.instanceColor) return;
    let dirty = false, hMax = 0;
    state.loading.length = 0;
    for (let i = 0; i < n; i++) {
      const t = tubes[i], st = statusOf(t, elapsed, nearLid, block);
      tint(t, st, nearLid, _c);
      const k = i * 3;
      if (Math.abs(last[k] - _c.r) + Math.abs(last[k + 1] - _c.g) + Math.abs(last[k + 2] - _c.b) > 2e-5) {
        mesh.setColorAt(i, _c);
        last[k] = _c.r; last[k + 1] = _c.g; last[k + 2] = _c.b;
        dirty = true;
      }
      if (st.h > 0) hMax = Math.max(hMax, st.h);
      if (st.loading && !state.loading.includes(t.lid)) state.loading.push(t.lid);
    }
    if (dirty) { mesh.instanceColor.needsUpdate = true; state.uploads = ++uploads; }
    state.heatMax = hMax;
    state.near = nearLid;
    state.block = block;
  }

  const blockNow = () => (fireworks ? fireworks.blockReason() ?? "" : "");
  const nearNow = () => (near ? near() : -1);
  const now = () => performance.now() / 1000;

  return {
    get mesh() { return mesh; },
    get tubes() { return tubes; },
    state,
    setTubes,
    muzzle(e) { if (e?.tid && byTid[e.tid] !== undefined) fired.set(e.tid, e.t); },   // 接在 fireworks.onMuzzle 上
    update(dt, elapsed) {
      resolve();
      paint(elapsed, nearNow(), blockNow());
    },
    applySettings(s) { brightK = Math.min(2, Math.max(0, (s.fireworkBright ?? 100) / 100)); },   // 白热 / 余辉跟着「烟花亮度」; 待机色不动
    // 取证 (验收用): 某根管此刻的白热程度 / 应有的颜色 (线性) / 环的几何
    heatOf: (tid, elapsed = now()) => { const i = byTid[tid]; return i === undefined ? null : heatOf(tubes[i], elapsed); },
    statusOf: (tid, elapsed = now()) => { const i = byTid[tid]; return i === undefined ? null : statusOf(tubes[i], elapsed, nearNow(), blockNow()); },
    colorOf: (tid, elapsed = now()) => { const i = byTid[tid]; return i === undefined ? null : tint(tubes[i], statusOf(tubes[i], elapsed, nearNow(), blockNow()), nearNow(), new THREE.Color()); },
    bandOf: (tid) => { const i = byTid[tid]; return i === undefined ? null : bandGeom(tubes[i].r); },
    roleEm,
  };
}
