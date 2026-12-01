# Генерация иконок PWA: python3 tools/make-icons.py
from PIL import Image, ImageDraw, ImageFont
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'icons')
BRAND = (228, 87, 46)
SAFFRON = (243, 167, 18)
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'

def draw(size, maskable=False, rounded=True):
    S = size * 4  # суперсэмплинг для гладких краёв
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable or not rounded:
        d.rectangle([0, 0, S, S], fill=BRAND)
    else:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=BRAND)
    scale = 0.62 if maskable else 0.78  # безопасная зона маскируемой иконки
    font = ImageFont.truetype(FONT, int(S * 0.62 * scale))
    text = 'V'
    bb = d.textbbox((0, 0), text, font=font)
    w, hgt = bb[2] - bb[0], bb[3] - bb[1]
    x = (S - w) / 2 - bb[0]
    y = (S - hgt) / 2 - bb[1] + S * 0.04 * scale
    d.text((x, y), text, font=font, fill='white')
    # «Ударение» шафранового цвета над буквой
    cx, top = S / 2 + w * 0.12, y + bb[1] - S * 0.07 * scale
    L = S * 0.16 * scale
    d.line([(cx - L * 0.35, top + L * 0.55), (cx + L * 0.35, top - L * 0.25)], fill=SAFFRON, width=int(S * 0.055 * scale))
    return img.resize((size, size), Image.LANCZOS)

draw(192).save(os.path.join(OUT, 'icon-192.png'))
draw(512).save(os.path.join(OUT, 'icon-512.png'))
draw(512, maskable=True).save(os.path.join(OUT, 'icon-maskable-512.png'))
draw(180, rounded=False).convert('RGB').save(os.path.join(OUT, 'apple-touch-icon.png'))
print('ok')
