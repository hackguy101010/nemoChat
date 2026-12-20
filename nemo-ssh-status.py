"""Report status or run the supported Nemo actions on a configured SSH host."""
import argparse
from contextlib import contextmanager
from datetime import datetime
import threading
from pathlib import Path, PurePosixPath, PureWindowsPath
import uuid
from typing import NamedTuple
import getpass
import http.client
import json
import re
import shlex
import subprocess
import sys
import time
from urllib.parse import urlsplit


UNIX_STATUS = (
    "echo NEMO-SSH-1; uname -s && uname -r && uname -m && "
    "(getconf _NPROCESSORS_ONLN 2>/dev/null || sysctl -n hw.logicalcpu 2>/dev/null || echo 0)"
)
WINDOWS_STATUS = (
    'powershell.exe -NoProfile -NonInteractive -Command "'
    "'NEMO-SSH-1'; 'Windows'; [Environment]::OSVersion.Version.ToString(); "
    "[Environment]::GetEnvironmentVariable('PROCESSOR_ARCHITECTURE'); "
    '[Environment]::ProcessorCount"'
)


def ssh_command(host, remote):
    return [
        "ssh", "-T", "-a", "-x", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
        "-o", "ClearAllForwardings=yes", "-o", "ConnectTimeout=10",
        host, remote,
    ]


def read_status(host, windows):
    command = ssh_command(host, WINDOWS_STATUS if windows else UNIX_STATUS)
    reply = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                           timeout=25, check=True, encoding="utf-8", errors="replace")
    lines = reply.stdout.splitlines()
    if "NEMO-SSH-1" not in lines:
        raise ValueError("Der SSH-Rechner hat keinen Systembericht geliefert.")
    fields = [line.strip() for line in lines[lines.index("NEMO-SSH-1") + 1:]]
    if len(fields) != 4 or fields[0] not in ("Linux", "Darwin", "Windows") or not fields[3].isdigit():
        raise ValueError("Der Systembericht passt nicht zum gewählten Zielsystem.")
    return dict(os=fields[0], release=fields[1], arch=fields[2], cpus=int(fields[3]) or None)


def request(site, path, body, timeout=15):
    connection = http.client.HTTPSConnection(site.hostname, site.port, timeout=timeout)
    try:
        connection.request("POST", path, json.dumps(body, ensure_ascii=False).encode("utf-8"),
                           {"Authorization": "Bearer " + site.fragment, "Content-Type": "application/json",
                            **({"X-Nemo-Desktop": "result"} if body.get("type") == "deskResult" else {})})
        response = connection.getresponse()
        if response.status == 401:
            raise ValueError("Code ungültig oder widerrufen. Prüfe den Zugang in Nemo.")
        if response.status == 426:
            raise ValueError("Bitte aktualisiere den SSH-Helfer.")
        if response.status == 409:
            raise ValueError("Bereits ein anderer Helfer aktiv. Stoppe ihn oder warte eine Minute.")
        if response.status != 200:
            raise OSError("Nemo antwortete mit HTTP %d." % response.status)
        return json.loads(response.read(120000 if body.get("type") == "deskConfirm" else 32768))
    finally:
        connection.close()


MATH_SCRIPT = """
import ast
import math
import operator

ops = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
       ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv,
       ast.Mod: operator.mod, ast.Pow: math.pow}
funcs = {name: getattr(math, name) for name in ('sqrt', 'sin', 'cos', 'tan', 'log', 'log10', 'exp')}
funcs['abs'] = abs

def number(node):
    if isinstance(node, ast.Constant) and type(node.value) in (float, int):
        value = float(node.value)
    elif isinstance(node, ast.Name) and node.id in ('pi', 'e'):
        value = getattr(math, node.id)
    elif isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        value = number(node.operand) * (-1 if isinstance(node.op, ast.USub) else 1)
    elif isinstance(node, ast.BinOp) and type(node.op) in ops:
        value = ops[type(node.op)](number(node.left), number(node.right))
    elif (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in funcs
          and len(node.args) == 1 and not node.keywords):
        value = funcs[node.func.id](number(node.args[0]))
    else:
        raise ValueError('Nur Zahlen, Grundrechenarten und unterstützte mathematische Funktionen sind möglich.')
    if not math.isfinite(value):
        raise ValueError('Ergebnis außerhalb des Zahlenbereichs.')
    return value

try:
    tree = ast.parse(expression, mode='eval')
    if sum(1 for _ in ast.walk(tree)) > 120:
        raise ValueError('Ausdruck zu lang.')
    print(number(tree.body))
except (ValueError, ArithmeticError, SyntaxError) as exc:
    raise SystemExit(str(exc))
"""

