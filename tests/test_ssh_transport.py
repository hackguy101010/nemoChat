"""Local OpenSSH integration. Uses sshd over pipes, no TCP listener or user keys.
Only the Docker CLI is a test double. Run node office/build.mjs first.
"""
import base64
import importlib.util
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
import uuid
from unittest.mock import patch


# Only the exact bundled command and three fixed modes are accepted. No user
# shell or actual Docker binary gets invoked for a test packet.
GATE = r"""
from pathlib import Path
import os, shlex, sys
root = Path(__file__).parent
command = shlex.split(os.environ["SSH_ORIGINAL_COMMAND"])
source = (root / "bridge").read_text(encoding="utf-8")
if command[:-1] != ["python3", "-I", "-X", "utf8", "-c", source] or command[-1] not in ("setup", "probe", "diagnose", "packet"):
    raise SystemExit(2)
os.chdir(root)
os.execve(sys.executable, [sys.executable, *command[1:]], {"HOME": str(root), "PATH": str(root), "TMPDIR": str(root)})
"""

ENGINE = r"""#!/usr/bin/python3 -I
from pathlib import Path
import json, sys
args = sys.argv[1:]
active = Path("active")
if args[0] == "info":
    print(json.dumps(dict(SecurityOptions=["name=rootless"], CgroupVersion="2", CgroupDriver="systemd",
                          MemoryLimit=True, PidsLimit=True, CpuCfsQuota=True)))
elif args[0] == "build":
    assert (Path(args[-1]) / "Dockerfile").exists()
    Path("built").touch()
elif args[:2] == ["image", "inspect"]:
    assert Path("built").exists()
    print(json.dumps(dict(Id="sha256:" + 64*"a", Config={"User": "1000:1000","WorkingDir": "/work",
                          "Labels": {"dev.nemo.desktop.protocol": "2"}})))
elif args[:2] == ["run", "-d"]:
    assert "--network=none" in args and "--read-only" in args
    if "--name" in args:
        active.write_text(args[args.index("--name")+1])
    else:
        assert "--volume" not in args and any(x.startswith("--tmpfs=/work:") for x in args)
        assert args[-5:] == ["timeout", "--signal=KILL", "60", "/bin/sh", "/opt/nemo/session.sh"]
        Path("diagnostic").touch()
        print("c"*64)
elif args[:2] == ["exec", "c"*64]:
    cmd = args[2:]
    if cmd[0] == "cat":
        print({"memory.max":"1610612736", "pids.max":"384", "cpu.max":"100000 100000",
               "dev":"lo: 0 0 0 0"}[Path(cmd[1]).name])
    elif cmd[:2] == ["xdotool", "getdisplaygeometry"]:
        print("1280 800")
    elif cmd[:2] == ["xdotool", "mousemove"]:
        print("X=64\nY=48\nSCREEN=0")
    elif cmd[-1] == "frame":
        sys.stdout.buffer.write(b"\xff\xd8\xfftest\xff\xd9")
    else:
        assert cmd[:3] == ["python3", "-I", "-c"] and "firefox-esr" in cmd
elif args == ["rm", "-f", "c"*64]:
    Path("diagnostic").unlink()
    Path("cleaned").touch()
elif args[0] == "ps":
    if active.exists():
        print(active.read_text())
elif args[0] == "exec" and args[-1] == "frame":
    sys.stdout.buffer.write(b"\xff\xd8\xff" + b"A"*200000)
elif args[0] == "exec" and args[-2:] == ["file","demo.txt"]:
    with open("test-file", "xb") as target:
        target.write(sys.stdin.buffer.read())
elif args[0] == "stop" and args[-1] == active.read_text():
    active.unlink()
else:
    raise SystemExit(3)
"""


class LocalTransport(unittest.TestCase):
    @unittest.skipUnless(sys.platform == "linux" and os.geteuid() and shutil.which("sshd") and
                         shutil.which("ssh") and shutil.which("ssh-keygen"), "Requires non-root Linux and OpenSSH")
    def test_setup_view_control_stop_over_private_pipes(self):
        import pwd
        source = Path(__file__).resolve().parents[1] / "office/public/nemo-ssh-status.py"
        self.assertTrue(source.is_file(), "Build the download with node office/build.mjs first")
        with tempfile.TemporaryDirectory() as name:
            root = Path(name).resolve()
            helper = root / "nemo-ssh-status.py"
            helper.write_bytes(source.read_bytes())
            spec = importlib.util.spec_from_file_location("download", helper)
            client = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(client)
            (root / "bridge").write_text(client.DESKTOP_FILES["ssh_bridge.py"], encoding="utf-8")
            (root / "gate.py").write_text(GATE)
            (root / "docker").write_text(ENGINE)
            (root / "docker").chmod(0o700)
            for key in ["server", "client"]:
                subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-f", str(root/key), "-N", ""], check=True)
            user = pwd.getpwuid(os.getuid()).pw_name
            (root / "known").write_text("nemo-check " + (root / "server.pub").read_text())
            (root / "server.conf").write_text(f"""HostKey "{root}/server"
AuthorizedKeysFile "{root}/client.pub"
AllowUsers {user}
AuthenticationMethods publickey
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM no
PermitRootLogin no
DisableForwarding yes
PermitTTY no
PermitUserRC no
ForceCommand /usr/bin/python3 -I {shlex.quote(str(root / 'gate.py'))}
""")
            (root / "client.conf").write_text(f"""Host nemo-check
    User {user}
    ProxyCommand {shlex.quote(shutil.which('sshd'))} -i -f {shlex.quote(str(root / 'server.conf'))} -E {shlex.quote(str(root / 'test.log'))}
    UserKnownHostsFile "{root}/known"
    GlobalKnownHostsFile /dev/null
    IdentitiesOnly yes
    IdentityAgent none
    IdentityFile "{root}/client"
""")
            original = client.ssh_command

            def isolated(host, command):
                self.assertEqual(host, "nemo-check")
                return ["ssh", "-F", str(root / "client.conf"), *original(host, command)[1:]]

            with patch.object(client, "ssh_command", isolated):
                client.desktop_remote("nemo-check", "setup")
                client.desktop_remote("nemo-check", "probe")
                client.desktop_remote("nemo-check", "diagnose")
                self.assertTrue((root / "cleaned").exists())
                self.assertFalse((root / "diagnostic").exists())
                space, token = str(uuid.uuid4()), str(uuid.uuid4())

                def send(op, expected=200, **args):
                    packet = dict(space=space, token=token, nonce=str(uuid.uuid4()),
                                  at=time.time_ns()//1000000, op=op, args=args)
                    response = client.desktop_remote("nemo-check", "packet", packet)
                    self.assertEqual(response["status"], expected)
                    return response.get("result"), packet

                self.assertFalse(send("status")[0]["active"])
                self.assertTrue(send("start")[0]["active"])
                self.assertEqual(len(base64.b64decode(send("view")[0]["frame"])), 200003)
                send("file", 409, name="demo.txt", text="no control")
                self.assertFalse((root / "test-file").exists())
                self.assertTrue(send("take")[0]["take"])
                text = "Grüße aus Nemo\n" + "ä"*17000
                _, packet = send("file", name="demo.txt", text=text)
                self.assertEqual((root / "test-file").read_text(encoding="utf-8"), text)
                self.assertEqual(client.desktop_remote("nemo-check", "packet", packet)["status"], 409)
                self.assertFalse(send("release")[0]["take"])
                self.assertFalse(send("stop")[0]["active"])


if __name__ == "__main__":
    unittest.main()
