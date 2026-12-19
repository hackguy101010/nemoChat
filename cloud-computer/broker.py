"""Loopback-only bridge on an isolated cloud VM with a dedicated rootless engine.

All docker arguments are constructed here. The worker cannot choose images,
mounts, container IDs, shell commands, ports or network configuration.
"""
import base64
import hashlib
import hmac
import json
import os
import re
import select
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from check import validate

IMAGE_TAG = "nemo-offline:1"
IMAGE = IMAGE_TAG
LIMITS = ["--rm", "--pull=never", "--network=none", "--read-only",
          "--cap-drop=ALL", "--security-opt=no-new-privileges", "--user=1000:1000",
          "--pids-limit=384", "--cpus=1", "--memory=1536m", "--memory-swap=1536m",
          "--shm-size=192m", "--log-driver=none",
          "--tmpfs=/tmp:rw,nosuid,nodev,size=192m,mode=1777",
          "--tmpfs=/home/nemo:rw,nosuid,nodev,size=256m,uid=1000,gid=1000"]
PROGRAMS = {"browser": ["firefox-esr", "about:blank"],
            "preview": ["firefox-esr", "http://127.0.0.1:8000/"],
            "files": ["pcmanfm", "/work"], "editor": ["mousepad"],
            "terminal": ["xterm"], "writer": ["libreoffice", "--writer"],
            "calc": ["libreoffice", "--calc"]}
KEYS = {"Return", "Escape", "Tab", "BackSpace", "Delete", "Up", "Down", "Left",
        "Right", "ctrl+s", "ctrl+a", "ctrl+c", "ctrl+v", "ctrl+l", "alt+F4"}
LOCK = threading.Lock()


def require(flag, code=400):
    if not flag:
        raise ValueError(code)


def docker(*args, data=None):
    return subprocess.run(["docker", *args], input=data or b"", timeout=12,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True).stdout


def bounded_run(*args, data):
    # A test cannot stream unlimited data to the host, even if it writes
    # directly to the container's output instead of the test log.
    with tempfile.TemporaryFile() as packet:
        packet.write(data)
        packet.seek(0)
        limit = time.monotonic() + 13
        with subprocess.Popen(["docker", *args], stdin=packet, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL) as proc:
            try:
                output = bytearray()
                while True:
                    left = limit-time.monotonic()
                    require(left > 0 and select.select([proc.stdout], [], [], left)[0], 409)
                    chunk = os.read(proc.stdout.fileno(), 16384)
                    if not chunk:
                        break
                    output.extend(chunk)
                    require(len(output) <= 80000, 409)
                require(proc.wait(timeout=max(.01, limit-time.monotonic())) == 0, 409)
                return bytes(output)
            finally:
                if proc.poll() is None:
                    proc.kill()


def check_files(db, args, now, cap, run):
    mode, files = validate(args)
    name = "nemo-test-" + uuid.uuid4().hex
    data = json.dumps({"mode": mode, "files": [{"path": k, "text": v} for k, v in files.items()]},
                      ensure_ascii=False).encode()
    reserve(db, now, cap)
    # No workspace volume, desktop, inherited credentials or download.
    try:
        runner = bounded_run if run is docker else run
        raw = runner("run", "-i", "--name", name, *LIMITS, "--ulimit=fsize=1048576:1048576",
                     "--ulimit=nofile=256:256", IMAGE, "timeout", "-s", "KILL", "10",
                     "python3", "-I", "-B", "/opt/nemo/check.py", data=data)
        result = json.loads(raw)
        require(isinstance(result, dict) and type(result.get("ok")) is bool and
                isinstance(result.get("output"), str) and len(result["output"]) <= 12000, 409)
        return {"ok": result["ok"], "output": result["output"]}
    except Exception:
        try:
            run("rm", "-f", name)
        except (OSError, subprocess.SubprocessError):
            pass
        raise


def uid():
    return "nemo-" + uuid.uuid4().hex


def database(path):
    db = sqlite3.connect(path, check_same_thread=False)
    db.executescript("""
      CREATE TABLE IF NOT EXISTS seen(id TEXT PRIMARY KEY, at INTEGER);
      CREATE TABLE IF NOT EXISTS starts(day INTEGER PRIMARY KEY, count INTEGER);
      CREATE TABLE IF NOT EXISTS desks(
        id TEXT PRIMARY KEY, volume TEXT, backup TEXT, controller TEXT, until INTEGER);
    """)
    return db


def verify(db, secret, body, signature, now):
    expected = hmac.new(secret, body, hashlib.sha256).hexdigest()
    require(re.fullmatch("[a-f0-9]{64}", signature) and hmac.compare_digest(expected, signature), 403)
    return validate_packet(db, json.loads(body), now)


