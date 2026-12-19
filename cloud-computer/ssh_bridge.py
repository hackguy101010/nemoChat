"""One SSH invocation. The local helper supplies this script and the build files.
Only packet is received from Nemo. No listening socket or shell command API.
"""
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time


def main(mode):
    os.umask(0o077)
    if os.geteuid() == 0 or sys.platform != "linux":
        raise SystemExit("Ein eigener Linux-Nutzer ohne Root-Rechte ist erforderlich.")
    data = json.load(sys.stdin.buffer)
    state = Path.home() / ".local" / "state" / "nemo-ssh-desktop"
    state.mkdir(parents=True, mode=0o700, exist_ok=True)
    if state.is_symlink() or state.stat().st_uid != os.geteuid() or state.stat().st_mode & 0o077:
        raise SystemExit("Das Nemo-Zustandsverzeichnis muss privat sein.")
    with tempfile.TemporaryDirectory() as work, (state / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        for name in ("broker.py", "check.py"):
            (Path(work) / name).write_text(data["files"][name], encoding="utf-8")
        sys.dont_write_bytecode = True
        sys.path.insert(0, work)
        import broker
        broker.IMAGE_TAG = "nemo-ssh-offline:1"
        pin = state / "image"
        if mode == "setup":
            broker.check_limits()
            context = Path(work) / "build"
            context.mkdir()
            for name in ("Dockerfile", "display.py", "check.py", "session.sh"):
                (context / name).write_text(data["files"][name], encoding="utf-8")
            subprocess.run(["docker", "build", "--pull", "-t", broker.IMAGE_TAG, str(context)],
                           check=True, stdin=subprocess.DEVNULL, timeout=1650)
            broker.check_engine()
            tmp = state / "image.new"
            tmp.write_text(broker.IMAGE, encoding="ascii")
            tmp.replace(pin)
            return
        broker.check_engine()
        broker.require(broker.IMAGE == pin.read_text(encoding="ascii"), 409)
        if mode == "probe":
            return
        broker.require(mode == "packet" and len(json.dumps(data["packet"], ensure_ascii=False,
                       separators=(",", ":")).encode()) <= 100000)
        db = broker.database(state / "desktop.sqlite")
        try:
            now = time.time_ns() // 1000000
            packet = broker.validate_packet(db, data["packet"], now)
            result = broker.control(db, packet, now)
            print(json.dumps({"status": 200, "result": result}, ensure_ascii=False))
        finally:
            db.close()


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except Exception as exc:
        if sys.argv[1] != "packet":
            raise SystemExit("Prüfe Rootless Docker, cgroups v2 mit CPU-, Speicher- und PID-Limits "
                             "und das Nemo-Image. Bei Bedarf --setup-desktop ausführen.")
        code = exc.args[0] if isinstance(exc, ValueError) and exc.args else None
        print(json.dumps({"status": code if code in (400, 403, 409, 429) else 503}))
