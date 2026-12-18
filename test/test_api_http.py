"""Real PHP HTTP integration and randomized input validation tests.

Starts its own temporary localhost-only PHP server, makes only local requests,
and stops the server. Never invokes Gemini with a valid message.
Run: python -m unittest discover -s test -p test_api_http.py -v
"""
import json
import os
import random
import socket
import shutil
import tempfile
import subprocess
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PHP = Path("C:/xampp/php/php.exe")


class APIHttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not PHP.is_file():
            raise unittest.SkipTest("PHP CLI was not found at " + str(PHP))
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        cls.url = f"http://127.0.0.1:{port}"
        cls.server = subprocess.Popen(
            [str(PHP), "-S", f"127.0.0.1:{port}", "-t", str(ROOT)],
            cwd=str(ROOT),
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        for attempt in range(80):
            if cls.server.poll() is not None:
                raise RuntimeError("Local PHP test server stopped unexpectedly")
            try:
                with urllib.request.urlopen(cls.url + "/api/index.php?path=health", timeout=2):
                    break
            except urllib.error.HTTPError:
                break  # HTTP 503 can be normal when MySQL is offline.
            except (urllib.error.URLError, TimeoutError):
                time.sleep(0.1)
        else:
            cls.server.terminate()
            raise RuntimeError("Local PHP test server did not start")

    @classmethod
    def tearDownClass(cls):
        if getattr(cls, "server", None):
            cls.server.terminate()
            try:
                cls.server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                cls.server.kill()

    def request(self, path, params=None, method="GET", data=None):
        suffix = "" if not params else "?" + urllib.parse.urlencode(params)
        body = None if data is None else data.encode("utf8")
        req = urllib.request.Request(
            self.url + path + suffix, data=body, method=method,
            headers={"Content-Type": "application/json"} if body is not None else {},
        )
        try:
            response = urllib.request.urlopen(req, timeout=6)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            body = response.read().decode("utf8")
            parsed = None if not body else json.loads(body)
            return response.status, dict(response.headers), parsed

    def test_get_modes_and_destinations_shape(self):
        for endpoint in ("modes", "destinations"):
            with self.subTest(endpoint=endpoint):
                status, headers, json_data = self.request("/api/index.php", {"path": endpoint})
                self.assertEqual(status, 200)
                self.assertIn("Access-Control-Allow-Origin", headers)
                self.assertIn("data", json_data)
                self.assertIsInstance(json_data["data"], list)
                self.assertGreater(len(json_data["data"]), 0)
                self.assertIn(json_data["data"][0].get("id"), range(1, 1000000))
                self.assertIn(headers.get("X-Data-Source", "db"), ("db", "file-fallback"))

    def test_routes_shape(self):
        status, headers, data = self.request("/api/index.php", {"path": "routes"})
        self.assertEqual(status, 200)
        self.assertIsInstance(data["data"], list)
        self.assertGreater(len(data["data"]), 0)
        row = data["data"][0]
        for key in ("id", "destination_id", "mode_id", "latitude", "longitude"):
            self.assertIn(key, row)

    def test_empty_filtered_routes_is_empty_array_not_backend_error(self):
        status, _, result = self.request("/api/index.php", {"path": "routes", "destination_id": "999999"})
        self.assertEqual(status, 200)
        self.assertEqual(result["data"], [])

    def test_get_stops_and_transit_routes(self):
        for endpoint in ("stops", "transit-routes"):
            status, _, body = self.request("/api/index.php", {"path": endpoint})
            self.assertEqual(status, 200)
            self.assertIsInstance(body["data"], list)
            self.assertGreater(len(body["data"]), 0)
        status, _, body = self.request("/api/index.php", {"path": "transit-routes", "route_code": "1"})
        self.assertEqual(status, 200)
        self.assertEqual(body["data"]["route_code"], "1")
        self.assertGreater(len(body["data"]["segments"]), 0)

    def test_health_returns_explicit_database_status(self):
        status, _, body = self.request("/api/index.php", {"path": "health"})
        self.assertIn(status, (200, 503))
        self.assertTrue("data" in body or "error" in body)

    def test_reject_post_and_options_preflight(self):
        status, headers, body = self.request("/api/index.php", {"path": "destinations"}, "POST")
        self.assertEqual(status, 405)
        self.assertIn("Allow", headers)
        self.assertIn("error", body)
        status, headers, _ = self.request("/api/index.php", {"path": "destinations"}, "OPTIONS")
        self.assertEqual(status, 204)
        self.assertIn("GET", headers.get("Access-Control-Allow-Methods", ""))

    def test_input_integer_and_coordinate_bounds(self):
        cases = [
            {"path": "routes", "destination_id": "-1"},
            {"path": "routes", "mode_id": "0"},
            {"path": "routes", "destination_id": "x"},
            {"path": "routes", "origin_lat": "100", "origin_lng": "110"},
            {"path": "routes", "origin_lat": "-7", "origin_lng": "190"},
            {"path": "routes", "origin_lat": "-7"},
            {"path": "routes", "origin_lng": "110"},
            {"path": "routes", "origin_lat": "nan", "origin_lng": "110"},
            {"path": "transit-routes", "route_code": "../config.php"},
            {"path": "stops", "route_code": "x/y"},
        ]
        for params in cases:
            with self.subTest(params=params):
                status, _, body = self.request("/api/index.php", params)
                self.assertEqual(status, 400)
                self.assertIn("error", body)

    def test_property_invalid_positive_ids_80_random_inputs(self):
        rng = random.Random(20261122)
        for _ in range(80):
            value = rng.choice(["x" * rng.randrange(1, 10), str(-rng.randrange(1, 100000)), str(rng.random())])
            status, _, _ = self.request("/api/index.php", {"path": "routes", "destination_id": value})
            self.assertEqual(status, 400, value)

    def test_property_invalid_coordinates_40_random_inputs(self):
        rng = random.Random(20261122)
        for _ in range(40):
            lat = rng.choice([-rng.uniform(90.01, 500), rng.uniform(90.01, 500)])
            status, _, _ = self.request("/api/index.php",
                                        {"path": "routes", "origin_lat": str(lat), "origin_lng": "110.82"})
            self.assertEqual(status, 400, str(lat))

    def test_ai_rejects_unsupported_http_verbs_without_external_api(self):
        status, headers, body = self.request("/api/ai.php", method="GET")
        self.assertEqual(status, 405)
        self.assertEqual(headers.get("Allow"), "POST")
        self.assertIn("error", body)

    def test_ai_rejects_invalid_json_without_external_api(self):
        status, _, body = self.request("/api/ai.php", method="POST", data="{ invalid json")
        self.assertEqual(status, 400)
        self.assertIn("error", body)

    def test_ai_rejects_empty_and_excessive_messages_without_external_api(self):
        for payload, expected in [
            ('{"message":"   "}', "Pesan tidak boleh kosong."),
            (json.dumps({"message": "a" * 4001}), "Pesan terlalu panjang.")
        ]:
            with self.subTest(expected=expected):
                status, _, body = self.request("/api/ai.php", method="POST", data=payload)
                self.assertEqual(status, 400)
                self.assertEqual(body["error"]["message"], expected)


class ForcedFallbackTest(unittest.TestCase):
    request = APIHttpTest.request

    @classmethod
    def setUpClass(cls):
        if not PHP.is_file():
            raise unittest.SkipTest("PHP CLI unavailable")
        cls.tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.tmp.cleanup)
        root = Path(cls.tmp.name)
        (root / "api").mkdir()
        for n in ("index.php", "db.php", "fallback.php", "ai.php"):
            shutil.copy2(ROOT / "api" / n, root / "api" / n)
        shutil.copytree(ROOT / "data", root / "data")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            dead_port = sock.getsockname()[1]
        (root / "api/config.php").write_text(
            "<?php return ['db'=>['host'=>'127.0.0.1','port'=>" + str(dead_port)
            + ",'name'=>'test','user'=>'test','password'=>''],'cors_origin'=>'*','gemini_api_key'=>''];",
            encoding="utf8",
        )
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        cls.url = f"http://127.0.0.1:{port}"
        env = os.environ.copy()
        env.pop("GEMINI_API_KEY", None)
        cls.server = subprocess.Popen([str(PHP), "-S", f"127.0.0.1:{port}", "-t", str(root)],
            cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.addClassCleanup(cls.stop)
        for _ in range(80):
            try:
                cls.request(cls, "/api/index.php", {"path":"health"})
                break
            except (OSError, urllib.error.URLError):
                time.sleep(0.1)
        else:
            raise RuntimeError("isolated PHP test server not ready")

    @classmethod
    def stop(cls):
        cls.server.terminate()
        cls.server.wait(timeout=5)

    def test_database_connection_failure_uses_json_and_repeatable_results(self):
        for endpoint in ("destinations", "modes", "routes"):
            with self.subTest(endpoint=endpoint):
                status, headers, body = self.request("/api/index.php", {"path":endpoint})
                self.assertEqual(status, 200)
                self.assertEqual(headers.get("X-Data-Source"), "file-fallback")
                self.assertTrue(body["data"])
                self.assertEqual(body, self.request("/api/index.php", {"path":endpoint})[2])
        rows = json.loads((ROOT / "data/destinations.json").read_text(encoding="utf8"))
        data = self.request("/api/index.php", {"path":"destinations"})[2]["data"]
        self.assertEqual({d["id"] for d in data}, {d["id"] for d in rows})

    def test_cors_for_get_options_and_error(self):
        for endpoint in ("destinations", "modes", "routes"):
            for method, expected in (("GET",200),("OPTIONS",204),("POST",405)):
                status, headers, _ = self.request("/api/index.php", {"path":endpoint}, method)
                self.assertEqual(status, expected)
                self.assertEqual(headers["Access-Control-Allow-Origin"], "*")

    def test_invalid_ai_message_types_never_contact_external_api(self):
        for value in (None, [], {}, 42, True, ["hello"], {"text":"hello"}):
            status, _, body = self.request("/api/ai.php", method="POST", data=json.dumps({"message":value}))
            self.assertEqual(status, 400)
            self.assertIn("error", body)

    def test_fallback_knowledge_real_json(self):
        result = subprocess.run([str(PHP), "-r", "require 'api/fallback.php'; echo json_encode(rutesolo_fallback_knowledge());"],
            cwd=ROOT, capture_output=True, check=True)
        knowledge = json.loads(result.stdout)
        self.assertIsInstance(knowledge, str)
        self.assertGreater(len(knowledge), 100)
        self.assertIn("BST", knowledge)

if __name__ == "__main__":
    unittest.main()
