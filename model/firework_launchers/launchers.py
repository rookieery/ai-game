# -*- coding: utf-8 -*-
"""
门口花火阵 —— 第二种大秀「和风·菊」的实体发射器组 (园区入口, 主路两侧) + 两座点火台 (大门里侧 / 缠魂塔环廊) + 场地灯柱 + 地面喷泉件。
独立小资产, 不动 park_env.glb。烟花 v2.8 (2026-12-01) 起园内 7 座 (L1–L7, 三型: 自动烟花 / F 点射 / 到顶礼花 / 经典大秀近层的发射架) 也建在这份资产里,
从 park_env.glb 与 salute_launcher.glb 搬过来并重做造型 —— 真的烟花筒: 管近竖直、弹从管口沿管轴出膛 (见下半的「园内三型」)。
Run: /e/blender/blender.exe --background --python model/firework_launchers/launchers.py           -> 本目录 (glb + 清单), 再 npm run assets:sync
先跑 make_tags.py 生成名牌图集 tags.png。

清单 (colliders_launchers.json): tubes (门口 90 根) / units / emitters / consoles / lights / circles 是门口那一份, 字段一个没变 (和风大秀与它的验收照常读);
launchers (7) 是园内的 —— 旧 colliders.json 的 launchers 加 salute_launcher.json 的那一座, 每座多带 tubes (管口 / 管轴) 与碰撞圆半径 r。

烟花 v2.7 (2026-12-01) 造型重做 (评审 18/40; 用户定: 一种花型一个原型 / 门口是本体 / 靠自身微发光「强」/ 象牙管面):
  一种花型一个原型 —— 每个型号有自己的骨架剪影, 加一个呼应花型的母题件; 造型词汇与构件见 launcher_kit.py。管口位置与轴向一个数都没动 (弹道契约)。
    K 主炮台 (巨菊 + 芯 + 牡丹·金菊) / R 小筒墩 (小金菊) / KA 台口架 (金瀑布) / H 孔雀屏架 (金椰束) / Y 垂枝架 (银柳, 两座) / U 云棚架 (银雨) /
    AR 五芒星架 (红星带) / S 烛台架 (白闪排) / F 莲蓬噴口 / G 香炉泉筒 / C 点火台 / L 场地灯柱
  型号识别 = 骨架剪影 + 管身中段的花型色带与唇下发光箍 + 花型色的灯玻璃 + 名牌 (简体花名)。展示架的点火箱扣着闭盖 (留作将来的点射位), 点火台是开盖红钮。
弹道契约: 每根管的管口位置与轴向写进清单 (app 坐标), 游戏里弹沿管轴出膛、升到最高点炸 (fx/fw_show_jp.js)。
夜园里没有环境贴图, 纯金属是黑的: 这里的亮钢 / 黄铜都以电介质为主; 结构材质带微自发光 (launcher_kit.build_materials)。

坐标: blender (x, y, z_up), +Y = 北; app = (x, z = -y, 高 = z)。型号的局部: -Y = 炮口正前方, +X = 炮口的左手边;
  东翼的局部 +X = 西 (主路那一侧), +Y = 南 (大门口那一侧) —— 灯和名牌的挑臂朝这边。西翼 = 东翼整组关于 x = 0 镜像 (合并时翻面序, 名牌的 UV 同步翻转)。
"""
import bpy
import json
import sys
sys.dont_write_bytecode = True          # 导入构件库不在仓库里留 __pycache__
from math import radians, pi, cos, sin, tan, hypot, degrees, asin, atan2
from pathlib import Path
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import launcher_kit                      # 图元 / 材质 / 构件 / 母题件 (同目录)
from launcher_kit import *               # noqa: F401,F403 —— 型号函数直接用图元与构件名

bpy.ops.wm.read_factory_settings(use_empty=True)   # -b 后台启动 ≠ 空场景: 先清掉默认立方体/灯/相机
sc = bpy.context.scene
col = bpy.data.collections.new("FireworkLaunchers")
launcher_kit.col = col
sc.collection.children.link(col)
M = launcher_kit.build_materials(HERE / "tags.png", level="hi")   # 微发光「强」(2026-12-01 用户在沙盒三档里定的)
N_TAG = len(TAGS)

# ----------------------------------------------------------------- 管口契约 (弹道契约; 造型重做时一个数都没动) ---
# v2.5 的排法: 管口 = base + fwd(elev, az) × L0。下面 tube_layout 逐行照抄那一版的 base / 仰角 / 方位 / L0 (算式与次序都相同 → 管口逐位相同;
# scripts/verify_launchers.mjs 拿改前那份清单逐项核对)。新造型的管子往管口后面加长 (TUBE 的 L), 管口不动。
def fwd(elev, az=0.0):
    """炮管方向: 高出水平面 elev, 水平方位 az (局部 -Y 为正前方, az > 0 向 +X 偏)"""
    return Vector((sin(az) * cos(elev), -cos(az) * cos(elev), sin(elev)))


def old_muzzle(base, elev, az, L0):
    d = fwd(elev, az)
    b = Vector(base)
    return b + d * L0, d


AZS = {"H": [27, 18, 9, 0, -9, -18, -27], "Y2": [35, 25, 15, 5, -5, -15, -25, -35], "Y1": [28, 20, 12, 4, -4, -12, -20, -28],
       "S": [15, 5, -5, -15], "U": [25, 15, 5, -5, -15, -25], "AR": [20, 0, -20]}
ELEV = {"K": 80, "R": 62, "KA": 72, "H": 52, "Y": 60, "S": 50, "U": 58, "AR": 48}   # 各型号管子高出水平面的角度 (自检用)


def tube_layout(key, azs):
    """[(花型角色, 管口, 轴向)] —— 型号的局部坐标"""
    E = radians
    R = []
    if key == "K":
        R.append(("kiku", *old_muzzle((-0.95, 0.30, 1.04), E(80), 0.0, 2.0)))
        for x, role in ((0.0, "pistil"), (0.95, "peony")):
            R.append((role, *old_muzzle((x, 0.30, 0.80), E(80), 0.0, 1.35)))
    elif key == "R":
        R.append(("ring", *old_muzzle((0, 0.08, 0.44), E(62), 0.0, 0.95)))
    elif key == "KA":
        for i, x in enumerate((-1.4, -0.7, 0.0, 0.7, 1.4)):
            R.append(("kamuro", *old_muzzle((x, 0.25, 0.48), E(72), E(-20 + 10 * i), 1.35)))
    elif key == "H":
        for i, x in enumerate((1.35, 0.9, 0.45, 0.0, -0.45, -0.9, -1.35)):
            az = E(azs[i])
            R.append(("brush", *old_muzzle(Vector((x, -0.1, 1.38)) - fwd(E(52), az) * 0.2, E(52), az, 1.1)))
    elif key == "Y":
        for i, x in enumerate((1.4, 1.0, 0.6, 0.2, -0.2, -0.6, -1.0, -1.4)):
            az = E(azs[i])
            R.append(("yanagi", *old_muzzle(Vector((x, -0.15, 0.8)) - fwd(E(60), az) * 0.16, E(60), az, 0.95)))
    elif key == "S":
        for i, x in enumerate((0.72, 0.24, -0.24, -0.72)):
            R.append(("wflash", *old_muzzle((x, 0.1, 0.5), E(50), E(azs[i]), 0.75)))
    elif key == "U":
        for i, x in enumerate((1.25, 0.75, 0.25, -0.25, -0.75, -1.25)):
            az = E(azs[i])
            R.append(("srain", *old_muzzle(Vector((x, 0.1, 1.3)) - fwd(E(58), az) * 0.16, E(58), az, 0.9)))
    elif key == "AR":
        for i, x in enumerate((0.68, 0.0, -0.68)):
            R.append(("reds", *old_muzzle((x, -0.02, 0.42), E(48), E(azs[i]), 0.95)))
    return R


# ----------------------------------------------------------------- 型号 (局部坐标: -Y = 炮口正前方; 返回 (部件, 管)) ---
# 管 = mortar 的几何信息 (花型角色 / 管口 / 轴向 / 半径 / 管长 …)。方位角 a > 0 向炮口左手边偏。
TUBE = {"K": {"kiku": (0.32, 2.6), "pistil": (0.15, 1.75), "peony": (0.15, 1.75)}, "R": {"ring": (0.11, 1.20)},
        "KA": {"kamuro": (0.20, 1.65)}, "H": {"brush": (0.095, 1.35)}, "Y": {"yanagi": (0.085, 1.20)},
        "S": {"wflash": (0.115, 1.05)}, "U": {"srain": (0.065, 1.15)}, "AR": {"reds": (0.10, 1.15)}}   # (半径, 管长): 管口不动, 往后加长


def mk_tubes(o, tag, tubes, key, M, **kw):
    """按管口契约 (tube_layout) 建这一座的管子; 返回每根管的几何信息 (清单与引线用)"""
    out = []
    for i, (role, mz, md) in enumerate(tubes):
        r, L = TUBE[key][role]
        out.append(mortar(o, f"{tag}_t{i}", mz, md, r, L, role, M, **kw))
    return out


def hex_plinth(o, tag, M, r, h, xy=(0, 0), rim=True, velvet_deck=False):
    o.append(add_cyl(f"{tag}_pl", r, h, (xy[0], xy[1], h / 2), UP, M["stone"], 6, xdir=(1, 0.35, 0)))
    if rim:
        o.append(add_torus(f"{tag}_rim", r - 0.012, 0.020, (xy[0], xy[1], h - 0.012), UP, M["gold"], ms=6, ns=5, xdir=(1, 0.35, 0)))
    if velvet_deck:
        o.append(add_cyl(f"{tag}_deck", r - 0.16, 0.08, (xy[0], xy[1], h + 0.04), UP, M["velvet"], 6, xdir=(1, 0.35, 0)))
        o.append(add_torus(f"{tag}_drim", r - 0.17, 0.014, (xy[0], xy[1], h + 0.075), UP, M["gold"], ms=6, ns=4, xdir=(1, 0.35, 0)))
        return h + 0.08
    return h