def validate_packet(db, p, now):
    require(isinstance(p, dict) and isinstance(p.get("args"), dict))
    for k in ("nonce", "token", "space"):
        require(isinstance(p.get(k), str) and str(uuid.UUID(p[k])) == p[k])
    require(type(p.get("at")) is int and abs(now - p["at"]) <= 30000, 403)
    with db:
        db.execute("DELETE FROM seen WHERE at<?", (now-61000,))
        inserted = db.execute("INSERT OR IGNORE INTO seen VALUES(?,?)", (p["nonce"], now)).rowcount
    require(inserted == 1, 409)
    return p


def reserve(db, now, cap):
    # The cap applies to this entire host, including snapshot helpers.
    with db:
        fits = db.execute("""INSERT INTO starts VALUES(?,1)
          ON CONFLICT(day) DO UPDATE SET count=count+1 WHERE count<?""", (now//86400000, cap)).rowcount
    require(fits == 1, 429)


def control(db, p, now, cap=4, run=docker):
    op, a, space, token = p["op"], p["args"], p["space"], p["token"]
    if op == "check":
        return check_files(db, a, now, cap, run)
    name = "nemo-desk-" + uuid.UUID(space).hex
    with db:
        db.execute("INSERT OR IGNORE INTO desks VALUES(?,?,'','',0)", (space, uid()))
    volume, backup, owner, until = db.execute(
        "SELECT volume,backup,controller,until FROM desks WHERE id=?", (space,)).fetchone()
    active = False
    frame = None
    if until:
        active = run("ps", "--filter", "name=^/"+name+"$", "--format", "{{.Names}}").strip() == name.encode()
        if active and (until <= now or op == "stop"):
            run("stop", "--time=2", name)
            active = False
        if not active:
            until, owner = 0, ""
    if op == "start":
        require(not active, 409)
        reserve(db, now, cap)
        run("run", "-d", "--name", name, *LIMITS, "--volume", volume+":/work", IMAGE)
        active, until, owner = True, now + 900000, ""
    elif op in ("backup", "restore"):
        require(not active, 409)
        if op == "backup":
            # Never overwrite an old snapshot during a possibly failing copy.
            reserve(db, now, cap)
            new = uid()
            try:
                run("run", *LIMITS, "--volume", volume+":/source:ro", "--volume", new+":/work",
                    IMAGE, "timeout", "-s", "KILL", "10", "cp", "-a", "--no-preserve=ownership",
                    "/source/.", "/work/")
            except Exception:
                try:
                    run("volume", "rm", new)
                except subprocess.SubprocessError:
                    pass
                raise
            old, backup = backup, new
        else:
            require(bool(backup), 409)
            # Swap pointers. A second swap undoes the recovery.
            volume, backup = backup, volume
    elif op == "take":
        require(active, 409)
        owner = token
    elif op == "release":
        require(owner == token, 409)
        owner = ""
    elif op == "view" and active:
        image = run("exec", name, "python3", "/opt/nemo/display.py", "frame")
        require(image.startswith(b"\xff\xd8\xff") and len(image) <= 1650000, 409)
        frame = base64.b64encode(image).decode("ascii")
    elif op not in ("status", "view", "stop"):
        require(active and owner == token, 409)
        if op == "program":
            require(a.get("program") in PROGRAMS)
            run("exec", "-d", name, *PROGRAMS[a["program"]])
        elif op == "type":
            val = a.get("text")
            require(isinstance(val, str) and 0 < len(val) <= 250 and val.isprintable())
            run("exec", name, "xdotool", "type", "--clearmodifiers", "--delay", "2", "--", val)
        elif op == "key":
            require(a.get("key") in KEYS)
            run("exec", name, "xdotool", "key", "--clearmodifiers", a["key"])
        elif op == "click":
            require(all(type(a.get(k)) is int for k in ("x", "y", "count")))
            require(0 <= a["x"] < 1280 and 0 <= a["y"] < 800 and a["count"] in (1, 2))
            run("exec", name, "xdotool", "mousemove", str(a["x"]), str(a["y"]),
                "click", "--repeat", str(a["count"]), "1")
        elif op == "file":
            require(re.fullmatch(r"[a-zA-Z0-9_-]{1,60}\.(?:md|txt|html|js|css|py|csv|json)", a.get("name", "")))
            require(isinstance(a.get("text"), str) and 0 < len(a["text"]) <= 20000)
            run("exec", "-i", name, "python3", "/opt/nemo/display.py", "file",
                a["name"], data=a["text"].encode())
        else:
            raise ValueError(400)
    with db:
        db.execute("UPDATE desks SET volume=?, backup=?,controller=?,until=? WHERE id=?",
                   (volume, backup, owner, until, space))
    if op == "backup" and old:
        run("volume", "rm", old)
    return dict(active=active, until=until, take=active and owner == token, backup=bool(backup), frame=frame)


class DesktopServer(ThreadingHTTPServer):
    # Bound active requests even while the proxy or another client is slow.
    def __init__(self, address, handler):
        self.slots = threading.BoundedSemaphore(12)
        super().__init__(address, handler)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            request.settimeout(8)
            super().process_request(request, client_address)
        except Exception:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_POST(self):
        try:
            self.connection.settimeout(8)
            require(self.path == "/v1/desktop" and "Transfer-Encoding" not in self.headers)
            require(len(self.headers.get_all("Content-Length", [])) == 1)
            require(len(self.headers.get_all("X-Nemo-Signature", [])) == 1, 403)
            require(len(self.headers.get_all("Content-Type", [])) == 1 and
                    self.headers.get_content_type() == "application/json")
            require(re.fullmatch("[0-9]{1,6}", self.headers["Content-Length"]))
            size = int(self.headers["Content-Length"])
            require(0 < size <= 100000)
            body = self.rfile.read(size)
            require(len(body) == size)
            with LOCK:
                now = time.time_ns() // 1000000
                packet = verify(DB, SECRET, body, self.headers.get("x-nemo-signature", ""), now)
                result = control(DB, packet, now, CAP)
            data = json.dumps(result).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "private, no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except ValueError as exc:
            self.send_error(exc.args[0] if exc.args and exc.args[0] in (403, 409, 429) else 400)
        except subprocess.CalledProcessError:
            self.send_error(409)
        except Exception:
            self.send_error(503)


class EngineError(ValueError):
    """Fixed installation hint safe to show in the local terminal."""


def check_image():
    image = json.loads(docker("image", "inspect", "--format", "{{json .}}", IMAGE_TAG))
    cfg = image.get("Config") or {}
    if (not re.fullmatch("sha256:[a-f0-9]{64}", image.get("Id", "")) or
            cfg.get("User") != "1000:1000" or cfg.get("WorkingDir") != "/work" or
            cfg.get("Entrypoint") or cfg.get("Volumes") or
            (cfg.get("Labels") or {}).get("dev.nemo.desktop.protocol") != "2"):
        raise EngineError("Inkompatibles Nemo-Image. Aktuelles Dockerfile prüfen und neu bauen.")
    return image["Id"]


def check_limits():
    if os.geteuid() == 0:
        raise EngineError("Ein Linux-Benutzer ohne Root-Rechte ist erforderlich.")
    info = json.loads(docker("info", "--format", "{{json .}}"))
    if not any("rootless" in option for option in info.get("SecurityOptions", [])):
        raise EngineError("Der aktive Docker-Kontext muss die Rootless-Engine des Linux-Benutzers verwenden.")
    if str(info.get("CgroupVersion")) != "2" or info.get("CgroupDriver") in (None, "none"):
        raise EngineError("Für die Rootless-Engine cgroups v2 und einen aktiven cgroup-Treiber einrichten.")
    limits = {"Arbeitsspeicher": info.get("MemoryLimit"), "Prozesse": info.get("PidsLimit"),
              "CPU": info.get("CpuCfsQuota", info.get("CPUCfsQuota"))}
    missing = [key for key, value in limits.items() if value is not True]
    if missing:
        raise EngineError("Für diese Ressourcen fehlen aktive Docker-Limits – " + ", ".join(missing) + ".")


def check_engine():
    global IMAGE
    check_limits()
    # Resolve the deployment tag only at startup. Changing the tag during a
    # session must not silently switch a test or backup helper to another image.
    IMAGE = check_image()


if __name__ == "__main__":
    os.umask(0o077)
    SECRET = os.environ.pop("AGENT_DESKTOP_KEY", "").encode()
    if sys.argv[1:] == ["--check"]:
        check_engine()
        print("Rootless Docker, Ressourcenlimits und Nemo-Image geprüft.")
        raise SystemExit(0)
    if len(sys.argv) != 1:
        raise SystemExit("python3 broker.py [--check]")
    CAP = int(os.environ.get("DESKTOP_STARTS_PER_DAY", "4"))
    require(re.fullmatch(b"[a-f0-9]{64}", SECRET) and 1 <= CAP <= 48)
    check_engine()
    DB = database(os.environ.get("DESKTOP_STATE", "./desktop.sqlite"))
    DesktopServer(("127.0.0.1", 8714), Handler).serve_forever()
