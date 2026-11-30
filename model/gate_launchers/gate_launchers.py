# -*- coding: utf-8 -*-
"""
门口花火阵 —— 第二种塔顶大秀「和风·菊」的实体发射器组 (园区入口, 主路两侧) + 两座点火台 (大门里侧 / 缠魂塔环廊)。
独立小资产, 不动 park_env.glb。
Run: /e/blender/blender.exe --background --python model/gate_launchers/gate_launchers.py             -> 本目录 (glb + 清单), 再 npm run assets:sync
    /e/blender/blender.exe --background --python model/gate_launchers/gate_launchers.py -- preview   -> shots/fw_gate/asset/ (沙盒预览, 不入库)
先跑 make_tags.py 生成行灯名牌的图集 tags.png。

家族基因同 park_env.py 的 _lw_A/B/C 与 salute_launcher.py (木结构 + 铁艺管件 + 点火箱红钮 + 暖光小灯串);
型号识别 = 管口发光环颜色 + 剪影 + 行灯名牌上的花名。每种花型一个型号:
  K   菊砲     石座木甲板上的大臼炮 (巨菊 · 白环) + 木桶里的两根副炮 (芯 · 红环 / 牡丹·金菊 · 天蓝环)
  R   小菊筒   木桶单管 (小金菊 · 金环)
  KA  滝架     雪橇排架上的五根臼炮, 扇开 (金瀑布 · 琥珀环)
  Y   柳架     前轴上挂八根细管的扇形长排架 (银柳 · 银环)
  H   椰架     A 字木架七管 (金椰束 · 金环)
  U   雨架     轻木 X 架六根细管, 杆下挂水滴 (银雨 · 天蓝环)
  A   紅架     木箱排架三管, 前角挂红灯 (红星带 · 红环)
  S   閃架     木箱上四根短管, 后栏四颗白玻璃球 (白闪排 · 白环)
  F   噴筒     石板上的锥形喷泉筒      G 泉筒  三脚架上的高喷筒      C 点火台  斜面操作台 + 红钮 + 行灯「花火」(大门里侧 / 缠魂塔环廊的长椅东侧)
  L   场地灯柱 4 米行灯柱 (每翼两根; 清单里给点光)
弹道契约: 每根管的管口位置与轴向写进清单 (app 坐标), 游戏里弹沿管轴出膛、升到最高点炸 (fx/fw_show_jp.js)。
夜园里没有环境贴图, 纯金属是黑的 (park_env.py 第五批铁件的结论): 这里的亮钢 / 黄铜都以电介质为主, 木石比园内默认亮一档。

坐标: blender (x, y, z_up), +Y = 北; app = (x, z = -y, 高 = z)。型号的局部: -Y = 炮口正前方, +X = 面向炮口时的左手边;
  局部方位角 a > 0 = 向左 (+X) 偏; 世界方位 = 单元朝向 - a。西翼 = 东翼整组关于 x = 0 镜像 (合并时翻面序, 名牌的 UV 同步翻转)。
"""
import bpy
import json
import sys
from math import radians, pi, cos, sin
from pathlib import Path
from mathutils import Vector

HERE = Path(__file__).resolve().parent
PREVIEW = "preview" in sys.argv
DEST = Path("shots/fw_gate/asset") if PREVIEW else HERE   # 正式产物在本目录 (源头); npm run assets:sync 同步到 public/assets/models/
DEST.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)   # -b 后台启动 ≠ 空场景: 先清掉默认立方体/灯/相机
sc = bpy.context.scene
col = bpy.data.collections.new("GateLaunchers")
sc.collection.children.link(col)

# 型别色 (管口发光环 / 行灯 / 名牌灯): 与烟花的配色对上
ACC = {"kiku": "#FFF4EC", "pistil": "#FF5A4F", "peony": "#5AD8FF", "ring": "#FFD27A", "kamuro": "#FFC070",
       "yanagi": "#DCE4F2", "brush": "#FFB340", "srain": "#8FB8FF", "reds": "#FF3B2E", "wflash": "#FFFFFF", "warm": "#FFE9C4"}
TAGS = ["菊", "小菊", "滝", "柳", "椰", "雨", "紅", "閃", "噴", "泉", "花火"]      # 与 make_tags.py 的格子顺序一致 (契约)


# ----------------------------------------------------------------- utils (照抄 park_env.py / salute_launcher.py: bpy.data 直建网格, 不用 ops) ---
def sock(node, ident):
    for s in node.inputs:
        if s.identifier == ident:
            return s
    return None


def hex_lin(h, a=1.0):
    h = h.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, a)


def _new_obj(name, verts, faces, mat, sm):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate(verbose=False)
    me.update()
    if mat:
        me.materials.append(mat)
    if sm:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


def add_cyl(name, r, depth, loc, rot=(0, 0, 0), mat=None, verts=12, sm=True):
    hz = depth / 2
    vs = [(r * cos(2 * pi * i / verts), r * sin(2 * pi * i / verts), -hz) for i in range(verts)]
    vs += [(r * cos(2 * pi * i / verts), r * sin(2 * pi * i / verts), hz) for i in range(verts)]
    fs = [(i, (i + 1) % verts, verts + (i + 1) % verts, verts + i) for i in range(verts)]
    fs.append(tuple(range(verts - 1, -1, -1)))
    fs.append(tuple(range(verts, verts * 2)))
    ob = _new_obj(name, vs, fs, mat, sm)
    ob.location = loc
    ob.rotation_euler = rot
    return ob


def add_frustum(name, r0, r1, depth, loc, mat=None, verts=12, sm=True):
    """圆台: 底半径 r0, 顶半径 r1"""
    hz = depth / 2
    vs = [(r0 * cos(2 * pi * i / verts), r0 * sin(2 * pi * i / verts), -hz) for i in range(verts)]
    vs += [(r1 * cos(2 * pi * i / verts), r1 * sin(2 * pi * i / verts), hz) for i in range(verts)]
    fs = [(i, (i + 1) % verts, verts + (i + 1) % verts, verts + i) for i in range(verts)]
    fs.append(tuple(range(verts - 1, -1, -1)))
    fs.append(tuple(range(verts, verts * 2)))
    ob = _new_obj(name, vs, fs, mat, sm)
    ob.location = loc
    return ob


def cyl_between(name, p1, p2, r, mat, verts=6, sm=True):
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    ob = add_cyl(name, r, 1.0, tuple((p1 + p2) / 2), (0, 0, 0), mat, verts, sm)
    ob.scale = (1, 1, max(d.length, 1e-4))
    ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    return ob


def add_torus(name, R, tube, loc, rot=(0, 0, 0), mat=None, ms=16, ns=5, scale=(1, 1, 1)):
    vs, fs = [], []
    for i in range(ms):
        a = 2 * pi * i / ms
        for j in range(ns):
            b = 2 * pi * j / ns
            vs.append(((R + tube * cos(b)) * cos(a), (R + tube * cos(b)) * sin(a), tube * sin(b)))
    for i in range(ms):
        i2 = (i + 1) % ms
        for j in range(ns):
            j2 = (j + 1) % ns
            fs.append((i * ns + j, i2 * ns + j, i2 * ns + j2, i * ns + j2))
    ob = _new_obj(name, vs, fs, mat, True)
    ob.location = loc
    ob.rotation_euler = rot
    ob.scale = scale
    return ob


