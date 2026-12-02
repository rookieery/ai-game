# -*- coding: utf-8 -*-
"""烟花发射器 · 共用构件库 (launcher kit)。门口花火阵 / 园内 7 座 / 点火台与场地灯柱共用这一套图元、材质和构件。
(v2.8, 2026-12-01 起园内 7 座也由 launchers.py 建进同一份资产; 园内三型的原型函数在 launchers.py 的「园内三型」一段)

造型立场 (2026-12-01 评审后的方向; 用户定「门口是本体」「靠自身微发光」): 园区「降神之夜」的词汇 —— 象牙实体 + 金色线稿。
  · 管身是象牙白漆, 箍 / 唇 / 棱线 / 母题件是鎏金, 架子和箱体是深绒色与铁艺深灰蓝; 灯是铁艺笼 (型号的灯玻璃用花型色),
    名牌是象牙底 + 鎏金双线框 + 简体花名 (图集 tags.png 由 make_tags.py 生成, 格子顺序 TAGS 是契约)。
  · 夜里没有专门照明 (灯槽位已满): 结构材质带微自发光 (build_materials 的 level 三档, 现行「强」), 鎏金线稿更亮一档,
    花型色带 / 唇下发光箍最亮 —— 型号识别色做在「从地面看得到的竖直面」上, 不贴在朝上的管口端面。
  · 弹道契约: 每根管的管口位置与轴向写进清单, 弹沿管轴出膛。型号 = 管口外面这层「衣服」, 不动管口 (mortar 的 muzzle / axis 由型号脚本给)。
  · 玩家主要从主路侧面和大门口 (背面) 看发射器, 炮口朝园内: 灯和名牌的挑臂一律朝主路 + 门口, 两面的母题件正反都做。
本文件只定义图元 / 材质 / 构件 / 母题件, 不建场景、不导出 —— 宿主脚本 (各资产的 .py) 负责设 col、调 build_materials、摆位、合并、导出。
所有网格用 bpy.data 直建 (逐 op 依赖图更新很慢), 不用 primitive ops。坐标: blender (x, y, z_up), 型号局部 -Y = 炮口正前方, +X = 炮口的左手边。
"""
import bpy
from math import pi, cos, sin, radians, atan2
from mathutils import Vector, Matrix

col = None   # 当前集合 (宿主脚本设)

# 花型色 (管身色带 / 唇下发光箍 / 母题件的高亮 / 型号的灯玻璃): 跟花型自己的色系走, 同色系的角色靠骨架和母题区分
ACC = {"kiku": "#FFF4EC", "pistil": "#FF5A4F", "peony": "#5AD8FF", "ring": "#FFD27A", "kamuro": "#FFC070",
       "yanagi": "#DCE4F2", "brush": "#FFB340", "srain": "#8FB8FF", "reds": "#FF3B2E", "wflash": "#FFFFFF", "warm": "#FFE9C4",
       # 园内三型 (烟花 v2.8): 各自跟发射架那种花型的色系走 —— 牡丹 = 品牌橙、垂柳 = 金瀑暖金、椰芯 = 磷光绿 (fx/fireworks.js 的 PAL_A / PAL_B / PAL_C)
       "peonyIn": "#FFA53B", "willow": "#FFD9A0", "crossette": "#8CFF4A"}
# 名牌图集的格子顺序 (与 make_tags.py 的契约)
TAGS = ["巨菊", "芯", "牡丹", "金菊", "瀑布", "银柳", "金椰", "银雨", "红星", "白闪", "喷泉", "金泉", "垂柳", "椰芯", "点火"]

# ----------------------------------------------------------------- 基础 ---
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


def _obj(name, vs, fs, mat, sm=False, flat=()):
    """建网格对象 (原点在局部原点)。sm = 默认平滑; flat = 面下标列表, 这些面平直 (端盖等硬边用独立的顶点, 法线才分得开)"""
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    me.validate(verbose=False)
    me.update()
    if mat:
        me.materials.append(mat)
    fl = set(flat)
    for i, p in enumerate(me.polygons):
        p.use_smooth = sm and i not in fl
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


def place(ob, loc, zdir=(0, 0, 1), xdir=None, scale=(1, 1, 1)):
    """把对象摆到 loc: 局部 +z 对齐 zdir, 局部 +x 尽量对齐 xdir (投影到垂直 zdir 的平面), 再缩放"""
    z = Vector(zdir).normalized()
    x = Vector(xdir) if xdir is not None else z.orthogonal()
    x = x - z * x.dot(z)
    if x.length < 1e-6:
        x = z.orthogonal()
    x.normalize()
    y = z.cross(x)
    ob.matrix_world = Matrix.Translation(Vector(loc)) @ Matrix((x, y, z)).transposed().to_4x4() @ Matrix.Diagonal((*scale, 1.0))
    return ob


def ring(r, n, a0=0.0):
    return [(r * cos(a0 + 2 * pi * i / n), r * sin(a0 + 2 * pi * i / n)) for i in range(n)]


def add_cyl(name, r, depth, loc, zdir=(0, 0, 1), mat=None, n=14, xdir=None, caps=True, r1=None, scale=None):
    """圆柱 / 圆台: 局部 z 为轴, 中心在 loc。侧面平滑, 端盖平直 (独立顶点)。scale = 局部非等比缩放 (椭圆盘用)"""
    h = depth / 2
    r1 = r if r1 is None else r1
    vs = [(x, y, -h) for x, y in ring(r, n)] + [(x, y, h) for x, y in ring(r1, n)]
    fs = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    flat = []
    if caps:
        b = len(vs)
        vs += [(x, y, -h) for x, y in ring(r, n)] + [(x, y, h) for x, y in ring(r1, n)]
        flat = [len(fs), len(fs) + 1]
        fs += [tuple(b + i for i in range(n - 1, -1, -1)), tuple(b + n + i for i in range(n))]
    ob = _obj(name, vs, fs, mat, True, flat)
    return place(ob, loc, zdir, xdir, scale or (1, 1, 1))


