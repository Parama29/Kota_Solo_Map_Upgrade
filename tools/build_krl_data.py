#!/usr/bin/env python3
"""
Bangun data KRL Jogja-Solo untuk peta dari dua CSV sumber.

  data/krl/source/koordinat-stasiun.csv   (stasiun,latitude,longitude)
  data/krl/source/jadwal-per-stasiun.csv  (tanggal_berlaku,nomor_ka,relasi,urutan_stasiun,
                                           nama_stasiun,perjalanan_ke,jam_keberangkatan)

Hasil:
  data/krl/stations.json   daftar stasiun + koordinat (urut barat -> timur)
  data/krl/schedule.json   jadwal per arah, per kereta, per stasiun

Pakai:  python3 tools/build_krl_data.py            (dari folder root proyek)
Jadwal baru? Ganti CSV di data/krl/source/ lalu jalankan ulang skrip ini.
Skrip berhenti dengan pesan jelas jika data tidak konsisten.
"""
import csv, json, re, sys, collections, math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "krl" / "source"
OUT = ROOT / "data" / "krl"
TIME_RE = re.compile(r"^(\d{1,2}):(\d{2})(\+1)?$")


def norm(name):
    """'Stasiun Yogyakarta (Tugu)' / 'Yogyakarta' -> 'yogyakarta'."""
    n = re.sub(r"\(.*?\)", "", name or "")
    n = re.sub(r"^\s*stasiun\s+", "", n, flags=re.I)
    return re.sub(r"\s+", " ", n).strip().lower()


def slug(name):
    return norm(name).replace(" ", "-")


def to_min(t):
    m = TIME_RE.match(t.strip())
    if not m:
        raise ValueError(f"format jam tidak dikenal: {t!r}")
    h, mi, nextday = int(m[1]), int(m[2]), bool(m[3])
    if h > 23 or mi > 59:
        raise ValueError(f"jam tidak valid: {t!r}")
    return h * 60 + mi + (1440 if nextday else 0)


def fmt(t):
    m = TIME_RE.match(t.strip())
    if not m:
        raise ValueError(f"format jam tidak dikenal: {t!r}")
    # Use the same validation as to_min: format conversion must never
    # silently accept an impossible clock value.
    to_min(t)
    return f"{int(m[1]):02d}:{m[2]}" + ("+1" if m[3] else "")


def compact(obj, indent):
    """JSON berindentasi, tapi array berisi string/angka (jam, id stasiun) dibuat satu baris."""
    text = json.dumps(obj, ensure_ascii=False, indent=indent)
    text = re.sub(r"\[\s*((?:\"[^\"\n]*\"|-?\d+(?:\.\d+)?)(?:,\s*(?:\"[^\"\n]*\"|-?\d+(?:\.\d+)?))*)\s*\]",
                  lambda m: "[" + re.sub(r",\s+", ", ", m.group(1)) + "]", text)
    return text + "\n"


