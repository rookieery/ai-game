// 塔顶大秀的曲目表 (烟花 v2.4, 2026-11-29): 环廊上按 F 放哪一场, 由设置「大秀曲目」下拉框决定。
//   每加一种新的大秀: ① 写它的模块 (接口与 fx/fw_show.js / fw_show_jp.js 相同: update / trigger / prompt / applySettings / state);
//                     ② 在这里登记一行 { id, label };  ③ 在 main.js 的 SHOW_FACTORIES 里把 id 对到它的构造函数。
//   设置面板的下拉框选项 (core/config.js)、main.js 的实例化与分发都读这张表, 别处不用再改。
//   id 会存进本地设置 (hnc-settings-v1 的 fireworkShowProgram), 定了就别改。
export const SHOW_PROGRAMS = [
  { id: "classic", label: "经典" },     // 第一种塔顶大秀 (照 video/fire.mp4 排的, fx/fw_show.js)
  { id: "kiku", label: "和风·菊" },     // 第二种 (照 video/fire2.mp4 排的, fx/fw_show_jp.js)
  { id: "drone", label: "无人机" },     // 第三种 (照 video/fire.mp4 无人机段做的, fx/fw_show_drone.js)
];
export const SHOW_PROGRAM_KEY = "fireworkShowProgram";
export const SHOW_PROGRAM_DEFAULT = SHOW_PROGRAMS[0].id;
export const showProgramLabel = (id) => SHOW_PROGRAMS.find((p) => p.id === id)?.label ?? id;
