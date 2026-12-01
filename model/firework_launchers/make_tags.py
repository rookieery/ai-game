# -*- coding: utf-8 -*-
"""
烟花发射器 · 名牌图集 (launcher_kit 的 lamp_plate / 点火台用; 每个型号一块「花名」名牌, 吊在挑臂灯下)
Run (系统 Python, 需要 Pillow): python model/firework_launchers/make_tags.py   -> model/firework_launchers/tags.png
一张横条图集, 每格 256x340 一块竖长名牌: 象牙底 + 鎏金双线框 + 顶上一枚小新月 + 墨色简体花名 (单字大, 双字上下排)。
发光材质把它同时当底色和自发光贴图 —— 夜里象牙面微微亮、字是暗的, 靠近了读得出是哪种花型的发射器。
格子顺序 TAGS 是 launcher_kit.py 与本脚本共用的契约, 改了要两边一起改 (门口各型号 12 格 + 园内三型的 2 格 + 点火台 1 格, 共 15 格)。
全中文 (DESIGN.md: 全站文案中文) —— v2.5 的日文汉字行灯 (菊 / 滝 / 紅 / 閃 / 噴 …) 在 2026-12-01 的造型重做里换掉了。
"""
import os
import sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
TAGS = ["巨菊", "芯", "牡丹", "金菊", "瀑布", "银柳", "金椰", "银雨", "红星", "白闪", "喷泉", "金泉", "垂柳", "椰芯", "点火"]
CW, CH = 256, 340            # 竖长格 (名牌宽高比 0.26 : 0.34)
IVORY, GOLD, INK = "#EDE3CB", "#C9A227", "#1C1626"


def font(size):
    for name in ("msyhbd.ttc", "msyh.ttc", "simhei.ttf", "simsun.ttc"):
        p = os.path.join("C:/Windows/Fonts", name)
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                continue
    return ImageFont.load_default()


def centered(d, ch, f, cy, fill):
    x0, y0, x1, y1 = d.textbbox((0, 0), ch, font=f)
    d.text(((CW - (x1 - x0)) / 2 - x0, cy - (y1 - y0) / 2 - y0), ch, font=f, fill=fill)


def cell(label):
    im = Image.new("RGB", (CW, CH), IVORY)
    d = ImageDraw.Draw(im)
    d.rectangle([8, 8, CW - 9, CH - 9], outline=GOLD, width=5)          # 外金线
    d.rectangle([19, 19, CW - 20, CH - 20], outline=GOLD, width=2)      # 内金线 (界面「双金线」的语法)
    d.arc([CW / 2 - 13, 34, CW / 2 + 13, 60], 60, 300, fill=GOLD, width=3)   # 顶上一枚小新月 (园子的标记)
    if len(label) == 1:
        centered(d, label, font(150), CH * 0.56, INK)
    else:
        f = font(104)
        for i, ch in enumerate(label[:2]):
            centered(d, ch, f, CH * (0.40 + 0.30 * i), INK)
    return im


sheet = Image.new("RGB", (CW * len(TAGS), CH), IVORY)
for i, label in enumerate(TAGS):
    sheet.paste(cell(label), (i * CW, 0))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "tags.png")
sheet.save(out)
print("saved", out, sheet.size, "cells", len(TAGS))
