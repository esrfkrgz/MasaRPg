"""portraits/ altındaki PNG portreleri oyunun kullandığı WebP dosyalarına dönüştürür.

Kullanım (Pillow gerekli; ComfyUI'nin Python'ı da olur):
    python scripts/portrelerHazirla.py

portraits/portraits.json içindeki her kişi için
src/assets/portraits/<yerleşim>/<id>.webp (416x608) ve <id>_k.webp (128x187) üretir.
Yeni bir kişi eklemek için PNG'yi portraits/<yerleşim>/<id>.png olarak koyun;
portraits.json'da yoksa klasör adından yerleşim alınır.
"""
import json
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "portraits")
OUT = os.path.join(ROOT, "src", "assets", "portraits")
SKIP = {"deneme"}

count = 0
for settlement in sorted(os.listdir(SRC)):
    folder = os.path.join(SRC, settlement)
    if not os.path.isdir(folder) or settlement in SKIP:
        continue
    os.makedirs(os.path.join(OUT, settlement), exist_ok=True)
    for name in sorted(os.listdir(folder)):
        if not name.lower().endswith(".png"):
            continue
        cid = os.path.splitext(name)[0]
        im = Image.open(os.path.join(folder, name)).convert("RGB")
        for suffix, size, quality in (("", (416, 608), 82), ("_k", (128, 187), 78)):
            im.resize(size, Image.LANCZOS).save(
                os.path.join(OUT, settlement, f"{cid}{suffix}.webp"), "WEBP", quality=quality, method=6
            )
        count += 1
print(f"{count} portre dönüştürüldü -> {OUT}")