def add_box(name, size, loc, rot=(0, 0, 0), mat=None):
    vs = [(-0.5, -0.5, -0.5), (0.5, -0.5, -0.5), (0.5, 0.5, -0.5), (-0.5, 0.5, -0.5),
          (-0.5, -0.5, 0.5), (0.5, -0.5, 0.5), (0.5, 0.5, 0.5), (-0.5, 0.5, 0.5)]
    fs = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = _new_obj(name, vs, fs, mat, False)
    ob.location = loc
    ob.rotation_euler = rot
    ob.scale = size
    return ob


def add_cone(name, r, depth, loc, mat=None, verts=8, rot=(0, 0, 0)):
    hz = depth / 2
    vs = [(r * cos(2 * pi * i / verts), r * sin(2 * pi * i / verts), -hz) for i in range(verts)] + [(0, 0, hz)]
    fs = [(i, (i + 1) % verts, verts) for i in range(verts)] + [tuple(range(verts - 1, -1, -1))]
    ob = _new_obj(name, vs, fs, mat, True)
    ob.location = loc
    ob.rotation_euler = rot
    return ob


def add_sphere(name, r, loc, mat=None, seg=10, ring=6, scale=(1, 1, 1)):
    vs = [(0, 0, r)]
    for j in range(1, ring):
        phi = pi * j / ring
        sp, cp = sin(phi), cos(phi)
        for i in range(seg):
            th = 2 * pi * i / seg
            vs.append((r * sp * cos(th), r * sp * sin(th), r * cp))
    vs.append((0, 0, -r))
    bot_i = len(vs) - 1
    fs = [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)]
    for j in range(ring - 2):
        row0, row1 = 1 + j * seg, 1 + (j + 1) * seg
        for i in range(seg):
            i2 = (i + 1) % seg
            fs.append((row0 + i, row1 + i, row1 + i2, row0 + i2))
    last = 1 + (ring - 2) * seg
    fs += [(bot_i, last + (i + 1) % seg, last + i) for i in range(seg)]
    ob = _new_obj(name, vs, fs, mat, True)
    ob.location = loc
    ob.scale = scale
    return ob


def add_tag(name, loc, rot, cell, n_cells, w=0.27, h=0.33):
    """行灯名牌: 正 (-Y) 反 (+Y) 两块面, UV 取图集第 cell 格; 背面水平翻转, 从背后看字也是正的"""
    vs = [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2),
          (-w / 2, 0.004, -h / 2), (-w / 2, 0.004, h / 2), (w / 2, 0.004, h / 2), (w / 2, 0.004, -h / 2)]
    fs = [(0, 1, 2, 3), (4, 5, 6, 7)]
    uvs = [[(1, 0), (0, 0), (0, 1), (1, 1)], [(0, 0), (0, 1), (1, 1), (1, 0)]]
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    me.validate(verbose=False)
    me.update()
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        for li, (u, v) in zip(poly.loop_indices, uvs[poly.index]):
            uv.data[li].uv = ((cell + u) / n_cells, v)
    me.materials.append(M["tag"])
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = rot
    ob["tag_cell"] = cell
    return ob


def fwd(elev, az):
    """炮管方向: 高出水平面 elev, 水平方位 az (局部 -Y 为正前方, az > 0 向左 / +X 偏)。
    注意圆柱 / 环的欧拉角是 (90° - elev, 0, az): 绕 X 转 θ 时 +Z 轴变成 (0, -sinθ, cosθ), θ 与仰角互余 (2026-11-29 第一版把两者当成同一个, 90 根管全横躺着)"""
    return Vector((sin(az) * cos(elev), -cos(az) * cos(elev), sin(elev)))


# ----------------------------------------------------------------- 材质 (名字加 GL_ 前缀, 防与园区 / 其它资产串用) ---
def make_mat(name, color, rough=0.5, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if p is None:   # 5.3: use_nodes 不一定自动建节点
        p = nt.nodes.new("ShaderNodeBsdfPrincipled")
        o = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None) or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(p.outputs["BSDF"], o.inputs["Surface"])
    s = sock(p, "Base Color")
    if s:
        s.default_value = (*hex_lin(color)[:3], 1.0)
    s = sock(p, "Metallic")
    if s:
        s.default_value = metal
    s = sock(p, "Roughness")
    if s:
        s.default_value = rough
    if emit:
        s = sock(p, "Emission Color")
        if s:
            s.default_value = hex_lin(emit)
        s = sock(p, "Emission Strength")
        if s:
            s.default_value = strength
    return m


def make_tag_mat():
    """名牌: 图集同时当底色和自发光 —— 夜里纸面微微亮 (0.9), 墨色的字是暗的"""
    m = bpy.data.materials.new("GL_Tag")
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    p = nt.nodes.new("ShaderNodeBsdfPrincipled")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(HERE / "tags.png"), check_existing=True)
    nt.links.new(tex.outputs["Color"], sock(p, "Base Color"))
    nt.links.new(tex.outputs["Color"], sock(p, "Emission Color"))
    sock(p, "Emission Strength").default_value = 0.9
    sock(p, "Roughness").default_value = 0.8
    nt.links.new(p.outputs["BSDF"], out.inputs["Surface"])
    return m


M = {
    "wood": make_mat("GL_Wood", "#7E6040", rough=0.85),          # 比园内默认木色亮一档: 夜园里深色件是纯黑
    "wood_d": make_mat("GL_WoodDark", "#57432E", rough=0.9),
    "wood_l": make_mat("GL_WoodLight", "#9A7A56", rough=0.85),
    "iron": make_mat("GL_Iron", "#555C74", rough=0.6, metal=0.15),
    "metal_d": make_mat("GL_MetalDark", "#3E4458", rough=0.65, metal=0.15),
    "steel": make_mat("GL_Steel", "#7C8698", rough=0.4, metal=0.3),   # 炮管: 电介质为主的亮钢
    "brass": make_mat("GL_Brass", "#B08A3E", rough=0.45, metal=0.3, emit="#C9A227", strength=0.12),
    "stone": make_mat("GL_Stone", "#5E6476", rough=0.85),
    "sand": make_mat("GL_Sandbag", "#8A7A5E", rough=0.95),
    "ivory": make_mat("GL_Ivory", "#D8D2C2", rough=0.6),
    "red": make_mat("GL_Red", "#C43B3B", rough=0.5),
    "button": make_mat("GL_EmitButton", "#E0453A", rough=0.4, emit="#E0453A", strength=0.5),
    "warm": make_mat("GL_EmitWarm", ACC["warm"], emit=ACC["warm"], strength=2.6),     # 灯珠
    "paper": make_mat("GL_Paper", "#F1E4C8", emit="#FFE2B0", strength=1.2),           # 场地点火台的行灯纸面
    "pumpkin": make_mat("GL_Pumpkin", "#C87419", rough=0.7),
    "stem": make_mat("GL_Stem", "#3E5230", rough=0.8),
    "tag": None,
}
for _role, _hx in ACC.items():
    M["acc_" + _role] = make_mat(f"GL_Ring_{_role}", _hx, rough=0.4, emit=_hx, strength=1.25)   # 型别环: 与园内发射架同为柔光 (近景不糊 bloom)
    M["lan_" + _role] = make_mat(f"GL_Lantern_{_role}", _hx, rough=0.8, emit=_hx, strength=1.1)   # 行灯: 第一版 0.8, 近景近黑占比比园内发射架暗一档 → 提到 1.1
M["tag"] = make_tag_mat()