# K 巨菊 · 主炮台: 六角石座 + 绒面甲板; 石鼓上的主炮 (耳轴鞍座 + 俯仰弧 + 一圈菊花瓣盘); 两根副炮 (芯 / 牡丹·金菊) 各一朵花盘
def b_kiku(o, tag, tubes_old, M):
    T = mk_tubes(o, tag, tubes_old, "K", M)
    top = hex_plinth(o, tag, M, 1.92, 0.34, (0, 0.15), velvet_deck=True)
    o.append(add_box(f"{tag}_step", (1.7, 0.55, 0.17), (0, -1.98, 0.085), UP, (1, 0, 0), M["stone"]))
    o.append(cyl_between(f"{tag}_stepL", (-0.85, -2.255, 0.17), (0.85, -2.255, 0.17), 0.010, M["gold"], 6))
    tk, tp, tn = T
    o.append(add_cyl(f"{tag}_drum", 0.52, 0.48, (tk["pivot"].x, tk["pivot"].y, top + 0.24), UP, M["stone"], 12))
    o.append(add_torus(f"{tag}_drumR", 0.52, 0.016, (tk["pivot"].x, tk["pivot"].y, top + 0.47), UP, M["gold"], ms=16, ns=4))
    cradle(o, tag + "_ck", tk, M, h0=top + 0.48)
    petal_disk(o, tag + "_pd", tk, M, 0.80, n=16, w=0.30, at=0.33)
    for j, t in enumerate((tp, tn)):
        cradle(o, f"{tag}_c{j}", t, M, h0=top)
        petal_disk(o, f"{tag}_pd{j}", t, M, 0.36 if j == 0 else 0.42, n=10 if j == 0 else 12, w=0.50 if j == 0 else 0.56, at=0.34)
    lamp_plate(o, tag, (1.42, 0.98), M, "kiku", "巨菊", h_arm=1.62, arm=0.46, yaw=radians(125))
    firebox(o, tag, -1.72, -0.52, M, radians(150), open=False, tubes=T)
    pumpkin(o, tag + "_p0", 0.42, -1.02, top, M, 0.85)
    pumpkin(o, tag + "_p1", 1.42, -0.30, top, M, 0.6, face=False)
    return T


# R 小金菊 · 小筒墩: 六角石墩上的单管 (鞍座) + 小金菊盘
def b_ring(o, tag, tubes_old, M):
    T = mk_tubes(o, tag, tubes_old, "R", M)
    top = hex_plinth(o, tag, M, 0.42, 0.22, (0, 0.08))
    cradle(o, tag + "_c", T[0], M, h0=top)
    petal_disk(o, tag + "_pd", T[0], M, 0.31, n=12, w=0.30, at=0.34)
    lamp_plate(o, tag, (0.62, 0.40), M, "ring", "金菊", h_arm=1.18, arm=0.34, yaw=radians(125))
    firebox(o, tag, -0.60, -0.16, M, radians(150), open=False, tubes=T)
    return T


# KA 金瀑布 · 台口架: 两根铁柱一道横梁的「剧场台口」, 梁下垂一排鎏金帘檐; 柱下一排五根管
def b_kamuro(o, tag, tubes_old, M):
    T = mk_tubes(o, tag, tubes_old, "KA", M)
    for sgn in (-1, 1):
        x = sgn * 2.38
        o.append(add_box(f"{tag}_pb{sgn}", (0.46, 0.46, 0.24), (x, 0.95, 0.12), UP, (1, 0, 0), M["stone"]))
        beam(o, f"{tag}_post{sgn}", (x, 0.95, 0.24), (x, 0.95, 2.55), 0.17, 0.17, M["iron"], M, trim=("front+", "front-"))
        crescent(o, f"{tag}_cr{sgn}", (x, 0.95, 2.82), 0.15, M["gold"], 0.020, flip=(sgn < 0))
        o.append(add_sphere(f"{tag}_pf{sgn}", 0.04, (x, 0.95, 2.60), M["gold"], seg=8, ring_n=5))
    beam(o, f"{tag}_head", (-2.50, 0.95, 2.66), (2.50, 0.95, 2.66), 0.22, 0.20, M["iron"], M, trim=("top+", "top-"))
    for sgn in (-1, 1):                                          # 内角上的鎏金雀替
        x = sgn * 2.295
        a0, a1 = (0.0, pi / 2) if sgn > 0 else (pi / 2, pi)
        o.append(add_fanplate(f"{tag}_br{sgn}", 0.30, 0.345, a0, a1, 0.03, (x, 0.87, 2.56), (0, -1, 0), (1, 0, 0), M["gold"], seg=8))
    valance(o, tag + "_vl", M, -2.22, 2.22, 0.86, 2.56, n=17, hmax=0.50)
    valance(o, tag + "_vlb", M, -2.22, 2.22, 1.04, 2.56, n=17, hmax=0.50)          # 背面 (朝大门口) 同样一道: 进园时看到的是台口的另一面
    beam(o, f"{tag}_base", (-1.78, 0.33, 0.10), (1.78, 0.33, 0.10), 0.34, 0.14, M["iron"], M, trim=("top+", "top-"))
    for i, t in enumerate(T):
        sb = saddle(o, f"{tag}_s{i}", t, M, t=0.22)
        o.append(add_box(f"{tag}_sp{i}", (0.09, 0.09, max(0.04, sb.z - 0.17)), (sb.x, sb.y, (sb.z + 0.17) / 2), UP, t["side"], M["iron"]))
    lamp_plate(o, tag, (2.38, 0.95), M, "kamuro", "瀑布", h_arm=1.66, arm=0.46, yaw=radians(125), z0=1.46)
    firebox(o, tag, -1.98, -0.62, M, radians(160), open=False, tubes=T)
    return T


# H 金椰束 · 孔雀屏架: 管子后方一片撑开的扇形屏 (绒面 + 鎏金羽骨 + 一排羽眼); 管子架在一根横梁的鞍座上
def b_brush(o, tag, tubes_old, M):
    T = mk_tubes(o, tag, tubes_old, "H", M)
    peacock_screen(o, tag, M, "brush", hub=(0, 0.44, 0.24), R=2.42, half=74, n_ribs=13, eyes=7)
    beam(o, f"{tag}_rail", (-1.50, -0.02, 1.10), (1.50, -0.02, 1.10), 0.11, 0.11, M["iron"], M, trim=("top+", "top-"))
    for i, t in enumerate(T):
        sb = saddle(o, f"{tag}_s{i}", t, M, t=0.26)
        o.append(add_box(f"{tag}_sp{i}", (0.07, 0.07, max(0.04, sb.z - 1.155)), (sb.x, sb.y, (sb.z + 1.155) / 2), UP, t["side"], M["iron"]))
    for sgn in (-1, 1):
        o.append(add_cyl(f"{tag}_legF{sgn}", 0.030, (Vector((sgn * 1.50, -0.02, 1.10)) - Vector((sgn * 1.58, -0.85, 0.02))).length, tuple((Vector((sgn * 1.50, -0.02, 1.10)) + Vector((sgn * 1.58, -0.85, 0.02))) / 2),
                         Vector((sgn * 1.50, -0.02, 1.10)) - Vector((sgn * 1.58, -0.85, 0.02)), M["iron"], 8))
        o.append(add_cyl(f"{tag}_legB{sgn}", 0.030, (Vector((sgn * 1.50, -0.02, 1.10)) - Vector((sgn * 1.72, 0.92, 0.02))).length, tuple((Vector((sgn * 1.50, -0.02, 1.10)) + Vector((sgn * 1.72, 0.92, 0.02))) / 2),
                         Vector((sgn * 1.50, -0.02, 1.10)) - Vector((sgn * 1.72, 0.92, 0.02)), M["iron"], 8))
        o.append(add_sphere(f"{tag}_lf{sgn}", 0.07, (sgn * 1.58, -0.85, 0.04), M["stone"], seg=8, ring_n=5))
        o.append(add_sphere(f"{tag}_lb{sgn}", 0.07, (sgn * 1.72, 0.92, 0.04), M["stone"], seg=8, ring_n=5))
    lamp_plate(o, tag, (1.50, -0.02), M, "brush", "金椰", h_arm=1.56, arm=0.42, yaw=radians(125), z0=1.14)
    firebox(o, tag, -1.72, -0.50, M, radians(160), open=False, tubes=T)
    return T


# Y 银柳 · 垂枝架: 一根高杆, 几条向前下弯的铁艺枝臂, 枝臂用斜吊杆吊着一根横梁 (管子在梁上的鞍座里), 枝上挂柳叶吊片
def b_yanagi(o, tag, tubes_old, M):
    T = mk_tubes(o, tag, tubes_old, "Y", M)
    o.append(add_cyl(f"{tag}_mb", 0.30, 0.16, (0, 0.75, 0.08), UP, M["stone"], 10))
    o.append(add_cyl(f"{tag}_mast", 0.052, 2.62, (0, 0.75, 1.47), UP, M["iron"], 10, r1=0.034))
    for z in (0.9, 1.7, 2.35):
        o.append(add_torus(f"{tag}_mr{int(z * 10)}", 0.058, 0.011, (0, 0.75, z), UP, M["gold"], ms=10, ns=4))
    crescent(o, tag + "_cr", (0, 0.75, 2.90), 0.20, M["gold"], 0.024)
    beam(o, f"{tag}_rail", (-1.50, -0.14, 0.56), (1.50, -0.14, 0.56), 0.10, 0.10, M["iron"], M, trim=("front+", "front-"))
    ends = [(-1.78, -0.76, 1.06), (-0.62, -0.80, 1.08), (0.62, -0.80, 1.08), (1.78, -0.76, 1.06)]
    for i, e in enumerate(ends):
        e = Vector(e)
        p0 = Vector((0, 0.75, 2.42 - 0.06 * abs(i - 1.5)))
        p1 = Vector((e.x * 0.92, -0.62, 2.62 - 0.10 * abs(i - 1.5)))
        pts = [bez(p0, p1, e, k / 9) for k in range(10)]
        o += cyl_path(f"{tag}_arm{i}", [tuple(p) for p in pts], 0.022, M["iron"], 7, knobs=False)
        o.append(add_sphere(f"{tag}_ak{i}", 0.034, tuple(e), M["gold"], seg=8, ring_n=5))
        for k in (5, 7):                                         # 柳叶吊片 (花型色): 挂在枝臂中段
            p = pts[k]
            o.append(cyl_between(f"{tag}_lc{i}{k}", tuple(p), tuple(p - UP * 0.10), 0.005, M["iron"], 4))
            o.append(add_prism(f"{tag}_lf{i}{k}", [(-0.012, -0.085), (0, -0.10), (0.012, -0.085), (0.012, 0.085), (0, 0.10), (-0.012, 0.085)], 0.006, tuple(p - UP * 0.19), (0, -1, 0), (1, 0, 0), M["role_yanagi"]))
        if i in (0, 3):                                          # 两根斜吊杆: 从枝臂梢头斜向下后到横梁两端
            q = Vector((e.x * 0.84, -0.14, 0.61))
            o.append(cyl_between(f"{tag}_hang{i}", tuple(e + Vector((0, 0, -0.02))), tuple(q), 0.013, M["iron"], 6))
    for i, t in enumerate(T):
        sb = saddle(o, f"{tag}_s{i}", t, M, t=0.26)
        o.append(add_box(f"{tag}_sp{i}", (0.06, 0.06, max(0.04, sb.z - 0.61)), (sb.x, sb.y, (sb.z + 0.61) / 2), UP, t["side"], M["iron"]))
    for sgn in (-1, 1):                                          # 横梁两端各一根斜撑回到杆脚 (不然整根梁是悬空的)
        o.append(cyl_between(f"{tag}_stay{sgn}", (sgn * 1.46, -0.14, 0.56), (sgn * 0.24, 0.72, 0.14), 0.016, M["iron"], 6))
    lamp_plate(o, tag, (0, 0.75), M, "yanagi", "银柳", h_arm=1.66, arm=0.52, yaw=radians(125), z0=1.36)
    firebox(o, tag, -1.72, 0.52, M, radians(200), open=False, tubes=T)
    return T


