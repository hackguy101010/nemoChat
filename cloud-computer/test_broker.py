import hashlib
import hmac
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from unittest.mock import patch

import check
import unittest
import uuid

import broker


class DeskTest(unittest.TestCase):
    def setUp(self):
        self.db = broker.database(":memory:")
        self.addCleanup(self.db.close)
        self.now = 1800000000000
        self.viewer = str(uuid.uuid4())
        self.space = str(uuid.uuid4())
        self.calls = []
        self.active = set()

    def run_fake(self, *args, data=None):
        self.calls.append((args, data))
        if args[:2] == ("run", "-d"):
            self.active.add(args[3])
        if args[0] == "ps":
            name = args[2][7:-1]
            return name.encode() if name in self.active else b""
        if args[0] == "stop":
            self.active.discard(args[-1])
        if args[-1] == "frame":
            return b"\xff\xd8\xfftest"
        return b""

    def request(self, op, args=None, viewer=None, space=None, run=None):
        return broker.control(self.db, dict(space=space or self.space, op=op, args=args or {},
                                            token=viewer or self.viewer), self.now, run=run or self.run_fake)

    def test_signature_expiry_and_replay(self):
        key = b"f" * 64
        body = json.dumps(dict(at=self.now, space=self.space, token=self.viewer, op="status",
                               nonce=str(uuid.uuid4()), args={})).encode()
        sig = hmac.new(key, body, hashlib.sha256).hexdigest()
        with self.assertRaises(ValueError):
            broker.verify(self.db, key, body+b" ", sig, self.now)
        with self.assertRaises(ValueError):
            broker.verify(self.db, key, body, sig, self.now+30001)
        self.assertEqual("status", broker.verify(self.db, key, body, sig, self.now)["op"])
        with self.assertRaises(ValueError):
            broker.verify(self.db, key, body, sig, self.now)

    def test_check_runs_without_desktop_or_project_mount(self):
        def fake(*args, data=None):
            self.calls.append((args, data))
            return b'{"ok": true, "output": "OK", "private": "do not forward"}'

        args = dict(mode="syntax", files=[dict(path="lib/name.py", text="answer = 42")])
        self.assertEqual(self.request("check", args, run=fake), dict(ok=True, output="OK"))
        cmd, data = self.calls.pop()
        self.assertEqual(args, json.loads(data))
        self.assertIn("--network=none", cmd)
        self.assertIn("--read-only", cmd)
        self.assertIn("--cap-drop=ALL", cmd)
        self.assertIn("/opt/nemo/check.py", cmd)
        self.assertNotIn("--volume", cmd)
        self.assertFalse(any("answer" in a for a in cmd))
        self.assertEqual(0, self.db.execute("SELECT COUNT(*) FROM desks").fetchone()[0])
        for _ in range(3):
            self.request("check", args, run=fake)
        with self.assertRaisesRegex(ValueError, "429"):
            self.request("check", args, run=fake)

    def test_malformed_files_never_start_a_check(self):
        files = [dict(path="test_demo.py", text="a = 1")]
        for mode, items in [("shell", files), ("node", files), ("syntax", files*2), ("python", []),
                            ("syntax", [dict(path="a.py", text="ä"*25000)])]:
            with self.assertRaises(ValueError):
                self.request("check", dict(mode=mode, files=items))
        for path in ("../a.py", "a/.env", "/tmp/file.js", "a.txt", "--help.js", "node_modules/a.js"):
            with self.assertRaises(ValueError):
                self.request("check", dict(mode="syntax", files=[dict(path=path, text="")]))
        self.assertEqual([], self.calls)

    def test_syntax_does_not_execute_files(self):
        with tempfile.TemporaryDirectory() as directory:
            result = check.examine(dict(mode="syntax", files=[
                dict(path="lib/test.py", text="raise RuntimeError('never')"),
                dict(path="sample.json", text="{}")]), Path(directory))
            self.assertTrue(result["ok"])
            result = check.examine(dict(mode="syntax", files=[
                dict(path="invalid.py", text="if"), dict(path="data.json", text="NaN")]), Path(directory))
            self.assertFalse(result["ok"])
            self.assertIn("invalid.py", result["output"])

    def test_fixed_sample_suites(self):
        # Only known test fixtures. Resolve tools from the development machine.
        invoke = subprocess.run
        def local(cmd, **kwargs):
            return invoke([shutil.which(cmd[0]), *cmd[1:]], **kwargs)
        samples = [
            ("python", "test_basic.py", "import unittest\nclass Test(unittest.TestCase):\n def test_sum(self): self.assertEqual(1+1, 2)", True),
            ("python", "test_empty.py", "pass", False),
        ]
        if shutil.which("node"):
            samples.extend([("syntax", "a.js", "throw Error('not executed')", True),
                            ("node", "nemo.test.js", "require('node:assert').equal(6*7,42)", True),
                            ("node", "fail.test.js", "require('node:assert').equal(1,2)", False)])
        for mode, path, text, expected in samples:
            with self.subTest(path=path), tempfile.TemporaryDirectory() as directory, patch.object(check.subprocess, "run", local):
                result = check.examine(dict(mode=mode, files=[dict(path=path, text=text)]), Path(directory))
                self.assertEqual(expected, result["ok"], result["output"])

    def test_control_and_project_isolation(self):
        job = self.request("start")
        self.assertEqual(self.now+900000, job["until"])
        args = self.calls[-1][0]
        self.assertTrue(all(x in args for x in ["--network=none", "--read-only", "--cpus=1", "--cap-drop=ALL"]))
        self.assertFalse(any("docker.sock" in x for x in args))
        self.assertFalse(self.request("status", space=str(uuid.uuid4()))["active"])
        with self.assertRaises(ValueError):
            self.request("program", dict(program="writer"))
        self.assertTrue(self.request("take")["take"])
        self.assertTrue(self.request("view")["frame"].startswith("/9j/"))
        self.request("program", dict(program="writer"))
        self.assertEqual(self.calls[-1][0][-2:], ("libreoffice", "--writer"))
        self.request("file", dict(name="Test.md", text="Beispiel"))
        self.assertEqual(self.calls[-1][1], b"Beispiel")
        self.request("take", viewer=str(uuid.uuid4()))
        with self.assertRaises(ValueError):
            self.request("type", dict(text="Test"))
        self.now += 900001
        self.assertFalse(self.request("view")["active"])

    def test_parameters_and_limited_commands(self):
        self.request("start")
        self.request("take")
        for op, args in [("file", dict(name="../Test.md", text="Test")), ("program", dict(program="unknown")),
                         ("type", dict(text="a\n")), ("key", dict(key="bad")), ("other", {}),
                         ("click", dict(x=1280, y=100, count=1))]:
            with self.assertRaises(ValueError):
                self.request(op, args)
        self.assertFalse(any(c[0][0] == "exec" for c in self.calls))

    def test_volume_swap_rollback_and_budget(self):
        self.request("start")
        with self.assertRaises(ValueError):
            self.request("backup")
        self.request("stop")
        self.request("backup")
        def volumes():
            return self.db.execute("SELECT volume, backup FROM desks").fetchone()
        before = volumes()
        self.assertNotEqual(*before)
        self.request("restore")
        self.assertEqual(before[::-1], volumes())
        self.request("restore")
        self.assertEqual(before, volumes())
        def failure(*args):
            if args[0] == "run":
                raise subprocess.CalledProcessError(1, args)
        with self.assertRaises(subprocess.CalledProcessError):
            self.request("backup", run=failure)
        self.assertEqual(before, volumes())
        self.request("start")
        self.request("stop")
        with self.assertRaisesRegex(ValueError, "429"):
            self.request("start")


if __name__ == "__main__":
    unittest.main()