# ----------------------------------------------------------------- 基础构件 ---
def mortar(o, tag, base, elev, az, r, L, acc, slim=False):
    """一根炮管: 管尾中心在 base, 沿 fwd 伸出 L; 管口发光环 (型别色) + 铁箍 + 铜箍 + 引信珠。返回 (管口位置, 方向)"""
    d = fwd(elev, az)
    rot = (pi / 2 - elev, 0, az)   # 见 fwd: 欧拉角与仰角互余
    b = Vector(base)
    o.append(add_cyl(f"{tag}_tube", r, L, tuple(b + d * (L / 2)), rot=rot, mat=M["steel"], verts=14))
    o.append(add_cyl(f"{tag}_lip", r * 1.1, 0.07, tuple(b + d * (L - 0.045)), rot=rot, mat=M["steel"], verts=14))
    o.append(add_torus(f"{tag}_ring", r * 0.8, 0.028 if not slim else 0.02, tuple(b + d * (L - 0.005)), rot=rot, mat=acc))
    for k, t in enumerate((0.3,) if slim else (0.28, 0.6)):
        o.append(add_torus(f"{tag}_band{k}", r * 1.05, 0.018, tuple(b + d * (L * t)), rot=rot, mat=M["metal_d"]))
    o.append(add_torus(f"{tag}_brass", r * 1.05, 0.014, tuple(b + d * (L * 0.84)), rot=rot, mat=M["brass"]))
    o.append(add_sphere(f"{tag}_fuse", r * 0.2, tuple(b - d * (r * 0.25)), mat=M["warm"], seg=6, ring=4))
    return b + d * L, d


def timber(o, name, p1, p2, w, mat, h=None):
    """方木: 截面 w x h, 从 p1 到 p2"""
    p1, p2 = Vector(p1), Vector(p2)
    ob = add_box(name, (w, h or w, (p2 - p1).length), tuple((p1 + p2) / 2), mat=mat)
    ob.rotation_euler = (p2 - p1).to_track_quat("Z", "Y").to_euler()
    o.append(ob)
    return ob


def lantern(o, tag, pos, r, mat, drop=0.2):
    """吊灯: 链 + 纸灯 (略长圆) + 上下帽。返回灯心"""
    p = Vector(pos)
    if drop > 0:
        o.append(cyl_between(f"{tag}_chain", p, p - Vector((0, 0, drop)), 0.01, M["iron"], verts=5))
    c = p - Vector((0, 0, drop + r * 1.2))
    o.append(add_sphere(f"{tag}_body", r, tuple(c), mat=mat, seg=12, ring=7, scale=(1, 1, 1.25)))
    o.append(add_cone(f"{tag}_capT", r * 0.7, 0.07, tuple(c + Vector((0, 0, r * 1.32))), mat=M["metal_d"], verts=10))
    o.append(add_cyl(f"{tag}_capB", r * 0.45, 0.03, tuple(c - Vector((0, 0, r * 1.28))), mat=M["metal_d"], verts=10))
    return c


def firebox(o, tag, x, y, yaw=0.0):
    """家族基因: 点火箱 + 红蘑菇钮 + 推杆 (照抄 park_env._lw_firebox; 钮在朝 -Y 的一面)"""
    ox, oy = 0.1 * sin(yaw), -0.1 * cos(yaw)
    o.append(add_box(f"{tag}_FBbody", (0.42, 0.3, 0.3), (x, y, 0.15), rot=(0, 0, yaw), mat=M["wood_d"]))
    o.append(add_box(f"{tag}_FBlip", (0.46, 0.34, 0.04), (x, y, 0.31), rot=(0, 0, yaw), mat=M["wood"]))
    o.append(add_cyl(f"{tag}_FBbtn", 0.06, 0.05, (x + ox, y + oy, 0.355), mat=M["red"], verts=10))
    o.append(add_sphere(f"{tag}_FBcap", 0.055, (x + ox, y + oy, 0.385), mat=M["red"], seg=8, ring=5))
    o.append(cyl_between(f"{tag}_FBlever", (x + 0.16 * cos(yaw) + ox, y + 0.16 * sin(yaw) + oy * 0.5, 0.3),
                         (x + 0.26 * cos(yaw) + ox * 1.2, y + 0.26 * sin(yaw) + oy * 0.6, 0.5), 0.014, M["iron"], verts=5))


def post(o, tag, xy, h, role, cell, arm=0.36):
    """行灯柱: 石础 + 木柱 + 悬臂 (朝 +X = 路那一侧) + 行灯 (花型色纸面) + 名牌 (面朝 +X)。返回灯心"""
    x, y = xy
    o.append(add_cyl(f"{tag}_base", 0.15, 0.22, (x, y, 0.11), mat=M["stone"], verts=8))
    o.append(add_cyl(f"{tag}_pole", 0.045, h, (x, y, h / 2), mat=M["wood_d"], verts=8))
    o.append(add_sphere(f"{tag}_finial", 0.05, (x, y, h + 0.03), mat=M["warm"], seg=6, ring=4))
    lx, lz = x + arm, h - 0.1
    o.append(cyl_between(f"{tag}_arm", (x, y, lz), (lx, y, lz), 0.022, M["iron"], verts=6))
    o.append(cyl_between(f"{tag}_brace", (x, y, h - 0.45), (x + arm * 0.6, y, lz), 0.012, M["iron"], verts=5))
    c = lantern(o, tag, (lx, y, lz), 0.15, M["lan_" + role], drop=0.2)
    o.append(add_box(f"{tag}_tagBack", (0.02, 0.33, 0.39), (lx - 0.012, y, c.z - 0.43), mat=M["wood_d"]))
    o.append(cyl_between(f"{tag}_tagWire", (lx, y, c.z - 0.19), (lx, y, c.z - 0.25), 0.006, M["iron"], verts=4))
    o.append(add_tag(f"{tag}_tag", (lx, y, c.z - 0.43), (0, 0, pi / 2), cell, len(TAGS)))
    return c


def bulbs(o, tag, p1, p2, n, alt):
    """灯串: 一根细杆, 上面交替挂暖白 / 型别色的灯珠"""
    p1, p2 = Vector(p1), Vector(p2)
    o.append(cyl_between(f"{tag}_wire", p1, p2, 0.006, M["iron"], verts=4))
    for k in range(n):
        p = p1.lerp(p2, (k + 0.5) / n)
        o.append(add_sphere(f"{tag}_b{k}", 0.035, (p.x, p.y, p.z - 0.055), mat=M["warm"] if k % 2 == 0 else alt, seg=6, ring=4))


def crate(o, tag, x, y, yaw, tip):
    """弹药箱: 箱体 + 三颗露头的弹 (型别色尖)"""
    o.append(add_box(f"{tag}_box", (0.5, 0.46, 0.34), (x, y, 0.17), rot=(0, 0, yaw), mat=M["wood_d"]))
    o.append(add_box(f"{tag}_lip", (0.54, 0.5, 0.04), (x, y, 0.36), rot=(0, 0, yaw), mat=M["wood"]))
    for k, dy in enumerate((-0.13, 0.0, 0.13)):
        px, py = x - dy * sin(yaw), y + dy * cos(yaw)
        o.append(add_cyl(f"{tag}_shell{k}", 0.06, 0.16, (px + 0.04 * k - 0.04, py, 0.43), rot=(radians(-10), 0, 0), mat=M["steel"], verts=8))
        o.append(add_cone(f"{tag}_tip{k}", 0.06, 0.11, (px + 0.04 * k - 0.04, py + 0.012, 0.565), mat=tip, verts=8))


