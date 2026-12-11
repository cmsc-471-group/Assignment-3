"""Preprocess 2022 (CD118) and 2024 (CD119) Census shapefiles and House election results.

Outputs:
  - data/processed/districts_2022.geojson
  - data/processed/house_2022_districts.csv
  - data/processed/house_2022_states.csv
  - data/processed/districts_2024.geojson
  - data/processed/house_2024_districts.csv
  - data/processed/house_2024_states.csv
"""

from __future__ import annotations

import csv
import json
import logging
import math
import re
import struct
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from pathlib import Path

from pypdf import PdfReader

logging.getLogger("pypdf").setLevel(logging.ERROR)

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
OUT_DIR = ROOT / "data" / "processed"

SHP_2022_ZIP = RAW_DIR / "cb_2022_us_cd118_5m.zip"
FEC_2022_XLSX = RAW_DIR / "federalelections2022.xlsx"

SHP_2024_ZIP = RAW_DIR / "cb_2024_us_cd119_5m.zip"
CLERK_2024_PDF = RAW_DIR / "statistics2024.pdf"

# 50 states FIPS -> Postal Abbreviation (excludes DC=11 and territories)
FIPS_TO_STATE = {
    "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA",
    "08": "CO", "09": "CT", "10": "DE", "12": "FL", "13": "GA",
    "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA",
    "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD",
    "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO",
    "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ",
    "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH",
    "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC",
    "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT",
    "51": "VA", "53": "WA", "55": "WV", "55": "WI", "56": "WY",
}
FIPS_TO_STATE["54"] = "WV"
STATE_TO_FIPS = {v: k for k, v in FIPS_TO_STATE.items()}

STATE_NAME_TO_ABBR = {
    "ALABAMA": "AL", "ALASKA": "AK", "ARIZONA": "AZ", "ARKANSAS": "AR",
    "CALIFORNIA": "CA", "COLORADO": "CO", "CONNECTICUT": "CT", "DELAWARE": "DE",
    "FLORIDA": "FL", "GEORGIA": "GA", "HAWAII": "HI", "IDAHO": "ID",
    "ILLINOIS": "IL", "INDIANA": "IN", "IOWA": "IA", "KANSAS": "KS",
    "KENTUCKY": "KY", "LOUISIANA": "LA", "MAINE": "ME", "MARYLAND": "MD",
    "MASSACHUSETTS": "MA", "MICHIGAN": "MI", "MINNESOTA": "MN", "MISSISSIPPI": "MS",
    "MISSOURI": "MO", "MONTANA": "MT", "NEBRASKA": "NE", "NEVADA": "NV",
    "NEW HAMPSHIRE": "NH", "NEW JERSEY": "NJ", "NEW MEXICO": "NM", "NEW YORK": "NY",
    "NORTH CAROLINA": "NC", "NORTH DAKOTA": "ND", "OHIO": "OH", "OKLAHOMA": "OK",
    "OREGON": "OR", "PENNSYLVANIA": "PA", "RHODE ISLAND": "RI", "SOUTH CAROLINA": "SC",
    "SOUTH DAKOTA": "SD", "TENNESSEE": "TN", "TEXAS": "TX", "UTAH": "UT",
    "VERMONT": "VT", "VIRGINIA": "VA", "WASHINGTON": "WA", "WEST VIRGINIA": "WV",
    "WISCONSIN": "WI", "WYOMING": "WY",
}
ABBR_TO_STATE_NAME = {v: k.title() for k, v in STATE_NAME_TO_ABBR.items()}


def read_dbf_records(dbf_bytes: bytes) -> list[dict[str, str]]:
    """Parse DBF attribute records from raw bytes."""
    num_rec, hdr_len, rec_len = struct.unpack("<IHH", dbf_bytes[4:12])
    fields = []
    pos = 32
    while dbf_bytes[pos] != 0x0D:
        name = dbf_bytes[pos : pos + 11].split(b"\x00")[0].decode("ascii")
        ftype = chr(dbf_bytes[pos + 11])
        flen = dbf_bytes[pos + 16]
        fields.append((name, ftype, flen))
        pos += 32

    records = []
    offset = hdr_len
    for _ in range(num_rec):
        rec_bytes = dbf_bytes[offset : offset + rec_len]
        offset += rec_len
        if rec_bytes[0:1] == b"*":
            continue
        cur = 1
        row = {}
        for name, _, flen in fields:
            val = rec_bytes[cur : cur + flen].decode("utf-8", "replace").strip()
            row[name] = val
            cur += flen
        records.append(row)
    return records