def add_tube(name, r_out, r_in, depth, loc, zdir=(0, 0, 0.1), mat_out=None, mat_in=None, n=16, xdir=None, bore=0.85):
    """开口的管: 外壁 + 管口环面 (象牙漆) + 膛 (深色内壁与膛底, 另一件)。局部 +z 朝管口, 中心在 loc。返回 (外壁件, 膛件)"""
    h = depth / 2
    vs = [(x, y, -h) for x, y in ring(r_out, n)] + [(x, y, h) for x, y in ring(r_out, n)]
    fs = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    b = len(vs)
    vs += [(x, y, h) for x, y in ring(r_out, n)] + [(x, y, h) for x, y in ring(r_in, n)]
    for i in range(n):                                              # 管口环面: 外圈到内圈的 n 个四边形 (朝 +z), 中间是膛口 ——
        j = (i + 1) % n                                             # (第一版写成了两张实心圆盖, 等于没开膛; gate_launchers.py 的自检沿管轴打射线抓到)
        fs.append((b + i, b + j, b + n + j, b + n + i))
    ob = _obj(name, vs, fs, mat_out, True, tuple(range(n, n + n)))
    place(ob, loc, zdir, xdir)
    zb = -h + max(0.05, depth * (1 - bore))
    vs2 = [(x, y, h) for x, y in ring(r_in, n)] + [(x, y, zb) for x, y in ring(r_in, n)]
    fs2 = [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]   # 内壁: 法线朝里
    fs2.append(tuple(n + i for i in range(n - 1, -1, -1)))               # 膛底 (朝 +z)
    ob2 = _obj(name + "_bore", vs2, fs2, mat_in, True, (len(fs2) - 1,))
    place(ob2, loc, zdir, xdir)
    return ob, ob2


def add_torus(name, R, tube, loc, zdir=(0, 0, 1), mat=None, ms=14, ns=5, xdir=None, a0=0.0, a1=2 * pi, scale=(1, 1, 1)):
    """(部分) 圆环: 绕局部 z, 从角 a0 到 a1 (弧度)。a1 - a0 < 2π 时两端封口"""
    part = (a1 - a0) < 2 * pi - 1e-6
    m = ms + 1 if part else ms
    vs = [((R + tube * cos(2 * pi * j / ns)) * cos(a0 + (a1 - a0) * i / ms), (R + tube * cos(2 * pi * j / ns)) * sin(a0 + (a1 - a0) * i / ms), tube * sin(2 * pi * j / ns))
          for i in range(m) for j in range(ns)]
    fs = []
    for i in range(ms):
        i2 = (i + 1) % m if not part else i + 1
        for j in range(ns):
            j2 = (j + 1) % ns
            fs.append((i * ns + j, i2 * ns + j, i2 * ns + j2, i * ns + j2))
    if part:
        fs.append(tuple(range(ns - 1, -1, -1)))
        fs.append(tuple(ms * ns + j for j in range(ns)))
    ob = _obj(name, vs, fs, mat, True)
    return place(ob, loc, zdir, xdir, scale)


def add_box(name, size, loc, zdir=(0, 0, 1), xdir=None, mat=None):
    vs = [(-0.5, -0.5, -0.5), (0.5, -0.5, -0.5), (0.5, 0.5, -0.5), (-0.5, 0.5, -0.5),
          (-0.5, -0.5, 0.5), (0.5, -0.5, 0.5), (0.5, 0.5, 0.5), (-0.5, 0.5, 0.5)]
    fs = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return place(_obj(name, vs, fs, mat), loc, zdir, xdir, size)


def add_prism(name, pts, depth, loc, zdir=(0, 0, 1), xdir=None, mat=None, sm=False):
    """多边形棱柱: pts 是局部 XY 平面上逆时针的点, 沿局部 z 拉伸 depth, 中心在 loc"""
    n = len(pts)
    h = depth / 2
    vs = [(x, y, -h) for x, y in pts] + [(x, y, h) for x, y in pts]
    fs = [tuple(range(n - 1, -1, -1)), tuple(n + i for i in range(n))]
    fs += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    ob = _obj(name, vs, fs, mat, sm, (0, 1))
    return place(ob, loc, zdir, xdir)


def add_fanplate(name, r0, r1, a0, a1, depth, loc, zdir=(0, 0, 1), xdir=(1, 0, 0), mat=None, seg=24):
    """扇形板 (孔雀屏 / 俯仰弧): 内半径 r0 (0 = 实心扇), 外半径 r1, 从角 a0 到 a1 (局部 XY 平面), 沿局部 z 厚 depth"""
    pts = [(r1 * cos(a0 + (a1 - a0) * i / seg), r1 * sin(a0 + (a1 - a0) * i / seg)) for i in range(seg + 1)]
    if r0 > 1e-6:
        pts += [(r0 * cos(a1 - (a1 - a0) * i / seg), r0 * sin(a1 - (a1 - a0) * i / seg)) for i in range(seg + 1)]
    else:
        pts.append((0, 0))
    return add_prism(name, pts, depth, loc, zdir, xdir, mat)


def add_sphere(name, r, loc, mat=None, seg=10, ring_n=6, scale=(1, 1, 1)):
    vs = [(0, 0, r)]
    for j in range(1, ring_n):
        phi = pi * j / ring_n
        sp, cp = sin(phi), cos(phi)
        for i in range(seg):
            th = 2 * pi * i / seg
            vs.append((r * sp * cos(th), r * sp * sin(th), r * cp))
    vs.append((0, 0, -r))
    bot = len(vs) - 1
    fs = [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)]
    for j in range(ring_n - 2):
        r0, r1 = 1 + j * seg, 1 + (j + 1) * seg
        for i in range(seg):
            i2 = (i + 1) % seg
            fs.append((r0 + i, r1 + i, r1 + i2, r0 + i2))
    last = 1 + (ring_n - 2) * seg
    fs += [(bot, last + (i + 1) % seg, last + i) for i in range(seg)]
    return place(_obj(name, vs, fs, mat, True), loc, (0, 0, 1), None, scale)


