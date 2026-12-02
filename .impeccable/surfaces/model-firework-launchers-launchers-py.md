---
version: 1
slug: "model-firework-launchers-launchers-py"
primary_target: "model/firework_launchers/launchers.py"
related_targets: ["model/firework_launchers/launcher_kit.py","model/firework_launchers/launchers.glb","model/firework_launchers/colliders_launchers.json","src/fx/fw_status.js"]
---

# Surface brief — 花火阵 The Firework Batteries（大门口两翼的发射器 + 园内七座）

Scope: `model/firework_launchers/` 产出的全部几何——门口花火阵 35 个单元 90 根管（K 主炮台 / R 小筒墩 / KA 台口架 / H 孔雀屏架 / Y1·Y2 垂枝架 / U 云棚架 / A 五芒星架 / S 烛台架 / F1–F4 莲蓬 / G 香炉 / C 点火台 / L 场地灯柱 / 金喷泉）与园内 7 座 25 根管（PE 牡丹·花坛排架 L1 / L2、WI 垂柳塔 L3 / L4 / L7、CR 椰芯·转轮炮车 L5 / L6）；资产 `launchers.glb`（按材质合并 28 个 `LK_*` 网格）+ 清单 `colliders_launchers.json` + 名牌图集 `tags.png`（15 格）。运行时另有盖在管身上的状态环（`src/fx/fw_status.js`，烟花 v2.9）。Visitor mode: Experience——发射器是「每一发都从看得见的管子里出来」的本体，自己不抢画面。

Audience: 中文玩家，桌面键鼠。Job: 在入园主路上认出「一种花型一座原型」→ 进园后走到某座发射架旁按 F 点射一发 → 站上缠魂塔环廊或大门口点火台旁按 F 放一场烟花大秀。Action: 走近 + F。

## 方向契约 Direction contract

THESIS: 门口是「降神之夜」的花火阵——每种花型有自己的一座原型，象牙漆的管身 + 鎏金线稿的骨架，靠自身的微发光在夜园里立住，不加灯；拒绝「一排相同的黑铁筒 + 一块花名指示牌」的通用发射架默认。

OWN-WORLD: 象牙（管身白漆、名牌底）/ 鎏金（箍、唇、棱线、母题件、名牌双线框）/ 绒面黑紫 + 铁艺深灰蓝（架子、箱体、屏面）/ 花型色（管身中段的色带、唇下发光箍、灯玻璃）= 巨菊 白 / 红芯 红 / 牡丹·金菊 天蓝 / 小金菊 金 / 金瀑布 琥珀 / 金椰束 金 / 银柳 银 / 银雨 天蓝 / 红星带 红 / 白闪 白 / 牡丹 橙 / 垂柳 暖金 / 椰芯 磷光绿 / 灵火青 #8FE3D9（只给「走近能点射的那一座」，离开即灭）。造型语言：每种原型一个母题件（菊花瓣盘与红芯环、台口帘檐与柱顶新月、孔雀屏羽眼、柳叶吊片、云头坠滴、五芒星、焰球蜡泪……），正反两面都做——玩家主要从主路侧面和大门口背面看，炮口朝园内；管口开膛；名牌写简体花名。

STORY: 玩家在入园主路上被两翼的九种剪影和管身上的花色引着进门，认得出哪座放哪种花。进园后走近一座发射架，它整座转成灵火青、提示「F 点射」；出膛的那根管白热一下，1.5 秒退回花型色，同一座其余的管在 0.6 秒装填里变暗。放大秀时门口的管逐根留余辉，看得出这一场是按顺序从哪些管里出来的。

FIRST VIEWPORT: 入园主路中线上、大门口内侧朝园内平视：两翼沿主路夹道排开（东翼 app x 正，西翼整组镜像）。从门口往里，东翼依次是 A 五芒星架 (9.5, 133)、U 云棚架 (15, 130)、Y1 垂枝架 (12, 124)、S 烛台架 (21, 122)、F1–F4 莲蓬一排 (5.5–20.5, 118)、H 孔雀屏架 (9, 116)、KA 台口架 (9.5, 112)、Y2 垂枝架 (18, 110)、R 小筒墩 (7.2, 108)、K 主炮台 (10.9, 104)；两座金喷泉贴着路边 (5.5, 114) / (6.2, 128)；场地灯柱的挑臂伸向主路，灯下挂着花名名牌。

FORM: 既有世界「降神之夜 The Séance」内的设施。用户拍板：方案 A（10 个花型角色各一个原型）；靠自身微发光、不加灯，档位「强」；管面象牙；门口是本体，9 种全保留；园内改真烟花筒（仰角 L1 74° / L2 80° / L3–L6 78° / L7 80°）；礼花保留定向弹道、只把出膛点挪到管口。状态环（烟花 v2.9）六项：贴管身、盖住资产里的唇下发光箍；白热与余辉跟「烟花亮度」滑杆（待机的花型色是场景，不跟）；管口一缕烟不做；键位条 F 写「烟花」；收尾不复评；可选项不做。seed: none (pinned) — 世界由既有 DESIGN.md 钉死。

状态环的状态表（`fw_status.js` 的 `STATUS`；资产不动，状态环没加载时露出来的是那圈静态发光箍）：待机 = 花型色 | 装填中（园内点射后 0.6 秒）= 这一座还没打的管 35% | 刚发射 = 纯白 × 2.4，1.5 秒按 (1 − t / 1.5)^1.5 退回 | 靠近（3.2 米内能按 F）= 灵火青 | 不可用（「普通烟花」关着 / 大秀放映中）= 园内 25%，门口不受影响、正在留余辉的管不受影响。全园 115 根管一个实例化网格 = 1 个 draw call。

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.（本件按用户 2026-12-02 的决定不复评。）