def barrel(o, tag, x, y, r, h):
    o.append(add_cyl(f"{tag}_body", r, h, (x, y, h / 2), mat=M["wood_d"], verts=12))
    o.append(add_torus(f"{tag}_hoop", r * 1.02, 0.016, (x, y, h * 0.75), mat=M["iron"]))
    o.append(add_torus(f"{tag}_hoop2", r * 1.02, 0.016, (x, y, h * 0.25), mat=M["iron"]))


def sandbags(o, tag, x, y, yaw, n):
    for k in range(n):
        px, py = x - (k - (n - 1) / 2) * 0.46 * sin(yaw), y + (k - (n - 1) / 2) * 0.46 * cos(yaw)
        o.append(add_box(f"{tag}_{k}", (0.5, 0.3, 0.17), (px, py, 0.085), rot=(0, 0, yaw + (0.12 if k % 2 else -0.1)), mat=M["sand"]))


def pumpkin(o, tag, x, y, z, s=1.0):
    o.append(add_sphere(f"{tag}_body", 0.2 * s, (x, y, z + 0.16 * s), mat=M["pumpkin"], seg=10, ring=6, scale=(1, 0.85, 0.78)))
    o.append(add_cyl(f"{tag}_stem", 0.025 * s, 0.09 * s, (x, y, z + 0.36 * s), mat=M["stem"], verts=6))


# ----------------------------------------------------------------- 型号 (局部坐标: -Y = 炮口正前方, +X = 左手边; 返回 (部件, 管)) ---
# 管 = (花型角色, 管口位置, 管轴方向)。方位角 a > 0 向左偏, 世界方位 = 单元朝向 - a。
def b_kiku(tag):
    """菊砲: 石座 + 木甲板上的大臼炮 (巨菊), 两根斜撑; 木桶里的两根副炮 (芯 / 牡丹·金菊); 行灯柱; 点火箱"""
    o, tubes = [], []
    o.append(add_cyl(f"{tag}_plinth", 1.95, 0.5, (0, 0.15, 0.25), mat=M["stone"], verts=6))
    o.append(add_cyl(f"{tag}_slab", 2.02, 0.08, (0, 0.15, 0.54), mat=M["metal_d"], verts=6))
    o.append(add_box(f"{tag}_deck", (3.3, 1.7, 0.12), (0, 0.15, 0.64), mat=M["wood_d"]))
    base = Vector((-0.95, 0.30, 1.04))
    o.append(add_box(f"{tag}_saddle", (0.9, 1.0, 0.42), (-0.95, 0.30, 0.91), mat=M["wood_d"]))
    o.append(add_box(f"{tag}_saddleTop", (0.98, 1.06, 0.05), (-0.95, 0.30, 1.145), mat=M["wood"]))
    tubes.append(("kiku", *mortar(o, f"{tag}_kiku", base, radians(80), 0.0, 0.32, 2.0, M["acc_kiku"])))
    for sx in (-1, 1):
        timber(o, f"{tag}_strut{sx}", (-0.95 + sx * 0.64, -0.5, 0.7), (-0.95 + sx * 0.36, 0.1, 2.15), 0.09, M["wood"])
    o.append(cyl_between(f"{tag}_brace", (-1.43, -0.19, 1.45), (-0.47, -0.19, 1.45), 0.04, M["iron"], verts=6))
    for i, (x, role) in enumerate(((0.0, "pistil"), (0.95, "peony"))):
        o.append(add_cyl(f"{tag}_bucket{i}", 0.33, 0.62, (x, 0.30, 0.95), mat=M["wood"], verts=12))
        for zz in (0.72, 1.18):
            o.append(add_torus(f"{tag}_hoop{i}{int(zz * 100)}", 0.335, 0.018, (x, 0.30, zz), mat=M["iron"]))
        tubes.append((role, *mortar(o, f"{tag}_{role}", (x, 0.30, 0.80), radians(80), 0.0, 0.15, 1.35, M["acc_" + role])))
    for sx in (-1.65, 1.65):   # 甲板前缘的挂灯小钩
        o.append(cyl_between(f"{tag}_hook{sx}", (sx, -0.7, 0.7), (sx, -0.85, 0.7), 0.012, M["iron"], verts=4))
    bulbs(o, f"{tag}_str", (-1.65, -0.85, 0.66), (1.65, -0.85, 0.66), 9, M["acc_kiku"])
    post(o, tag, (1.6, 0.95), 3.5, "kiku", TAGS.index("菊"), arm=0.42)
    firebox(o, tag, -2.15, -0.95, radians(150))
    sandbags(o, f"{tag}_sb", 1.5, -0.5, 0.0, 2)
    crate(o, f"{tag}_crate", -1.5, 0.95, radians(20), M["acc_pistil"])
    pumpkin(o, tag, 0.45, 0.95, 0.70)
    return o, tubes


def b_ring(tag):
    """小菊筒: 石板上的木桶单管"""
    o, tubes = [], []
    o.append(add_cyl(f"{tag}_slab", 0.6, 0.14, (0, 0.04, 0.07), mat=M["stone"], verts=6))
    o.append(add_cyl(f"{tag}_bucket", 0.26, 0.52, (0, 0.08, 0.40), mat=M["wood"], verts=12))
    for zz in (0.22, 0.58):
        o.append(add_torus(f"{tag}_hoop{int(zz * 100)}", 0.265, 0.016, (0, 0.08, zz), mat=M["iron"]))
    mz, md = mortar(o, f"{tag}_tube", (0, 0.08, 0.44), radians(62), 0.0, 0.11, 0.95, M["acc_ring"], slim=True)
    tubes.append(("ring", mz, md))
    for sx in (-1, 1):
        o.append(cyl_between(f"{tag}_stay{sx}", (sx * 0.45, -0.22, 0.14), tuple(Vector((0, 0.08, 0.44)) + md * 0.5 + Vector((sx * 0.13, 0, 0))), 0.014, M["iron"], verts=5))
    post(o, tag, (0.66, 0.5), 2.1, "ring", TAGS.index("小菊"), arm=0.34)
    firebox(o, tag, -0.78, -0.25, radians(150))
    return o, tubes


def b_kamuro(tag):
    """滝架: 雪橇排架 + 鞍座上的五根臼炮 (扇开 40°), 每根一根后撑; 桶 / 灯串 / 行灯柱 / 点火箱"""
    o, tubes = [], []
    for sx in (-1, 1):
        o.append(add_box(f"{tag}_runner{sx}", (0.14, 2.5, 0.12), (sx * 1.65, 0.2, 0.06), mat=M["wood_d"]))
    for y in (-0.8, 0.15, 0.85, 1.25):
        o.append(add_box(f"{tag}_plank{int((y + 2) * 100)}", (3.7, 0.24, 0.06), (0, y, 0.15), mat=M["wood"]))
    for i, x in enumerate((-1.4, -0.7, 0.0, 0.7, 1.4)):
        az = radians(-20 + 10 * i)
        base = Vector((x, 0.25, 0.48))
        o.append(add_box(f"{tag}_saddle{i}", (0.56, 0.72, 0.28), (x, 0.25, 0.32), rot=(0, 0, az), mat=M["wood_d"]))
        mz, md = mortar(o, f"{tag}_m{i}", base, radians(72), az, 0.20, 1.35, M["acc_kamuro"])
        tubes.append(("kamuro", mz, md))
        back = Vector((-sin(az), cos(az), 0))
        timber(o, f"{tag}_prop{i}", base + back * 0.62 - Vector((0, 0, 0.3)), base + md * 0.85 - Vector((0, 0, 0.19)), 0.06, M["wood"])
    bulbs(o, f"{tag}_str", (-1.8, -0.95, 0.26), (1.8, -0.95, 0.26), 11, M["acc_kamuro"])
    post(o, tag, (2.1, 0.95), 2.7, "kamuro", TAGS.index("滝"), arm=0.4)
    firebox(o, tag, -2.15, -0.5, radians(165))
    barrel(o, f"{tag}_b1", 2.05, -0.8, 0.26, 0.52)
    barrel(o, f"{tag}_b2", 1.7, -1.0, 0.22, 0.44)
    return o, tubes


