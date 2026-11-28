"""Extract the magnitude-limited HYG v4.1 data for the sky dome."""

import argparse
import csv
import json
import math
import struct
from pathlib import Path


def read_catalog(source):
    stars = []
    with source.open(encoding="utf-8-sig", newline="") as file:
        for row in csv.DictReader(file):
            try:
                identifier = int(row["id"])
                ra, dec, magnitude = (float(row[key]) for key in ("ra", "dec", "mag"))
            except ValueError:
                continue
            name = row["proper"].strip()
            if identifier <= 0 or name.casefold() in ("sol", "sun"):
                continue
            if not (0 <= ra < 24 and -90 <= dec <= 90 and math.isfinite(magnitude) and magnitude <= 8):
                continue
            try:
                color = float(row["ci"])
                if not math.isfinite(color):
                    color = math.nan
            except ValueError:
                color = math.nan
            stars.append((identifier, ra, dec, magnitude, color, name))
    return sorted(stars, key=lambda star: (star[3], star[0]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--out", type=Path, default=Path("public/sky-dome/hyg"))
    args = parser.parse_args()
    stars = read_catalog(args.csv)
    if not stars:
        parser.error("no valid stars found")
    args.out.mkdir(parents=True, exist_ok=True)
    with (args.out / "hyg-v41-mag8.bin").open("wb") as file:
        file.write(struct.pack("<4sI", b"HYG1", len(stars)))
        for identifier, ra, dec, magnitude, color, _ in stars:
            file.write(struct.pack("<Iffff", identifier, ra, dec, magnitude, color))
    names = {identifier: name for identifier, _, _, _, _, name in stars if name}
    (args.out / "hyg-v41-names.json").write_text(json.dumps(names, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    for limit in (6, 7, 8):
        print(f"m <= {limit}: {sum(star[3] <= limit for star in stars):,}")
    print(f"Missing B-V: {sum(math.isnan(star[4]) for star in stars):,}; names: {len(names):,}")


if __name__ == "__main__":
    main()