def add_cone(name, r, depth, loc, zdir=(0, 0, 1), mat=None, n=8, xdir=None):
    """圆锥: 底在局部 -z, 尖在 +z (三角扇 + 底盖)"""
    h = depth / 2
    vs = [(x, y, -h) for x, y in ring(r, n)] + [(0, 0, h)]
    fs = [(i, (i + 1) % n, n) for i in range(n)]
    ob = _obj(name, vs, fs, mat, True, range(n))
    return place(ob, loc, zdir, xdir)


def cyl_between(name, p1, p2, r, mat, n=6):
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    return add_cyl(name, r, max(d.length, 1e-4), tuple((p1 + p2) / 2), d, mat, n)


def bez(p0, p1, p2, t):
    return Vector(p0) * (1 - t) ** 2 + Vector(p1) * 2 * (1 - t) * t + Vector(p2) * t * t


def cyl_path(name, pts, r, mat, n=6, knobs=True):
    """折线管 (铁艺挑臂 / 垂枝): 每段一根圆柱, 折点补一颗小球"""
    obs = []
    for i in range(len(pts) - 1):
        obs.append(cyl_between(f"{name}_{i}", pts[i], pts[i + 1], r, mat, n))
    if knobs:
        for i, p in enumerate(pts[1:-1]):
            obs.append(add_sphere(f"{name}_k{i}", r * 1.05, p, mat, seg=6, ring_n=4))
    return obs


# ----------------------------------------------------------------- 材质 ---
LEVEL = {"lo": 0.6, "mid": 1.0, "hi": 1.6}   # 微自发光三档 (2026-12-01 沙盒给用户挑过, 定「强」)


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
    m.diffuse_color = (*hex_lin(color)[:3], 1.0)   # 视口色 (Workbench 渲染用)
    m.metallic = metal
    m.roughness = rough
    return m


def make_tag_mat(path):
    """名牌: 图集同时当底色和自发光 —— 夜里象牙面微微亮, 墨色的字是暗的"""
    m = bpy.data.materials.new("LK_Tag")
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    p = nt.nodes.new("ShaderNodeBsdfPrincipled")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(path), check_existing=True)
    nt.links.new(tex.outputs["Color"], sock(p, "Base Color"))
    nt.links.new(tex.outputs["Color"], sock(p, "Emission Color"))
    sock(p, "Emission Strength").default_value = 0.55
    sock(p, "Roughness").default_value = 0.8
    nt.links.new(p.outputs["BSDF"], out.inputs["Surface"])
    return m


def build_materials(tag_path, level="hi"):
    """全部材质 (名字加 LK_ 前缀)。微自发光: 结构材质 = 底色 × 系数 × LEVEL[level]。
    (2026-12-01 沙盒给用户挑过: 管面 象牙 / 深漆 —— 象牙; 微发光 弱 / 中 / 强 —— 强)"""
    k = LEVEL.get(level, 1.0)
    M = {
        "tube": make_mat("LK_Tube", "#E8DEC8", 0.5, 0.0, "#E8DEC8", 0.05 * k),      # 象牙漆管身: 深漆管面在夜里近黑占比回到 9–17%, 没选
        "ivory": make_mat("LK_Ivory", "#E8DEC8", 0.5, 0.0, "#E8DEC8", 0.05 * k),
        "gold": make_mat("LK_Gold", "#C9A227", 0.42, 0.3, "#C9A227", 0.22 * (0.75 + 0.25 * k)),
        "iron": make_mat("LK_Iron", "#4C5570", 0.6, 0.2, "#4C5570", 0.32 * k),
        "velvet": make_mat("LK_Velvet", "#2A2240", 0.9, 0.0, "#2A2240", 1.2 * k),
        "stone": make_mat("LK_Stone", "#5E6476", 0.85, 0.0, "#5E6476", 0.2 * k),
        "wood": make_mat("LK_Wood", "#5C4430", 0.85, 0.0, "#5C4430", 0.3 * k),
        "warm": make_mat("LK_Warm", "#FFE9C4", 0.5, 0.0, "#FFE9C4", 2.2),
        "red": make_mat("LK_Red", "#E0453A", 0.45, 0.0, "#E0453A", 0.6),
        "pumpkin": make_mat("LK_Pumpkin", "#C87419", 0.7, 0.0, "#C87419", 0.25 * k),
        "stem": make_mat("LK_Stem", "#3E5230", 0.8, 0.0, "#3E5230", 0.3 * k),
        "pumpface": make_mat("LK_PumpFace", "#FFC46B", 0.5, 0.0, "#FFC46B", 2.4),
    }
    for role, hx in ACC.items():
        M["role_" + role] = make_mat(f"LK_Role_{role}", hx, 0.5, 0.0, hx, 0.95)
    M["cloth"] = make_mat("LK_Cloth", "#2A2240", 0.9, 0.0, "#2A2240", 1.2 * k)   # 绒面 (伞盖 / 孔雀屏): 双面
    M["cloth"].use_backface_culling = False
    M["tag"] = make_tag_mat(tag_path)
    return M


# ================================================================= 构件 ===
# (在图元之上): 烟花筒 / 鞍座 / 排架 / 结构梁柱 / 点火箱与引线 / 挑臂灯与名牌
# 每个构件把零件 append 进调用方给的列表 o; 返回值给后面摆位用。所有位置是型号的局部坐标
UP = Vector((0, 0, 1))


def side_of(d):
    """管轴 d 的水平侧向 (耳轴 / 鞍座的方向); d 竖直时退回 +X"""
    s = UP.cross(Vector(d))
    return s.normalized() if s.length > 1e-6 else Vector((1, 0, 0))