def b_yanagi(tag, azs):
    """柳架: 前轴 (A 字架) 上挂八根细管的扇形长排架, 后栏; 前缘灯串; 行灯柱; 点火箱"""
    o, tubes = [], []
    for y in (-0.15, 0.95):
        o.append(add_box(f"{tag}_rail{int((y + 2) * 100)}", (3.9, 0.14, 0.12), (0, y, 0.06), mat=M["wood_d"]))
    for x in (-1.85, 0.0, 1.85):
        o.append(add_box(f"{tag}_tie{int((x + 2) * 100)}", (0.14, 1.24, 0.08), (x, 0.4, 0.16), mat=M["wood"]))
    for sx in (-1.75, 1.75):
        timber(o, f"{tag}_legF{sx}", (sx, -0.55, 0.1), (sx, -0.15, 0.8), 0.08, M["wood"])
        timber(o, f"{tag}_legB{sx}", (sx, 0.6, 0.1), (sx, -0.15, 0.8), 0.08, M["wood"])
        o.append(add_box(f"{tag}_bp{sx}", (0.1, 0.1, 0.34), (sx, 0.82, 0.25), mat=M["wood_d"]))
    o.append(add_box(f"{tag}_backRail", (3.9, 0.09, 0.07), (0, 0.82, 0.45), mat=M["wood"]))
    o.append(cyl_between(f"{tag}_axle", (-1.95, -0.15, 0.8), (1.95, -0.15, 0.8), 0.035, M["iron"], verts=8))
    for i, x in enumerate((1.4, 1.0, 0.6, 0.2, -0.2, -0.6, -1.0, -1.4)):
        az = radians(azs[i]); piv = Vector((x, -0.15, 0.8)); d = fwd(radians(60), az)
        o.append(add_box(f"{tag}_piv{i}", (0.13, 0.2, 0.16), (x, -0.15, 0.8), rot=(0, 0, az), mat=M["metal_d"]))
        mz, md = mortar(o, f"{tag}_t{i}", piv - d * 0.16, radians(60), az, 0.085, 0.95, M["acc_yanagi"], slim=True)
        tubes.append(("yanagi", mz, md))
    bulbs(o, f"{tag}_str", (-1.9, -0.15, 0.22), (1.9, -0.15, 0.22), 13, M["acc_yanagi"])
    post(o, tag, (2.2, 0.95), 2.5, "yanagi", TAGS.index("柳"), arm=0.42)
    firebox(o, tag, -2.2, 0.8, radians(200))
    return o, tubes


def b_brush(tag, azs):
    """椰架: A 字木架 + 前轴上七管, 横撑灯串, 弹药箱 (金尖), 南瓜, 行灯柱, 点火箱"""
    o, tubes = [], []
    for sx in (-1.05, 1.05):
        o.append(add_box(f"{tag}_runner{sx}", (0.14, 2.5, 0.1), (sx, 0.05, 0.05), mat=M["wood_d"]))
    for k in range(5):
        o.append(add_box(f"{tag}_plank{k}", (2.3, 0.2, 0.05), (0, -0.66 + k * 0.36, 0.125), mat=M["wood"]))
    for sx in (-1.5, 1.5):
        timber(o, f"{tag}_legF{sx}", (sx, -0.78, 0.15), (sx * 0.78, -0.1, 1.38), 0.07, M["wood"])
        timber(o, f"{tag}_legB{sx}", (sx, 0.8, 0.15), (sx * 0.78, -0.1, 1.38), 0.07, M["wood"])
    for sx in (-1.0, 1.0):
        o.append(cyl_between(f"{tag}_brace{sx}", (sx * 0.5, -0.75, 0.62), (sx * 0.5, 0.77, 0.62), 0.03, M["iron"], verts=6))
    o.append(cyl_between(f"{tag}_axle", (-1.55, -0.1, 1.38), (1.55, -0.1, 1.38), 0.04, M["iron"], verts=8))
    for i, x in enumerate((1.35, 0.9, 0.45, 0.0, -0.45, -0.9, -1.35)):
        az = radians(azs[i]); piv = Vector((x, -0.1, 1.38)); d = fwd(radians(52), az)
        o.append(add_box(f"{tag}_piv{i}", (0.14, 0.2, 0.16), (x, -0.1, 1.38), rot=(0, 0, az), mat=M["metal_d"]))
        mz, md = mortar(o, f"{tag}_t{i}", piv - d * 0.2, radians(52), az, 0.095, 1.1, M["acc_brush"], slim=True)
        tubes.append(("brush", mz, md))
    for k in range(4):
        bx = -0.66 + 1.32 * (k + 0.5) / 4
        o.append(cyl_between(f"{tag}_bw{k}", (-0.5, -0.75, 0.66), (bx, -0.75, 0.6), 0.006, M["iron"], verts=4))
        o.append(add_sphere(f"{tag}_bulb{k}", 0.04, (bx, -0.75, 0.565), mat=M["warm"] if k % 2 == 0 else M["acc_brush"], seg=6, ring=4))
    post(o, tag, (1.8, 0.95), 2.4, "brush", TAGS.index("椰"), arm=0.38)
    firebox(o, tag, 1.15, 0.85, radians(-20))
    crate(o, f"{tag}_crate", -1.15, 0.7, radians(8), M["acc_brush"])
    pumpkin(o, tag, -0.45, 0.95, 0.15)
    return o, tubes


def b_srain(tag, azs):
    """雨架: 轻木 X 字架 + 横杆上六根细管, 杆下挂七颗水滴 (天蓝), 行灯柱, 点火箱"""
    o, tubes = [], []
    for sx in (-1.55, 1.55):
        timber(o, f"{tag}_xF{sx}", (sx, -0.6, 0.06), (sx, 0.1, 1.3), 0.05, M["wood_l"])
        timber(o, f"{tag}_xB{sx}", (sx, 0.75, 0.06), (sx, 0.1, 1.3), 0.05, M["wood_l"])
    o.append(cyl_between(f"{tag}_bar", (-1.7, 0.1, 1.3), (1.7, 0.1, 1.3), 0.03, M["wood_l"], verts=8))
    for i, x in enumerate((1.25, 0.75, 0.25, -0.25, -0.75, -1.25)):
        az = radians(azs[i]); piv = Vector((x, 0.1, 1.3)); d = fwd(radians(58), az)
        mz, md = mortar(o, f"{tag}_t{i}", piv - d * 0.16, radians(58), az, 0.065, 0.9, M["acc_srain"], slim=True)
        tubes.append(("srain", mz, md))
    for k in range(7):
        x = -1.5 + k * 0.5
        o.append(cyl_between(f"{tag}_dropChain{k}", (x, 0.1, 1.3), (x, 0.1, 1.14), 0.006, M["iron"], verts=4))
        o.append(add_cone(f"{tag}_drop{k}", 0.045, 0.13, (x, 0.1, 1.075), mat=M["acc_srain"], verts=8, rot=(pi, 0, 0)))
    post(o, tag, (1.9, 0.85), 2.2, "srain", TAGS.index("雨"), arm=0.36)
    firebox(o, tag, -1.8, 0.6, radians(200))
    return o, tubes