MODES = ("read", "run", "admin")
PROTOCOL = 2
PROGRAMS = {"pandoc_version": "pandoc --version", "node_version": "node --version", "git_version": "git --version",
            "ffmpeg_version": "ffmpeg -version", "pandoc_plain": "pandoc --sandbox --from=commonmark --to=plain --wrap=none"}


def builtin(job, python, windows):
    action = job.get("action")
    value = job.get("input")
    if not isinstance(value, str):
        raise ValueError("Eingabe fehlt.")
    stdin = b""
    if action == "timezone" and not value:
        command = "tzutil.exe /g" if windows else "date '+%Z (%z)'"
    elif action == "python_math" and 0 < len(value) <= 240:
        command = python + " -I -"
        # Only a quoted data literal varies. The remote evaluator and its operations are fixed.
        stdin = ("expression = " + ascii(value) + "\n" + MATH_SCRIPT).encode("utf-8")
    elif action == "python_version" and not value:
        command = python + " --version"
    elif action == "pandoc_plain" and 0 < len(value) <= 3000:
        command = PROGRAMS[action]
        stdin = value.encode("utf-8")
    elif action in PROGRAMS and action != "pandoc_plain" and not value:
        command = PROGRAMS[action]
    else:
        raise ValueError("Aktion oder Eingabe wird vom lokalen Helfer nicht unterstützt.")
    return command, stdin


def run_builtin(host, command, stdin):
    print("SSH:", command, flush=True)
    reply = subprocess.run(ssh_command(host, command), input=stdin, stdout=subprocess.PIPE,
                           stderr=subprocess.PIPE, timeout=25)
    return dict(exitCode=reply.returncode, stdout=reply.stdout.decode("utf-8", "replace")[:4000],
                stderr=reply.stderr.decode("utf-8", "replace")[:1200])



class Program(NamedTuple):
    label: str
    argv: list
    sudo: bool
    level: str


def local_level(exe, args, sudo, windows):
    # Arbitrary executables, interpreters and wrappers can install software too.
    # Only these exact argument combinations are available below admin.
    if not sudo:
        if windows:
            if exe.lower() == r"c:\windows\system32\tzutil.exe" and args == ["/g"]:
                return "run"
        elif exe in ("/bin/date", "/usr/bin/date") and args in ([], ["+%Z (%z)"], ["-u"]):
            return "run"
        elif exe in ("/usr/bin/uptime", "/usr/bin/nproc", "/usr/bin/uname", "/bin/uname") and not args:
            return "run"
    return "admin"