# ----------------------------------------------------------------- 烟花筒 ---
def mortar(o, tag, muzzle, axis, r, L, role, M, pins=True, shell=True):
    """一根烟花筒: 管口中心在 muzzle, 沿 axis 向后伸 L (局部 +z 朝管口)。
    开膛 (内外壁 + 管口环面) + 管口鎏金唇 + 唇下花型色发光箍 + 管身中段花型色带 + 两道鎏金箍 + 尾箍 + 耳轴 + 膛里的弹。
    识别色都做在管子的外侧面上 —— 从地面、从侧面都看得见, 不贴在朝上的端面。返回这一根管的几何信息"""
    d = Vector(axis).normalized()
    m = Vector(muzzle)
    c = m - d * (L / 2)
    sd = side_of(d)
    o += list(add_tube(f"{tag}_tube", r, r * 0.80, L, c, d, M["tube"], M["velvet"], n=16 if r >= 0.15 else 12, xdir=sd))
    R = M["role_" + role]
    lip_t = 0.012 + 0.022 * r
    big = r >= 0.15                                           # 粗管 (主炮 / 滝架 / 小筒墩) 的鎏金件段数足, 细管降一档 (面数的大头在这些箍上)
    ms_lip, ns_lip, ms_bd = (16, 4, 12) if big else (10, 3, 10)
    o.append(add_torus(f"{tag}_lip", r + 0.004, lip_t, m - d * (0.004 + lip_t), d, M["gold"], ms=ms_lip, ns=ns_lip, xdir=sd))
    hg = max(0.045, 0.32 * r)                                   # 唇下发光箍: 竖直面上最亮的一圈识别色
    zg = 0.004 + 2 * lip_t + hg / 2
    # ↑ 唇下发光箍: 运行时的状态环 (src/fx/fw_status.js) 就盖在它上面 —— 这里的位置式子 (zg / hg / 半径 r + 0.006) 那边照抄了一份 (BAND),
    #   改这里要同步改那里 (scripts/verify_launchers.mjs 的 D1 按资产核对); 花型色那边直接读材质, 不用同步
    o.append(add_cyl(f"{tag}_glow", r + 0.006, hg, m - d * zg, d, R, 14, sd, caps=False))
    hb = max(0.08, 0.45 * r)                                    # 管身中段色带
    o.append(add_cyl(f"{tag}_band", r + 0.005, hb, m - d * (L * 0.46), d, R, 14, sd, caps=False))
    for i, t in enumerate((0.22, 0.70)):
        o.append(add_torus(f"{tag}_bd{i}", r + 0.006, 0.011, m - d * (L * t), d, M["gold"], ms=ms_bd, ns=3, xdir=sd))
    hbreech = max(0.08, 0.5 * r)
    o.append(add_cyl(f"{tag}_breech", r + 0.016, hbreech, m - d * (L - hbreech / 2 - 0.01), d, M["iron"], 16, sd))
    if shell:                                                   # 膛里的弹: 略低于管口的圆顶 + 鎏金引信环
        o.append(add_sphere(f"{tag}_shell", r * 0.77, tuple(m - d * (0.10 + 0.3 * r)), M["velvet"], seg=10, ring_n=4, scale=(1, 1, 0.55)))
    piv = m - d * (L * 0.56)
    r_pin = max(0.014, 0.10 * r)
    if pins:                                                    # 耳轴: 两边伸出的一根销, 架在鞍座的耳板里
        o.append(add_cyl(f"{tag}_pin", r_pin, 2 * (r + 0.055), tuple(piv), sd, M["iron"], 8))
    return {"muzzle": m, "axis": d, "r": r, "L": L, "pivot": piv, "side": sd, "breech": m - d * L, "role": role, "tag": tag}


def cradle(o, tag, T, M, h0=0.0, foot=True):
    """鞍座 (单管): 底板 + 立柱 + 两块耳板夹住耳轴 + 俯仰弧 (从管身下方弧到柱顶)。柱脚落在管口正下方、高 h0 的台面上"""
    piv, d, sd, r = T["pivot"], T["axis"], T["side"], T["r"]
    rho = min(0.62, max(0.24, 0.46 * T["L"]), piv.z - h0 - 0.10)   # 俯仰弧半径 (柱顶要留在台面以上)
    top = piv - UP * rho                                        # 柱顶
    fx, fy = piv.x, piv.y
    if foot:
        o.append(add_box(f"{tag}_foot", (2 * r + 0.24, 0.30, 0.045), (fx, fy, h0 + 0.0225), (0, 0, 1), sd, M["iron"]))
    zb = h0 + (0.045 if foot else 0.0)
    zc = (zb + top.z + 0.04) / 2
    if top.z + 0.04 - zb > 0.02:
        o.append(add_box(f"{tag}_post", (min(0.16, 0.5 + r), 0.07, top.z + 0.04 - zb), (fx, fy, zc), UP, sd, M["iron"]))
        o.append(cyl_between(f"{tag}_postL", (fx, fy, zb + 0.01), (fx, fy, top.z + 0.03), 0.009, M["gold"], 6))   # 柱身前面一道鎏金线
    ear_h = piv.z + 0.06 - top.z                                # 两块耳板: 从柱顶夹到耳轴
    for sgn in (-1, 1):
        e = piv + sd * sgn * (r + 0.034)
        o.append(add_box(f"{tag}_ear{sgn}", (0.028, 0.13, ear_h), tuple(e - UP * (ear_h / 2 - 0.06)), UP, sd, M["iron"]))
        o.append(add_cyl(f"{tag}_boss{sgn}", max(0.028, 0.2 * r), 0.034, tuple(piv + sd * sgn * (r + 0.034)), sd, M["gold"], 10))
    # 俯仰弧: 在「管轴 × 竖直」的平面里, 以耳轴为心, 从沿管向下扫到竖直向下
    x = -d
    a_up = _angle_in_plane(-UP, x, sd)
    o.append(add_fanplate(f"{tag}_arc", rho - 0.055, rho, 0.0, a_up, 0.024, tuple(piv), sd, x, M["gold"], seg=10))
    return piv