# U 银雨 · 云棚架: 四根细铁柱撑起一片绒面云棚, 棚前缘一排云头与坠滴 (花型色); 管子架在棚下的横梁上
def b_srain(o, tag, tubes_old, M):
    T = mk_tubes(o, tag, tubes_old, "U", M)
    for x in (-1.95, 1.95):
        for y, z in ((-0.16, 2.56), (0.86, 2.62)):
            o.append(add_cyl(f"{tag}_pb{x}{y}", 0.14, 0.10, (x, y, 0.05), UP, M["stone"], 8))
            o.append(add_cyl(f"{tag}_p{x}{y}", 0.034, z - 0.10, (x, y, (z + 0.10) / 2), UP, M["iron"], 8))
            o.append(add_sphere(f"{tag}_pf{x}{y}", 0.05, (x, y, z + 0.03), M["gold"], seg=8, ring_n=5))
    o.append(add_prism(f"{tag}_cloud", [(-2.08, -0.59), (2.08, -0.59), (2.08, 0.59), (-2.08, 0.59)], 0.035, (0, 0.35, 2.62), (0, -0.068, 1), (1, 0, 0), M["cloth"]))
    for y, z in ((-0.24, 2.58), (0.94, 2.66)):
        o.append(cyl_between(f"{tag}_cf{y}", (-2.10, y, z), (2.10, y, z), 0.018, M["gold"], 6))
    for sgn in (-1, 1):
        o.append(cyl_between(f"{tag}_cs{sgn}", (sgn * 2.08, -0.24, 2.58), (sgn * 2.08, 0.94, 2.66), 0.018, M["gold"], 6))
    for i in range(9):                                           # 云头: 前缘 9 个半圆绒面云片 + 鎏金云缘 + 坠滴
        x = -1.84 + 3.68 * i / 8
        o.append(add_fanplate(f"{tag}_sc{i}", 0.0, 0.17, 0.0, pi, 0.03, (x, -0.235, 2.50), (0, -1, 0), (1, 0, 0), M["cloth"], seg=12))
        o.append(add_torus(f"{tag}_sr{i}", 0.17, 0.012, (x, -0.25, 2.50), (0, -1, 0), M["gold"], ms=12, ns=4, xdir=(1, 0, 0), a0=0.0, a1=pi))
        o.append(add_sphere(f"{tag}_sd{i}", 0.052, (x, -0.235, 2.25), M["role_srain"], seg=10, ring_n=6, scale=(1, 1, 1.5)))
        o.append(cyl_between(f"{tag}_dc{i}", (x, -0.235, 2.50), (x, -0.235, 2.33), 0.005, M["iron"], 4))
    beam(o, f"{tag}_rail", (-1.32, 0.14, 1.07), (1.32, 0.14, 1.07), 0.09, 0.09, M["iron"], M, trim=("front+", "front-"))
    o.append(cyl_between(f"{tag}_brk", (0, 0.30, 1.07), (0, 0.14, 1.07), 0.03, M["iron"], 6))
    o.append(add_cyl(f"{tag}_pole", 0.034, 1.10, (0, 0.30, 0.55), UP, M["iron"], 8))
    o.append(add_cyl(f"{tag}_pb2", 0.16, 0.08, (0, 0.30, 0.04), UP, M["stone"], 8))
    for i, t in enumerate(T):
        sb = saddle(o, f"{tag}_s{i}", t, M, t=0.26)
        o.append(add_box(f"{tag}_sp{i}", (0.06, 0.06, max(0.04, sb.z - 1.115)), (sb.x, sb.y, (sb.z + 1.115) / 2), UP, t["side"], M["iron"]))
    lamp_plate(o, tag, (1.95, -0.16), M, "srain", "银雨", h_arm=1.60, arm=0.42, yaw=radians(125), z0=1.40)
    firebox(o, tag, -1.86, 0.56, M, radians(200), open=False, tubes=T)
    return T


# AR 红星带 · 五芒星架: 低矮的三辐轮毂上三根管, 后面一根立柱顶着鎏金五芒星 (园子入园键的标记)
def b_reds(o, tag, tubes_old, M):
    T = mk_tubes(o, tag, tubes_old, "AR", M)
    hex_plinth(o, tag, M, 1.02, 0.10, (0, 0.12))
    o.append(add_cyl(f"{tag}_hub", 0.27, 0.20, (0, 0.11, 0.20), UP, M["iron"], 12))
    o.append(add_torus(f"{tag}_hubR", 0.27, 0.014, (0, 0.11, 0.30), UP, M["gold"], ms=14, ns=4))
    for i, t in enumerate(T):
        b = t["breech"]
        beam(o, f"{tag}_spoke{i}", (0, 0.11, 0.21), (b.x, b.y, 0.21), 0.08, 0.06, M["iron"], M, trim=("top+",))
        sb = saddle(o, f"{tag}_s{i}", t, M, t=0.20)
        o.append(add_box(f"{tag}_st{i}", (0.07, 0.07, max(0.04, sb.z - 0.24)), (sb.x, sb.y, (sb.z + 0.24) / 2), UP, t["side"], M["iron"]))
    o.append(add_cyl(f"{tag}_starP", 0.04, 1.12, (0, 0.64, 0.56), UP, M["iron"], 8))
    o.append(add_cyl(f"{tag}_starB", 0.10, 0.05, (0, 0.64, 1.12), (0, -1, 0), M["gold"], 12))
    pentagram(o, tag + "_pg", M, "reds", center=(0, 0.64, 1.12), R=0.86, rod=0.026)
    lamp_plate(o, tag, (1.22, 0.30), M, "reds", "红星", h_arm=1.48, arm=0.36, yaw=radians(125))
    firebox(o, tag, 1.24, 0.48, M, radians(-150), open=False, tubes=T)
    return T


# S 白闪排 · 烛台架: 后面一根细高的烛台柱, 横臂上三颗白焰球; 前面一只铁烛盘, 四根象牙「蜡」斜躺在盘上的鞍座里
def b_wflash(o, tag, tubes_old, M):
    T = mk_tubes(o, tag, tubes_old, "S", M)
    o.append(add_cyl(f"{tag}_tray", 1.06, 0.045, (0, 0.14, 0.215), UP, M["iron"], 20, scale=(1, 0.36, 1)))
    o.append(add_torus(f"{tag}_trayR", 1.06, 0.013, (0, 0.14, 0.238), UP, M["gold"], ms=24, ns=4, scale=(1, 0.36, 1)))
    for x in (-0.86, 0.86):
        for y in (-0.12, 0.40):
            o.append(add_cyl(f"{tag}_leg{x}{y}", 0.018, 0.20, (x, y, 0.10), UP, M["iron"], 6))
            o.append(add_sphere(f"{tag}_ft{x}{y}", 0.035, (x, y, 0.03), M["gold"], seg=8, ring_n=5))
    for i, t in enumerate(T):
        sb = saddle(o, f"{tag}_s{i}", t, M, t=0.20)
        o.append(add_box(f"{tag}_st{i}", (0.07, 0.07, max(0.04, sb.z - 0.238)), (sb.x, sb.y, (sb.z + 0.238) / 2), UP, t["side"], M["iron"]))
        o.append(add_sphere(f"{tag}_wax{i}", 0.05, tuple(t["breech"] - t["axis"] * 0.01), M["ivory"], seg=8, ring_n=5, scale=(1, 1, 0.5)))   # 蜡泪
    sx, sy = 0, 0.66
    o.append(add_cyl(f"{tag}_sb", 0.32, 0.14, (sx, sy, 0.07), UP, M["iron"], 12, r1=0.16))
    o.append(add_cyl(f"{tag}_stem", 0.046, 1.80, (sx, sy, 1.04), UP, M["iron"], 10, r1=0.030))
    for z in (0.62, 1.22, 1.80):
        o.append(add_sphere(f"{tag}_kn{int(z * 100)}", 0.075, (sx, sy, z), M["gold"], seg=10, ring_n=6, scale=(1, 1, 0.8)))
    o.append(cyl_between(f"{tag}_xarm", (-0.86, sy, 1.90), (0.86, sy, 1.90), 0.022, M["iron"], 8))
    for sgn in (-1, 1):
        o.append(add_torus(f"{tag}_curl{sgn}", 0.07, 0.014, (sgn * 0.90, sy, 1.86), (0, -1, 0), M["iron"], ms=12, ns=4, xdir=(1, 0, 0), a0=0.0 if sgn > 0 else pi, a1=pi if sgn > 0 else 2 * pi))
        flame(o, f"{tag}_fl{sgn}", (sgn * 0.60, sy, 1.94), M, "wflash", 0.06)
    flame(o, tag + "_fl0", (0, sy, 1.94), M, "wflash", 0.075)
    lc = lantern(o, tag, (0.86, sy - 0.02, 1.80), M, r=0.09, h=0.18, drop=0.0, glass=M["role_wflash"])
    plate(o, tag, (lc.x, lc.y, lc.z - 0.09 - 0.26 - 0.015), M, "白闪")
    for sgn in (-1, 1):
        o.append(cyl_between(f"{tag}_pl{sgn}", (lc.x + sgn * 0.07, lc.y, lc.z - 0.10), (lc.x + sgn * 0.07, lc.y, lc.z - 0.36), 0.005, M["iron"], 4))
    firebox(o, tag, -1.24, 0.22, M, radians(160), open=False, tubes=T)
    return T


