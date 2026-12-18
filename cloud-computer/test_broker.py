import hashlib
import hmac
import json
import subprocess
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