def load_programs(path, windows):
    with Path(path).open("rb") as source:
        raw = source.read(32769)
    if len(raw) > 32768:
        raise ValueError("Die Programmdatei darf höchstens 32 KiB groß sein.")
    rows = json.loads(raw.decode("utf-8-sig"))
    if not isinstance(rows, list) or not 1 <= len(rows) <= 12:
        raise ValueError("Die Programmdatei muss eine Liste mit 1 bis 12 Einträgen enthalten.")
    programs = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Jedes Programm benötigt einen eigenen JSON-Eintrag.")
        name, exe = row.get("name"), row.get("programm")
        label, args = row.get("beschreibung", ""), row.get("argumente", [])
        if not isinstance(name, str) or not re.fullmatch(r"[a-z][a-z0-9_]{0,31}", name) or "local_" + name in programs:
            raise ValueError("Programmnamen müssen eindeutig sein und mit einem Kleinbuchstaben beginnen.")
        if not isinstance(exe, str) or not exe or len(exe) > 512 or not exe.isprintable():
            raise ValueError(name + ": ungültiger Programmpfad.")
        target = PureWindowsPath(exe) if windows else PurePosixPath(exe)
        if not target.is_absolute() or (windows and (not re.fullmatch("[A-Za-z]:", target.drive) or target.suffix.lower() != ".exe")):
            raise ValueError(name + ": gib einen absoluten Programmpfad auf dem Ziel an (Windows: lokale EXE-Datei).")
        if not isinstance(args, list) or len(args) > 16 or not all(isinstance(a, str) and len(a) <= 512 and (not a or a.isprintable()) for a in args):
            raise ValueError(name + ": argumente muss eine Liste fester Texte sein.")
        if not isinstance(label, str) or len(label) > 100 or (label and not label.isprintable()):
            raise ValueError(name + ": die Beschreibung darf bis zu 100 sichtbare Zeichen enthalten.")
        # Direct package-manager removals must use the dedicated one-package action.
        if not windows and ((target.name in ("apt", "apt-get", "aptitude") and any(
                arg in ("remove", "purge", "autoremove", "auto-remove", "autopurge", "auto-purge")
                or (not arg.startswith("-") and arg.endswith("-")) for arg in args))
                or (target.name == "dpkg" and any(arg in ("-r", "-P", "--remove", "--purge") for arg in args))):
            raise ValueError(name + ": zum Deinstallieren die gesonderte SSH-Freigabe verwenden.")
        sudo = row.get("sudo", False)
        if type(sudo) is not bool or (windows and sudo):
            raise ValueError(name + ": sudo muss true oder false sein und setzt ein Unix-Ziel voraus.")
        programs["local_" + name] = Program(label, [exe] + args, sudo, local_level(exe, args, sudo, windows))
    return programs


def confirm_program(job, host, argv, seconds=30):
    if not sys.stdin.isatty():
        return False
    import os
    code = uuid.uuid4().hex[:5]
    print("\nSSH-Ziel:", host, "\nProgramm und Argumente:", json.dumps(argv, ensure_ascii=True))
    print("Einmalig ausführen? Innerhalb von %d s %s eingeben und Enter drücken: " % (seconds, code), end="", flush=True)
    if os.name != "nt":
        import select
        if select.select([sys.stdin], [], [], seconds)[0]:
            return sys.stdin.readline().strip() == code
        print("\nFreigabe abgelaufen.")
        return False
    import msvcrt
    deadline = time.monotonic() + seconds
    typed = ""
    while time.monotonic() < deadline:
        if not msvcrt.kbhit():
            time.sleep(0.05)
            continue
        ch = msvcrt.getwch()
        if ch in ("\r", "\n"):
            print()
            return typed == code
        if ch == "\x03":
            raise KeyboardInterrupt
        if ch in ("\x00", "\xe0"):
            msvcrt.getwch()
        elif ch == "\b" and typed:
            typed = typed[:-1]
            print("\b \b", end="", flush=True)
        elif ch.isprintable() and len(typed) < 16:
            typed += ch
            print(ch, end="", flush=True)
    print("\nFreigabe abgelaufen.")
    return False


PROGRAM_RUNNER = """
import os
import json
import subprocess
import threading

def drain(stream, kept, limit):
    with stream:
        while True:
            chunk = stream.read(4096)
            if not chunk:
                break
            kept.extend(chunk[:max(0, limit - len(kept))])

def check_removal(package):
    # Query the exact installed record. Missing or ambiguous data must fail closed.
    fields = "${Package}|${Status}|${Essential}|${Protected}|${Priority}"
    info = subprocess.run(["/usr/bin/dpkg-query", "-W", "-f=" + fields, package],
                          stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          timeout=10, shell=False)
    parts = info.stdout.decode("utf-8", "replace").strip().split("|")
    if info.returncode or len(parts) != 5 or parts[:2] != [package, "install ok installed"]:
        raise ValueError("Paket nicht eindeutig installiert, zurückgehalten oder Status unklar.")
    if (any(flag not in ("", "no") for flag in parts[2:4]) or parts[4] in ("required", "important")
            or package in ("openssh-server", "openssh-client", "sudo", "python3", "python3-minimal")):
        raise ValueError("Geschütztes Paket. Deinstallation abgelehnt.")

out, err = bytearray(), bytearray()
try:
    if argv[:2] == ["/usr/bin/dpkg", "--remove"]:
        check_removal(argv[2])
    if elevate and os.geteuid() != 0:
        argv = ["/usr/bin/sudo", "-n", "--"] + argv
    proc = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, shell=False)
    readers = [threading.Thread(target=drain, args=args, daemon=True) for args in
               [(proc.stdout, out, 12000), (proc.stderr, err, 3600)]]
    for reader in readers:
        reader.start()
    timeout = False
    try:
        # Never kill a package manager in the middle of a transaction.
        proc.wait(timeout=None if admin else 12)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=2)
        timeout = True
    for reader in readers:
        reader.join(timeout=0.5)
    result = dict(exitCode=-1 if timeout else proc.returncode, stdout=out.decode('utf-8', 'replace')[:4000],
                  stderr=(('Programmzeitlimit erreicht. ' if timeout else '') + err.decode('utf-8', 'replace'))[:1200])
except (OSError, ValueError, subprocess.SubprocessError) as exc:
    result = dict(exitCode=-1, stdout='', stderr=str(exc)[:1200])
print('NEMO-PROGRAM ' + json.dumps(result, ensure_ascii=True))
"""