def main():
    problems = []

    # ---- stasiun ----
    coords = {}
    with open(SRC / "koordinat-stasiun.csv", encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            name = norm(r["stasiun"])
            try:
                lat, lng = float(r["latitude"]), float(r["longitude"])
                if not (math.isfinite(lat) and math.isfinite(lng) and -90 <= lat <= 90 and -180 <= lng <= 180):
                    raise ValueError("koordinat di luar rentang")
            except (TypeError, ValueError) as err:
                problems.append(f"stasiun {name!r}: {err}")
                continue
            if not name or name in coords:
                problems.append(f"nama stasiun kosong atau ganda: {name!r}")
                continue
            coords[name] = (r["stasiun"].strip(), lat, lng)

    # ---- jadwal ----
    with open(SRC / "jadwal-per-stasiun.csv", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    dates = sorted({r["tanggal_berlaku"] for r in rows})
    if len(dates) != 1 or not dates[0].strip():
        problems.append(f"tanggal_berlaku tidak tunggal: {dates}")

    by_rel = collections.OrderedDict()
    for r in rows:
        by_rel.setdefault(r["relasi"].strip(), []).append(r)

    arah, station_order = [], None
    for rel, rrows in by_rel.items():
        order = {}
        for r in rrows:
            try:
                seq = int(r["urutan_stasiun"])
            except (TypeError, ValueError):
                problems.append(f"{rel}: urutan_stasiun bukan bilangan bulat")
                continue
            name = r["nama_stasiun"].strip()
            if seq in order and order[seq] != name:
                problems.append(f"{rel}: nama stasiun tidak konsisten pada urutan {seq}")
            order[seq] = name
        names = [order[i] for i in sorted(order)]
        if sorted(order) != list(range(1, len(order) + 1)):
            problems.append(f"{rel}: urutan_stasiun tidak berurutan 1..n")
        if not names or any(not n for n in names):
            problems.append(f"{rel}: daftar stasiun kosong")
            continue
        ids = [slug(n) for n in names]
        if len(set(ids)) != len(ids):
            problems.append(f"{rel}: stasiun ganda dalam satu arah")
        for n, i in zip(names, ids):
            if i.replace("-", " ") not in coords:
                problems.append(f"{rel}: stasiun '{n}' tidak ada di CSV koordinat")
        if station_order is None:
            station_order = ids

        trains = collections.OrderedDict()
        for r in rrows:
            trains.setdefault((r["nomor_ka"].strip(), r["perjalanan_ke"]), []).append(r)
        kereta = []
        for (ka, trip), trs in trains.items():
            try:
                trs.sort(key=lambda r: int(r["urutan_stasiun"]))
                sequences = [int(r["urutan_stasiun"]) for r in trs]
            except (TypeError, ValueError):
                problems.append(f"{rel} {ka}: urutan stasiun tidak valid")
                continue
            if len(trs) != len(names):
                problems.append(f"{rel} {ka}: {len(trs)} stasiun, seharusnya {len(names)}")
                continue
            if sequences != list(range(1, len(names) + 1)) or [r["nama_stasiun"].strip() for r in trs] != names:
                problems.append(f"{rel} {ka}: urutan atau nama stasiun tidak konsisten")
                continue
            try:
                mins = [to_min(r["jam_keberangkatan"]) for r in trs]
            except ValueError as e:
                problems.append(f"{rel} {ka}: {e}")
                continue
            if any(b < a for a, b in zip(mins, mins[1:])):
                problems.append(f"{rel} {ka}: jam mundur di tengah perjalanan {[r['jam_keberangkatan'] for r in trs]}")
            kereta.append({"ka": ka, "jam": [fmt(r["jam_keberangkatan"]) for r in trs], "_s": mins[0]})
        kereta.sort(key=lambda k: k["_s"])
        for k in kereta:
            del k["_s"]
        dup = [k for k, c in collections.Counter(k["ka"] for k in kereta).items() if c > 1]
        if dup:
            problems.append(f"{rel}: nomor KA ganda {dup}")
        first, last = names[0], names[-1]
        arah.append({
            "id": f"{slug(first)}-{slug(last)}",
            "label": f"{first} → {last}",
            "tujuan": last,
            "stasiun": ids,
            "kereta": kereta,
        })

    # arah balik harus melewati stasiun yang sama (urutan terbalik)
    for a in arah:
        if sorted(a["stasiun"]) != sorted(station_order):
            problems.append(f"{a['id']}: daftar stasiun berbeda antar arah")

    if problems:
        print("DATA TIDAK VALID:")
        for p in problems:
            print("  -", p)
        sys.exit(1)

    stations = []
    for i, sid in enumerate(station_order, 1):
        full, lat, lng = coords[sid.replace("-", " ")]
        short = next(r["nama_stasiun"].strip() for r in rows if slug(r["nama_stasiun"]) == sid)
        stations.append({"id": sid, "name": full, "short": short, "urutan": i, "lat": lat, "lng": lng})
    unused = set(coords) - {s["id"].replace("-", " ") for s in stations}
    if unused:
        print("Peringatan: stasiun di CSV koordinat tidak ada di jadwal:", sorted(unused))

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "stations.json").write_text(compact(stations, 2), encoding="utf-8")
    (OUT / "schedule.json").write_text(compact({
        "berlaku_sejak": dates[0],
        "sumber": "data/krl/source/jadwal-per-stasiun.csv",
        "catatan": "Jam berformat HH:MM (WIB); akhiran +1 = lewat tengah malam (hari berikutnya).",
        "arah": arah,
    }, 1), encoding="utf-8")
    print(f"OK: {len(stations)} stasiun, " + ", ".join(f"{a['label']}: {len(a['kereta'])} KA" for a in arah))


if __name__ == "__main__":
    main()
