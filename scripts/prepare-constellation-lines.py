"""Join the Stellarium Modern constellation polylines to the shipped HYG catalog by HIP."""

import argparse
import csv
import json
import struct
from itertools import pairwise
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SKY_DOME = ROOT / "src/pages/prototypes/sky-dome"
STAR = struct.Struct("<Iffff")


def shipped_stars(path):
    data = path.read_bytes()
    magic, size = struct.unpack_from("<4sI", data)
    if magic != b"HYG1" or len(data) != 8 + size * STAR.size:
        raise ValueError("Invalid HYG1 catalog")
    return {
        struct.unpack_from("<I", data, offset)[0]: data[offset + 4:offset + 16]
        for offset in range(8, len(data), STAR.size)
    }


def resolve_hip_ids(csv_path, catalog, hips):
    matches = {}
    with csv_path.open(encoding="utf-8-sig", newline="") as file:
        for row in csv.DictReader(file):
            if not row["hip"] or int(row["hip"]) not in hips:
                continue
            hip = int(row["hip"])
            hyg = int(row["id"])
            if hip in matches:
                raise ValueError(f"HIP {hip} has multiple HYG records")
            if hyg not in catalog:
                raise ValueError(f"HIP {hip} / HYG {hyg} (magnitude {row['mag']}) is absent from HYG1")
            coordinates = struct.pack("<fff", *(float(row[key]) for key in ("ra", "dec", "mag")))
            if catalog[hyg] != coordinates:
                raise ValueError(f"HIP {hip} / HYG {hyg} differs from the shipped HYG1 record")
            matches[hip] = hyg
    missing = hips - matches.keys()
    if missing:
        raise ValueError(f"HIP IDs missing from HYG v4.1: {sorted(missing)}")
    return matches


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("modern_json", type=Path)
    parser.add_argument("hyg_csv", type=Path)
    parser.add_argument("--catalog", type=Path, default=ROOT / "public/sky-dome/hyg/hyg-v41-mag8.bin")
    parser.add_argument("--out", type=Path, default=SKY_DOME / "constellationSegments.json")
    args = parser.parse_args()
    definitions = json.loads((SKY_DOME / "constellationDefinitions.json").read_text(encoding="utf-8"))
    modern = json.loads(args.modern_json.read_text(encoding="utf-8"))
    source = {item["id"]: item["lines"] for item in modern["constellations"]}
    try:
        polylines = {item["id"]: source[f"CON modern {item['iau']}"] for item in definitions}
        hips = {hip for paths in polylines.values() for path in paths for hip in path}
        if any(type(hip) is not int or hip <= 0 for hip in hips):
            raise ValueError("The selected constellations must use Hipparcos endpoints")
        matches = resolve_hip_ids(args.hyg_csv, shipped_stars(args.catalog), hips)
    except (ValueError, KeyError) as error:
        parser.error(str(error))

    output = {}
    for identifier, paths in polylines.items():
        stars = [[hip, matches[hip]] for hip in sorted({hip for path in paths for hip in path})]
        segments = list(dict.fromkeys(tuple(sorted((matches[a], matches[b])))
                                      for path in paths for a, b in pairwise(path)))
        output[identifier] = {"stars": stars, "segments": segments}
        print(f"{identifier}: {len(stars)} stars, {len(segments)} segments")

    # Keep one readable entry per constellation while leaving the endpoint arrays compact.
    lines = [f"  {json.dumps(key)}: {json.dumps(value, separators=(',', ':'))}" for key, value in output.items()]
    args.out.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