def run_program(host, python, program):
    admin = program.level == "admin"
    script = ("argv, elevate, admin = " + ascii((program.argv, program.sudo, admin)) + "\n" + PROGRAM_RUNNER).encode("utf-8")
    reply = subprocess.run(ssh_command(host, python + " -I -"), input=script, stdout=subprocess.PIPE,
                           stderr=subprocess.PIPE, timeout=330 if admin else 25)
    for line in reversed(reply.stdout.decode("utf-8", "replace").splitlines()):
        if line.startswith("NEMO-PROGRAM "):
            return json.loads(line[len("NEMO-PROGRAM "):])
    return dict(exitCode=reply.returncode or -1, stdout="", stderr=reply.stderr.decode("utf-8", "replace")[:1200] or
                "Der Python-Programmstarter auf dem SSH-Ziel hat kein Ergebnis geliefert.")

def admin_program(action, value):
    if action in ("install_package", "remove_package") and re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}[a-z0-9]", value):
        if action == "remove_package":
            argv = ["/usr/bin/dpkg", "--remove", value]
        else:
            argv = ["/usr/bin/apt-get", "--no-remove", "--no-upgrade", "-y", "install", value]
    elif action == "set_timezone" and len(value) <= 80 and re.fullmatch(r"UTC|[A-Za-z]+(?:/[A-Za-z0-9_+-]+){1,2}", value):
        argv = ["/usr/bin/timedatectl", "--no-ask-password", "set-timezone", value]
    elif action == "set_hostname" and re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", value):
        argv = ["/usr/bin/hostnamectl", "--no-ask-password", "set-hostname", value]
    else:
        raise ValueError("Unzulässige Admin-Aktion oder Eingabe.")
    return Program(action, argv, True, "admin")


def execute_job(site, host, python, windows, job, session, programs, ceiling, can_remove=False):
    action, value, mode = job.get("action"), job.get("input"), job.get("mode")
    if not isinstance(action, str) or not isinstance(value, str) or mode not in MODES or ceiling not in MODES:
        raise ValueError("Ungültige SSH-Anforderung.")
    program = None
    if action.startswith("local_"):
        if value or action not in programs:
            raise ValueError("Unbekanntes eigenes Programm oder unerlaubte Argumente.")
        program = programs[action]
    elif not windows and action in ("install_package", "remove_package", "set_timezone", "set_hostname"):
        if action == "remove_package" and (can_remove is not True or job.get("allowRemoval") is not True):
            raise ValueError("Deinstallationen sind nicht gesondert freigegeben.")
        program = admin_program(action, value)
    else:
        command, stdin = builtin(job, python, windows)
    required = program.level if program else ("run" if action in ("python_math", "pandoc_plain") else "read")
    if MODES.index(required) > MODES.index(mode) or MODES.index(mode) > MODES.index(ceiling):
        raise ValueError("Die Aktion überschreitet die lokale SSH-Freigabe.")
    if program:
        print("ADMIN · Systemänderung möglich" if required == "admin" else "Eigenes Programm", flush=True)
        if action == "remove_package":
            print("DEINSTALLATION · Nur Paket", value, "entfernen. Kein purge oder autoremove.", flush=True)
        if program.sudo:
            print("Mit Administratorrechten. Bei einer root-Anmeldung direkt, sonst über sudo -n --.", flush=True)
        if not confirm_program(job, host, program.argv):
            raise ValueError("Im lokalen Helfer nicht freigegeben.")
    check = request(site, "/api/ssh-agent", dict(type="confirm", protocol=PROTOCOL, session=session,
                    id=job["id"], revision=job["revision"], mode=mode,
                    allowRemoval=can_remove is True and job.get("allowRemoval") is True))
    if check.get("approved") is not True:
        raise ValueError("Der Auftrag ist abgelaufen, wurde abgebrochen oder die Freigabe wurde geändert.")
    if program:
        return run_program(host, python, program)
    return run_builtin(host, command, stdin)


