// 无人机大秀 (烟花 v2.10 第 2 期, 2026-12-04): 第三种塔顶大秀 —— 站上缠魂塔环廊、设置「大秀曲目」选「无人机」后按 F 触发的一场约 40 秒无人机表演。
//   画面由 fx/fw_drones.js 画 (第 1 期已落盘): 进场方阵 → 顺时针扫开 → 187 根斜刻度 + 三圈内点 → 31.08 秒一瞬换装成带重力尾的跳动火苗 → 39.6 秒淡出熄灭。
//   站位 / 朝向 / 互斥状态机 / 提示共用 fx/fw_show_core.js (与经典 / 和风大秀同一套外壳):
//     idle → clearing (等在飞的普通烟花烧完) → running (按触发瞬间的朝外视线摆位并开演, 约 40 秒) → cooling (停掉无人机组) → idle (解锁普通烟花)
//   这一场单独表演、不放烟花、不做声音、「大秀密度」滑杆不参与 (亮度仍跟「烟花亮度」滑杆, 由 main.js 直接调 fwDrones.applySettings)。
import { createShowRunner } from "./fw_show_core.js";

export function createFireworkShowDrone({ fireworks, fwDrones, player, park, camera, getState, hud }) {
  const noop = { update() {}, prompt: () => null, trigger: () => false, applySettings() {}, state: { phase: "idle" } };
  if (!fwDrones) return noop;
  const offAt = fwDrones.cfg.T.off + 0.4;   // 淡出完全结束的时刻 (39.6 + 0.4 = 40.0 秒, 与 fw_drones.js 隐藏网格的时刻一致)

  const core = createShowRunner({
    fireworks, player, park, camera, getState, hud,
    name: "无人机表演",
    buildPlan,
    waves: () => 1,
    fire,
    holding,
    spentExtra,
  });
  if (!core.state.tower) return noop;
  const st = core.state;

  // 排脚本 (触发那一刻): 只记一条 t = 0 的开演指令, 带着触发瞬间的朝外视线方位与环廊眼高
  function buildPlan(view, s) {
    s.layout = { center: view.center, pitch: view.pitch, eye: core.eye(), duration: offAt };
    return [{ t: 0, action: "drone", center: view.center, eye: core.eye(), tower: s.tower }];
  }

  // 脚本项到手 (清场结束、进入 running 的第一帧): 按触发时的视线摆位并开演
  function fire(c) {
    const layout = fwDrones.plan({ center: c.center, tower: c.tower, eye: c.eye });
    const ok = fwDrones.begin();
    if (ok) st.layout = { ...st.layout, ...layout };
    return ok;
  }

  // 无人机还在演出 (未到 40.0 秒淡出结束) 时保持 running, 不进收尾
  function holding() {
    return fwDrones.state.active && fwDrones.state.t < offAt;
  }

  // 收尾: 无人机淡出完毕后停掉整组 (恢复空闲态), 返回 true 让外壳切回 idle 并解锁普通烟花
  function spentExtra() {
    if (fwDrones.state.active && fwDrones.state.t < offAt) return false;
    if (fwDrones.state.active) fwDrones.stop();
    return true;
  }

  return {
    update: core.update,
    trigger: core.trigger,
    prompt: () => core.prompt("启动无人机表演"),
    applySettings() {},   // 密度滑杆不参与; 亮度由 main.js 直接调 fwDrones.applySettings
    state: st,
  };
}