def b_reds(tag, azs):
    """紅架: 木箱排架三管, 前角两盏红灯, 行灯柱, 点火箱"""
    o, tubes = [], []
    o.append(add_box(f"{tag}_box", (2.0, 1.15, 0.62), (0, 0.2, 0.31), mat=M["wood_d"]))
    for y in (-0.38, 0.78):
        for zz in (0.14, 0.34, 0.54):
            o.append(add_box(f"{tag}_bd{int((y + 2) * 100)}{int(zz * 100)}", (2.04, 0.04, 0.15), (0, y, zz), mat=M["wood"]))
    for sx in (-1.02, 1.02):
        for zz in (0.14, 0.34, 0.54):
            o.append(add_box(f"{tag}_bs{int((sx + 2) * 100)}{int(zz * 100)}", (0.04, 1.16, 0.15), (sx, 0.2, zz), mat=M["wood"]))
    o.append(add_box(f"{tag}_lid", (2.08, 1.2, 0.05), (0, 0.2, 0.645), mat=M["wood"]))
    for i, x in enumerate((0.68, 0.0, -0.68)):
        tubes.append(("reds", *mortar(o, f"{tag}_t{i}", Vector((x, -0.02, 0.42)), radians(48), radians(azs[i]), 0.10, 0.95, M["acc_reds"], slim=True)))
    for sx in (-0.9, 0.9):   # 前角: 铁杆挑一盏红灯
        o.append(cyl_between(f"{tag}_rod{sx}", (sx, -0.5, 0.67), (sx, -0.5, 1.5), 0.014, M["iron"], verts=5))
        lantern(o, f"{tag}_lan{sx}", (sx, -0.5, 1.5), 0.11, M["lan_reds"], drop=0.2)
    post(o, tag, (1.35, 0.8), 2.0, "reds", TAGS.index("紅"), arm=0.36)
    firebox(o, tag, -1.5, 0.2, radians(250))
    return o, tubes


def b_wflash(tag, azs):
    """閃架: 木箱上四根短管, 后栏四颗白玻璃球 (闪星的样子), 行灯柱, 点火箱"""
    o, tubes = [], []
    o.append(add_box(f"{tag}_crate", (2.0, 0.95, 0.72), (0, 0.15, 0.36), mat=M["wood_d"]))
    for zz in (0.16, 0.36, 0.56):
        o.append(add_box(f"{tag}_slat{int(zz * 100)}", (2.04, 0.98, 0.14), (0, 0.15, zz), mat=M["wood"]))
    for sx in (-1.0, 1.0):
        for sy in (-0.32, 0.62):
            o.append(add_box(f"{tag}_corner{int((sx + 2) * 100)}{int((sy + 2) * 100)}", (0.08, 0.08, 0.76), (sx, sy, 0.38), mat=M["iron"]))
    for i, x in enumerate((0.72, 0.24, -0.24, -0.72)):
        tubes.append(("wflash", *mortar(o, f"{tag}_t{i}", Vector((x, 0.1, 0.5)), radians(50), radians(azs[i]), 0.115, 0.75, M["acc_wflash"], slim=True)))
    for sx in (-0.9, 0.9):
        o.append(add_cyl(f"{tag}_rp{sx}", 0.022, 1.1, (sx, 0.62, 0.55), mat=M["iron"], verts=6))
    o.append(cyl_between(f"{tag}_rbar", (-0.95, 0.62, 1.08), (0.95, 0.62, 1.08), 0.014, M["iron"], verts=5))
    for k in range(4):
        o.append(add_sphere(f"{tag}_globe{k}", 0.065, (-0.66 + k * 0.44, 0.62, 1.0), mat=M["warm"], seg=8, ring=5))
    post(o, tag, (1.4, 0.6), 2.1, "wflash", TAGS.index("閃"), arm=0.36)
    firebox(o, tag, -1.4, -0.15, radians(250))
    return o, tubes


def b_fan(tag):
    """噴筒: 石板上的锥形喷泉筒"""
    o = []
    o.append(add_cyl(f"{tag}_slab", 0.44, 0.1, (0, 0, 0.05), mat=M["stone"], verts=6))
    o.append(add_frustum(f"{tag}_body", 0.2, 0.07, 0.5, (0, 0, 0.35), mat=M["ivory"], verts=14))
    o.append(add_torus(f"{tag}_band", 0.165, 0.014, (0, 0, 0.42), mat=M["brass"]))
    o.append(add_cyl(f"{tag}_neck", 0.055, 0.08, (0, 0, 0.64), mat=M["metal_d"], verts=10))
    o.append(add_torus(f"{tag}_ring", 0.058, 0.014, (0, 0, 0.675), mat=M["acc_kiku"]))
    return o


def b_geyser(tag):
    """泉筒: 三脚架上的高喷筒"""
    o = []
    o.append(add_cyl(f"{tag}_slab", 0.4, 0.08, (0, 0, 0.04), mat=M["stone"], verts=6))
    o.append(add_cyl(f"{tag}_tube", 0.125, 1.0, (0, 0, 0.6), mat=M["steel"], verts=12))
    o.append(add_torus(f"{tag}_ring", 0.1, 0.02, (0, 0, 1.095), mat=M["acc_kamuro"]))
    for zz in (0.42, 0.86):
        o.append(add_torus(f"{tag}_band{int(zz * 100)}", 0.13, 0.016, (0, 0, zz), mat=M["metal_d"]))
    o.append(add_torus(f"{tag}_brass", 0.13, 0.014, (0, 0, 0.96), mat=M["brass"]))
    for k in range(3):
        a = k * 2 * pi / 3 + 0.5
        o.append(cyl_between(f"{tag}_leg{k}", (0.34 * cos(a), 0.34 * sin(a), 0.08), (0.13 * cos(a), 0.13 * sin(a), 0.62), 0.02, M["iron"], verts=6))
    o.append(add_torus(f"{tag}_collar", 0.135, 0.016, (0, 0, 0.62), mat=M["iron"]))
    return o


def b_console(tag):
    """点火台: 石础 + 木台身 + 斜面操作台 + 铜牌 + 红蘑菇钮; 侧面行灯柱 (名牌「花火」); 背沿灯串。正面 (-Y) 朝操作的人"""
    o = []
    a = radians(22)
    n = Vector((0, -sin(a), cos(a)))
    o.append(add_box(f"{tag}_base", (0.86, 0.6, 0.12), (0, 0, 0.06), mat=M["stone"]))
    o.append(add_box(f"{tag}_body", (0.7, 0.48, 0.9), (0, 0, 0.57), mat=M["wood_d"]))
    for sx in (-0.31, 0.31):
        o.append(add_box(f"{tag}_trim{sx}", (0.06, 0.5, 0.9), (sx, 0, 0.57), mat=M["wood"]))
    o.append(add_box(f"{tag}_top", (0.78, 0.54, 0.06), (0, -0.02, 1.05), rot=(a, 0, 0), mat=M["wood"]))
    pl = Vector((0, -0.02, 1.05)) + Vector((0, cos(a), sin(a))) * -0.08 + n * 0.037
    o.append(add_box(f"{tag}_plate", (0.34, 0.24, 0.012), tuple(pl), rot=(a, 0, 0), mat=M["brass"]))
    pb = Vector((0, -0.02, 1.05)) + Vector((0, cos(a), sin(a))) * 0.1 + n * 0.03
    o.append(add_cyl(f"{tag}_btn", 0.075, 0.04, tuple(pb), rot=(a, 0, 0), mat=M["metal_d"], verts=12))
    o.append(add_sphere(f"{tag}_cap", 0.085, tuple(pb + n * 0.035), mat=M["button"], seg=12, ring=6, scale=(1, 1, 0.7)))
    post(o, tag, (0.74, 0.14), 2.0, "warm", TAGS.index("花火"), arm=0.36)
    bulbs(o, f"{tag}_str", (-0.36, 0.2, 1.04), (0.36, 0.2, 1.04), 5, M["warm"])
    return o