@contextmanager
def keep_online(site, session, job):
    stop = threading.Event()

    def heartbeat():
        while not stop.wait(15):
            try:
                reply = request(site, "/api/ssh-agent", dict(type="heartbeat", protocol=PROTOCOL, session=session,
                                id=job["id"], revision=job["revision"]), timeout=5)
                if not reply.get("active"):
                    return
            except (OSError, ValueError, http.client.HTTPException):
                pass  # A missed heartbeat cannot authorize an action or retry a command.

    worker = threading.Thread(target=heartbeat, daemon=True)
    worker.start()
    try:
        yield
    finally:
        stop.set()
        worker.join(timeout=0.2)


# The public download embeds these sources at build time. The checkout uses
# the identical files. Neither the site nor a job can choose the SSH command.
DESKTOP_FILES = None


def desktop_remote(host, mode, packet=None):
    if mode not in ("setup", "probe", "diagnose", "packet"):
        raise ValueError("Unbekannter Desktop-Modus.")
    src = Path(__file__).resolve().parent / "cloud-computer"

    def source(name):
        if DESKTOP_FILES:
            return DESKTOP_FILES[name]
        try:
            return (src / name).read_text(encoding="utf-8")
        except FileNotFoundError:
            raise ValueError("Desktop-Dateien fehlen. Lade den vollständigen Helfer unter + → SSH-Rechner herunter.") from None

    files = {name: source(name) for name in ("broker.py", "check.py")}
    if mode == "setup":
        files.update({name: source(name) for name in ("Dockerfile", "display.py", "session.sh")})
    data = json.dumps(dict(files=files, packet=packet), ensure_ascii=False).encode()
    command = "python3 -I -X utf8 -c " + shlex.quote(source("ssh_bridge.py")) + " " + mode
    action = mode == "packet"
    timeout = {"setup": 1800, "diagnose": 85}.get(mode, 21)
    response = subprocess.run(ssh_command(host, command), input=data, timeout=timeout,
                              stdout=subprocess.PIPE if action else None,
                              stderr=subprocess.DEVNULL if action else None, check=True)
    if action:
        if len(response.stdout) > 2350000:
            raise ValueError("Desktop-Antwort zu groß.")
        return json.loads(response.stdout)


def handle_desktop(site, host, session, ticket):
    if not isinstance(ticket, dict) or not all(isinstance(ticket.get(k), str) for k in ("id", "revision")):
        return
    ref = dict(session=session, id=ticket["id"], revision=ticket["revision"], protocol=PROTOCOL)
    started = time.monotonic()
    reply = request(site, "/api/ssh-agent", dict(ref, type="deskConfirm"), timeout=6)
    packet = reply.get("packet")
    if not isinstance(packet, dict) or packet.get("nonce") != ref["id"]:
        return
    try:
        answer = desktop_remote(host, "packet", packet)
        if not isinstance(answer, dict) or answer.get("status") not in (200, 400, 403, 409, 429, 503):
            raise ValueError()
    except (OSError, ValueError, subprocess.SubprocessError):
        answer = dict(status=503)
    # Only the result may be sent again. Never repeat confirmation or SSH input.
    result = dict(ref, type="deskResult", status=answer["status"], result=answer.get("result"))
    try:
        request(site, "/api/ssh-agent", result, timeout=12)
    except (OSError, http.client.HTTPException):
        if time.monotonic() - started >= 18:
            raise
        request(site, "/api/ssh-agent", result, timeout=5)