def _angle_in_plane(v, xdir, normal):
    """v 在 (xdir, ydir = normal × xdir) 平面里的极角 (弧度, 带符号)"""
    x = Vector(xdir).normalized()
    y = Vector(normal).cross(x)
    return atan2(Vector(v).dot(y), Vector(v).dot(x))


def saddle(o, tag, T, M, t=0.30, clamp=True):
    """鞍 (排架用): 管身后段 t·L 处的一只 U 形铁鞍 + 抱箍。返回鞍底的位置 (下面接横梁)"""
    d, sd, r = T["axis"], T["side"], T["r"]
    p = T["breech"] + d * (T["L"] * t)
    R = r + 0.014
    o.append(add_torus(f"{tag}_sad", R, 0.014, tuple(p), d, M["iron"], ms=14, ns=4, xdir=sd, a0=radians(196), a1=radians(344)))
    if clamp:
        o.append(add_torus(f"{tag}_clamp", R, 0.009, tuple(p), d, M["gold"], ms=10, ns=4, xdir=sd, a0=radians(-28), a1=radians(28)))
    loc_y = d.cross(sd).normalized()                            # 鞍座局部「上」
    return p - loc_y * (R + 0.014)                              # 鞍底


# ----------------------------------------------------------------- 结构梁柱 ---
def beam(o, name, p1, p2, w, h, mat, M=None, trim=()):
    """方梁: 截面 w (沿 xdir) × h, 从 p1 到 p2。trim = 要描鎏金线的棱: 'top+' 'top-' 'front+' 'front-' (xdir = 竖直 or 水平, 见下)"""
    p1, p2 = Vector(p1), Vector(p2)
    dz = p2 - p1
    z = dz.normalized()
    xd = UP - z * UP.dot(z)
    if xd.length < 0.3:                                         # 近竖直的柱: xdir 取朝前 (-Y)
        f = Vector((0, -1, 0))
        xd = f - z * f.dot(z)
    xd.normalize()
    yd = z.cross(xd)
    c = (p1 + p2) / 2
    o.append(add_box(name, (w, h, dz.length), tuple(c), z, xd, mat))
    if M is not None:                                            # 棱线: top = 沿 xdir 正侧的两条棱 (横梁 = 上沿); front = 负侧的两条棱 (立柱 = 前沿)
        for t in trim:
            off = xd * (w / 2) * (1 if t.startswith("top") else -1)
            off += yd * (h / 2) * (1 if t.endswith("+") else -1)
            o.append(cyl_between(f"{name}_tl{t}", tuple(p1 + off), tuple(p2 + off), 0.010, M["gold"], 6))
    return c


def firebox(o, tag, x, y, M, yaw=0.0, open=True, tubes=(), z0=0.0):
    """点火箱 (引线汇流箱): 铁框绒面箱 + 盖 + 盖上的汇流排 + 蘑菇钮 + 推杆; 从汇流排沿地面走引线到每根管的管尾。
    open = True: 露着红钮 (能按: 园内可点射的 7 座 / 点火台); False: 红钮扣着黄铜翻盖 (展示架: 留作将来的点射位)"""
    fwd = Vector((sin(yaw), -cos(yaw), 0))
    sd = Vector((cos(yaw), sin(yaw), 0))
    c = Vector((x, y, 0))
    n0 = len(o)                                                   # z0 > 0: 整只箱子抬到车板 / 台面上
    o.append(add_box(f"{tag}_FB", (0.44, 0.32, 0.28), tuple(c + UP * 0.14 + fwd * 0.0), UP, sd, M["velvet"]))
    for sgn in (-1, 1):                                         # 四角铁包边
        o.append(add_box(f"{tag}_FBc{sgn}", (0.035, 0.035, 0.30), tuple(c + UP * 0.15 + sd * sgn * 0.212 + fwd * 0.142), UP, sd, M["iron"]))
        o.append(add_box(f"{tag}_FBc{sgn}b", (0.035, 0.035, 0.30), tuple(c + UP * 0.15 + sd * sgn * 0.212 - fwd * 0.142), UP, sd, M["iron"]))
    o.append(add_box(f"{tag}_FBlid", (0.48, 0.36, 0.035), tuple(c + UP * 0.30), UP, sd, M["iron"]))
    for sgn in (-1, 1):                                         # 盖沿两道鎏金线
        o.append(cyl_between(f"{tag}_FBl{sgn}", tuple(c + UP * 0.32 + fwd * sgn * 0.17 - sd * 0.23), tuple(c + UP * 0.32 + fwd * sgn * 0.17 + sd * 0.23), 0.008, M["gold"], 6))
    o.append(add_box(f"{tag}_FBbus", (0.20, 0.05, 0.03), tuple(c + UP * 0.335 - fwd * 0.10), UP, sd, M["gold"]))   # 汇流排
    b = c + UP * 0.345 + fwd * 0.06
    o.append(add_cyl(f"{tag}_FBbtn", 0.058, 0.03, tuple(b), UP, M["iron"], 12))
    if open:
        o.append(add_sphere(f"{tag}_FBcap", 0.056, tuple(b + UP * 0.035), M["red"], seg=12, ring_n=6, scale=(1, 1, 0.7)))
        o.append(cyl_between(f"{tag}_FBlever", tuple(c + UP * 0.325 + sd * 0.17 + fwd * 0.10), tuple(c + UP * 0.50 + sd * 0.25 + fwd * 0.17), 0.013, M["iron"], 6))
        o.append(add_sphere(f"{tag}_FBknob", 0.024, tuple(c + UP * 0.50 + sd * 0.25 + fwd * 0.17), M["gold"], seg=8, ring_n=5))
    else:                                                       # 闭盖: 扣在红钮上的半圆黄铜翻盖 + 小锁鼻
        o.append(add_fanplate(f"{tag}_FBcover", 0.062, 0.072, 0.0, pi, 0.10, tuple(b + UP * 0.03), fwd, sd, M["gold"], seg=10))
        o.append(add_sphere(f"{tag}_FBlock", 0.014, tuple(b + UP * 0.105), M["iron"], seg=6, ring_n=4))
    # 引线: 汇流排 -> 地面上的分线点 -> 每根管的管尾正下方 -> 顺着管尾升上去
    feet = [Vector((t["breech"].x, t["breech"].y, 0.035)) for t in tubes]
    if feet:
        hubp = sum(feet, Vector((0, 0, 0))) / len(feet)
        start = c + UP * 0.04 - fwd * 0.17
        o += cyl_path(f"{tag}_q0", [start, Vector((start.x - fwd.x * 0.10, start.y - fwd.y * 0.10, 0.035)), hubp], 0.008, M["iron"], 5, knobs=False)
        for i, (f, t) in enumerate(zip(feet, tubes)):
            o += cyl_path(f"{tag}_q{i}", [hubp, f, Vector((t["breech"].x, t["breech"].y, t["breech"].z + 0.05))], 0.008, M["iron"], 5, knobs=False)
    if z0:                                                       # 装在车板 / 台面上的点火箱
        for ob in o[n0:]:
            ob.matrix_world.translation.z += z0
        c = c + UP * z0
    return c


