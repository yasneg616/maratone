"""MARATONE icon files from the logo's outline (LOGO in src/marks.tsx).

Writes public/logo.svg (page icon), desktop/icon.ico (window, taskbar),
desktop/icon.png (Linux, macOS), desktop/trayTemplate*.png (macOS menu bar) and
mark.png, note.png in android/app/src/main/res/drawable-nodpi.
Run from the project folder: python design/logo/icon.py  (needs Pillow)
"""
import math
from PIL import Image, ImageDraw

LOGO = 'M.04 7.2A8 8 0 0 1 7.2 .04V2.66A5.4 5.4 0 0 0 2.66 7.2ZM15.96 7.2A8 8 0 0 0 8.8 .04V2.66A5.4 5.4 0 0 1 13.34 7.2ZM.04 8.8H7.2V15.96A8 8 0 0 1 .04 8.8ZM15.96 8.8H8.8V15.96A8 8 0 0 0 15.96 8.8Z'

def arc(r, a, b, n=48):
    """Points round (8, 8) from angle a to b in degrees, clockwise from 3 o'clock."""
    return [(8 + r * math.cos(math.radians(a + (b - a) * i / n)),
             8 + r * math.sin(math.radians(a + (b - a) * i / n))) for i in range(n + 1)]
# the same outline as LOGO, as polygons for Pillow
ARCH = arc(8, 185.74, 264.26) + arc(5.4, 261.48, 188.52)
CUP = [(7.2, 8.8)] + arc(8, 95.74, 174.26)
MARK = [[(m * (x - 8) + 8, y) for x, y in part] for part in (ARCH, CUP) for m in (1, -1)]
INK, ACID = '#151517', '#c4ef1c'
PAD = 3.4  # margin round the 16-unit mark, in its own units

def tile(size):
    k = 8
    n = size * k
    img = Image.new('RGB', (n, n), ACID)
    u = n / (16 + 2 * PAD)
    for part in MARK:
        ImageDraw.Draw(img).polygon([((x + PAD) * u, (y + PAD) * u) for x, y in part], fill=INK)
    return img.resize((size, size), Image.LANCZOS)

sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
tile(256).save('desktop/icon.ico', sizes=[(s, s) for s in sizes], append_images=[tile(s) for s in sizes])
tile(1024).save('desktop/icon.png', optimize=True)

def outline(size, pad=1):
    """The mark alone, black on nothing: macOS paints it to suit its menu bar."""
    n = size * 8
    img = Image.new('L', (n, n), 0)
    u = n / (16 + 2 * pad)
    for part in MARK:
        ImageDraw.Draw(img).polygon([((x + pad) * u, (y + pad) * u) for x, y in part], fill=255)
    alpha = img.resize((size, size), Image.LANCZOS)
    black = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    black.putalpha(alpha)
    return black
outline(18).save('desktop/trayTemplate.png')
outline(36).save('desktop/trayTemplate@2x.png')

# Android: the launcher cuts its own shape out of a 108-unit square, of which the
# middle 66 always stay; the notification's icon counts only by its alpha.
res = 'android/app/src/main/res/drawable-nodpi/'
def launcher(size=432, mark=0.46):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    n = round(size * mark)
    img.paste(outline(n, 0), ((size - n) // 2, (size - n) // 2))
    return img
launcher().save(res + 'mark.png', optimize=True)
outline(96, 1.5).save(res + 'note.png', optimize=True)

side = 16 + 2 * PAD
d = LOGO
with open('public/logo.svg', 'w', encoding='utf-8') as f:
    f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-PAD} {-PAD} {side:g} {side:g}">'
            f'<path fill="{ACID}" d="M{-PAD} {-PAD}h{side:g}v{side:g}h-{side:g}z"/><path fill="{INK}" d="{d}"/></svg>\n')