# F 噴筒 · 莲蓬喷口: 石板上一朵莲 (绒面花瓣 + 鎏金瓣缘), 莲蓬顶在 0.68 (喷口高 NOZZLE_Y, 不能动)
def b_fan(o, tag, M):
    o.append(add_cyl(f"{tag}_slab", 0.44, 0.10, (0, 0, 0.05), UP, M["stone"], 6, xdir=(1, 0.35, 0)))
    o.append(add_torus(f"{tag}_rim", 0.43, 0.012, (0, 0, 0.095), UP, M["gold"], ms=6, ns=4, xdir=(1, 0.35, 0)))
    for i in range(10):
        a = 2 * pi * i / 10
        rad = Vector((cos(a), sin(a), 0))
        o.append(add_prism(f"{tag}_pt{i}", [(-0.015, -0.085), (0.12, -0.075), (0.23, 0), (0.12, 0.075), (-0.015, 0.085)], 0.012, tuple(rad * 0.17 + UP * 0.20), rad.cross(UP * 0.55 + rad * 0.84), rad, M["cloth"]))
        o.append(add_sphere(f"{tag}_ptT{i}", 0.016, tuple(rad * 0.37 + UP * 0.325), M["gold"], seg=6, ring_n=4))
    o.append(add_cyl(f"{tag}_pod", 0.17, 0.10, (0, 0, 0.47), UP, M["ivory"], 14, r1=0.14))
    o.append(add_sphere(f"{tag}_podT", 0.14, (0, 0, 0.535), M["ivory"], seg=14, ring_n=5, scale=(1, 1, 0.47)))
    o.append(add_cyl(f"{tag}_neck", 0.055, 0.085, (0, 0, 0.6375), UP, M["gold"], 12))
    o.append(add_torus(f"{tag}_ring", 0.058, 0.014, (0, 0, 0.675), UP, M["role_ring"], ms=12, ns=4))
    for k in range(6):
        a = 2 * pi * k / 6
        o.append(add_cyl(f"{tag}_hole{k}", 0.018, 0.012, (0.085 * cos(a), 0.085 * sin(a), 0.588), UP, M["velvet"], 8))
    return []


# G 泉筒 · 香炉: 三足铁炉 (绒面炉身 + 鎏金炉沿), 炉里立一根象牙喷管, 管口 1.10 (NOZZLE_Y)
def b_geyser(o, tag, M):
    o.append(add_cyl(f"{tag}_slab", 0.40, 0.08, (0, 0, 0.04), UP, M["stone"], 6, xdir=(1, 0.35, 0)))
    o.append(add_torus(f"{tag}_rim", 0.39, 0.012, (0, 0, 0.075), UP, M["gold"], ms=6, ns=4, xdir=(1, 0.35, 0)))
    for k in range(3):
        a = 2 * pi * k / 3 + 0.5
        o.append(cyl_between(f"{tag}_leg{k}", (0.32 * cos(a), 0.32 * sin(a), 0.08), (0.17 * cos(a), 0.17 * sin(a), 0.52), 0.022, M["iron"], 6))
        o.append(add_sphere(f"{tag}_ft{k}", 0.04, (0.32 * cos(a), 0.32 * sin(a), 0.09), M["gold"], seg=8, ring_n=5))
    o.append(add_cyl(f"{tag}_bowl", 0.17, 0.24, (0, 0, 0.60), UP, M["velvet"], 14, r1=0.27))
    o.append(add_torus(f"{tag}_bowlR", 0.27, 0.018, (0, 0, 0.72), UP, M["gold"], ms=16, ns=4))
    o.append(add_cyl(f"{tag}_bowlB", 0.24, 0.025, (0, 0, 0.725), UP, M["iron"], 14))
    for sgn in (-1, 1):
        o.append(add_torus(f"{tag}_ear{sgn}", 0.06, 0.012, (sgn * 0.29, 0, 0.66), (0, 1, 0), M["gold"], ms=10, ns=4, xdir=(1, 0, 0)))
    o.append(add_cyl(f"{tag}_tube", 0.09, 0.37, (0, 0, 0.915), UP, M["tube"], 14))
    for z in (0.78, 0.96):
        o.append(add_torus(f"{tag}_bd{int(z * 100)}", 0.093, 0.010, (0, 0, z), UP, M["gold"], ms=14, ns=4))
    o.append(add_cyl(f"{tag}_glow", 0.095, 0.045, (0, 0, 1.0775), UP, M["role_kamuro"], 14, caps=False))
    o.append(add_torus(f"{tag}_ring", 0.093, 0.012, (0, 0, 1.098), UP, M["gold"], ms=14, ns=4))
    return []