# ----------------------------------------------------------------- 行灯与名牌 ---
def lantern(o, tag, top, M, r=0.10, h=0.20, drop=0.10, glass=None):
    """铁艺笼灯: 链 + 六角玻璃 + 六根铁骨 + 顶盖 + 鎏金顶珠 / 底圈。top = 挂点; glass = 玻璃的材质 (缺省暖白; 型号的灯用花型色)。返回玻璃心 (灯心)"""
    top = Vector(top)
    glass = M["warm"] if glass is None else glass
    if drop > 0:
        o.append(cyl_between(f"{tag}_ch", tuple(top), tuple(top - UP * drop), 0.008, M["iron"], 5))
    cz = top.z - drop - h / 2
    c = Vector((top.x, top.y, cz))
    o.append(add_cyl(f"{tag}_glass", r * 0.95, h, tuple(c), UP, glass, 6, caps=False, r1=r * 0.74))
    for i in range(6):
        a = 2 * pi * i / 6
        p0 = c + Vector((cos(a) * r * 0.95, sin(a) * r * 0.95, -h / 2))
        p1 = c + Vector((cos(a) * r * 0.74, sin(a) * r * 0.74, h / 2))
        o.append(cyl_between(f"{tag}_rib{i}", tuple(p0), tuple(p1), 0.007, M["iron"], 5))
    o.append(add_cyl(f"{tag}_cap", r * 0.92, 0.06, tuple(c + UP * (h / 2 + 0.03)), UP, M["iron"], 6, r1=r * 0.22))
    o.append(add_torus(f"{tag}_rim", r * 0.95, 0.010, tuple(c - UP * h / 2), UP, M["gold"], ms=6, ns=4))
    o.append(add_sphere(f"{tag}_fin", 0.022, tuple(c + UP * (h / 2 + 0.085)), M["gold"], seg=8, ring_n=5))
    return c


def plate(o, tag, center, M, label, yaw=0.0, w=0.24, h=0.32):
    """名牌: 鎏金框 + 正反两块印着简体花名的象牙面 (正 (-Y 方向, 随 yaw 转) 反都读得正)"""
    cell = TAGS.index(label)
    fwd = Vector((sin(yaw), -cos(yaw), 0))
    sd = Vector((cos(yaw), sin(yaw), 0))
    c = Vector(center)
    o.append(add_box(f"{tag}_pf", (w + 0.03, 0.014, h + 0.03), tuple(c), UP, sd, M["gold"]))
    vs, fs, uvs = [], [], []
    for side in (-1, 1):                                        # -1 = 正面
        b = len(vs)
        y = 0.0085 * side
        vs += [(-w / 2, y, -h / 2), (w / 2, y, -h / 2), (w / 2, y, h / 2), (-w / 2, y, h / 2)]
        if side < 0:
            fs.append((b, b + 1, b + 2, b + 3))
            uvs += [(0, 0), (1, 0), (1, 1), (0, 1)]
        else:
            fs.append((b + 3, b + 2, b + 1, b))
            uvs += [(0, 0), (1, 0), (1, 1), (0, 1)]
    me = bpy.data.meshes.new(f"{tag}_plate")
    me.from_pydata(vs, [], fs)
    me.validate(verbose=False)
    me.update()
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        for li, (u, v) in zip(poly.loop_indices, uvs[poly.index * 4:(poly.index + 1) * 4]):
            uv.data[li].uv = ((cell + u) / len(TAGS), v)
    me.materials.append(M["tag"])
    ob = bpy.data.objects.new(f"{tag}_plate", me)
    col.objects.link(ob)
    ob["tag_cell"] = cell
    place(ob, c, UP, sd)
    o.append(ob)
    return c