def ring_area_and_perimeter_m(ring: list[list[float]]) -> tuple[float, float]:
    """Compute signed planar area (m^2) and perimeter (m) using local equirectangular projection."""
    if len(ring) < 3:
        return 0.0, 0.0
    mean_lat = sum(pt[1] for pt in ring) / len(ring)
    cos_lat = math.cos(math.radians(mean_lat))
    m_per_lon = 111320.0 * cos_lat
    m_per_lat = 110540.0

    area2 = 0.0
    perim = 0.0
    for i in range(len(ring) - 1):
        x1, y1 = ring[i][0] * m_per_lon, ring[i][1] * m_per_lat
        x2, y2 = ring[i + 1][0] * m_per_lon, ring[i + 1][1] * m_per_lat
        area2 += x1 * y2 - x2 * y1
        perim += math.hypot(x2 - x1, y2 - y1)
    return area2 * 0.5, perim


def polygon_polsby_popper(rings: list[list[list[float]]]) -> float:
    """Compute Polsby-Popper compactness (4 * pi * A / P^2) in [0, 1]."""
    total_area = 0.0
    total_perim = 0.0
    for ring in rings:
        signed_a, p = ring_area_and_perimeter_m(ring)
        total_area += -signed_a
        total_perim += p
    total_area = abs(total_area)
    if total_perim <= 0:
        return 0.0
    pp = (4.0 * math.pi * total_area) / (total_perim ** 2)
    return min(1.0, max(0.0, pp))


def read_shapefile_polygons(shp_bytes: bytes) -> list[tuple[list[list[list[float]]], float]]:
    """Parse polygon geometries and Polsby-Popper scores from a .shp file."""
    pos = 100
    geometries = []
    while pos < len(shp_bytes):
        _, content_len_words = struct.unpack(">II", shp_bytes[pos : pos + 8])
        pos += 8
        rec = shp_bytes[pos : pos + content_len_words * 2]
        pos += content_len_words * 2

        shape_type = struct.unpack("<i", rec[0:4])[0]
        if shape_type == 0:
            geometries.append(([], 0.0))
            continue
        if shape_type != 5:
            raise ValueError(f"Unsupported shape type {shape_type}")

        num_parts, num_points = struct.unpack("<ii", rec[36:44])
        parts = list(struct.unpack(f"<{num_parts}i", rec[44 : 44 + 4 * num_parts]))
        pts_start = 44 + 4 * num_parts
        pts = [
            [round(x, 4), round(y, 4)]
            for x, y in (
                struct.unpack("<dd", rec[pts_start + 16 * i : pts_start + 16 * (i + 1)])
                for i in range(num_points)
            )
        ]

        rings = []
        for idx, start in enumerate(parts):
            end = parts[idx + 1] if idx + 1 < num_parts else num_points
            rings.append(pts[start:end])

        pp = polygon_polsby_popper(rings)
        geometries.append((rings, pp))
    return geometries


def rings_to_geojson_geometry(rings: list[list[list[float]]]) -> dict:
    """Group shapefile rings (CW outer, CCW hole) into GeoJSON Polygon/MultiPolygon."""
    polygons: list[list[list[list[float]]]] = []
    for ring in rings:
        signed_a, _ = ring_area_and_perimeter_m(ring)
        if signed_a <= 0 or not polygons:
            polygons.append([ring])
        else:
            polygons[-1].append(ring)
    if len(polygons) == 1:
        return {"type": "Polygon", "coordinates": polygons[0]}
    return {"type": "MultiPolygon", "coordinates": polygons}


def col_idx(ref: str) -> int:
    m = re.match(r"([A-Z]+)", ref)
    idx = 0
    for ch in m.group(1):
        idx = idx * 26 + (ord(ch) - 64)
    return idx - 1