def b_sitelamp(tag):
    """场地灯柱: 4 米行灯柱 (清单里在灯心给一盏真实的点光)。返回 (部件, 灯心)"""
    o = []
    o.append(add_cyl(f"{tag}_base", 0.3, 0.4, (0, 0, 0.2), mat=M["stone"], verts=8))
    o.append(add_cyl(f"{tag}_pole", 0.07, 4.0, (0, 0, 2.4), mat=M["wood_d"], verts=8))
    o.append(add_torus(f"{tag}_collar", 0.085, 0.016, (0, 0, 3.7), mat=M["iron"]))
    c = lantern(o, tag, (0, 0, 4.36), 0.24, M["paper"], drop=0.0)
    o.append(add_cone(f"{tag}_roof", 0.34, 0.22, (0, 0, 4.66), mat=M["metal_d"], verts=8))
    o.append(add_sphere(f"{tag}_finial", 0.04, (0, 0, 4.8), mat=M["warm"], seg=6, ring=4))
    return o, []   # 灯心固定在 (0, 0, 4.07): 清单里的点光直接用这个数


# ----------------------------------------------------------------- 场地 (东翼; 西翼整组镜像) ---
# (型号, 构造函数, app x, app z, 朝向° (自北向东), 管的局部方位角表, 碰撞圆半径)
SITE = [
    ("K", b_kiku, 10.9, 104.0, 25, None, 2.05),
    ("R", b_ring, 7.2, 108.0, 15, None, 0.75),
    ("KA", b_kamuro, 9.5, 112.0, 10, None, 2.15),
    ("H", b_brush, 9.0, 116.0, -1, [27, 18, 9, 0, -9, -18, -27], 1.9),
    ("Y2", b_yanagi, 18.0, 110.0, -5, [35, 25, 15, 5, -5, -15, -25, -35], 2.25),
    ("S", b_wflash, 21.0, 122.0, -15, [15, 5, -5, -15], 1.3),
    ("Y1", b_yanagi, 12.0, 124.0, -6, [28, 20, 12, 4, -4, -12, -20, -28], 2.25),
    ("U", b_srain, 15.0, 130.0, 1, [25, 15, 5, -5, -15, -25], 1.85),
    ("A", b_reds, 9.5, 133.0, 0, [20, 0, -20], 1.3),
]
FANS = [(5.5, 118.0), (10.5, 118.0), (15.5, 118.0), (20.5, 118.0)]          # 地面喷泉 (开场一排, 主路每侧 4 个)
GEYSERS = [(6.2, 115.0), (-6.2, 128.0), (-6.2, 116.0)]                       # 地面金喷泉
SITELAMPS = [(6.8, 100.5), (23.5, 127.5)]                                    # 场地灯柱 (每翼两根)
# 点火台: 大门里侧 (正面朝东 = 朝主路) / 缠魂塔环廊。环廊是 3.34–5.6m 的窄环带 (走道 2.26m): 南侧正中有一条朝南的长椅 (看门口这场的位置),
# 点火台放在长椅东侧、贴内侧栏杆 (半径 3.8m, 方位 68° = 南偏东), 操作面朝外 —— 人站在它和外侧栏杆之间按 F, 抬眼就是发射阵; 外侧留出 1.15m 的环路
# (第一版摆在半径 4.2m 的正南方: 压在长椅前沿上, 还把环路挤得不足一人宽 —— 验收 D0 的真键走线 + 俯视图查出来的)
CONSOLES = [("gate", -3.2, 141.0, 0.0, 90), ("tower", 18.924, -26.976, 40.0, 158)]
SMALL = {"F": "fan", "G": "geyser"}                                          # 小件的类型 (按 id 首字母)


def place(uid, builder, x, z_app, yaw_deg, azs, mirror, z0=0.0):
    psi = radians(yaw_deg)
    anchor = bpy.data.objects.new(f"GL_{uid}_anchor", None)
    col.objects.link(anchor)
    anchor.location = (x, -z_app, z0)
    anchor.rotation_euler = (0.0, 0.0, pi - psi)   # 本地 -Y (炮口 / 正面) 转到发射方向
    res = builder(f"GL_{uid}", azs) if azs is not None else builder(f"GL_{uid}")
    parts, tubes = res if isinstance(res, tuple) else (res, [])
    for ob in parts:
        ob.parent = anchor
        if mirror:
            ob["gl_mirror"] = True
    return anchor, tubes if isinstance(res, tuple) else []


placed = []   # (锚点, 管, mirror, 西翼时的锚点世界朝向不变 —— 镜像在合并时做)
for side, mirror in (("E", False), ("W", True)):
    for key, builder, x, z, yaw, azs, rad in SITE:
        placed.append((f"{key}_{side}", *place(f"{key}_{side}", builder, x, z, yaw, azs, mirror), mirror, rad, "unit"))
    for i, (x, z) in enumerate(FANS):
        placed.append((f"F{i + 1}_{side}", *place(f"F{i + 1}_{side}", b_fan, x, z, 0, None, mirror), mirror, SMALL["F"][1], "fan"))
    for i, (x, z) in enumerate(GEYSERS):
        placed.append((f"G{i + 1}_{side}", *place(f"G{i + 1}_{side}", b_geyser, x, z, 0, None, mirror), mirror, SMALL["G"][1], "geyser"))
    for i, (x, z) in enumerate(SITELAMPS):
        placed.append((f"L{i + 1}_{side}", *place(f"L{i + 1}_{side}", b_sitelamp, x, z, 0, None, mirror), mirror, 0.35, "lamp"))
for cid, x, z, y0, yaw in CONSOLES:
    placed.append((f"C_{cid}", *place(f"C_{cid}", b_console, x, z, yaw, None, False, y0), False, 0.55, "console"))

bpy.context.view_layer.update()   # 父子变换要过一次依赖图, matrix_world 才是位姿后的值

# ----------------------------------------------------------------- 管口清单 (app 坐标) ---
def to_app(p, mirror):
    return [round(p.x * (-1 if mirror else 1), 4), round(p.z, 4), round(-p.y, 4)]


