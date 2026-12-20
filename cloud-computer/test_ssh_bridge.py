"""Exercise the headless SSH path without a live SSH target or Docker daemon."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
import uuid

import broker
import ssh_bridge


class SSHBridgeTest(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.TemporaryDirectory()
        self.addCleanup(self.home.cleanup)
        self.root = Path(self.home.name)
        self.image = "sha256:" + 64*"a"
        self.data = {name: Path(__file__).with_name(name).read_text(encoding="utf-8")
                     for name in ("Dockerfile", "display.py", "session.sh", "broker.py", "check.py")}
        self.addCleanup(os.umask, os.umask(0o077))
        self.addCleanup(setattr, sys, "dont_write_bytecode", sys.dont_write_bytecode)

    def invoke(self, mode, packet=None):
        data = json.dumps({"files": self.data, "packet": packet}).encode()
        out = io.StringIO()

        def engine(*args):
            if args[0] == "info":
                return json.dumps(dict(SecurityOptions=["name=rootless"], CgroupVersion="2",
                                       CgroupDriver="systemd", MemoryLimit=True, PidsLimit=True,
                                       CpuCfsQuota=True)).encode()
            self.assertEqual(args[-1], "nemo-ssh-offline:1")
            return json.dumps(dict(Id=self.image, Config={"User": "1000:1000", "WorkingDir": "/work",
                              "Labels": {"dev.nemo.desktop.protocol": "2"}})).encode()

        def build(args, **opts):
            self.assertEqual(args[:-1], ["docker", "build", "--pull", "-t", "nemo-ssh-offline:1"])
            self.assertEqual({p.name for p in Path(args[-1]).iterdir()},
                             {"Dockerfile", "display.py", "session.sh", "check.py"})

        uid = self.root.stat().st_uid
        # The sandbox can itself run as root. Pretend only the initial check
        # sees a non-root identity, keeping actual directory ownership checks.
        with patch.object(Path, "home", return_value=self.root), patch.object(sys, "path", list(sys.path)), \
                patch.object(sys, "stdin", io.TextIOWrapper(io.BytesIO(data))), \
                patch.object(os, "geteuid", side_effect=[1000, uid, 1000, 1000]), \
                patch.object(broker, "docker", side_effect=engine), patch.object(broker, "IMAGE_TAG"), \
                patch.object(broker, "IMAGE"), patch.object(ssh_bridge.subprocess, "run", side_effect=build), \
                contextlib.redirect_stdout(out):
            ssh_bridge.main(mode)
        return json.loads(out.getvalue()) if out.getvalue() else None

    def test_setup_probe_persisted_nonce_and_image_pin(self):
        self.invoke("setup")
        self.invoke("probe")
        packet = dict(space=str(uuid.uuid4()), token=str(uuid.uuid4()), nonce=str(uuid.uuid4()),
                      at=time.time_ns()//1000000, op="status", args={})
        self.assertFalse(self.invoke("packet", packet)["result"]["active"])
        with self.assertRaisesRegex(ValueError, "409"):
            self.invoke("packet", packet)
        self.image = "sha256:" + 64*"b"
        with self.assertRaisesRegex(broker.EngineError, "Image-ID"):
            self.invoke("probe")

    def test_setup_errors_have_specific_local_hints_without_command_or_path(self):
        for error, hint in ((FileNotFoundError(2, "missing", "docker"), "Docker fehlt"),
                            (ssh_bridge.subprocess.CalledProcessError(1, ["docker", "info", "/private"]), "Rootless"),
                            (ssh_bridge.subprocess.CalledProcessError(1, ["docker", "build", "/private"]), "Image-Bau"),
                            (PermissionError("/private"), "Zugriffsrechte")):
            message = ssh_bridge.setup_hint(error)
            self.assertIn(hint, message)
            self.assertNotIn("/private", message)
        with self.assertRaisesRegex(SystemExit, "setup-desktop"):
            self.invoke("probe")

    def test_check_always_cleans_its_own_container_and_respects_the_shared_budget(self):
        db = broker.database(":memory:")
        self.addCleanup(db.close)
        ident = "c" * 64
        with patch.object(broker, "docker") as cmd, contextlib.redirect_stdout(io.StringIO()):
            for trial in range(4):
                cmd.reset_mock()
                cmd.side_effect = [ident.encode(), b"1610612736", b"384", b"100000 100000",
                                   b"lo: 0\neth0: 0", b""]
                with self.assertRaisesRegex(SystemExit, "Netzwerkisolation"):
                    ssh_bridge.diagnose(broker, db)
                cmd.assert_called_with("rm", "-f", ident)
                self.assertNotIn("--volume", cmd.call_args_list[0].args)
                self.assertFalse(any("mousemove" in row.args for row in cmd.call_args_list))
            cmd.reset_mock()
            with self.assertRaisesRegex(SystemExit, "Tageslimit"):
                ssh_bridge.diagnose(broker, db)
            cmd.assert_not_called()
            self.assertEqual(db.execute("SELECT COUNT(*) FROM desks").fetchone()[0], 0)

    def test_check_rejects_an_invalid_container_id_without_removing_anything(self):
        db = broker.database(":memory:")
        self.addCleanup(db.close)
        with patch.object(broker, "docker", return_value=b"unexpected") as cmd, \
                contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, "nicht bestätigt"):
            ssh_bridge.diagnose(broker, db)
        cmd.assert_called_once()

    def test_root_cannot_start_setup(self):
        with patch.object(os, "geteuid", return_value=0), patch.object(ssh_bridge.subprocess, "run") as run:
            with self.assertRaises(SystemExit):
                ssh_bridge.main("setup")
            run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
