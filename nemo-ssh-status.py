"""Report status or run the supported Nemo actions on a configured SSH host."""
import argparse
from datetime import datetime
from pathlib import Path, PurePosixPath, PureWindowsPath
import uuid
import getpass
import http.client
import json
import re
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
                           {"Authorization": "Bearer " + site.fragment, "Content-Type": "application/json"})
        response = connection.getresponse()
        if response.status == 401:
            raise ValueError("Code ungültig oder widerrufen. Prüfe den Zugang in Nemo.")
        if response.status != 200:
            raise OSError("Nemo antwortete mit HTTP %d." % response.status)
        return json.loads(response.read(32768))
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

PROGRAMS = {"node_version": "node --version", "git_version": "git --version",
            "ffmpeg_version": "ffmpeg -version", "pandoc_plain": "pandoc --sandbox --from=commonmark --to=plain --wrap=none"}


def run_job(host, python, job):
    action = job.get("action")
    value = job.get("input")
    if not isinstance(value, str):
        raise ValueError("Eingabe fehlt.")
    stdin = b""
    if action == "python_math" and 0 < len(value) <= 240:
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
    print("SSH:", command, flush=True)
    reply = subprocess.run(ssh_command(host, command), input=stdin, stdout=subprocess.PIPE,
                           stderr=subprocess.PIPE, timeout=25)
    return dict(exitCode=reply.returncode, stdout=reply.stdout.decode("utf-8", "replace")[:4000],
                stderr=reply.stderr.decode("utf-8", "replace")[:1200])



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
        programs["local_" + name] = (label, [exe] + args)
    return programs


def confirm_program(job, host, argv, seconds=30):
    if not sys.stdin.isatty():
        return False
    import os
    code = job["id"][-5:]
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

out, err = bytearray(), bytearray()
try:
    proc = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, shell=False)
    readers = [threading.Thread(target=drain, args=args, daemon=True) for args in
               [(proc.stdout, out, 12000), (proc.stderr, err, 3600)]]
    for reader in readers:
        reader.start()
    timeout = False
    try:
        proc.wait(timeout=12)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=2)
        timeout = True
    for reader in readers:
        reader.join(timeout=0.5)
    result = dict(exitCode=-1 if timeout else proc.returncode, stdout=out.decode('utf-8', 'replace')[:4000],
                  stderr=(('Programmzeitlimit erreicht. ' if timeout else '') + err.decode('utf-8', 'replace'))[:1200])
except (OSError, subprocess.SubprocessError) as exc:
    result = dict(exitCode=-1, stdout='', stderr=str(exc)[:1200])
print('NEMO-PROGRAM ' + json.dumps(result, ensure_ascii=True))
"""


def run_local_program(site, host, python, job, session, programs):
    if job.get("input") != "" or job["action"] not in programs:
        raise ValueError("Das Programm ist für diesen Helfer nicht eingetragen.")
    _, argv = programs[job["action"]]
    if not confirm_program(job, host, argv):
        raise ValueError("Im lokalen Helfer nicht freigegeben.")
    check = request(site, "/api/ssh-agent", {"type": "confirm", "session": session, "id": job["id"]})
    if not check.get("approved"):
        raise ValueError("Der Auftrag ist abgelaufen oder wurde abgebrochen.")
    script = ("argv = " + ascii(argv) + "\n" + PROGRAM_RUNNER).encode("utf-8")
    reply = subprocess.run(ssh_command(host, python + " -I -"), input=script, stdout=subprocess.PIPE,
                           stderr=subprocess.PIPE, timeout=25)
    for line in reversed(reply.stdout.decode("utf-8", "replace").splitlines()):
        if line.startswith("NEMO-PROGRAM "):
            return json.loads(line[len("NEMO-PROGRAM "):])
    return dict(exitCode=reply.returncode or -1, stdout="", stderr=reply.stderr.decode("utf-8", "replace")[:1200] or
                "Der Python-Programmstarter auf dem SSH-Ziel hat kein Ergebnis geliefert.")

def serve_jobs(site, host, python, programs, session):
    catalog = [dict(name=name, label=item[0]) for name, item in programs.items()]
    announce_at = 0
    if programs:
        print("Eigene Programme:", ", ".join(name[6:] for name in programs), flush=True)
    print("Befehlshelfer aktiv. Strg+C beendet ihn.", flush=True)
    outgoing = None
    delay = 2
    while True:
        try:
            if outgoing is not None:
                request(site, "/api/ssh-agent", outgoing)
                outgoing = None
            poll = {"type": "poll", "session": session}
            if catalog and time.monotonic() >= announce_at:
                poll["programs"] = catalog
            job = request(site, "/api/ssh-agent", poll).get("job")
            if "programs" in poll:
                announce_at = time.monotonic() + 15
            if job:
                try:
                    if job["action"].startswith("local_"):
                        result = run_local_program(site, host, python, job, session, programs)
                    else:
                        result = run_job(host, python, job)
                except (ValueError, OSError, subprocess.TimeoutExpired) as error:
                    result = dict(exitCode=-1, stdout="", stderr=str(error)[:1200])
                outgoing = dict(result, type="result", id=job["id"], session=session)
                continue
            delay = 3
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
    args = parser.parse_args()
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
            serve_jobs(site, args.host, "py -3" if python == "py" else python, programs, session)
        finally:
            if programs:
                try:
                    request(site, "/api/ssh-agent", {"type": "unregister", "session": session}, timeout=2)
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