def serve_jobs(site, host, python, programs, session, ceiling, windows, can_remove=False, desktop=False):
    catalog = [dict(name=name, label=item.label, level=item.level) for name, item in programs.items()]
    announce_at = 0
    fast_until = 0
    if programs:
        print("Eigene Programme:", ", ".join(name[6:] for name in programs), flush=True)
    print("Befehlshelfer aktiv. Start mit Nur lesen. Lokale Obergrenze:", ceiling, flush=True)
    if desktop:
        print("Cloud-Computer vorbereitet. Bildschirm separat im SSH-Dialog freigeben.", flush=True)
    if can_remove:
        print("Deinstallationen erfordern die zusätzliche Freigabe in Nemo und pro Paket einen Terminalcode.", flush=True)
    print("Freigabe unter Plus → SSH-Rechner auswählen. Strg+C beendet den Helfer.", flush=True)
    outgoing = None
    delay = 2
    while True:
        try:
            if outgoing is not None:
                request(site, "/api/ssh-agent", outgoing)
                outgoing = None
            poll = dict(type="poll", protocol=PROTOCOL, session=session)
            if time.monotonic() >= announce_at:
                poll.update(programs=catalog, ceiling=ceiling, windows=windows, canRemove=can_remove, canDesktop=desktop)
            response = request(site, "/api/ssh-agent", poll)
            if response.get("register"):
                announce_at = 0
                continue
            job = response.get("job")
            if "programs" in poll:
                announce_at = time.monotonic() + 15
            if job:
                try:
                    with keep_online(site, session, job):
                        result = execute_job(site, host, python, windows, job, session, programs, ceiling, can_remove)
                except subprocess.TimeoutExpired:
                    result = dict(exitCode=-1, stdout="", stderr="Zeitlimit erreicht. Zustand am Ziel vor erneutem Start prüfen.")
                except (ValueError, OSError) as error:
                    result = dict(exitCode=-1, stdout="", stderr=str(error)[:1200])
                outgoing = dict(result, type="result", protocol=PROTOCOL, id=job["id"], session=session, revision=job["revision"])
                continue
            if desktop and response.get("desktop"):
                handle_desktop(site, host, session, response["desktop"])
                fast_until = time.monotonic() + 8
                continue
            delay = 1 if desktop and time.monotonic() < fast_until else 3
        except (OSError, http.client.HTTPException) as error:
            print("Verbindung unterbrochen:", error, flush=True)
            delay = min(delay * 2, 15)
        time.sleep(delay)


