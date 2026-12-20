"""
ホーム画面に追加したときのアイコンを作る（public/ に書き出す）。
  python3 scripts/make-app-icons.py              … 仮のアイコン（緑の地に肉球）
  python3 scripts/make-app-icons.py 画像.png      … その画像から作る（正方形に切り抜く。透明な部分は背景色で塗る）
  python3 scripts/make-app-icons.py 画像.png "#112233"  … 背景色を指定
書き出すもの:
  public/icon-192.png / public/icon-512.png       … Android など（manifest）
  public/icon-maskable-512.png                   … Android の丸・角丸に切り抜かれるアイコン用（周りに余白を足す）
  public/apple-touch-icon.png（180）              … iPhone・iPad
"""
import sys
from PIL import Image, ImageDraw

OUT = "public"
bg = sys.argv[2] if len(sys.argv) > 2 else "#059669"


def placeholder(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size), bg)
    d = ImageDraw.Draw(img)
    s = size / 100
    white = "#ffffff"
    # 肉球（大きな玉 1 つと、指 4 つ）
    d.ellipse([30 * s, 45 * s, 70 * s, 80 * s], fill=white)
    for cx, cy in [(24, 38), (39, 25), (61, 25), (76, 38)]:
        d.ellipse([(cx - 8) * s, (cy - 10) * s, (cx + 8) * s, (cy + 10) * s], fill=white)
    return img


def from_image(path: str, size: int) -> Image.Image:
    src = Image.open(path).convert("RGBA")
    side = min(src.size)
    left, top = (src.width - side) // 2, (src.height - side) // 2
    src = src.crop((left, top, left + side, top + side)).resize((size, size), Image.LANCZOS)
    base = Image.new("RGBA", (size, size), bg)
    base.alpha_composite(src)
    return base.convert("RGB")


def make(size: int) -> Image.Image:
    return from_image(sys.argv[1], size) if len(sys.argv) > 1 else placeholder(size)


def maskable(size: int) -> Image.Image:
    # 丸く切り抜かれても欠けないよう、中身を 80% にして周りを背景色で埋める
    inner = make(int(size * 0.8))
    img = Image.new("RGB", (size, size), bg)
    img.paste(inner, ((size - inner.width) // 2, (size - inner.height) // 2))
    return img


make(192).save(f"{OUT}/icon-192.png", optimize=True)
make(512).save(f"{OUT}/icon-512.png", optimize=True)
maskable(512).save(f"{OUT}/icon-maskable-512.png", optimize=True)
make(180).save(f"{OUT}/apple-touch-icon.png", optimize=True)
print("public/ にアイコンを書き出しました")
