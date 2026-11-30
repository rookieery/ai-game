// 塔顶大秀的公共外壳 (烟花 v2.4, 2026-11-29; 第二种大秀接入时从 fx/fw_show.js 里抽出来, 经典大秀的编排一行没变):
//   站在环廊上才能点火 · 以触发瞬间的视线为扇心 · 园外的虚拟发射点 · 与普通烟花 (以及别的大秀) 的互斥状态机 · 环廊上的交互提示。
//   每一场大秀 (经典 fw_show.js / 和风 fw_show_jp.js / 以后新加的) 只管「排脚本」和「怎么出弹」, 共用的都在这里。
// 朝向: 以触发瞬间玩家朝外看的方向为扇心 (朝着塔里看时, 取所在位置的径向朝外方向)
// 纵深: 园外虚拟发射点, 离塔轴一段水平距离, 定向弹道 (闭式解): 飞固定时长恰好落在炸点, 不需要发射架模型
// 互斥 (与普通烟花两边严格不同框, 普通烟花那边由 fireworks.setLock 压住):
//   idle → clearing (已点火, 等在飞的普通烟花 —— 壳体 / 星体 / 余烬 —— 全部烧完)
//        → running (按脚本出弹) → cooling (不再出弹, 等最后一颗星体熄灭) → idle (解锁, 普通烟花恢复)
import * as THREE from "three";
import { EYE } from "../player/controller.js";

export const TOWER_R = 6.4;      // 算「在塔顶」的范围 (与 fx/fw_director.js 一致: 环廊外缘 5.6m + 余量)
export const R_OUT = 165;        // 虚拟发射点离园心至少这么远 (园区半径约 150m): 落在园内的沿径向推到园外
export const rad = (deg) => (deg * Math.PI) / 180;
export const deg = (r) => (r * 180) / Math.PI;
export const wrap180 = (d) => (((d % 360) + 540) % 360) - 180;
export const rand = (r) => r[0] + Math.random() * (r[1] - r[0]);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function shuffle(a) {
  for (let k = a.length - 1; k > 0; k--) {
    const j = (Math.random() * (k + 1)) | 0;
    [a[k], a[j]] = [a[j], a[k]];
  }
  return a;
}