def normalize_party(party: str) -> str:
    p = party.strip().rstrip("*").strip().upper()
    if not p:
        return "OTHER"
    if p == "D" or p == "DFL" or p.startswith("D/") or p.startswith("D-") or "DEM" in p:
        return "D"
    if p == "R" or p.startswith("R/") or p.startswith("R-") or "REP" in p:
        return "R"
    return "OTHER"


def parse_int_or_none(val: str) -> int | None:
    v = val.strip().replace(",", "")
    if not v:
        return None
    try:
        return int(float(v))
    except ValueError:
        return None


def finalize_district_winner(d: dict) -> None:
    if not d["winner_party"]:
        if d["dem_votes"] >= d["rep_votes"] and d["dem_votes"] > 0:
            d["winner_party"] = "D"
        elif d["rep_votes"] > d["dem_votes"]:
            d["winner_party"] = "R"
        else:
            d["winner_party"] = "OTHER"


def parse_fec_house_2022() -> dict[str, dict]:
    """Parse '8. US House Results by State' from federalelections2022.xlsx."""
    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(FEC_2022_XLSX) as z:
        ss = [
            e.text or ""
            for e in ET.fromstring(z.read("xl/sharedStrings.xml")).iter(f"{{{ns['s']}}}t")
        ]
        root = ET.fromstring(z.read("xl/worksheets/sheet8.xml"))

    districts: dict[str, dict] = defaultdict(
        lambda: {
            "state_abbr": "",
            "state_name": "",
            "district": "",
            "dem_votes": 0,
            "rep_votes": 0,
            "other_votes": 0,
            "total_votes": 0,
            "winner_party": "",
            "winner_name": "",
            "unopposed": False,
            "_cands": defaultdict(lambda: {"votes": 0, "parties": set(), "won": False, "name": ""}),
        }
    )

    for r in root.findall(".//s:row", ns)[1:]:
        row: dict[int, str] = {}
        for c in r.findall("s:c", ns):
            v = c.find("s:v", ns)
            if v is not None:
                val = ss[int(v.text)] if c.attrib.get("t") == "s" else v.text
                row[col_idx(c.attrib["r"])] = val.strip()

        state_abbr = row.get(1, "")
        state_name = row.get(2, "")
        dist_raw = row.get(3, "")
        fec_id = row.get(4, "")
        cand_name = row.get(8, "")
        party_raw = row.get(10, "")
        gen_votes_raw = row.get(15, "")
        ge_winner = row.get(22, "")

        if state_abbr not in STATE_TO_FIPS:
            continue
        m_dist = re.fullmatch(r"(\d{2})(?:-(Full Term|Unexpired Term))?", dist_raw)
        if not m_dist:
            continue
        dist_num, term_kind = m_dist.group(1), m_dist.group(2) or "Full Term"
        if cand_name in ("District Votes:", "Party Votes:", "State Votes:"):
            continue
        if not fec_id or (fec_id == "n/a" and "Scattered" not in cand_name and "Write" not in cand_name):
            continue

        geoid = f"{STATE_TO_FIPS[state_abbr]}{dist_num}"
        d = districts[geoid]
        if d.get("_term_kind") == "Full Term" and term_kind == "Unexpired Term":
            continue
        if d.get("_term_kind") == "Unexpired Term" and term_kind == "Full Term":
            d["unopposed"] = False
            d["_cands"].clear()
        d["_term_kind"] = term_kind
        d["state_abbr"] = state_abbr
        d["state_name"] = state_name
        d["district"] = dist_num

        p_norm = normalize_party(party_raw)
        if gen_votes_raw.lower() == "unopposed":
            d["unopposed"] = True
            cand = d["_cands"][(fec_id.strip(), cand_name)]
            cand["name"] = cand_name
            if p_norm != "OTHER":
                cand["parties"].add(p_norm)
            if ge_winner == "W":
                cand["won"] = True
            continue

        votes = parse_int_or_none(gen_votes_raw)
        if votes is None and ge_winner != "W":
            continue

        cand = d["_cands"][(fec_id.strip(), cand_name)]
        cand["name"] = cand_name
        if p_norm != "OTHER":
            cand["parties"].add(p_norm)
        if votes:
            cand["votes"] += votes
        if ge_winner == "W":
            cand["won"] = True

    for d in districts.values():
        cands = d.pop("_cands")
        d.pop("_term_kind", None)
        for cand in cands.values():
            p_final = "D" if "D" in cand["parties"] else ("R" if "R" in cand["parties"] else "OTHER")
            if p_final == "D":
                d["dem_votes"] += cand["votes"]
            elif p_final == "R":
                d["rep_votes"] += cand["votes"]
            else:
                d["other_votes"] += cand["votes"]
            d["total_votes"] += cand["votes"]
            if cand["won"]:
                d["winner_party"] = p_final
                d["winner_name"] = cand["name"]
        finalize_district_winner(d)
    return dict(districts)


