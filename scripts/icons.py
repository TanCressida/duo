# Génère l'icône Tandem : deux capsules en diagonale (bleu puis ambre) qui se passent le relais.
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import sys, os
out = sys.argv[1]
S = 2048  # suréchantillonnage

def capsule(size, x0, y0, x1, y1, w):
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    d.line([(x0, y0), (x1, y1)], fill=255, width=w)
    r = w // 2
    d.ellipse([x0 - r, y0 - r, x0 + r, y0 + r], fill=255)
    d.ellipse([x1 - r, y1 - r, x1 + r, y1 + r], fill=255)
    return m

def icon(size=S, pad_ratio=1.0, bg=True):
    img = Image.new("RGB", (size, size))
    top, bot = (0x1F, 0x22, 0x2A), (0x0B, 0x0C, 0x10)
    px = img.load()
    for y in range(size):
        t = y / (size - 1)
        c = tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3))
        for x in range(size):
            px[x, y] = c
    k = size / 1024 * pad_ratio
    off = size / 2 - 512 * k
    P = lambda v: off + v * k
    w = int(176 * k)
    a = capsule(size, P(258), P(690), P(560), P(388), w)   # bleu, en bas à gauche
    b = capsule(size, P(464), P(636), P(766), P(334), w)   # ambre, en haut à droite
    # décalage : les deux traits sont parallèles et se chevauchent sur ~20% de leur longueur
    blue = Image.new("RGB", (size, size), (0x3D, 0x6B, 0xF0))
    amber = Image.new("RGB", (size, size), (0xF2, 0xA9, 0x3B))
    img.paste(blue, (0, 0), a)
    img.paste(amber, (0, 0), b)
    inter = ImageChops.multiply(a, b)
    light = Image.new("RGB", (size, size), (0xFF, 0xE6, 0xC2))
    img.paste(light, (0, 0), inter)
    # liseré spéculaire discret en haut des capsules
    hl = ImageChops.subtract(ImageChops.add(a, b), ImageChops.offset(ImageChops.add(a, b), 0, int(6 * k)))
    hl = hl.filter(ImageFilter.GaussianBlur(2 * k))
    white = Image.new("RGB", (size, size), (255, 255, 255))
    img = Image.composite(white, img, hl.point(lambda v: int(v * 0.35)))
    return img

big = icon()
for name, s in [("icon-1024.png", 1024), ("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180)]:
    big.resize((s, s), Image.LANCZOS).save(os.path.join(out, name), optimize=True)
# Icône masquable (zone de sécurité 80%)
icon(S, 0.8).resize((512, 512), Image.LANCZOS).save(os.path.join(out, "maskable-512.png"), optimize=True)

# Écrans de lancement : fond neutre, icône centrée.
def splash(w, h, name):
    bgc = (0x0E, 0x0F, 0x12)
    im = Image.new("RGB", (w, h), bgc)
    ic = big.resize((int(w * 0.24),) * 2, Image.LANCZOS)
    mask = Image.new("L", ic.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, ic.size[0] - 1, ic.size[1] - 1], radius=int(ic.size[0] * 0.225), fill=255)
    im.paste(ic, ((w - ic.size[0]) // 2, (h - ic.size[1]) // 2), mask)
    im.save(os.path.join(out, name), optimize=True)
for w, h in [(1206, 2622), (1320, 2868), (1179, 2556), (1170, 2532), (828, 1792), (1125, 2436), (1242, 2688), (1290, 2796), (750, 1334)]:
    splash(w, h, f"splash-{w}x{h}.png")
print("ok")
