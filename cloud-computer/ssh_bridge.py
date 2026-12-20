"""One SSH invocation. The local helper supplies this script and the build files.
Only packet is received from Nemo. No listening socket or shell command API.
"""
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time


def setup_hint(exc):
    # Avoid leaking command arguments, SSH connection details or local paths.
    engine_error = getattr(sys.modules.get("broker"), "EngineError", None)
    if engine_error and isinstance(exc, engine_error):
        return str(exc)
    if isinstance(exc, FileNotFoundError) and exc.filename == "docker":
        return "Docker fehlt auf dem Linux-Ziel oder ist über diesen SSH-Zugang nicht im PATH."
    if isinstance(exc, BlockingIOError):
        return "Ein anderer Desktop-Vorgang läuft. Warte kurz und versuche es erneut."
    if isinstance(exc, subprocess.CalledProcessError) and isinstance(exc.cmd, list):
        if exc.cmd[:2] == ["docker", "info"]:
            return "Docker ist für dieses SSH-Konto nicht erreichbar. Prüfe mit docker info den Rootless-Dienst."
        if exc.cmd[:2] == ["docker", "run"]:
            return "Testcontainer konnte nicht starten. Prüfe Image und Rootless-Ressourcenlimits."
        if exc.cmd[:2] == ["docker", "exec"]:
            return "Testcontainer nicht bereit. Prüfe Bildschirm und Programme im Desktop-Image."
        if exc.cmd[:2] == ["docker", "build"]:
            return "Image-Bau fehlgeschlagen. Prüfe die Build-Ausgabe, freien Speicher und den Paketdownload."
        if exc.cmd[:2] == ["docker", "image"]:
            return "Desktop-Image fehlt. Führe den Helfer einmal mit --setup-desktop aus."
    if isinstance(exc, subprocess.TimeoutExpired):
        return "Zeitlimit für Docker erreicht. Prüfe den Zustand des Dienstes auf dem Ziel."
    if isinstance(exc, PermissionError):
        return "Prüfe die Zugriffsrechte des SSH-Kontos für Docker und das private Zustandsverzeichnis."
    return "Desktop-Prüfung fehlgeschlagen. Prüfe die Linux-Voraussetzungen unter + → SSH-Rechner."


def diagnose(broker, db):
    """Explicit local CLI self-test. No project volume, viewer, token or HTTP call."""
    try:
        broker.reserve(db, time.time_ns() // 1000000, 4)
    except ValueError as exc:
        if exc.args == (429,):
            raise SystemExit("Das Tageslimit ist erreicht. Der Test wurde nicht gestartet.") from None
        raise
    print("Ein Start reserviert. Prüfe isolierten Testcontainer …", flush=True)
    # The hard timeout is also in effect if SSH disconnects before cleanup.
    ident = broker.docker("run", "-d", *broker.LIMITS,
                          "--tmpfs=/work:rw,nosuid,nodev,size=16m,uid=1000,gid=1000",
                          broker.IMAGE, "timeout", "--signal=KILL", "60", "/bin/sh",
                          "/opt/nemo/session.sh").decode("ascii").strip()
    if not re.fullmatch("[a-f0-9]{64}", ident):
        raise SystemExit("Docker hat den Testcontainer nicht bestätigt.")

    def inside(*args):
        return broker.docker("exec", ident, *args)

    def verify(flag, description):
        if not flag:
            raise SystemExit("Desktop-Test fehlgeschlagen – " + description)

    try:
        memory = inside("cat", "/sys/fs/cgroup/memory.max").strip()
        pids = inside("cat", "/sys/fs/cgroup/pids.max").strip()
        cpu = inside("cat", "/sys/fs/cgroup/cpu.max").split()
        verify(memory == b"1610612736" and pids == b"384" and len(cpu) == 2 and
               cpu[0].isdigit() and cpu[0] == cpu[1], "Ressourcenlimits prüfen.")
        interfaces = [line.split(b":", 1)[0].strip() for line in inside("cat", "/proc/net/dev").splitlines()
                      if b":" in line]
        verify(interfaces == [b"lo"], "Netzwerkisolation prüfen.")
        print("CPU-, Speicher- und Prozesslimits sowie Netzwerkisolation bestätigt.", flush=True)
        for _ in range(24):
            try:
                if inside("xdotool", "getdisplaygeometry").strip() == b"1280 800":
                    break
            except subprocess.CalledProcessError:
                pass
            time.sleep(.5)
        else:
            raise SystemExit("Der virtuelle Bildschirm ist nicht bereit. Prüfe Xvfb und das Image.")
        frame = inside("python3", "/opt/nemo/display.py", "frame")
        verify(frame.startswith(b"\xff\xd8\xff") and frame.endswith(b"\xff\xd9") and
               0 < len(frame) <= 1650000, "Bildübertragung prüfen.")
        point = inside("xdotool", "mousemove", "64", "48", "getmouselocation", "--shell").splitlines()
        verify(b"X=64" in point and b"Y=48" in point, "Maussteuerung prüfen.")
        print("Bildschirm mit 1280 × 800 Pixeln, JPEG und virtuelle Maus geprüft.", flush=True)
        tools = ("node", "python3", "firefox-esr", "libreoffice", "xterm", "pcmanfm", "mousepad")
        absent = inside("python3", "-I", "-c",
                        "import shutil,sys; print(','.join(t for t in sys.argv[1:] if not shutil.which(t)))",
                        *tools).strip()
        verify(not absent, "Programme fehlen. Prüfe das Desktop-Image.")
    finally:
        try:
            broker.docker("rm", "-f", ident)
        except (OSError, subprocess.SubprocessError):
            raise SystemExit("Das Aufräumen wurde nicht bestätigt. Der Testcontainer ist auf 60 Sekunden begrenzt.") from None
    print("Programme gefunden. Testcontainer entfernt. Desktop-Test bestanden.")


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
        if mode in ("probe", "diagnose") and not pin.is_file():
            raise SystemExit("Für dieses SSH-Konto einmal --setup-desktop ausführen.")
        broker.check_engine()
        if broker.IMAGE != pin.read_text(encoding="ascii"):
            raise broker.EngineError("Die lokale Image-ID hat sich geändert. Prüfe das Image und wiederhole --setup-desktop.")
        if mode == "probe":
            return
        db = broker.database(state / "desktop.sqlite")
        try:
            if mode == "diagnose":
                return diagnose(broker, db)
            broker.require(mode == "packet" and len(json.dumps(data["packet"], ensure_ascii=False,
                           separators=(",", ":")).encode()) <= 100000)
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
            raise SystemExit(setup_hint(exc)) from None
        code = exc.args[0] if isinstance(exc, ValueError) and exc.args else None
        print(json.dumps({"status": code if code in (400, 403, 409, 429) else 503}))