def main():
    parser = argparse.ArgumentParser(description="Meldet den Systemstatus eines eigenen SSH-Rechners an Nemo.")
    parser.add_argument("host", help="Bereits eingerichteter SSH-Alias oder Benutzer@Host")
    parser.add_argument("--windows", action="store_true", help="Der Zielrechner verwendet Windows.")
    parser.add_argument("--watch", type=int, metavar="SEKUNDEN", help="Regelmäßig melden, mindestens alle 60 Sekunden")
    parser.add_argument("--jobs", action="store_true", help="Wartet mit separatem Befehlscode auf SSH-Aufträge.")
    parser.add_argument("--python", choices=["python3", "python", "py"], help="Python-Befehl auf dem Zielrechner")
    parser.add_argument("--programme", "--programs", metavar="DATEI", help="Lokale JSON-Datei mit eigenen Programmen für --jobs")
    parser.add_argument("--max-mode", choices=MODES, default="read",
                        help="Obergrenze für die Freigabe in Nemo. Standard ist read.")
    parser.add_argument("--allow-remove", action="store_true",
                        help="Zusätzliche Freigabe einzelner Debian-Paketentfernungen in Nemo ermöglichen.")
    parser.add_argument("--setup-desktop", action="store_true", help="Einmalig das isolierte Desktop-Image auf Linux bauen.")
    parser.add_argument("--check-desktop", action="store_true",
                        help="Einmaliger Desktop-Test ohne Projektdateien. Verbraucht einen Start aus dem Tageslimit.")
    parser.add_argument("--desktop", action="store_true", help="Den virtuellen Bildschirm über --jobs anbieten.")
    args = parser.parse_args()
    if (args.setup_desktop or args.check_desktop) and (args.jobs or args.watch is not None or args.windows
                                                     or args.desktop or args.setup_desktop and args.check_desktop):
        parser.error("--setup-desktop und --check-desktop werden auf Linux einzeln ausgeführt.")
    if args.desktop and (not args.jobs or args.windows):
        parser.error("--desktop benötigt --jobs und ein Linux-Ziel.")
    if args.allow_remove and (not args.jobs or args.max_mode != "admin" or args.windows):
        parser.error("--allow-remove benötigt --jobs --max-mode admin und ein Debian-basiertes Ziel.")
    if args.max_mode != "read" and not args.jobs:
        parser.error("--max-mode benötigt --jobs.")
    if args.programme and not args.jobs:
        parser.error("--programme benötigt --jobs.")
    try:
        programs = load_programs(args.programme, args.windows) if args.programme else {}
    except (OSError, ValueError) as error:
        parser.error("Programmdatei: " + str(error))
    if args.jobs and args.watch is not None:
        parser.error("--jobs und --watch sind getrennte Betriebsarten.")
    if not re.fullmatch(r"(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9_][a-zA-Z0-9_.-]*", args.host):
        parser.error("Gib einen SSH-Alias oder Benutzer@Host ein.")
    if args.watch is not None and args.watch < 60:
        parser.error("Das Meldeintervall muss mindestens 60 Sekunden betragen.")
    if args.setup_desktop or args.check_desktop or args.desktop:
        if read_status(args.host, False)["os"] != "Linux":
            parser.error("Der virtuelle Desktop benötigt ein Linux-Ziel.")
        mode = "setup" if args.setup_desktop else "diagnose" if args.check_desktop else "probe"
        print({"setup": "Prüfe Linux und baue das Desktop-Image. Der erste Download kann mehrere Minuten dauern.",
               "diagnose": "Teste den Desktop ohne Projektlaufwerk. Der Test zählt als ein Start.",
               "probe": "Prüfe den Desktop auf dem Linux-Ziel …"}[mode], flush=True)
        try:
            desktop_remote(args.host, mode)
        except subprocess.CalledProcessError:
            parser.error("Desktop nicht bereit. Prüfe die Meldung des Linux-Ziels und die Einrichtung unter + → SSH-Rechner.")
        if args.check_desktop:
            return
        if args.setup_desktop:
            print("Desktop eingerichtet. Jetzt denselben Helfer mit --jobs --desktop starten.")
            return
    label = "Befehlscode" if args.jobs else "Kopplungscode"
    prefix = "njob_" if args.jobs else "nssh_"
    site = urlsplit(getpass.getpass(label + " aus Nemo einfügen (Eingabe bleibt verborgen): ").strip())
    if (site.scheme != "https" or not site.hostname or site.username is not None or site.password is not None
            or site.path not in ("", "/") or site.query or not re.fullmatch(prefix + r"[0-9a-f]{64}", site.fragment)):
        parser.error("Übernimm den vollständigen " + label + " aus Nemo.")
    print("Nemo-Installation:", site.netloc)
    if args.jobs:
        python = args.python or ("py" if args.windows else "python3")
        session = str(uuid.uuid4())
        try:
            serve_jobs(site, args.host, "py -3" if python == "py" else python, programs, session, args.max_mode, args.windows, args.allow_remove, args.desktop)
        finally:
            try:
                request(site, "/api/ssh-agent", dict(type="unregister", protocol=PROTOCOL, session=session), timeout=2)
            except (OSError, ValueError, http.client.HTTPException):
                pass
        return
    while True:
        request(site, "/api/ssh-report", read_status(args.host, args.windows))
        print("Status übermittelt um", datetime.now().astimezone().strftime("%H:%M:%S %Z"), flush=True)
        if args.watch is None:
            return
        time.sleep(args.watch)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nBeendet.")
    except FileNotFoundError:
        sys.exit("Der OpenSSH-Client (ssh) wurde auf diesem Gerät nicht gefunden.")
    except subprocess.CalledProcessError:
        sys.exit("SSH-Verbindung oder Statusabfrage fehlgeschlagen. Prüfe Hostschlüssel, SSH-Alias und Schlüsselanmeldung.")
    except (OSError, EOFError, ValueError, http.client.HTTPException, subprocess.TimeoutExpired) as error:
        sys.exit("Status nicht übermittelt: " + str(error))