def parse_clerk_house_2024() -> dict[str, dict]:
    """Parse 'FOR UNITED STATES REPRESENTATIVE' sections from statistics2024.pdf."""
    reader = PdfReader(CLERK_2024_PDF)
    districts: dict[str, dict] = {}
    cur_state = None
    in_house = False
    cur_geoid = None
    last_cand_party = "OTHER"

    non_candidate_labels = {"blank", "void", "blank and void", "overvotes", "undervotes"}

    for page in reader.pages:
        txt = page.extract_text(extraction_mode="layout")
        for raw_line in txt.splitlines():
            line = raw_line.replace("\xa0", " ").strip()
            if not line:
                continue

            clean_hdr = re.sub(r"[—\-]+Continued$", "", line).strip()
            if clean_hdr in STATE_NAME_TO_ABBR:
                cur_state = STATE_NAME_TO_ABBR[clean_hdr]
                in_house = False
                cur_geoid = None
                continue

            if line.startswith("FOR UNITED STATES REPRESENTATIVE"):
                in_house = True
                cur_geoid = None
                continue

            if line.startswith("FOR ") or line.startswith("Recapitulation"):
                in_house = False
                cur_geoid = None
                continue

            if not in_house or not cur_state:
                continue

            # Ignore footnote lines
            if re.match(r"^\d+\s+[A-Z]", line) and "..." not in line and "…" not in line:
                continue

            m_dist = re.match(r"^(\d+)\.\s+(.*)$", line)
            m_atlarge = re.match(r"^At\s+Large\.\s*(.*)$", line, re.I) or (
                line.lower().startswith("at large") and cur_state in {"AK", "DE", "ND", "SD", "VT", "WY"}
            )
            if m_dist:
                dist_num = f"{int(m_dist.group(1)):02d}"
                cur_geoid = f"{STATE_TO_FIPS[cur_state]}{dist_num}"
                rest = m_dist.group(2).strip()
                last_cand_party = "OTHER"
            elif isinstance(m_atlarge, re.Match):
                dist_num = "00"
                cur_geoid = f"{STATE_TO_FIPS[cur_state]}{dist_num}"
                rest = m_atlarge.group(1).strip()
                last_cand_party = "OTHER"
            elif m_atlarge:
                dist_num = "00"
                cur_geoid = f"{STATE_TO_FIPS[cur_state]}{dist_num}"
                rest = re.sub(r"^At\s+Large[.\s]*", "", line, flags=re.I).strip()
                last_cand_party = "OTHER"
            else:
                rest = line

            if not cur_geoid or not rest:
                continue

            if cur_geoid not in districts:
                districts[cur_geoid] = {
                    "state_abbr": cur_state,
                    "state_name": ABBR_TO_STATE_NAME[cur_state],
                    "district": cur_geoid[2:],
                    "dem_votes": 0,
                    "rep_votes": 0,
                    "other_votes": 0,
                    "total_votes": 0,
                    "winner_party": "",
                    "winner_name": "",
                    "unopposed": False,
                    "_best_votes": -1,
                }
            d = districts[cur_geoid]

            # Extract trailing vote count or unopposed marker
            m_votes = re.match(r"^(.*?)\s*\.{2,}\s*([\d,]+)$", rest)
            if not m_votes:
                # Check unopposed candidate line (no dots/votes)
                if "unopposed" in rest.lower() or (
                    "," in rest and ("Republican" in rest or "Democrat" in rest)
                ):
                    label_part = re.sub(r"\.{2,}.*$", "", rest).strip()
                    p_norm = normalize_party(label_part.split(",")[-1])
                    d["unopposed"] = True
                    if p_norm != "OTHER":
                        last_cand_party = p_norm
                        if not d["winner_party"]:
                            d["winner_party"] = p_norm
                            d["winner_name"] = label_part.split(",")[0].strip()
                continue

            label_part = m_votes.group(1).strip()
            votes = int(m_votes.group(2).replace(",", ""))
            if label_part.lower() in non_candidate_labels:
                continue

            # Determine if this is a primary candidate line ("Name, Party") or fusion sub-line ("Conservative")
            is_indented = len(raw_line) - len(raw_line.lstrip(" ")) >= 12
            if "," in label_part and not label_part.lower().startswith("write-in"):
                cand_name, party_str = [x.strip() for x in label_part.rsplit(",", 1)]
                p_norm = normalize_party(party_str)
                last_cand_party = p_norm
                if votes > d["_best_votes"]:
                    d["_best_votes"] = votes
                    d["winner_party"] = p_norm
                    d["winner_name"] = cand_name
            elif is_indented and last_cand_party in ("D", "R"):
                # Fusion-voting sub-line (e.g. Working Families under Democrat, Conservative under Republican)
                p_norm = last_cand_party
            else:
                p_norm = normalize_party(label_part)
                if p_norm == "OTHER":
                    last_cand_party = "OTHER"

            if p_norm == "D":
                d["dem_votes"] += votes
            elif p_norm == "R":
                d["rep_votes"] += votes
            else:
                d["other_votes"] += votes
            d["total_votes"] += votes

    for d in districts.values():
        d.pop("_best_votes", None)
        finalize_district_winner(d)
    return districts


