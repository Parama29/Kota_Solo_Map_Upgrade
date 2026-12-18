"""Unit, property and integration tests for the real KRL CSV-to-JSON pipeline.

Does not modify production files. Run:
    python -m unittest discover -s test -p test_krl_pipeline.py -v
"""
import contextlib
import csv
import importlib.util
import io
import json
import random
import shutil
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("build_krl_data", ROOT / "tools" / "build_krl_data.py")
krl = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(krl)


class KRLUnitTest(unittest.TestCase):
    def test_station_name_normalization_and_slug(self):
        self.assertEqual(krl.norm("Stasiun Yogyakarta (Tugu)"), "yogyakarta")
        self.assertEqual(krl.slug(" Stasiun Solo Balapan "), "solo-balapan")

    def test_valid_clock_values_and_midnight(self):
        self.assertEqual(krl.to_min("0:00"), 0)
        self.assertEqual(krl.to_min("23:59"), 1439)
        self.assertEqual(krl.to_min("00:01+1"), 1441)
        self.assertEqual(krl.fmt("7:05+1"), "07:05+1")

    def test_invalid_clock_values_rejected(self):
        for value in ["", "12", "7:99", "24:00", "ab:cd", "-1:00", "01:01+2"]:
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    krl.to_min(value)
                with self.assertRaises(ValueError):
                    krl.fmt(value)

    def test_property_round_trip_1000_times(self):
        rng = random.Random(5221)
        for _ in range(1000):
            hour, minute, tomorrow = rng.randrange(24), rng.randrange(60), rng.randrange(2)
            raw = f"{hour}:{minute:02}" + ("+1" if tomorrow else "")
            self.assertEqual(krl.to_min(raw), krl.to_min(krl.fmt(raw)))
            self.assertEqual(krl.fmt(krl.fmt(raw)), krl.fmt(raw))

    def test_property_time_order_and_next_day(self):
        rng = random.Random(2026)
        for _ in range(1000):
            first = rng.randrange(1440)
            second = rng.randrange(first, 2880)
            def encode(minutes):
                return f"{(minutes // 60) % 24:02}:{minutes % 60:02}" + ("+1" if minutes >= 1440 else "")
            self.assertLessEqual(krl.to_min(encode(first)), krl.to_min(encode(second)))
            self.assertEqual(krl.to_min(encode(second)), second)

    def test_compact_json_preserves_types_and_order(self):
        fixture = {"names": ["a", "b"], "values": [0, 7, 13], "nested": {"x": True}, "time": "08:00"}
        raw = krl.compact(fixture, 2)
        self.assertEqual(json.loads(raw), fixture)
        self.assertLess(raw.find('"names"'), raw.find('"nested"'))


class KRLIntegrationTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.src = self.dir / "source"
        self.out = self.dir / "out"
        shutil.copytree(ROOT / "data" / "krl" / "source", self.src)
        self.old_src, self.old_out = krl.SRC, krl.OUT
        krl.SRC, krl.OUT = self.src, self.out

    def tearDown(self):
        krl.SRC, krl.OUT = self.old_src, self.old_out
        self.tmp.cleanup()

    def run_build(self):
        with contextlib.redirect_stdout(io.StringIO()) as output:
            krl.main()
        return output.getvalue()

    def test_full_pipeline_generates_compatible_json(self):
        message = self.run_build()
        self.assertIn("OK:", message)
        stations = json.loads((self.out / "stations.json").read_text(encoding="utf8"))
        schedule = json.loads((self.out / "schedule.json").read_text(encoding="utf8"))
        self.assertGreaterEqual(len(stations), 10)
        self.assertEqual(list(range(1, len(stations) + 1)), [s["urutan"] for s in stations])
        self.assertEqual(len({s["id"] for s in stations}), len(stations))
        for item in stations:
            self.assertTrue(-90 <= item["lat"] <= 90)
            self.assertTrue(-180 <= item["lng"] <= 180)
            self.assertTrue(item["name"] and item["short"])
            self.assertEqual(set(item), {"id", "name", "short", "urutan", "lat", "lng"})
            self.assertRegex(item["id"], r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
            self.assertIsInstance(item["lat"], float)
            self.assertIsInstance(item["lng"], float)
        self.assertGreaterEqual(len(schedule["arah"]), 2)
        for route in schedule["arah"]:
            self.assertEqual(len(route["stasiun"]), len(stations))
            self.assertEqual(set(route["stasiun"]), {s["id"] for s in stations})
            ids = [s["id"] for s in stations]
            self.assertIn(route["stasiun"], [ids, ids[::-1]])
            first_minutes = []
            for train in route["kereta"]:
                self.assertEqual(len(train["jam"]), len(stations))
                times = [krl.to_min(t) for t in train["jam"]]
                self.assertEqual(times, sorted(times))
                first_minutes.append(times[0])
            self.assertEqual(first_minutes, sorted(first_minutes))
        # Check backwards compatibility with JSON committed for website.
        production_stations = json.loads((ROOT / "data" / "krl" / "stations.json").read_text(encoding="utf8"))
        production_schedule = json.loads((ROOT / "data" / "krl" / "schedule.json").read_text(encoding="utf8"))
        self.assertEqual(stations, production_stations)
        self.assertEqual(schedule, production_schedule)

    def test_invalid_csv_preserves_existing_outputs(self):
        self.run_build()
        originals = {n: (self.out / n).read_bytes() for n in ("stations.json", "schedule.json")}
        cases = [
            ("koordinat-stasiun.csv", "latitude", "NaN"),
            ("koordinat-stasiun.csv", "longitude", "181"),
            ("jadwal-per-stasiun.csv", "urutan_stasiun", "9999"),
            ("jadwal-per-stasiun.csv", "urutan_stasiun", "not-int"),
            ("jadwal-per-stasiun.csv", "tanggal_berlaku", "2099-01-01"),
            ("jadwal-per-stasiun.csv", "jam_keberangkatan", "25:00"),
            ("jadwal-per-stasiun.csv", "nama_stasiun", "Unknown station"),
        ]
        for filename, field, value in cases:
            with self.subTest(field=field, value=value):
                path = self.src / filename
                previous = path.read_bytes()
                try:
                    with path.open(encoding="utf-8-sig", newline="") as f:
                        rows = list(csv.DictReader(f))
                    rows[0][field] = value
                    with path.open("w", encoding="utf8", newline="") as f:
                        w = csv.DictWriter(f, fieldnames=rows[0].keys())
                        w.writeheader()
                        w.writerows(rows)
                    with self.assertRaises(SystemExit) as err:
                        self.run_build()
                    self.assertEqual(err.exception.code, 1)
                    for n, data in originals.items():
                        self.assertEqual((self.out / n).read_bytes(), data)
                finally:
                    path.write_bytes(previous)

    def test_duplicate_train_station_row_rejected(self):
        path = self.src / "jadwal-per-stasiun.csv"
        with path.open(encoding="utf-8-sig", newline="") as f:
            rows = list(csv.DictReader(f))
        rows.append(rows[0].copy())
        with path.open("w", encoding="utf8", newline="") as f:
            w = csv.DictWriter(f, fieldnames=rows[0].keys())
            w.writeheader()
            w.writerows(rows)
        with self.assertRaises(SystemExit):
            self.run_build()
        self.assertFalse((self.out / "schedule.json").exists())

    def test_invalid_time_refuses_output(self):
        schedule = self.src / "jadwal-per-stasiun.csv"
        with schedule.open(encoding="utf-8-sig", newline="") as file:
            rows = list(csv.DictReader(file))
        rows[0]["jam_keberangkatan"] = "99:99"
        with schedule.open("w", encoding="utf8", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=rows[0].keys())
            writer.writeheader()
            writer.writerows(rows)
        with self.assertRaises(SystemExit) as error:
            self.run_build()
        self.assertEqual(error.exception.code, 1)
        self.assertFalse((self.out / "schedule.json").exists())

    def test_non_monotonic_schedule_refuses_output(self):
        schedule = self.src / "jadwal-per-stasiun.csv"
        with schedule.open(encoding="utf-8-sig", newline="") as file:
            rows = list(csv.DictReader(file))
        # The first run identifies the first train and its next station.
        first = rows[0]
        for row in rows[1:]:
            if row["relasi"] == first["relasi"] and row["nomor_ka"] == first["nomor_ka"] and row["perjalanan_ke"] == first["perjalanan_ke"] and int(row["urutan_stasiun"]) > int(first["urutan_stasiun"]):
                row["jam_keberangkatan"] = "00:00"
                break
        with schedule.open("w", encoding="utf8", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=rows[0].keys())
            writer.writeheader()
            writer.writerows(rows)
        with self.assertRaises(SystemExit):
            self.run_build()
        self.assertFalse((self.out / "stations.json").exists())


if __name__ == "__main__":
    unittest.main()
