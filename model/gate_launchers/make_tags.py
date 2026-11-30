# -*- coding: utf-8 -*-
"""
门口花火阵 —— 行灯名牌的图集 (gate_launchers.py 用; 每个型号一块「花名」名牌, 贴在行灯下方)
Run (系统 Python, 需要 Pillow): python model/gate_launchers/make_tags.py   -> model/gate_launchers/tags.png
一张横条图集, 每格 256x256 一块名牌: 暖纸底 + 深木边框 + 墨色花名 (单字大, 双字上下排)。
发光材质把它同时当底色和自发光贴图 —— 夜里纸面微微亮、字是暗的, 靠近了读得出是哪种花型的发射器。
格子顺序 TAGS 是 gate_launchers.py 与本脚本共用的契约, 改了要两边一起改。
"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
TAGS = ["菊", "小菊", "滝", "柳", "椰", "雨", "紅", "閃", "噴", "泉", "花火"]   # 与 gate_launchers.py 的 TAGS 一致
CELL, PAPER, INK, EDGE = 256, "#F1E4C8", "#2A2118", "#5A4229"


def font(size):
    for name in ("msyhbd.ttc", "msyh.ttc", "simhei.ttf", "simsun.ttc"):
        p = os.path.join("C:/Windows/Fonts", name)
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                continue
    return ImageFont.load_default()


def cell(label):
    im = Image.new("RGB", (CELL, CELL), PAPER)
    d = ImageDraw.Draw(im)
    d.rectangle([10, 10, CELL - 11, CELL - 11], outline=EDGE, width=7)
    d.rectangle([22, 22, CELL - 23, CELL - 23], outline=EDGE, width=2)
    if len(label) == 1:
        f = font(168)
        x0, y0, x1, y1 = d.textbbox((0, 0), label, font=f)
        d.text(((CELL - (x1 - x0)) / 2 - x0, (CELL - (y1 - y0)) / 2 - y0), label, font=f, fill=INK)
    else:
        f = font(96)
        for i, ch in enumerate(label[:2]):
            x0, y0, x1, y1 = d.textbbox((0, 0), ch, font=f)
            cy = CELL * (0.29 + 0.42 * i)
            d.text(((CELL - (x1 - x0)) / 2 - x0, cy - (y1 - y0) / 2 - y0), ch, font=f, fill=INK)
    return im


sheet = Image.new("RGB", (CELL * len(TAGS), CELL), PAPER)
for i, label in enumerate(TAGS):
    sheet.paste(cell(label), (i * CELL, 0))
out = os.path.join(HERE, "tags.png")
sheet.save(out)
print("saved", out, sheet.size, "cells", len(TAGS))
