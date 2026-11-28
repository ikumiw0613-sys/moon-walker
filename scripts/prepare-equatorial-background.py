"""Reduce compact stars in the licensed ESO panorama and reproject to J2000."""

import argparse
from pathlib import Path

import cv2
import numpy as np
from PIL import Image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tiff", type=Path)
    parser.add_argument("--out", type=Path, default=Path("public/sky-dome"))
    args = parser.parse_args()
    with Image.open(args.tiff) as image:
        if image.size != (6000, 3000) or image.mode != "RGB":
            parser.error("expected ESO eso0932a 6000×3000 RGB TIFF")
        rgb = np.asarray(image)
    height, width = rgb.shape[:2]
    samples = np.arange(256, dtype=np.float32) / 255
    linear_lut = np.where(samples <= 0.04045, samples / 12.92, ((samples + 0.055) / 1.055) ** 2.4)
    # Pad horizontally so the median operation also respects the meridian seam.
    padded = cv2.copyMakeBorder(rgb, 0, 0, 11, 11, cv2.BORDER_WRAP)
    diffuse = linear_lut[cv2.medianBlur(padded, 23)[:, 11:-11]]
    original = linear_lut[rgb]
    diffuse += 0.035 * np.maximum(original - diffuse, 0)

    ra = (0.5 - (np.arange(4096, dtype=np.float32) + 0.5) / 4096) * (2 * np.pi)
    dec = (0.5 - (np.arange(2048, dtype=np.float32) + 0.5) / 2048) * np.pi
    x = np.cos(dec[:, None]) * np.cos(ra)
    y = np.cos(dec[:, None]) * np.sin(ra)
    z = np.sin(dec[:, None])
    # ICRS to Galactic rotation used in the Gaia documentation.
    gx = -0.0548755604 * x - 0.8734370902 * y - 0.4838350155 * z
    gy = 0.4941094279 * x - 0.4448296300 * y + 0.7469822445 * z
    gz = -0.8676661490 * x - 0.1980763734 * y + 0.4559837762 * z
    longitude = np.arctan2(gy, gx)
    latitude = np.arcsin(np.clip(gz, -1, 1))
    src_x = ((0.5 - longitude / (2 * np.pi)) % 1) * width - 0.5
    src_y = np.clip((0.5 - latitude / np.pi) * height - 0.5, 0, height - 1)
    equatorial = cv2.remap(diffuse, src_x, src_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    args.out.mkdir(parents=True, exist_ok=True)
    for w in (1024, 2048, 4096):
        linear = cv2.resize(equatorial, (w, w // 2), interpolation=cv2.INTER_AREA)
        encoded = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055)
        target = args.out / f"equatorial-milky-way-{w}.webp"
        Image.fromarray(np.rint(np.clip(encoded, 0, 1) * 255).astype(np.uint8)).save(target, quality=90, method=6)
        print(target, target.stat().st_size)


if __name__ == "__main__":
    main()