// program (每场大秀自己的部分):
//   name         提示与通知里的名字 (如「烟花大秀」): 通知「<name> · 准备中 / · 点火」, 提示「<name> · 准备中 / · 放映中」
//   buildPlan(view, st) → 按出膛时刻排好的脚本表 (每一项 = 一发弹或一个动作; 触发时排, 所以设置都是触发那一刻的)
//   waves()      波数 (只给取证读)
//   fire(cue)    脚本表的一项到手后怎么做 (返回 false = 这一发没出去, 不计数); 缺省 = 定向弹 (layer ≠ near) / 发射架的弹 (layer = near)
//   tick(dt, t)  放映中每帧的回调 (地面发射器这类逐帧的东西)
//   holding()    脚本表放完之后还有没有东西在喷 (true = 先不进收尾)
//   spentExtra() 收尾的附加条件 (缺省只看烟花的壳体与星体)
//   stations     额外的点火站点 [{ id, at() → 此刻是否站在这个站点上 }] (v2.5): 每一场大秀缺省都能在缠魂塔环廊上点火;
//                固定场地的场次 (如门口花火阵) 再给一个「大门口的点火台」。trigger(station) / prompt(label, station) 带站点 id 时只认那一个站点
export function createShowRunner({ fireworks, player, park, camera, getState, hud, name, buildPlan, waves, fire: fireCue, tick, holding, spentExtra, stations }) {
  const noop = { update() {}, trigger: () => false, prompt: () => null, state: { phase: "idle" } };
  if (!fireworks || !player || !camera || !buildPlan) return noop;
  const place = park?.tower?.place;
  if (!place || !Number.isFinite(place.x) || !Number.isFinite(place.z)) return noop;

  // 塔轴取自碰撞表 (colliders_tower.json); 环廊地面高的兜底值与 rides/tower.js 一致
  const TX = place.x, TZ = place.z;
  const lift = park?.lift;
  const floor = () => (Number.isFinite(lift?.zTop) ? lift.zTop : 39.92) + (Number.isFinite(lift?.floorThk) ? lift.floorThk : 0.08);
  const eye = () => floor() + EYE;

  const st = { phase: "idle", t: 0, launched: 0, center: 0, plan: [], run: null, layout: null };
  let next = 0;
  const _v = new THREE.Vector3();

  // 站在环廊上 (行走态, 脚高够到环廊地面, 离塔轴不超过 TOWER_R)
  function onTop() {
    if (getState() !== "walk") return false;
    const p = player.pos;
    return p.y >= floor() - 0.2 && Math.hypot(p.x - TX, p.z - TZ) <= TOWER_R;
  }

  // 触发瞬间的视线: 扇心方位 (app 方位: atan2(z, x), 东 0 / 南 90 / 西 180 / 北 270) 与抬头角度 (度)
  function facing() {
    camera.getWorldDirection(_v);
    let ax = _v.x, az = _v.z;
    const rx = player.pos.x - TX, rz = player.pos.z - TZ, rl = Math.hypot(rx, rz) || 1;
    // 朝着塔里 (灯室) 看: 扇面会落到塔身背后, 改用所在位置的径向朝外方向
    if (ax * rx + az * rz < 0.15 * Math.hypot(ax, az) * rl) { ax = rx / rl; az = rz / rl; }
    return { center: Math.atan2(az, ax), pitch: deg(Math.asin(clamp(_v.y, -1, 1))) };
  }

  // 园外的发射点与炸点: 炸点在离塔轴 D 米、高 H 米处; 发射点在同方位的地面上, 落在园内的话沿径向推到园外
  function offsite(a, D, H, T) {
    const bx = TX + Math.cos(a) * D, bz = TZ + Math.sin(a) * D;
    let sx = TX + Math.cos(a) * (D + (Math.random() - 0.5) * 24), sz = TZ + Math.sin(a) * (D + (Math.random() - 0.5) * 24);
    const r = Math.hypot(sx, sz) || 1;
    if (r < R_OUT) { sx *= R_OUT / r; sz *= R_OUT / r; }
    return {
      site: { x: sx, z: sz, mz: 0, kind: "A", dx: -sx / r, dz: -sz / r },
      aim: { x: bx, y: H, z: bz, T },
    };
  }

  // 普通烟花是否已经烧干净: 队列里没有待出膛的弹 (点火前一刻排入的 F 点射 / 礼花 0.02s 后才出膛), 没有在飞的壳体,
  // 没有存活的星体, 余烬也烧完了; spent = 没有在飞的壳体和存活的星体 (收尾时余烬可以还在渐暗)
  const dry = () => { const s = fireworks.stats(); return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers === 0; };
  const spent = () => { const s = fireworks.stats(); return s.shells === 0 && s.alive === 0; };

  // 站点 (v2.5): 这一场大秀在哪里能点火 —— 缠魂塔环廊 (缺省都有) + program 另给的站点。at() 不带站点 id = 任意一个站点
  const sites = [{ id: "tower", at: onTop }, ...(stations ?? [])];
  const at = (id) => (id ? (sites.find((s) => s.id === id)?.at() ?? false) : sites.some((s) => s.at()));
  // 点火: 只能在这一场的某个站点上、且这一场已经完全结束。别的大秀正在放映时也拒绝 (外层的分发本来只会点到正在放的那一场,
  // 这里再挡一道: 直接调某一场的 trigger 也不会让两场同时放 —— 锁是烟花系统的一把全局锁)
  function trigger(station) {
    if (st.phase !== "idle" || !at(station) || fireworks.blockReason?.() === "show") return false;
    const view = facing();
    st.center = view.center;
    st.plan = buildPlan(view, st);
    next = 0; st.t = 0; st.launched = 0;
    st.run = { trig: performance.now(), first: 0, last: 0, end: 0, waves: waves?.() ?? 0, shells: st.plan.length };
    fireworks.setLock(true);          // 从这一刻起普通烟花全停 (自动秀 / F 点射 / 到顶礼花)
    st.phase = "clearing";
    hud?.toast(`${name} · 准备中`);
    return true;
  }

  function fire(c) {
    const ok = fireCue ? fireCue(c)
      : c.layer === "near" ? fireworks.launchShowFrom(c.lid, c.recipe) : fireworks.launchShow(c.site, c.aim, c.recipe);
    if (!ok) return;
    st.launched++;
    if (st.run) { if (!st.run.first) st.run.first = performance.now(); st.run.last = performance.now(); }
  }

  function update(dt) {
    if (st.phase === "clearing") {
      if (!dry()) return;
      st.phase = "running";
      st.t = 0;
      hud?.toast(`${name} · 点火`);
    }
    if (st.phase === "running") {
      st.t += dt;
      while (next < st.plan.length && st.t >= st.plan[next].t) fire(st.plan[next++]);
      tick?.(dt, st.t);
      if (next >= st.plan.length && !holding?.()) st.phase = "cooling";
    } else if (st.phase === "cooling" && spent() && (spentExtra ? spentExtra() : true)) {
      st.phase = "idle";
      fireworks.setLock(false);       // 解锁: 普通烟花恢复, 自动秀重新计时
      if (st.run) st.run.end = performance.now();
    }
  }

  // 环廊 / 站点上的交互提示 (interact 每帧来问): null = 不出; 放映中不出提示, 让画面干净。
  // 带站点 id = 只在那个站点上问 (人不在那儿的站点一律 null)
  function prompt(idleLabel, station) {
    if (st.phase === "running" || !at(station)) return null;
    if (st.phase === "idle") return { label: idleLabel, key: "F" };
    return { label: st.phase === "clearing" ? `${name} · 准备中` : `${name} · 放映中`, key: "" };
  }

  // 塔轴 / 环廊眼位 (取证用)
  st.tower = { x: TX, z: TZ, eye: eye() };
  return { update, trigger, prompt, state: st, onTop, at, facing, offsite, eye, dry, spent, name };
}