def lamp_plate(o, tag, xy, M, role, label, h_arm=1.55, arm=0.42, yaw=0.0, z0=0.0):
    """挑臂灯 + 名牌: 铁柱从 (x, y, z0) 立到 h_arm, 顶端伸出一弯铁艺挑臂, 灯挂在臂端, 名牌吊在灯下。
    柱高压在 1.6 m 上下 —— 比发射器的管口矮, 不再是每一座里最高的东西。yaw = 挑臂的方向 (0 = 朝 -Y 正前方)。返回 (灯心, 牌心)"""
    d = Vector((sin(yaw), -cos(yaw), 0))
    base = Vector((xy[0], xy[1], z0))
    top = Vector((xy[0], xy[1], h_arm))
    o.append(add_cyl(f"{tag}_lp", 0.026, h_arm - z0, tuple((base + top) / 2), UP, M["iron"], 8))
    o.append(add_cyl(f"{tag}_lpb", 0.07, 0.08, tuple(base + UP * 0.04), UP, M["stone"], 8))
    o.append(add_torus(f"{tag}_lpr", 0.034, 0.009, tuple(base.lerp(top, 0.62)), UP, M["gold"], ms=8, ns=4))
    p1 = top + d * (arm * 0.55) + UP * 0.13
    p2 = top + d * arm - UP * 0.06
    pts = [bez(top, p1, p2, i / 7) for i in range(8)]
    o += cyl_path(f"{tag}_arm", [tuple(p) for p in pts], 0.013, M["iron"], 6, knobs=False)   # 折点不补小球: 夜里看不出, 20 盏灯省四千多面
    o.append(add_torus(f"{tag}_curl", 0.05, 0.009, tuple(top + d * (arm * 0.30) + UP * 0.20), d, M["iron"], ms=12, ns=4, xdir=UP))
    o.append(add_sphere(f"{tag}_fin", 0.024, tuple(top + UP * 0.045), M["gold"], seg=8, ring_n=5))
    lc = lantern(o, tag, tuple(p2), M, drop=0.09, glass=M["role_" + role])
    pc = plate(o, tag, (lc.x, lc.y, lc.z - 0.10 - 0.26 - 0.015), M, label, yaw)
    for sgn in (-1, 1):                                         # 牌上两根小吊杆
        sd = Vector((cos(yaw), sin(yaw), 0))
        o.append(cyl_between(f"{tag}_pl{sgn}", tuple(lc - UP * 0.11 + sd * sgn * 0.08), tuple(pc + UP * 0.175 + sd * sgn * 0.08), 0.005, M["iron"], 4))
    return lc, pc


# ================================================================= 母题件与场地件 ===
# 母题件 = 每个花型角色独有的那个「呼应花型」的结构件, 放在从地面 7–15 米看得到的高度上
GOLD_FACE = ((0, -1, 0), (1, 0, 0))      # 立在 X–Z 平面里、正面朝 -Y 的件的 (法向, x 方向)


def petal_disk(o, tag, T, M, R, n=16, w=0.30, tilt=18, at=0.60, layers=((1.0, 0.0), (0.58, 16))):
    """花盘母题: 垂直管轴的一圈鎏金花瓣 (朝管口微翘) + 花心一圈花型色。T 来自 mortar(); 花盘在离管口 at·L 处。菊 = 窄瓣多片, 牡丹 = 宽瓣"""
    d, sd, r = T["axis"], T["side"], T["r"]
    c = T["muzzle"] - d * (T["L"] * at)
    circ = d.cross(sd).normalized()
    L_ = max(0.08, R - r)
    hw = 0.5 * w * L_
    pts = [(0, -0.02), (0.30, -hw), (0.62, -hw * 0.84), (1.0, 0.0), (0.62, hw * 0.84), (0.30, hw), (0, 0.02)]
    pts = [((x - 0.5) * L_, y) for x, y in pts]
    tl = radians(tilt)
    for layer, (rf, dt) in enumerate(layers):                   # 每层: 半径比例 / 多翘的角度 (层越多越抱合 = 牡丹; 单层平展 = 菊)
        n_, r_in, r_out, tl_, dz = (n if layer == 0 else max(5, round(n * 0.6))), r, r + (R - r) * rf, tl + radians(dt), 0.03 * layer
        Ll = max(0.06, r_out - r_in)
        hw = 0.5 * w * Ll * (0.62 if layer else 1.0)
        pl = [((x - 0.5) * Ll, y * (Ll / L_ if L_ else 1)) for x, y in pts] if layer else pts
        for i in range(n_):
            a = 2 * pi * (i + 0.5 * layer) / n_
            rad = sd * cos(a) + circ * sin(a)
            cd = -sd * sin(a) + circ * cos(a)
            yd = cd * cos(tl_) + d * sin(tl_)
            o.append(add_prism(f"{tag}_pt{layer}_{i}", pl, 0.012, tuple(c + rad * (r_in + Ll / 2) + d * dz), rad.cross(yd), rad, M["gold"]))
    o.append(add_torus(f"{tag}_core", r + 0.014, 0.022, tuple(c), d, M["role_" + T["role"]], ms=14, ns=4, xdir=sd))
    return c


def peacock_screen(o, tag, M, role, hub=(0, 0.42, 0.24), R=2.42, half=74, n_ribs=13, eyes=7):
    """孔雀屏母题 (金椰束): 立在管子后方的扇形屏 (绒面) + 鎏金羽骨 + 鎏金屏缘 + 一排羽眼 (花型色)"""
    hub = Vector(hub)
    a0, a1 = radians(90 - half), radians(90 + half)
    nz, xd = GOLD_FACE
    o.append(add_cyl(f"{tag}_hubp", 0.055, hub.z, tuple(hub * 0.5 + Vector((hub.x, hub.y, 0)) * 0.5), UP, M["iron"], 8))
    o.append(add_fanplate(f"{tag}_scr", 0.12, R, a0, a1, 0.03, tuple(hub), nz, xd, M["cloth"], seg=28))
    for face in (-1, 1):                                         # 正反两面: 羽骨
        for i in range(n_ribs):
            a = a0 + (a1 - a0) * i / (n_ribs - 1)
            dv = Vector((cos(a), 0, sin(a)))
            o.append(cyl_between(f"{tag}_rib{face}{i}", tuple(hub + dv * 0.16 + Vector((0, face * 0.02, 0))), tuple(hub + dv * (R - 0.01) + Vector((0, face * 0.02, 0))), 0.012, M["gold"], 6))
    o.append(add_torus(f"{tag}_rim", R, 0.022, tuple(hub + Vector((0, -0.02, 0))), nz, M["gold"], ms=28, ns=5, xdir=xd, a0=a0, a1=a1))
    for face in (-1, 1):                                         # 正反两面: 羽眼 (绒底 + 花型色 + 鎏金圈 + 瞳)
        nzf, xf = ((0, -1, 0), (1, 0, 0)) if face < 0 else ((0, 1, 0), (-1, 0, 0))
        for i in range(eyes):
            a = radians(90 + (i - (eyes - 1) / 2) * (half * 1.42 / (eyes - 1)))   # half 是度数: 先加再转弧度
            p = hub + Vector((cos(a), face * 0.035, sin(a))) * (R * 0.70) + Vector((0, face * 0.035 * (1 - R * 0.70) , 0))
            q = Vector((p.x, hub.y + face * 0.04, p.z))
            o.append(add_cyl(f"{tag}_eye{face}{i}", 0.115, 0.02, tuple(q - Vector((0, face * 0.01, 0))), nzf, M["velvet"], 14, xf))
            o.append(add_cyl(f"{tag}_eye{face}{i}c", 0.085, 0.024, tuple(q), nzf, M["role_" + role], 14, xf))
            o.append(add_torus(f"{tag}_eye{face}{i}r", 0.118, 0.014, tuple(q + Vector((0, face * 0.012, 0))), nzf, M["gold"], ms=12, ns=3, xdir=xf))
            o.append(add_cyl(f"{tag}_eye{face}{i}p", 0.036, 0.03, tuple(q + Vector((0, face * 0.008, 0))), nzf, M["velvet"], 10, xf))
    o.append(add_cyl(f"{tag}_hub", 0.17, 0.09, tuple(hub), nz, M["gold"], 14, xd))
    return hub