def export_year(year: int, shp_zip: Path, election_data: dict[str, dict]) -> None:
    """Join shapefile + election data and export GeoJSON, district CSV, and state CSV."""
    with zipfile.ZipFile(shp_zip) as z:
        dbf_name = next(n for n in z.namelist() if n.endswith(".dbf"))
        shp_name = next(n for n in z.namelist() if n.endswith(".shp"))
        attrs = read_dbf_records(z.read(dbf_name))
        geoms = read_shapefile_polygons(z.read(shp_name))

    features = []
    district_rows = []
    state_agg: dict[str, dict] = defaultdict(
        lambda: {
            "state_fips": "",
            "state_abbr": "",
            "state_name": "",
            "seats": 0,
            "contested_seats": 0,
            "dem_seats": 0,
            "rep_seats": 0,
            "dem_votes": 0,
            "rep_votes": 0,
            "total_votes": 0,
            "wasted_dem": 0.0,
            "wasted_rep": 0.0,
            "pp_sum": 0.0,
        }
    )

    for attr, (rings, pp) in zip(attrs, geoms):
        state_fp = attr["STATEFP"]
        if state_fp not in FIPS_TO_STATE:
            continue
        geoid = attr["GEOID"]
        rec = election_data.get(geoid)
        if not rec:
            raise KeyError(f"Missing {year} record for {geoid} ({attr['NAMELSAD']})")

        two_party = rec["dem_votes"] + rec["rep_votes"]
        margin_pct = (
            round((rec["dem_votes"] - rec["rep_votes"]) / two_party, 4)
            if two_party > 0
            else (1.0 if rec["winner_party"] == "D" else -1.0)
        )

        if rec["dem_votes"] > 0 and rec["rep_votes"] > 0:
            threshold = two_party / 2.0
            if rec["dem_votes"] > rec["rep_votes"]:
                wasted_d = rec["dem_votes"] - threshold
                wasted_r = float(rec["rep_votes"])
            else:
                wasted_d = float(rec["dem_votes"])
                wasted_r = rec["rep_votes"] - threshold
        else:
            wasted_d = 0.0
            wasted_r = 0.0

        props = {
            "geoid": geoid,
            "state_fips": state_fp,
            "state_abbr": rec["state_abbr"],
            "state_name": rec["state_name"],
            "district": rec["district"],
            "namelsad": attr["NAMELSAD"],
            "winner_party": rec["winner_party"],
            "winner_name": rec["winner_name"],
            "dem_votes": rec["dem_votes"],
            "rep_votes": rec["rep_votes"],
            "other_votes": rec["other_votes"],
            "total_votes": rec["total_votes"],
            "margin_pct": margin_pct,
            "polsby_popper": round(pp, 4),
            "wasted_dem": round(wasted_d, 1),
            "wasted_rep": round(wasted_r, 1),
            "unopposed": rec["unopposed"],
            "aland_km2": round(int(attr["ALAND"]) / 1e6, 2),
        }
        features.append(
            {
                "type": "Feature",
                "properties": props,
                "geometry": rings_to_geojson_geometry(rings),
            }
        )
        district_rows.append(props)

        st = state_agg[rec["state_abbr"]]
        st["state_fips"] = state_fp
        st["state_abbr"] = rec["state_abbr"]
        st["state_name"] = rec["state_name"]
        st["seats"] += 1
        if rec["dem_votes"] > 0 and rec["rep_votes"] > 0:
            st["contested_seats"] += 1
        if rec["winner_party"] == "D":
            st["dem_seats"] += 1
        elif rec["winner_party"] == "R":
            st["rep_seats"] += 1
        st["dem_votes"] += rec["dem_votes"]
        st["rep_votes"] += rec["rep_votes"]
        st["total_votes"] += rec["total_votes"]
        st["wasted_dem"] += wasted_d
        st["wasted_rep"] += wasted_r
        st["pp_sum"] += pp

    geojson_path = OUT_DIR / f"districts_{year}.geojson"
    geojson_path.write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":")),
        encoding="utf-8",
    )

    dist_csv_path = OUT_DIR / f"house_{year}_districts.csv"
    with dist_csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(district_rows[0].keys()))
        writer.writeheader()
        writer.writerows(sorted(district_rows, key=lambda x: x["geoid"]))

    state_rows = []
    for abbr in sorted(state_agg):
        st = state_agg[abbr]
        two_party = st["dem_votes"] + st["rep_votes"]
        dem_vote_share = st["dem_votes"] / two_party if two_party > 0 else 0.0
        dem_seat_share = st["dem_seats"] / st["seats"]
        eff_gap = (
            (st["wasted_rep"] - st["wasted_dem"]) / two_party
            if st["seats"] >= 2 and two_party > 0
            else 0.0
        )
        state_rows.append(
            {
                "state_fips": st["state_fips"],
                "state_abbr": st["state_abbr"],
                "state_name": st["state_name"],
                "seats": st["seats"],
                "contested_seats": st["contested_seats"],
                "dem_seats": st["dem_seats"],
                "rep_seats": st["rep_seats"],
                "dem_votes": st["dem_votes"],
                "rep_votes": st["rep_votes"],
                "total_votes": st["total_votes"],
                "dem_vote_share": round(dem_vote_share, 4),
                "dem_seat_share": round(dem_seat_share, 4),
                "seat_vote_gap": round(dem_seat_share - dem_vote_share, 4),
                "efficiency_gap": round(eff_gap, 4),
                "wasted_dem": round(st["wasted_dem"], 1),
                "wasted_rep": round(st["wasted_rep"], 1),
                "mean_polsby_popper": round(st["pp_sum"] / st["seats"], 4),
            }
        )

    state_csv_path = OUT_DIR / f"house_{year}_states.csv"
    with state_csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(state_rows[0].keys()))
        writer.writeheader()
        writer.writerows(state_rows)

    d_seats = sum(s["dem_seats"] for s in state_rows)
    r_seats = sum(s["rep_seats"] for s in state_rows)
    print(
        f"[{year}] {len(features)} districts ({d_seats} D / {r_seats} R) -> "
        f"{geojson_path.name} ({geojson_path.stat().st_size} B), "
        f"{dist_csv_path.name} ({dist_csv_path.stat().st_size} B), "
        f"{state_csv_path.name} ({state_csv_path.stat().st_size} B)"
    )


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    export_year(2022, SHP_2022_ZIP, parse_fec_house_2022())
    export_year(2024, SHP_2024_ZIP, parse_clerk_house_2024())


if __name__ == "__main__":
    main()