tubes_out, units_out, circles, lights = [], [], [], []
for uid, anchor, tubes, mirror, rad, kind in placed:
    mw = anchor.matrix_world
    rot = mw.to_3x3()
    for k, (role, mz, md) in enumerate(tubes):
        tubes_out.append({"id": f"{uid}_{role}{k}", "unit": uid, "role": role, "muzzle": to_app(mw @ mz, mirror), "axis": to_app((rot @ md).normalized(), mirror)})
    cx, cy = mw.translation.x, mw.translation.y
    units_out.append({"id": uid, "kind": kind, "x": round(cx * (-1 if mirror else 1), 3), "z": round(-cy, 3), "r": rad})
    c = {"x": round(cx * (-1 if mirror else 1), 3), "z": round(-cy, 3), "r": rad}
    band = uid.startswith("C_tower")
    if band:
        c["y0"], c["y1"] = 39.6, 42.2   # 环廊上的点火台: 只在脚底落在环廊这一层时才推挤 (同 colliders_tower.json 的高度带圆)
    circles.append(c)
    if kind == "console":   # 点火台旁边那根行灯柱 (悬臂在本地 +X 一侧 1.1m 处): 一颗小圆
        pp = mw @ Vector((1.1, 0.14, 0))
        pc = {"x": round(pp.x, 3), "z": round(-pp.y, 3), "r": 0.2}
        if band:
            pc["y0"], pc["y1"] = 39.6, 42.2
        circles.append(pc)
    if kind == "lamp":   # 场地灯柱: 灯心一盏暖光点光 (清单灯, 跟「园区清单灯」设置)
        lc = mw @ Vector((0, 0, 4.07))
        lights.append({"x": round(lc.x * (-1 if mirror else 1), 3), "y": round(lc.z, 3), "z": round(-lc.y, 3), "color": "#FFD9A8",
                       "intensity": 55, "distance": 28, "decay": 2, "tag": f"GL_{uid}", "key": "parkLampLight"})   # 与大门门灯同量级 (第一版 26 cd 偏暗)
    if kind == "console" and uid == "C_gate":   # 大门点火台: 行灯下一盏小光, 照得见红钮 (环廊本来有照明, 塔顶那座不另加灯)
        lc = mw @ Vector((0.74 + 0.36, 0.14, 2.0 - 0.1 - 0.2 - 0.18))
        lights.append({"x": round(lc.x, 3), "y": round(lc.z, 3), "z": round(-lc.y, 3), "color": "#FFE2B0", "intensity": 7, "distance": 8, "decay": 2,
                       "tag": f"GL_{uid}", "key": "parkLampLight"})

# ----------------------------------------------------------------- 按材质合并 (bpy.data 直合, 世界坐标; 西翼关于 x = 0 镜像 + 翻面序, 名牌 UV 同步翻转) ---
groups, n_parts = {}, 0
for ob in list(bpy.context.scene.objects):
    if ob.type != "MESH":
        continue
    n_parts += 1
    groups.setdefault(ob.data.materials[0].name if ob.data.materials else "NONE", []).append(ob)
n_tri, bbox = 0, None
for mat_name, obs in groups.items():
    vs_all, fs_all, uv_all, sm_all, offset, has_uv = [], [], [], [], 0, False
    for ob in obs:
        me, mw = ob.data, ob.matrix_world
        mir = bool(ob.get("gl_mirror"))
        uvl = me.uv_layers.active
        cell = ob.get("tag_cell")
        base = len(vs_all)
        for v in me.vertices:
            w = mw @ v.co
            if mir:
                w.x = -w.x
            vs_all.append((w.x, w.y, w.z))
            if bbox is None:
                bbox = [[w.x, w.y, w.z], [w.x, w.y, w.z]]
            else:
                for k in range(3):
                    bbox[0][k] = min(bbox[0][k], w[k])
                    bbox[1][k] = max(bbox[1][k], w[k])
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
                    uv_all.append((2 * cell + 1) / len(TAGS) - u if (mir and cell is not None) else u)
                    uv_all.append(vv)
    me_new = bpy.data.meshes.new(mat_name)
    me_new.from_pydata(vs_all, [], fs_all)
    me_new.validate(verbose=False)
    me_new.update()
    for p, sm in zip(me_new.polygons, sm_all):
        p.use_smooth = sm
    if has_uv:
        uvl = me_new.uv_layers.new(name="UVMap")
        for i in range(len(fs_all) * 4 if False else len(uvl.data)):
            uvl.data[i].uv = (uv_all[2 * i], uv_all[2 * i + 1])
    for m in bpy.data.materials:
        if m.name == mat_name:
            me_new.materials.append(m)
            break
    ob_new = bpy.data.objects.new(mat_name, me_new)
    col.objects.link(ob_new)
    n_tri += sum(len(f) - 2 for f in fs_all)
    print(f"  {mat_name}: verts={len(vs_all)} faces={len(fs_all)} parts={len(obs)}", flush=True)
merged = {ob for ob in bpy.context.scene.objects if ob.name in groups}   # 只留合并出来的网格 (按名字认: 合并网格以材质名命名)
for ob in list(bpy.context.scene.objects):
    if ob not in merged:
        bpy.data.objects.remove(ob, do_unlink=True)   # 原部件与锚点不进 glb (别按「有父级」判断: 先删锚点会清掉子件的父指针, 第一版就这样漏删了 1536 个零件)
print(f"GL_PARTS {n_parts} -> {len(groups)} meshes, {n_tri} tris", flush=True)

# ----------------------------------------------------------------- 导出 + 清单 ---
try:
    bpy.ops.export_scene.gltf(filepath=str(DEST / "gate_launchers.glb"), export_format="GLB", export_apply=True)
except (TypeError, RuntimeError):
    bpy.ops.export_scene.gltf(filepath=str(DEST / "gate_launchers.glb"), export_format="GLB")
print("GLB_EXPORTED", (DEST / "gate_launchers.glb").stat().st_size, "bytes", flush=True)

manifest = {
    "version": 1,
    "note": "门口花火阵 (第二种塔顶大秀「和风·菊」的实体发射器, app 坐标; model/gate_launchers/gate_launchers.py 生成, 勿手改)。"
            "tubes = 每根管的管口位置 muzzle [x, 高, z] 与管轴方向 axis (单位向量, 朝管口外); 游戏里弹沿管轴出膛、升到最高点炸。"
            "units = 发射器单元 (r = 碰撞圆半径); circles = 碰撞圆 (缺省为无限高阻挡; 带 y0/y1 的只在脚底高度落在这一带内才推挤, 同 colliders_tower.json); "
            "emitters = 地面喷泉 / 金喷泉; consoles = 点火台 (y = 所在地面高); lights = 清单灯 (并入 colliders.json 的 lights)。"
            "西翼是东翼关于 x = 0 的镜像。",
    "units": units_out,
    "tubes": tubes_out,
    "emitters": [{"id": f"fan{i + 1}_{s}", "type": "fan", "x": (x if s == "E" else -x), "z": z} for s in ("W", "E") for i, (x, z) in enumerate(FANS)]
                + [{"id": f"geyser{i + 1}_{s}", "type": "geyser", "x": (x if s == "E" else -x), "z": z} for s in ("W", "E") for i, (x, z) in enumerate(GEYSERS)],
    "consoles": [{"id": cid, "x": x, "z": z, "y": y0} for cid, x, z, y0, yaw in CONSOLES],
    "lights": lights,
    "circles": circles,
}
(DEST / "colliders_gate_launchers.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print("COLLIDERS_WRITTEN tubes", len(tubes_out), "units", len(units_out), "lights", len(lights), "circles", len(circles), flush=True)
print("bbox app x", round(bbox[0][0], 2), round(bbox[1][0], 2), "y(高)", round(bbox[0][2], 2), round(bbox[1][2], 2), "z", round(-bbox[1][1], 2), round(-bbox[0][1], 2), flush=True)
