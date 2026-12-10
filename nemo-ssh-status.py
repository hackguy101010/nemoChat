"""Report status or run the supported Nemo actions on a configured SSH host."""
import argparse
from datetime import datetime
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


def request(site, path, body):
    connection = http.client.HTTPSConnection(site.hostname, site.port, timeout=15)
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


def serve_jobs(site, host, python):
    print("Befehlshelfer aktiv. Strg+C beendet ihn.", flush=True)
    outgoing = None
    delay = 2
    while True:
        try:
            if outgoing is not None:
                request(site, "/api/ssh-agent", outgoing)
                outgoing = None
            job = request(site, "/api/ssh-agent", {"type": "poll"}).get("job")
            if job:
                try:
                    result = run_job(host, python, job)
                except (ValueError, OSError, subprocess.TimeoutExpired) as error:
                    result = dict(exitCode=-1, stdout="", stderr=str(error)[:1200])
                outgoing = dict(result, type="result", id=job["id"])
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
    args = parser.parse_args()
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
        serve_jobs(site, args.host, "py -3" if python == "py" else python)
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
