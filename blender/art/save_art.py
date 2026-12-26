"""Adds the glow of bright lights to the title page, loading screen and start menu pictures, and saves them for the web.

  python blender/art/save_art.py <the out folder of make_art.py>        Needs Pillow.
"""
import os
import sys

from PIL import Image, ImageChops, ImageEnhance, ImageFilter

SOURCE = sys.argv[1]
ART = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "public", "assets", "art")
SIZE = (2200, 1238)


def picture(name, size):
    return Image.open(os.path.join(SOURCE, f"{name}.png")).resize(size, Image.LANCZOS)


def glow(image, cut=205, radius=26, amount=0.55):
    hot = image.point(lambda v: max(0, v - cut) * 255 // (255 - cut))
    for r, k in ((radius, amount), (radius * 3, amount * 0.7)):
        image = ImageChops.screen(image, ImageEnhance.Brightness(hot.filter(ImageFilter.GaussianBlur(r))).enhance(k * 2))
    return image


street = picture("street", SIZE).convert("RGB").point(lambda v: int(255 * (v / 255) ** 1.22))
glow(ImageEnhance.Contrast(street).enhance(1.1)).save(os.path.join(ART, "street.webp"), quality=80)
# Darker towards the edges, so that the eye goes to her.
far = picture("far", SIZE).convert("RGB")
edge = Image.radial_gradient("L").resize((int(SIZE[0] * 1.5), int(SIZE[1] * 1.7)))
left, top = (edge.width - SIZE[0]) // 2, int(edge.height / 2 - SIZE[1] * 0.62)
edge = edge.crop((left, top, left + SIZE[0], top + SIZE[1])).point(lambda v: int(255 * max(0.16, 1 - (v / 255) * 1.5)))
far = ImageChops.multiply(ImageEnhance.Color(far).enhance(0.8), Image.merge("RGB", (edge,) * 3))
glow(ImageEnhance.Contrast(far).enhance(1.08), amount=0.35).save(os.path.join(ART, "far.webp"), quality=84)
near = picture("near", SIZE).convert("RGB").point(lambda v: int(255 * (v / 255) ** 1.2))
near = ImageEnhance.Contrast(ImageEnhance.Color(near).enhance(0.75)).enhance(1.08)
glow(near, amount=0.4).save(os.path.join(ART, "near.webp"), quality=84)
walk = picture("walk", SIZE).convert("RGBA")
clear = ImageEnhance.Contrast(walk.convert("RGB")).enhance(1.1)
clear.putalpha(walk.getchannel("A"))
clear.save(os.path.join(ART, "walk.webp"), quality=86)
os.makedirs(os.path.join(ART, "suspects"), exist_ok=True)
for name in ("walt", "mina", "otto", "nora"):
    picture(f"suspect-{name}", (720, 990)).convert("RGB").save(os.path.join(ART, "suspects", f"{name}.webp"), quality=82)