# C 点火台: 石础 + 绒面台身 + 铁包角 + 斜面操作台; 铭牌 (花名格「点火」) + 开盖红钮 + 推杆; 侧面挑臂灯
def b_console(o, tag, M):
    a = radians(22)
    n = Vector((0, -sin(a), cos(a)))
    o.append(add_box(f"{tag}_base", (0.86, 0.60, 0.12), (0, 0, 0.06), UP, (1, 0, 0), M["stone"]))
    o.append(add_box(f"{tag}_body", (0.70, 0.48, 0.90), (0, 0, 0.57), UP, (1, 0, 0), M["velvet"]))
    for sx in (-0.31, 0.31):
        for sy in (-0.21, 0.21):
            o.append(add_box(f"{tag}_cp{sx}{sy}", (0.05, 0.05, 0.92), (sx, sy, 0.57), UP, (1, 0, 0), M["iron"]))
        o.append(cyl_between(f"{tag}_cl{sx}", (sx, -0.24, 1.03), (sx, 0.24, 1.03), 0.009, M["gold"], 6))
    o.append(add_box(f"{tag}_top", (0.78, 0.54, 0.06), (0, -0.02, 1.05), n, (1, 0, 0), M["iron"]))
    pl = Vector((0, -0.02, 1.05)) + Vector((0, cos(a), sin(a))) * -0.075 + n * 0.042
    o.append(add_box(f"{tag}_plateF", (0.37, 0.27, 0.010), tuple(pl - n * 0.004), n, (1, 0, 0), M["gold"]))
    vs = [(-0.16, -0.115, 0), (0.16, -0.115, 0), (0.16, 0.115, 0), (-0.16, 0.115, 0)]      # 铭牌面: 局部 x 横, 局部 y 沿斜面向上
    cell = TAGS.index("点火")
    me = bpy.data.meshes.new(f"{tag}_plate")
    me.from_pydata(vs, [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name="UVMap")
    for li, (u, v) in zip(me.polygons[0].loop_indices, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[li].uv = ((cell + u) / len(TAGS), v)
    me.materials.append(M["tag"])
    pob = bpy.data.objects.new(f"{tag}_plate", me)
    launcher_kit.col.objects.link(pob)
    pob["tag_cell"] = cell
    place(pob, pl + n * 0.003, n, (1, 0, 0))
    o.append(pob)
    pb = Vector((0, -0.02, 1.05)) + Vector((0, cos(a), sin(a))) * 0.16 + n * 0.03
    o.append(add_cyl(f"{tag}_btn", 0.075, 0.04, tuple(pb), n, M["iron"], 12))
    o.append(add_sphere(f"{tag}_cap", 0.085, tuple(pb + n * 0.035), M["red"], seg=12, ring_n=6, scale=(1, 1, 0.7)))
    o.append(cyl_between(f"{tag}_lever", tuple(pb + Vector((0.20, 0, 0)) - n * 0.01), tuple(pb + Vector((0.26, 0, 0)) + Vector((0, 0.06, 0.14))), 0.013, M["iron"], 6))
    lamp_plate(o, tag, (0.74, 0.14), M, "warm", "点火", h_arm=2.0, arm=0.38, yaw=radians(90))   # 挑臂朝本地 +X: 大门那座 = 朝北; 灯心在 (1.12, 0.14, 1.75)
    for k in range(5):                                          # 斜面后沿上的一排指示灯 (第一版摆在台身顶面与斜面之间, 从外面看不见)
        x = -0.30 + 0.15 * k
        o.append(add_sphere(f"{tag}_b{k}", 0.03, (x, 0.215, 1.05 + tan(a) * (0.215 + 0.02) + 0.05), M["warm"], seg=8, ring_n=5))
    return []


# L 场地灯柱: 石础 + 铁柱 + 铁艺笼灯 (灯心 4.07: 清单里的点光直接用这个数) + 小顶
def b_sitelamp(o, tag, M):
    o.append(add_cyl(f"{tag}_base", 0.30, 0.40, (0, 0, 0.20), UP, M["stone"], 8))
    o.append(add_torus(f"{tag}_brim", 0.30, 0.016, (0, 0, 0.39), UP, M["gold"], ms=10, ns=4))
    o.append(add_cyl(f"{tag}_pole", 0.062, 3.82, (0, 0, 2.31), UP, M["iron"], 8, r1=0.046))
    o.append(add_torus(f"{tag}_collar", 0.075, 0.014, (0, 0, 3.70), UP, M["gold"], ms=10, ns=4))
    lantern(o, tag, (0, 0, 4.27), M, r=0.215, h=0.38, drop=0.0)
    o.append(add_cone(f"{tag}_roof", 0.36, 0.20, (0, 0, 4.66), UP, M["iron"], 6))
    o.append(add_sphere(f"{tag}_finial", 0.045, (0, 0, 4.80), M["gold"], seg=8, ring_n=5))
    return []


BUILDERS = {"K": b_kiku, "R": b_ring, "KA": b_kamuro, "H": b_brush, "Y": b_yanagi, "U": b_srain, "AR": b_reds, "S": b_wflash,
            "F": b_fan, "G": b_geyser, "C": b_console, "L": b_sitelamp}
HAS_TUBES = ("K", "R", "KA", "H", "Y", "U", "AR", "S")


def build(key, azs=None, tag=None):
    """建一个型号 (局部坐标), 返回 (部件, 管)。调用方负责把部件挂到摆位用的锚点上。
    azs = 各管的方位角表 (两座柳架的表不同); tag = 零件名的前缀, 用单元 id (同型号两座的零件才不会重名)"""
    o = []
    tag = tag or key
    if key in HAS_TUBES:
        return o, BUILDERS[key](o, tag, tube_layout(key, azs), M)
    return o, BUILDERS[key](o, tag, M)


# ----------------------------------------------------------------- 场地 (东翼; 西翼整组镜像) ---
# (单元 id, 型号, app x, app z, 朝向° (自北向东))
SITE = [("K", "K", 10.9, 104.0, 25), ("R", "R", 7.2, 108.0, 15), ("KA", "KA", 9.5, 112.0, 10), ("H", "H", 9.0, 116.0, -1), ("Y2", "Y", 18.0, 110.0, -5),
        ("S", "S", 21.0, 122.0, -15), ("Y1", "Y", 12.0, 124.0, -6), ("U", "U", 15.0, 130.0, 1), ("A", "AR", 9.5, 133.0, 0)]   # (紅架的单元 id 沿用 v2.5 的 "A": 清单里每根管的 id = 单元 id + 花型角色 + 序号)
FANS = [(5.5, 118.0), (10.5, 118.0), (15.5, 118.0), (20.5, 118.0)]          # 地面喷泉 (开场一排, 主路每侧 4 个)
# 地面金喷泉: 只留大秀脚本 (fx/fw_show_jp.js) 用到的 3 个位置, 编号与所在那一侧一致。
# v2.5 的表里混了负 x 的坐标又被镜像: 每侧 3 根里 2 根只隔 1 米 (z 115 / 116), 而且 geyser2_W 实际在东翼、geyser3_E 在西翼 (2026-12-01 评审发现)
# v2.7: geyser1_E / geyser3_W 从 (±6.2, 115 / 116) 挪到 (±5.5, 114) —— 孔雀屏架 (±9, 116) 的碰撞圆半径 2.45m, 原位置离它 2.8–3.05m, 两颗圆只差 −10..+7cm
GEYSERS = [("geyser1_E", 5.5, 114.0), ("geyser2_E", 6.2, 128.0), ("geyser3_W", -5.5, 114.0)]
SITELAMPS = [(6.8, 100.5), (23.5, 127.5)]                                    # 场地灯柱 (每翼两根)
# 点火台: 大门里侧 (正面朝东 = 朝主路) / 缠魂塔环廊。环廊是 3.34–5.6m 的窄环带: 放在长椅东侧、贴内侧栏杆 (半径 3.8m, 方位 68°), 操作面朝外, 外侧留出环路
CONSOLES = [("gate", -3.2, 141.0, 0.0, 90), ("tower", 18.924, -26.976, 40.0, 158)]
RADIUS_OVERRIDE = {"C": 0.55, "L": 0.35}      # 点火台 / 场地灯柱: 沿用 v2.5 的半径 (走线验收按它判)
KIND_OF = {"F": "fan", "G": "geyser", "L": "lamp", "C": "console"}   # 清单 units[].kind (其余都是 "unit")
BODY_H = 2.0                                  # 碰撞圆 = 玩家身体够得着的零件 (离地 2m 以内) 的最大水平伸出 + 3cm, 向上取到 5cm

# ================================================================= 园内三型 (烟花 v2.8, 2026-12-01) ===
# 园内 7 座 (L1–L7) 的原型 = 第 0 批沙盒里给用户看过的三个 (shots/fw_launcher_review/sb0/sb_park.py · 板 4), 造型词汇与门口同一套。
# 真的烟花筒: 管近竖直、长径比 5–6, 弹从管口沿管轴出膛 (fx/fireworks.js); 管的方位对准各自的礼花炸点 (L1 摩天轮顶 / L2 缠魂塔顶 / L7 过山车顶),
# 没有炸点的朝园心; 仰角由到炸点的水平距离反推 (沙盒的弹道表): L1 74° / L2 80° / L3–L6 78° / L7 80°。
# 园内能按的是开盖红钮 (F 点射)。arm = 挑臂灯的 (柱位 x, 柱位 y, 臂的方位角°): 灯和名牌朝玩家来的那一侧; None = 原型缺省。
def aim_dir(elev):
    """管轴 (型号的局部): 高出水平面 elev, 朝 -Y"""
    e = radians(elev)
    return Vector((0.0, -cos(e), sin(e)))


# 牡丹排架 (园内 A 型, L1 / L2): 六角花坛里一排 5 根近竖直的管, 两端各一朵鎏金牡丹
def b_peony(o, tag, M, elev, arm=None):
    top = planter(o, tag, M, 1.15, 0.50, 6)
    role = "peonyIn"
    d = aim_dir(elev)
    T = []
    for i, x in enumerate((-0.52, -0.26, 0.0, 0.26, 0.52)):
        base = Vector((x, 0.17, 0.40))
        T.append(mortar(o, f"{tag}_t{i}", base + d * 1.0, d, 0.085, 1.0, role, M, pins=False))   # 一排管间距 0.26 < 两根耳轴的伸出: 不带耳轴
    beam(o, f"{tag}_rail", (-0.78, 0.0, 0.66), (0.78, 0.0, 0.66), 0.10, 0.10, M["iron"], M, trim=("top+", "top-"))
    for x in (-0.70, 0.70):                                          # 横梁的两只矮脚 (落在坛土上)
        o.append(add_box(f"{tag}_rl{x}", (0.07, 0.07, 0.12), (x, 0.0, top + 0.06), UP, (1, 0, 0), M["iron"]))
    for i, t in enumerate(T):
        saddle(o, f"{tag}_s{i}", t, M, t=0.30)
    for sgn in (-1, 1):                                          # 两端的牡丹: 鎏金花茎顶着一朵宽瓣花
        sx = sgn * 0.98
        o.append(add_cyl(f"{tag}_st{sgn}", 0.020, 0.95, (sx, -0.30, top + 0.47), UP, M["gold"], 8))
        fd = Vector((0, -0.62, 0.78))
        Tf = {"axis": fd, "side": Vector((1, 0, 0)), "r": 0.035, "L": 0.10, "muzzle": Vector((sx, -0.30, top + 0.97)), "role": role}
        petal_disk(o, f"{tag}_fl{sgn}", Tf, M, 0.30, n=9, w=0.95, tilt=20, at=0.0, layers=((1.0, 0.0), (0.66, 30), (0.34, 52)))
        o.append(add_sphere(f"{tag}_fc{sgn}", 0.05, (sx, -0.30 - 0.62 * 0.02, top + 0.97 + 0.78 * 0.02), M["role_" + role], seg=10, ring_n=6))
    pumpkin(o, tag + "_p0", 0.62, 0.52, top, M, 0.8)
    pumpkin(o, tag + "_p1", -0.66, 0.60, top, M, 0.62, face=False)
    ax, ay, ayaw = arm if arm else (0.92, 0.86, -38)
    lamp_plate(o, tag, (ax, ay), M, role, "牡丹", h_arm=1.52, arm=0.40, yaw=radians(ayaw), z0=top - 0.02)
    firebox(o, tag, -1.42, -0.62, M, radians(150), open=True, tubes=T)
    return T


# 垂柳塔 (园内 B 型, L3 / L4 / L7): 收分的铁艺塔 + 绒面甲板, 石鼓上的粗管立在 78° / 83°; 四角垂枝吊灯, 正面新月
def b_willow(o, tag, M, elev, arm=None):
    role = "willow"
    g0, t0, H = 0.85, 0.50, 2.30
    for sx in (-1, 1):
        for sy in (-1, 1):
            a, b = Vector((sx * g0, sy * g0, 0.04)), Vector((sx * t0, sy * t0, H))
            o.append(add_cyl(f"{tag}_leg{sx}{sy}", 0.050, (b - a).length, tuple((a + b) / 2), b - a, M["iron"], 8))
            o.append(add_sphere(f"{tag}_ft{sx}{sy}", 0.09, (sx * g0, sy * g0, 0.05), M["stone"], seg=8, ring_n=5))
    for zz in (0.78, 1.54):
        w = g0 + (t0 - g0) * zz / H
        for sy in (-1, 1):
            o.append(cyl_between(f"{tag}_x1{zz}{sy}", (-w, sy * w, zz), (w, sy * w, zz + 0.55), 0.020, M["iron"], 6))
            o.append(cyl_between(f"{tag}_x2{zz}{sy}", (w, sy * w, zz), (-w, sy * w, zz + 0.55), 0.020, M["iron"], 6))
        for sx in (-1, 1):
            o.append(cyl_between(f"{tag}_x3{zz}{sx}", (sx * w, -w, zz), (sx * w, w, zz + 0.55), 0.020, M["iron"], 6))
            o.append(cyl_between(f"{tag}_x4{zz}{sx}", (sx * w, w, zz), (sx * w, -w, zz + 0.55), 0.020, M["iron"], 6))
    o.append(add_box(f"{tag}_deck", (1.34, 1.34, 0.08), (0, 0, H + 0.04), UP, (1, 0, 0), M["velvet"]))
    o.append(add_torus(f"{tag}_deckR", 0.67, 0.018, (0, 0, H + 0.08), UP, M["gold"], ms=4, ns=5, xdir=(1, 1, 0)))
    for sx in (-1, 1):
        for sy in (-1, 1):
            o.append(add_cyl(f"{tag}_rp{sx}{sy}", 0.020, 0.34, (sx * 0.60, sy * 0.60, H + 0.25), UP, M["iron"], 6))
        o.append(cyl_between(f"{tag}_rx{sx}", (sx * 0.60, -0.60, H + 0.40), (sx * 0.60, 0.60, H + 0.40), 0.016, M["iron"], 6))
        o.append(cyl_between(f"{tag}_ry{sx}", (-0.60, sx * 0.60, H + 0.40), (0.60, sx * 0.60, H + 0.40), 0.016, M["iron"], 6))
    top = H + 0.08
    d = aim_dir(elev)
    r, L = 0.13, 1.30
    base = Vector((0.0, 0.30, top + 0.30))
    t = mortar(o, f"{tag}_t0", base + d * L, d, r, L, role, M)
    o.append(add_cyl(f"{tag}_drum", 0.42, 0.34, (0.0, 0.30, top + 0.17), UP, M["stone"], 12))
    o.append(add_torus(f"{tag}_drumR", 0.42, 0.014, (0.0, 0.30, top + 0.33), UP, M["gold"], ms=16, ns=4))
    cradle(o, tag + "_c", t, M, h0=top + 0.34)
    for sx in (-1, 1):                                          # 四角的垂枝: 从甲板角向外下弯的铁艺枝, 梢头吊灯; 枝上挂柳叶
        for sy in (-1, 1):
            p0 = Vector((sx * 0.62, sy * 0.62, top + 0.38))
            p1 = Vector((sx * 1.02, sy * 1.02, top + 0.46))
            p2 = Vector((sx * 1.00, sy * 1.00, top - 0.42))          # 梢头: 沙盒是 1.10 (伸出 1.64 m); L3 离墓园围栏的柱圆只有 1.57 m, 收到 1.00 → 碰撞圆 1.55, 与围栏不再重叠
            pts = [bez(p0, p1, p2, k / 7) for k in range(8)]
            o += cyl_path(f"{tag}_br{sx}{sy}", [tuple(p) for p in pts], 0.018, M["iron"], 6)
            lc = lantern(o, f"{tag}_l{sx}{sy}", tuple(p2), M, r=0.085, h=0.17, drop=0.07, glass=M["role_" + role])
            for k in (3, 5):
                q = pts[k]
                o.append(add_prism(f"{tag}_lf{sx}{sy}{k}", [(-0.012, -0.08), (0, -0.095), (0.012, -0.08), (0.012, 0.08), (0, 0.095), (-0.012, 0.08)], 0.006, tuple(q - UP * 0.16), (0, -1, 0), (1, 0, 0), M["role_" + role]))
    crescent(o, tag + "_cr", (0, -0.74, 1.38), 0.22, M["gold"], 0.024)
    o.append(cyl_between(f"{tag}_crS", (0, -0.74, 0.80), (0, -0.74, 1.62), 0.012, M["iron"], 5))
    ax, ay, ayaw = arm if arm else (1.02, 0.62, -34)
    lamp_plate(o, tag, (ax, ay), M, role, "垂柳", h_arm=1.56, arm=0.40, yaw=radians(ayaw))
    firebox(o, tag, 0.92, -0.52, M, radians(15), open=True, tubes=[t])
    return [t]


# 椰芯炮 (园内 C 型, L5 / L6): 手推车上的六管转轮 (六根管平行, 绕 78° 的轴排成一圈), 齿盘摇柄, 一箱绿尖弹
def b_crossette(o, tag, M, elev, arm=None):
    role = "crossette"
    o.append(add_box(f"{tag}_deck", (2.00, 1.10, 0.08), (0, 0, 0.58), UP, (1, 0, 0), M["wood"]))
    for sy in (-1, 1):
        o.append(add_box(f"{tag}_rail{sy}", (2.00, 0.05, 0.10), (0, sy * 0.52, 0.67), UP, (1, 0, 0), M["iron"]))
        o.append(cyl_between(f"{tag}_gl{sy}", (-1.0, sy * 0.52, 0.72), (1.0, sy * 0.52, 0.72), 0.008, M["gold"], 5))
        o.append(cyl_between(f"{tag}_sh{sy}", (0.95, sy * 0.28, 0.56), (1.95, sy * 0.34, 0.14), 0.030, M["iron"], 6))
        o.append(cyl_between(f"{tag}_gr{sy}", (1.95, sy * 0.34, 0.14), (2.10, sy * 0.34, 0.34), 0.028, M["gold"], 6))
    o.append(add_cyl(f"{tag}_leg", 0.040, 0.56, (-0.85, 0, 0.28), UP, M["iron"], 8))
    for sy in (-1, 1):                                          # 两个木辐条轮
        cy = sy * 0.62
        o.append(add_torus(f"{tag}_felly{sy}", 0.42, 0.045, (-0.25, cy, 0.46), (0, 1, 0), M["wood"], ms=22, ns=6, xdir=(1, 0, 0)))
        o.append(add_torus(f"{tag}_tire{sy}", 0.462, 0.010, (-0.25, cy, 0.46), (0, 1, 0), M["gold"], ms=22, ns=4, xdir=(1, 0, 0)))
        o.append(add_cyl(f"{tag}_hub{sy}", 0.085, 0.14, (-0.25, cy, 0.46), (0, 1, 0), M["iron"], 10))
        o.append(add_sphere(f"{tag}_cap{sy}", 0.07, (-0.25, cy + sy * 0.07, 0.46), M["gold"], seg=10, ring_n=6, scale=(1, 0.5, 1)))
        for k in range(8):
            a = k * pi / 4
            o.append(cyl_between(f"{tag}_sp{sy}_{k}", (-0.25, cy, 0.46), (-0.25 + 0.38 * cos(a), cy, 0.46 + 0.38 * sin(a)), 0.016, M["wood"], 5))
    o.append(cyl_between(f"{tag}_axle", (-0.25, -0.62, 0.46), (-0.25, 0.62, 0.46), 0.032, M["iron"], 8))
    d = aim_dir(elev)
    side = Vector((1, 0, 0))
    up = d.cross(side).normalized()                             # 转轮的「上」(垂直于轴)
    hub = Vector((-0.15, 0.05, 0.62 + 0.46))
    r, L, R = 0.075, 0.80, 0.185
    T = []
    for k in range(6):
        a = k * pi / 3
        off = side * cos(a) * R + up * sin(a) * R
        T.append(mortar(o, f"{tag}_t{k}", hub + off + d * (L * 0.52), d, r, L, role, M, pins=False))
    for s, dz in (("F", 0.34), ("B", -0.34)):                   # 转轮前后的两块端盘 (半径小于管心的半径: 不切进管子)
        o.append(add_cyl(f"{tag}_pl{s}", R - 0.012, 0.045, tuple(hub + d * dz), d, M["iron"], 20, side))
        o.append(add_torus(f"{tag}_plR{s}", R - 0.012, 0.010, tuple(hub + d * dz + d * 0.02), d, M["gold"], ms=20, ns=4, xdir=side))
    o.append(add_cyl(f"{tag}_hubc", 0.085, 0.92, tuple(hub), d, M["iron"], 12, side))
    gx = hub - d * 0.60                                          # 齿盘 + 摇柄
    o.append(add_cyl(f"{tag}_gear", 0.19, 0.045, tuple(gx), d, M["iron"], 16, side))
    for k in range(12):
        a = k * pi / 6
        u = side * cos(a) + up * sin(a)
        o.append(cyl_between(f"{tag}_pin{k}", tuple(gx + u * 0.19), tuple(gx + u * 0.265), 0.018, M["gold"], 5))
    kp = gx - d * 0.06 + (side * cos(0.9) + up * sin(0.9)) * 0.26
    o.append(cyl_between(f"{tag}_crank", tuple(gx - d * 0.06), tuple(kp), 0.013, M["iron"], 6))
    o.append(add_sphere(f"{tag}_knob", 0.045, tuple(kp - d * 0.05), M["role_" + role], seg=8, ring_n=5))
    for sgn in (-1, 1):                                          # 转轮的耳轴架 (A 字叉) 立在车板上
        piv = hub + side * sgn * 0.0
        o.append(cyl_between(f"{tag}_fk{sgn}", (-0.15 + sgn * 0.36, 0.42, 0.62), (-0.15 + sgn * 0.30, 0.05, hub.z), 0.026, M["iron"], 6))
        o.append(cyl_between(f"{tag}_fk2{sgn}", (-0.15 + sgn * 0.36, -0.32, 0.62), (-0.15 + sgn * 0.30, 0.05, hub.z), 0.026, M["iron"], 6))
    o.append(add_cyl(f"{tag}_pin", 0.026, 0.72, tuple(hub), side, M["gold"], 8))
    o.append(add_box(f"{tag}_crate", (0.46, 0.34, 0.16), (0.62, 0.22, 0.70), UP, (1, 0, 0), M["velvet"]))
    for k, yy in enumerate((0.10, 0.22, 0.34)):
        o.append(add_cyl(f"{tag}_sh{k}", 0.055, 0.20, (0.56, yy, 0.86), (0, 0.30, 1), M["tube"], 10))
        o.append(add_cone(f"{tag}_tip{k}", 0.055, 0.11, (0.56, yy + 0.024, 1.015), (0, 0.30, 1), M["role_" + role], 10))
    ax, ay, ayaw = arm if arm else (0.86, -0.44, -40)
    lamp_plate(o, tag, (ax, ay), M, role, "椰芯", h_arm=1.56, arm=0.40, yaw=radians(ayaw), z0=0.62)
    firebox(o, tag, -1.30, 0.42, M, radians(200), open=True, tubes=T)
    return T



# ----------------------------------------------------------------- 园内的摆位 ---
# (id, 型号, app x, app z, 管仰角°, 瞄准的礼花炸点 (None = 园心), 挑臂灯 arm)。位置 = 旧版原位 (park_env.py 的 LAUNCHER_SITES / salute_launcher.py 的 SITE):
# park_env.py 的禁布表 LAUNCHER_SITES 仍按这些位置留出 2.6 m —— 挪座两边都要改, 还会让全园散布重新随机。
PARK_KIND = {"PE": "A", "WI": "B", "CR": "C"}       # 清单 launchers[].kind: 运行时按它取花型的配色与名称 (A 牡丹 / B 垂柳 / C 椰芯), 与旧 colliders.json 相同
PARK_BUILDERS = {"PE": b_peony, "WI": b_willow, "CR": b_crossette}
PARK_SITE = [
    ("L1", "PE", 22.0, 22.0, 74.0, "wheel", (-0.92, 0.86, -35)),  # 广场东北的草地: 步道在北 / 西两面, 玩家从北、西北来 (管口的右前方) —— 灯柱镜像到右侧, 否则被管子挡住
    ("L2", "PE", 56.0, -30.0, 80.0, "tower", (0.92, 0.86, 49)),  # 木马广场东南缘: 玩家从木马广场 (西南) 来
    ("L3", "WI", 43.5, 45.0, 78.0, None, (1.02, 0.62, 30)),      # 墓园东缘 (围栏外): 玩家沿围栏外那条路去北门 (西 / 西北), 长椅在西北
    ("L4", "WI", -55.0, -30.0, 78.0, None, (1.02, 0.62, 113)),   # 许愿池旁: 玩家从许愿池支路 (北) 来
    ("L5", "CR", -30.0, 24.0, 78.0, None, (-0.86, 0.46, -129)),  # 西市集南端: 玩家从市集横路 (南) 来 —— 灯挪到车尾右手边
    ("L6", "CR", 11.0, 84.0, 78.0, None, (0.86, -0.44, 95)),     # 南瓜田: 玩家从主路 (西) 来
    ("L7", "WI", 46.0, -125.0, 80.0, "coaster", (1.02, 0.62, 140)),   # 过山车首跌外侧: 玩家从南边绕过来
]
# 礼花炸点的水平位置 (app) —— 须与 src/fx/fw_director.js 的三处炸点同一算法 (验收在游戏里逐座核对夹角):
#   摩天轮 = 轮心 (原点) 朝登舱区一侧 18 m (WHEEL_OUT) / 缠魂塔 = 塔轴正东 16 m (TOWER_OUT) / 过山车 = 提升平顶中点沿前进方向 16 m (COASTER_OUT)
WHEEL_ANCHOR, TOWER_ANCHOR, COASTER_OUT = (0.0, 18.0), (17.5 + 16.0, -30.5), 16.0


def coaster_anchor():
    """过山车顶的地标炸点 (app): 平顶 = 与最高点同高 (±1cm) 的连续段, 取段中点, 沿前进方向量 COASTER_OUT
    (判据同 src/rides/coaster.js 的 crest)。centerline 的 p = blender (x, y, 高): app = (x, -y)"""
    cl = json.loads((HERE.parent / "roller_coaster" / "centerline.json").read_text(encoding="utf-8"))
    S = cl["samples"]
    ymax = max(s["p"][2] for s in S)
    i0 = next(i for i, s in enumerate(S) if s["p"][2] >= ymax - 0.01)
    i1 = i0
    while i1 + 1 < len(S) and S[i1 + 1]["p"][2] >= ymax - 0.01:
        i1 += 1
    a, b = S[i0]["p"], S[i1]["p"]
    tn = hypot(b[0] - a[0], b[1] - a[1])
    return ((a[0] + b[0]) / 2 + (b[0] - a[0]) / tn * COASTER_OUT, -(a[1] + b[1]) / 2 - (b[1] - a[1]) / tn * COASTER_OUT)


PARK_ANCHOR = {"wheel": WHEEL_ANCHOR, "tower": TOWER_ANCHOR, "coaster": coaster_anchor()}
UNIT_ELEV = {}   # 园内每座的管仰角 (自检用)


def place_park(lid, key, x, z_app, elev, target, arm):
    """园内一座: 局部 -Y (管口) 转到瞄准方向 (礼花炸点, 或园心); 位置就是清单里的 x / z"""
    tx, tz = PARK_ANCHOR[target] if target else (0.0, 0.0)
    ux, uz = tx - x, tz - z
    dn = hypot(ux, uz) or 1.0
    ux, uz = ux / dn, uz / dn
    anchor = bpy.data.objects.new(f"LK_{lid}_anchor", None)
    col.objects.link(anchor)
    anchor.location = (x, -z_app, 0.0)
    anchor.rotation_euler = (0.0, 0.0, pi - atan2(ux, -uz))   # 朝向 (自北向东): app 北 = -z
    o = []
    tubes = PARK_BUILDERS[key](o, lid, M, elev, arm)
    for ob in o:
        ob.parent = anchor
    placed.append((lid, key, anchor, o, tubes, False, 0.0))
    UNIT_ELEV[lid] = elev


placed = []   # (uid, 型号, 锚点, 部件, 管, mirror, z0)


def place_unit(uid, key, x, z_app, yaw_deg, mirror, z0=0.0):   # (不叫 place: 那是构件库里摆图元的函数名)
    psi = radians(yaw_deg)
    anchor = bpy.data.objects.new(f"GL_{uid}_anchor", None)
    col.objects.link(anchor)
    anchor.location = (x, -z_app, z0)
    anchor.rotation_euler = (0.0, 0.0, pi - psi)   # 本地 -Y (炮口) 转到发射方向
    parts, tubes = build(key, next((AZS[k] for k in (uid, uid.rsplit("_", 1)[0], key) if k in AZS), None), uid)   # 方位角表: 按 单元 id / 去掉翼号的 id / 型号 找
    for ob in parts:
        ob.parent = anchor
        if mirror:
            ob["gl_mirror"] = True
    placed.append((uid, key, anchor, parts, tubes, mirror, z0))


for side, mirror in (("E", False), ("W", True)):
    for uid, key, x, z, yaw in SITE:
        place_unit(f"{uid}_{side}", key, x, z, yaw, mirror)
    for i, (x, z) in enumerate(FANS):
        place_unit(f"F{i + 1}_{side}", "F", x, z, 0, mirror)
    for i, (x, z) in enumerate(SITELAMPS):
        place_unit(f"L{i + 1}_{side}", "L", x, z, 0, mirror)
for gid, x, z in GEYSERS:                                          # 金喷泉: 显式的世界坐标, 只摆一次、不镜像 (镜像会在合并时把 x 翻回另一侧)
    place_unit(gid, "G", x, z, 0, False)
for cid, x, z, y0, yaw in CONSOLES:
    place_unit(f"C_{cid}", "C", x, z, yaw, False, y0)

for lid, key, x, z, elev, target, arm in PARK_SITE:           # 园内 7 座 (烟花 v2.8): 不镜像
    place_park(lid, key, x, z, elev, target, arm)

bpy.context.view_layer.update()   # 父子变换要过一次依赖图, matrix_world 才是位姿后的值


# ----------------------------------------------------------------- 碰撞圆 ---
def to_app(p, mirror):
    return [round(p.x * (-1 if mirror else 1), 4), round(p.z, 4), round(-p.y, 4)]


radii = {}
for uid, key, anchor, parts, tubes, mirror, z0 in placed:
    if key in RADIUS_OVERRIDE:
        radii[uid] = RADIUS_OVERRIDE[key]
        continue
    ax, ay, az = anchor.location
    fp = 0.0
    for ob in parts:
        mw = ob.matrix_world
        for v in ob.data.vertices:
            w = mw @ v.co
            if w.z - az < BODY_H:
                fp = max(fp, hypot(w.x - ax, w.y - ay))
    radii[uid] = round(int((fp + 0.03) / 0.05 + 0.99999) * 0.05, 2)   # 向上取到 5cm


# ----------------------------------------------------------------- 自检 (建错就在这里停, 不带着错导出) ---
dg = bpy.context.evaluated_depsgraph_get()
EMISSIVE = ("LK_Role_", "LK_Warm", "LK_PumpFace", "LK_Red", "LK_Tag")
problems = []
n_checked = 0
for uid, key, anchor, parts, tubes, mirror, z0 in placed:
    if mirror:
        continue                                               # 西翼是东翼的镜像, 只查东边
    for ob in parts:
        mat = ob.data.materials[0].name if ob.data.materials else ""
        if not mat.startswith(EMISSIVE):
            continue
        me, mw = ob.data, ob.matrix_world
        nm = mw.to_3x3()
        samples = []                                           # 取样点 = 每个面按扇形三角化后各三角形的重心 + 面法线 (不用顶点、也不用面的重心:
        for p in me.polygons:                                  #   灯玻璃的顶点压在顶盖和底圈的沿下, 羽眼花心的重心正中被瞳孔盖着 —— 都会误报)
            vs_ = [me.vertices[i].co for i in p.vertices]
            for i in range(1, len(vs_) - 1):
                samples.append(((vs_[0] + vs_[i] + vs_[i + 1]) / 3, p.normal.copy()))
        esc = 0
        for c, nl in samples[:: max(1, (len(samples) + 39) // 40)][:40]:   # 自发光件: 从表面沿法线往外打短线, 一条都出不去了 = 整件被包住
            n = (nm @ nl).normalized()
            hit = sc.ray_cast(dg, mw @ c + n * 0.004, n, distance=0.12)   # 0.12m: 再远就不叫「被包住」, 只是前面有东西挡着 (孔雀屏正面最边上的羽眼前面 0.34m 是管子)
            esc += not hit[0] or hit[4] == ob
        n_checked += 1
        if esc == 0:
            problems.append(f"自发光件被完全包住: {ob.name} @ {uid}")
    amw, arot = anchor.matrix_world, anchor.matrix_world.to_3x3()
    for t in tubes:                                            # 开膛: 沿管轴从管口外向里打, 先碰到的该是膛里的弹或膛底, 不是盖子
        hit = sc.ray_cast(dg, amw @ (t["muzzle"] + t["axis"] * 0.6), arot @ (-t["axis"]), distance=1.2)
        name = hit[4].name.split(".")[0] if hit[0] else ""
        if not (name.endswith("_shell") or "_bore" in name):
            problems.append(f"管口不是开膛: {t['tag']} @ {uid} 命中 {name or 'nothing'}")
        e = degrees(asin(t["axis"].z))
        e0 = UNIT_ELEV[uid] if uid in UNIT_ELEV else ELEV[key]   # 门口: 按型号; 园内: 按座 (同一型号的仰角可以不同)
        if abs(e - e0) > 0.05:
            problems.append(f"管仰角不对: {t['tag']} {e:.2f}° (应为 {e0}°)")
ct = [(uid, anchor.location.x * (-1 if mirror else 1), -anchor.location.y, radii[uid]) for uid, key, anchor, parts, tubes, mirror, z0 in placed]
for i in range(len(ct)):
    for j in range(i + 1, len(ct)):
        a, b = ct[i], ct[j]
        if a[0].startswith("C_") or b[0].startswith("C_"):
            continue                                               # 点火台与它挑臂灯下的小圆本来就连着 (同 v2.5)
        gap = hypot(a[1] - b[1], a[2] - b[2]) - a[3] - b[3]
        if -0.12 < gap < 0:                                         # 两颗异径圆只重叠一点点 (<12cm): 推挤会把人从接缝里挤过去 (正间隙没事: 人的直径 0.76m 进不去)
            problems.append(f"两颗碰撞圆小面积重叠: {a[0]} r{a[3]:.2f} – {b[0]} r{b[3]:.2f} 间隙 {gap:+.2f} m")
print(f"GL_SELFCHECK emissive_parts {n_checked}  problems {len(problems)}", flush=True)
for p in problems[:20]:
    print("  GL_PROBLEM", p.replace("Hint: ", ""), flush=True)
assert not problems, "自检没过 (见 GL_PROBLEM)"

# ----------------------------------------------------------------- 管口清单 (app 坐标) ---
tubes_out, units_out, circles, lights = [], [], [], []
for uid, key, anchor, parts, tubes, mirror, z0 in placed:
    if uid in UNIT_ELEV:                                         # 园内 7 座记在 launchers 里 (见下), 不进门口的 tubes / units / circles
        continue
    mw = anchor.matrix_world
    rot = mw.to_3x3()
    for k, t in enumerate(tubes):
        tubes_out.append({"id": f"{uid}_{t['role']}{k}", "unit": uid, "role": t["role"], "muzzle": to_app(mw @ t["muzzle"], mirror),
                          "axis": to_app((rot @ t["axis"]).normalized(), mirror), "r": t["r"]})
    cx, cy, cz = mw.translation.x, mw.translation.y, mw.translation.z
    kind = KIND_OF.get(key, "unit")
    sx = cx * (-1 if mirror else 1)
    units_out.append({"id": uid, "kind": kind, "x": round(sx, 3), "z": round(-cy, 3), "r": radii[uid]})
    c = {"x": round(sx, 3), "z": round(-cy, 3), "r": radii[uid]}
    band = uid.startswith("C_tower")
    if band:
        c["y0"], c["y1"] = 39.6, 42.2   # 环廊上的点火台: 只在脚底落在环廊这一层时才推挤 (同 colliders_tower.json 的高度带圆)
    circles.append(c)
    if kind == "console":   # 点火台旁边挑臂灯下吊着的名牌 (悬臂在本地 +X 一侧 1.1m 处): 一颗小圆
        pp = mw @ Vector((1.1, 0.14, 0))
        pc = {"x": round(pp.x, 3), "z": round(-pp.y, 3), "r": 0.2}
        if band:
            pc["y0"], pc["y1"] = 39.6, 42.2
        circles.append(pc)
        if uid == "C_gate":   # 大门点火台: 灯心一盏小光, 照得见红钮 (环廊本来有照明, 塔顶那座不另加灯)
            lc = mw @ Vector((1.12, 0.14, 1.75))
            lights.append({"x": round(lc.x, 3), "y": round(lc.z, 3), "z": round(-lc.y, 3), "color": "#FFE2B0", "intensity": 7, "distance": 8, "decay": 2,
                           "tag": f"GL_{uid}", "key": "parkLampLight"})
    if kind == "lamp":   # 场地灯柱: 灯心一盏暖光点光 (清单灯, 跟「园区清单灯」设置); 灯心在笼灯的玻璃中心
        lc = mw @ Vector((0, 0, 4.07))
        lights.append({"x": round(lc.x * (-1 if mirror else 1), 3), "y": round(lc.z, 3), "z": round(-lc.y, 3), "color": "#FFD9A8",
                       "intensity": 55, "distance": 28, "decay": 2, "tag": f"GL_{uid}", "key": "parkLampLight"})

# 园内 7 座: 字段沿用旧 colliders.json 的 launchers (id / kind / x / z / dx / dz / mz —— 运行时按数组下标取), 另加 tubes (管口 / 管轴 / 管口半径)、
# 碰撞圆半径 r (main.js 并进 park.circles, 无限高阻挡, 同旧版) 与管仰角 elev。dx/dz = 管轴的水平方向 (朝礼花炸点或园心); mz = 各管管口高的平均
launchers_out = []
for uid, key, anchor, parts, tubes, mirror, z0 in placed:
    if uid not in UNIT_ELEV:
        continue
    mw, rot = anchor.matrix_world, anchor.matrix_world.to_3x3()
    tb = [{"id": f"{uid}_{t['role']}{k}", "role": t["role"], "muzzle": to_app(mw @ t["muzzle"], False),
           "axis": to_app((rot @ t["axis"]).normalized(), False), "r": t["r"]} for k, t in enumerate(tubes)]
    hx, hz = to_app((rot @ tubes[0]["axis"]).normalized(), False)[::2]   # 管轴的水平分量 → 单位向量 (管轴本身带竖直分量, 不能直接当 dx / dz)
    hn = hypot(hx, hz)
    launchers_out.append({"id": uid, "kind": PARK_KIND[key], "type": key, "x": round(mw.translation.x, 3), "z": round(-mw.translation.y, 3),
                          "dx": round(hx / hn, 4), "dz": round(hz / hn, 4), "mz": round(sum(t["muzzle"][1] for t in tb) / len(tb), 4), "elev": UNIT_ELEV[uid],
                          "r": radii[uid], "tubes": tb})

# ----------------------------------------------------------------- 按材质合并 (bpy.data 直合, 世界坐标; 西翼关于 x = 0 镜像 + 翻面序, 名牌 UV 同步翻转) ---
groups, n_parts = {}, 0
for uid, key, anchor, parts, tubes, mirror, z0 in placed:
    for ob in parts:
        n_parts += 1
        groups.setdefault(ob.data.materials[0].name if ob.data.materials else "NONE", []).append(ob)
n_tri, per_mat = 0, {}
for mat_name, obs in groups.items():
    vs_all, fs_all, uv_all, sm_all, has_uv = [], [], [], [], False
    for ob in obs:
        me, mw = ob.data, ob.matrix_world
        mir = bool(ob.get("gl_mirror"))
        cell = ob.get("tag_cell")
        base = len(vs_all)
        for v in me.vertices:
            w = mw @ v.co
            if mir:
                w.x = -w.x
            vs_all.append((w.x, w.y, w.z))
        uvl = me.uv_layers.active
        for poly in me.polygons:
            loops = list(poly.loop_indices)
            if mir:
                loops.reverse()
            fs_all.append(tuple(base + me.loops[li].vertex_index for li in loops))
            sm_all.append(poly.use_smooth)
            if uvl:
                has_uv = True
                for li in loops:
                    u, vv = me.uv_layers.active.data[li].uv
                    uv_all.append((2 * cell + 1) / N_TAG - u if (mir and cell is not None) else u)
                    uv_all.append(vv)
    me_new = bpy.data.meshes.new(mat_name)
    me_new.from_pydata(vs_all, [], fs_all)
    me_new.validate(verbose=False)
    me_new.update()
    for p, sm in zip(me_new.polygons, sm_all):
        p.use_smooth = sm
    if has_uv:
        uvl = me_new.uv_layers.new(name="UVMap")
        for i in range(len(uvl.data)):
            uvl.data[i].uv = (uv_all[2 * i], uv_all[2 * i + 1])
    me_new.materials.append(bpy.data.materials[mat_name])
    ob_new = bpy.data.objects.new(mat_name, me_new)
    col.objects.link(ob_new)
    t = sum(len(f) - 2 for f in fs_all)
    n_tri += t
    per_mat[mat_name] = (len(vs_all), len(fs_all), t, len(obs))
merged = {ob for ob in bpy.context.scene.objects if ob.name in groups}   # 只留合并出来的网格 (按名字认: 合并网格以材质名命名)
for ob in list(bpy.context.scene.objects):
    if ob not in merged:
        bpy.data.objects.remove(ob, do_unlink=True)   # 原部件与锚点不进 glb (别按「有父级」判断: 先删锚点会清掉子件的父指针)
for mat_name in sorted(per_mat, key=lambda k: -per_mat[k][2]):
    v, f, t, n = per_mat[mat_name]
    print(f"  {mat_name}: verts={v} faces={f} tris={t} parts={n}", flush=True)
print(f"GL_PARTS {n_parts} -> {len(groups)} meshes, {n_tri} tris", flush=True)
assert len(groups) <= 36 and n_tri <= 200000, f"预算: 网格 {len(groups)} (≤ 36) / 三角面 {n_tri} (≤ 200000; 门口 v2.7 是 13.9 万, 园内 7 座约 4 万)"

# ----------------------------------------------------------------- 导出 + 清单 ---
glb = HERE / "launchers.glb"
try:
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format="GLB", export_apply=True)
except (TypeError, RuntimeError):
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format="GLB")
print("GLB_EXPORTED", glb.stat().st_size, "bytes", flush=True)

manifest = {
    "version": 2,
    "note": "烟花发射器 (全园一份; app 坐标; model/firework_launchers/launchers.py 生成, 勿手改)。"
            "门口花火阵 (第二种大秀「和风·菊」的实体发射器): tubes = 每根管的管口位置 muzzle [x, 高, z]、管轴方向 axis (单位向量, 朝管口外) 与管口半径 r, "
            "游戏里弹沿管轴出膛、升到最高点炸; units = 发射器单元 (r = 碰撞圆半径); circles = 碰撞圆 (缺省为无限高阻挡; 带 y0/y1 的只在脚底高度落在这一带才推挤, "
            "同 colliders_tower.json); emitters = 地面喷泉 / 金喷泉; consoles = 点火台 (y = 所在地面高); lights = 清单灯 (并入 colliders.json 的 lights)。"
            "西翼是东翼关于 x = 0 的镜像。"
            "launchers = 园内 7 座 (自动烟花 / F 点射 / 到顶礼花 / 经典大秀近层; 烟花 v2.8 起与门口同一份资产): id / kind (A 牡丹 / B 垂柳 / C 椰芯) / x, z (座心) / "
            "dx, dz (管轴的水平方向) / mz (管口高) 沿用旧 colliders.json 与 salute_launcher.json 的字段; r = 碰撞圆半径 (main.js 并进 park.circles); "
            "elev = 管仰角 (度); tubes = 每根管的 id / role / muzzle / axis / r —— 常规弹严格沿管轴出膛 (多管的轮换), 礼花从管口出膛、落点不变。",
    "units": units_out,
    "tubes": tubes_out,
    "emitters": [{"id": f"fan{i + 1}_{s}", "type": "fan", "x": (x if s == "E" else -x), "z": z} for s in ("W", "E") for i, (x, z) in enumerate(FANS)]
                + [{"id": gid, "type": "geyser", "x": x, "z": z} for gid, x, z in GEYSERS],
    "consoles": [{"id": cid, "x": x, "z": z, "y": y0} for cid, x, z, y0, yaw in CONSOLES],
    "lights": lights,
    "circles": circles,
    "launchers": launchers_out,
    "asset": {"meshes": len(groups), "tris": n_tri, "selfcheck": {"emissive_parts": n_checked, "problems": len(problems)}},   # 建资产时的自检结果 (scripts/verify_launchers.mjs 读)
}
(HERE / "colliders_launchers.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print("COLLIDERS_WRITTEN tubes", len(tubes_out), "units", len(units_out), "emitters", len(manifest["emitters"]), "lights", len(lights), "circles", len(circles),
      "launchers", len(launchers_out), "park_tubes", sum(len(l["tubes"]) for l in launchers_out), flush=True)
print("GL_RADII", " ".join(f"{uid}={radii[uid]:.2f}" for uid in ("K_E", "R_E", "KA_E", "H_E", "Y2_E", "S_E", "Y1_E", "U_E", "A_E", "F1_E", "geyser1_E")), flush=True)
print("PARK_RADII", " ".join(f"{l['id']}={l['r']:.2f}" for l in launchers_out), flush=True)
print("PARK_MUZZLES", " ".join(f"{l['id']}:{l['elev']:.0f}° mz{l['mz']:.3f} aim({l['dx']:.3f},{l['dz']:.3f})" for l in launchers_out), flush=True)