def pentagram(o, tag, M, role, center=(0, 0.50, 1.12), R=0.86, rod=0.026):
    """五芒星母题 (红星带): 立着的鎏金五芒星 (园子入园键的标记), 五个角上一颗花型色的星心"""
    c = Vector(center)
    pts = [c + Vector((cos(radians(90 + i * 72)) * R, 0, sin(radians(90 + i * 72)) * R)) for i in range(5)]
    for i in range(5):
        o.append(cyl_between(f"{tag}_pg{i}", tuple(pts[i]), tuple(pts[(i + 2) % 5]), rod, M["gold"], 8))
    for i, p in enumerate(pts):
        o.append(add_sphere(f"{tag}_pv{i}", rod * 2.1, tuple(p), M["gold"], seg=10, ring_n=6))
        o.append(add_sphere(f"{tag}_pc{i}", rod * 1.25, tuple(p + Vector((0, -rod * 1.9, 0))), M["role_" + role], seg=10, ring_n=6))
    return pts


def crescent(o, tag, center, R, mat, tube=0.022, flip=False):
    """新月 (园子的标记): 240° 的一段圆环, 缺口在右上; flip = 缺口在左上 (镜像翼用)"""
    nz, xd = GOLD_FACE
    a0, a1 = (radians(108), radians(372)) if not flip else (radians(288), radians(612))
    return add_torus(tag, R, tube, center, nz, mat, ms=22, ns=5, xdir=xd, a0=a0, a1=a1)


def valance(o, tag, M, x0, x1, y, z, n=15, hmax=0.46, w=0.085):
    """帘檐 (金瀑布): 横梁下逐级下垂的一排鎏金帘片, 中间最长两端最短; 后面衬一道绒面帘眉"""
    xc, half = (x0 + x1) / 2, (x1 - x0) / 2
    o.append(add_box(f"{tag}_vb", (x1 - x0, 0.025, 0.12), (xc, y + 0.03, z - 0.06), UP, (1, 0, 0), M["velvet"]))
    for i in range(n):
        x = x0 + (x1 - x0) * (i + 0.5) / n
        ln = hmax * (1 - 0.52 * ((x - xc) / half) ** 2)
        o.append(add_box(f"{tag}_sl{i}", (w, 0.02, ln), (x, y, z - ln / 2), UP, (1, 0, 0), M["gold"]))
        o.append(add_cone(f"{tag}_st{i}", w * 0.5, 0.07, (x, y, z - ln - 0.035), UP, M["gold"], 4))


def flame(o, tag, p, M, role, r=0.055):
    """焰球 (白闪 / 烛台的「火」): 花型色的泪滴 + 鎏金灯座圈"""
    p = Vector(p)
    o.append(add_sphere(f"{tag}_fl", r, tuple(p + UP * r * 0.9), M["role_" + role], seg=10, ring_n=7, scale=(1, 1, 1.6)))
    o.append(add_torus(f"{tag}_fc", r * 0.9, 0.012, tuple(p), UP, M["gold"], ms=12, ns=4))


def planter(o, tag, M, r=1.15, h=0.5, n=6, soil=True):
    """花坛 (园内牡丹排架的座): n 角石坛 + 鎏金坛沿 + 土面"""
    o.append(add_cyl(f"{tag}_pl", r, h, (0, 0, h / 2), UP, M["stone"], n))
    o.append(add_torus(f"{tag}_rim", r - 0.01, 0.022, (0, 0, h - 0.01), UP, M["gold"], ms=n * 3, ns=5))
    if soil:
        o.append(add_cyl(f"{tag}_soil", r - 0.14, 0.03, (0, 0, h - 0.015), UP, M["velvet"], n))
    return h


def pumpkin(o, tag, x, y, z, M, s=1.0, face=True):
    o.append(add_sphere(f"{tag}_pk", 0.2 * s, (x, y, z + 0.16 * s), M["pumpkin"], seg=12, ring_n=7, scale=(1, 0.85, 0.78)))
    o.append(add_cyl(f"{tag}_st", 0.025 * s, 0.09 * s, (x, y, z + 0.36 * s), UP, M["stem"], 6))
    if face:
        o.append(add_box(f"{tag}_eL", (0.055 * s, 0.02, 0.06 * s), (x - 0.08 * s, y - 0.165 * s, z + 0.20 * s), UP, (1, 0, 0), M["pumpface"]))
        o.append(add_box(f"{tag}_eR", (0.055 * s, 0.02, 0.06 * s), (x + 0.08 * s, y - 0.165 * s, z + 0.20 * s), UP, (1, 0, 0), M["pumpface"]))
        o.append(add_box(f"{tag}_mo", (0.14 * s, 0.02, 0.05 * s), (x, y - 0.172 * s, z + 0.09 * s), UP, (1, 0, 0), M["pumpface"]))
