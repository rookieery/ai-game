# 幽夜游乐场 · Hollow Night Carnival

万圣节惊魂夜主题的第一人称 3D 网页游乐场（Three.js）。夜色 + 极光 + 南瓜灯 + 灯串的园子里漫步，登上「幽眠摩天轮」在高空俯瞰全园，顺手收集 12 盏南瓜灯。

![类型](https://img.shields.io/badge/%E4%BA%92%E5%8A%A8-%E7%AC%AC%E4%B8%80%E4%BA%BA%E7%A7%B0-orange) ![栈](https://img.shields.io/badge/Three.js-Vite-blue)

## 运行

```bash
npm install
npm run dev          # http://127.0.0.1:8765
```

首次克隆后先同步资产（Blender 产物不入库副本）：`npm run assets:sync`

## 玩法（桌面浏览器 + 键鼠）

| 按键 | 作用 |
|---|---|
| `W A S D` | 移动 |
| `Shift` | 疾走 |
| `空格` | 跳跃（长椅/干草堆/木桶/旋转木马平台可跳上；登舱台阶可直接走上去） |
| 鼠标 | 环视（点击画面锁定指针，`Esc` 释放） |
| `E` | 万能交互：登舱/下乘/收集南瓜灯/乘缠魂塔升降梯 |
| `F` | 靠近烟花发射器时单发点射；站上缠魂塔环廊时点燃一场烟花大秀（约 30 秒，放完才能再放） |
| `O` | 园区设置（灯光/转速/步行速度/烟花/画面等，自动保存） |
| 右下角月相 | 声音开关（满月有声 / 新月静音） |

烟花音效全程序合成：爆裂（裂响→碎裂→轰鸣→滚动尾音）、升空哨音（一路滑到炸点）、按 343 m/s 滞后闪光的声延迟与左右声像；音量、声延迟、升空哨音响量、裂响亮度、碎裂都在园区设置的「烟花」组里调。

烟花分两种：**普通烟花**（自动烟花、发射架点射、到顶礼花；花型有牡丹 / 垂柳 / 椰芯，以及带珠串尾迹的金椰 / 银冠 / 彩叶 / 闪星 / 雨帘）和**塔顶大秀**（缠魂塔环廊上按 `F` 手动放）。设置「烟花」组的「普通烟花」是前者的总开关；大秀不受它控制，但两边不会同时放——点火后先等在飞的普通烟花烧完才开演，放完之前普通烟花全部让路。「大秀密度」滑杆（50–200%，默认 150%）控制下一场大秀每波的发数，环廊上的提示会报出下一场会用的密度。

流程：点五芒星入园 → 沿主路到摩天轮台阶脚的入口门楼 → 上站台、沿排队通道走到登舱闸（轮停稳、舱吸附到位才开）→ 停靠舱门前 `E` 乘坐（舱内可走动 `WASD`、`C` 坐下起身、360° 环视，75s/圈，随时 `E` 下乘）→ 落回站台东侧、原路下台 → 绕园收集 12 盏南瓜灯点亮星图。

- 登舱台阶可逐级走上 1.55m 站台环视全园；有人站台时摩天轮会缓停并把舱位停靠到最低点，这时登舱闸打开、停靠舱门框和闸柱灯亮灵火青，闸内按 `E` 登舱。地面不再有登舱点，台阶脚只出指路提示「乘坐请上站台」；停靠舱是实体，走不进去
- 地面的长椅、干草堆、木桶、旋转木马平台都能 `空格` 跳上去站着看风景（舱内净高不足，禁跳）
- 缠魂塔（过山车地面灯环处，环廊 40m 全园制高点）：从南侧草坪进门厅，走近停靠点轿厢自动开来；走进轿厢按 `E` 升到环廊（约 12 秒），或者沿 242 级螺旋梯走上去。环廊上有一盏南瓜灯，塔顶俯瞰摩天轮与过山车。站在环廊上按 `F` 点燃烟花大秀：扇面跟着你触发时朝外看的方向铺开（朝塔里看时取所在位置的径向朝外方向），近（园内发射架）/ 中 / 远三层，金椰独奏 → 加入银冠 / 彩叶 / 闪星 / 雨帘 → 齐放五波 → 停弹收尾（默认密度 187 发，100% 是 116 发，200% 是 232 发）；塔顶南瓜灯和呼梯点旁让位给那两处的 `E` 提示，挪一步再按
- 显灵木马（东北园区，过山车旁）：沿入口台阶走上平台，盘面上 `E` 骑上就近的灵兽或座车（提示会报出坐骑名），自由环视，随时 `E` 下乘；盘心中柱脚下的祭坛上有一盏南瓜灯

## 项目结构

```
├─ model/                    # Blender 程序化资产源（source of truth）
│  ├─ ferris_wheel/          # 摩天轮 v3（参数化脚本 + glb + 预览；含站台动线：门楼 / 通道 / 登舱闸 / 吊灯，椭圆雨棚 + 格构支腿）
│  ├─ roller_coaster/        # 幽冥回环过山车（轨道 + 列车 + 站台动线；脚本 + glb + centerline + colliders_coaster.json + 预览）
│  ├─ lookout_tower/         # 缠魂塔 v3（螺旋梯 + 升降梯，环廊 40m；脚本 + glb + colliders_tower.json + 预览；已接入游戏）
│  └─ park_env/              # 园区环境（脚本 + glb + colliders.json + 预览）
├─ public/assets/models/     # 同步产物（npm run assets:sync 生成，不入库）
├─ src/
│  ├─ core/                  # 场景/世界氛围(极光/星空/雾)/输入/程序音频/烟花音色合成器(fw_sound.js)
│  ├─ player/                # 第一人称控制器（碰撞读 colliders*.json；含缠魂塔叠层地面语义）
│  ├─ park/                  # glb 加载
│  ├─ rides/                 # 设施逻辑：摩天轮 / 旋转木马 / 过山车 + 闸机 / 缠魂塔升降梯(tower.js)
│  ├─ interact.js            # 交互系统（登舱/打卡/点射/点燃大秀）
│  ├─ fx/fireworks.js        # 烟花 v2.2：星体池 + 余烬池（珠串尾迹）、三种原有花型 + 五种新花型、「普通烟花」总开关
│  ├─ fx/fw_director.js      # 地标礼花导演（塔环廊 / 摩天轮顶 / 过山车顶的炸点与到顶触发）
│  ├─ fx/fw_show.js          # 塔顶大秀：脚本、三层纵深、与普通烟花的互斥状态机
│  ├─ fx/postfx.js           # UnrealBloom
│  └─ ui/                    # 「降神之夜」HUD（设计系统见 DESIGN.md）
├─ prototype/fw_sound/       # 烟花音效调参试听页（/prototype/fw_sound/，含接入前旧版音效快照）
├─ scripts/                  # 资产同步 + 无头浏览器验证（截图 / 音频）
├─ PRODUCT.md / DESIGN.md    # 产品事实 / 设计系统（impeccable 工作流产物）
└─ .impeccable/              # 方向契约等设计工件（config.local.json 除外）
```

## 资产管线（全程序化，零外部素材）

```bash
"E:\blender\blender.exe" --background --python model/ferris_wheel/ferris_wheel.py
"E:\blender\blender.exe" --background --python model/park_env/park_env.py
"E:\blender\blender.exe" --background --python model/roller_coaster/roller_coaster.py     # 约 5 秒，顺带渲染预览
"E:\blender\blender.exe" --background --python model/lookout_tower/lookout_tower.py       # 约 8 秒
npm run assets:sync       # 拷贝 glb + colliders*.json 到 public/
```

所有参数在各脚本顶部 `P` 字典（轮径/舱数/转速/色板…），改完重跑即可。**注意**：glb 里空节点本地轴不可靠，旋转轴由几何检测（见 `src/rides/ferris.js`）。

## 性能预算（实测）

draw calls ~90/帧（预算 <300）、渲染三角面 ~16 万/帧、桌面 1080p 远超 60fps。资产按材质分组合并（静组/轮体/每舱）。

## 设计与验证

- UI 设计系统：「降神之夜 The Séance」（DESIGN.md），impeccable 工作流产出并通过 finish review
- 画面验证：`node scripts/screenshot.mjs shots/<名> game|states|spin`
- 摩天轮站台动线验证：起 dev server 后 `GAME_URL=http://127.0.0.1:8767 node scripts/verify_ferris_station.mjs`（真键走线 61 项：门楼 / 台阶扶手 / 通道围栏 / 停靠舱碰撞 / 登舱闸开合与防夹 / 登舱提示范围 / 闸内登舱下乘 / 两条上台阶路线 / 登舱灯由暗转亮 / 雨棚柱与支腿脚，任一失败 exit 1；`ONLY=C,F` 可单块重跑）
- 烟花音效验证：`node scripts/probe_fw_audio.mjs`（离线渲染出 before/after WAV 与客观指标）、`node scripts/verify_fw_audio.mjs`（游戏内端到端：触发点传参 / 设置项 / 录音分析）；参数表在 `src/core/fw_sound.js` 顶部，调参用试听页 `npm run dev` → `/prototype/fw_sound/`
- 烟花尾迹验证：起 dev server 后 `GAME_URL=http://127.0.0.1:8767 node scripts/verify_fw_trails.mjs`（47 项：「普通烟花」开关 / 五种新花型的粒子数与明灭 / 原有三型不变 / 常规秀轮换 / 升空亮头 / 两池与 4K 帧率 / 近距离，任一失败 exit 1；`ONLY=A,B` 单段重跑）
- 塔顶大秀验证：`GAME_URL=http://127.0.0.1:8767 node scripts/verify_fw_show.mjs`（40 项：只在环廊可触发 / 密度滑杆与下一场生效 / 清场与互斥 / 四个朝向的扇心、三层纵深与落点 / 最高密度下整场两池、测量环境检查与 4K 帧率 / 四朝向 × 六时刻截图 / 整场录音不削波 / 与「普通烟花」开关的关系；`ONLY=A,B` 单段重跑，约 11 分钟。帧率和 CPU 耗时那几项对机器上别的负载敏感，空场帧间隔自己就在抖时会直接报「测量环境」不可信，稍后重跑）
- 缠魂塔验证：`node scripts/verify_tower_colliders.mjs`（碰撞表离线校验 32 项）→ 起 dev server 后 `GAME_URL=http://127.0.0.1:8767 node scripts/verify_tower_game.mjs`（端到端断言：出生点真键步行进轿厢 / 乘梯上下 / 门洞防挟 / 真键走螺旋梯上下 / 塔顶打卡 / 自动呼梯 / 设置联动 / 摩天轮联锁回归，任一失败 exit 1）；机位截图 `node scripts/verify_tower_shots.mjs`
