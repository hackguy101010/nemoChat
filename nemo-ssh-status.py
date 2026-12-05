"""Send a system snapshot from a configured SSH host to Nemo Chat."""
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


def read_status(host, windows):
    command = [
        "ssh", "-T", "-a", "-x", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
        "-o", "ClearAllForwardings=yes", "-o", "ConnectTimeout=10",
        host, WINDOWS_STATUS if windows else UNIX_STATUS,
    ]
    reply = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                           timeout=25, check=True, encoding="utf-8", errors="replace")
    lines = reply.stdout.splitlines()
    if "NEMO-SSH-1" not in lines:
        raise ValueError("Der SSH-Rechner hat keinen Systembericht geliefert.")
    fields = [line.strip() for line in lines[lines.index("NEMO-SSH-1") + 1:]]
    if len(fields) != 4 or fields[0] not in ("Linux", "Darwin", "Windows") or not fields[3].isdigit():
        raise ValueError("Der Systembericht passt nicht zum gewählten Zielsystem.")
    return dict(os=fields[0], release=fields[1], arch=fields[2], cpus=int(fields[3]) or None)


def publish(site, token, report):
    connection = http.client.HTTPSConnection(site.hostname, site.port, timeout=15)
    try:
        connection.request("POST", "/api/ssh-report", json.dumps(report),
                           {"Authorization": "Bearer " + token, "Content-Type": "application/json"})
        response = connection.getresponse()
        if response.status == 401:
            raise ValueError("Der Kopplungscode wurde abgelehnt. Prüfe die Kopplung in Nemo.")
        if response.status != 200:
            raise ValueError("Nemo hat den Bericht abgelehnt (HTTP %d)." % response.status)
    finally:
        connection.close()


def main():
    parser = argparse.ArgumentParser(description="Meldet den Systemstatus eines eigenen SSH-Rechners an Nemo.")
    parser.add_argument("host", help="Bereits eingerichteter SSH-Alias oder Benutzer@Host")
    parser.add_argument("--windows", action="store_true", help="Der Zielrechner verwendet Windows.")
    parser.add_argument("--watch", type=int, metavar="SEKUNDEN", help="Regelmäßig melden, mindestens alle 60 Sekunden")
    args = parser.parse_args()
    if not re.fullmatch(r"(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9_][a-zA-Z0-9_.-]*", args.host):
        parser.error("Gib einen SSH-Alias oder Benutzer@Host ein.")
    if args.watch is not None and args.watch < 60:
        parser.error("Das Meldeintervall muss mindestens 60 Sekunden betragen.")
    site = urlsplit(getpass.getpass("Kopplungscode aus Nemo einfügen (Eingabe bleibt verborgen): ").strip())
    if (site.scheme != "https" or not site.hostname or site.username is not None or site.password is not None
            or site.path not in ("", "/") or site.query or not re.fullmatch(r"nssh_[0-9a-f]{64}", site.fragment)):
        parser.error("Der Kopplungscode muss vollständig aus Nemo übernommen werden.")
    print("Ziel für den Systembericht:", site.netloc)
    while True:
        publish(site, site.fragment, read_status(args.host, args.windows))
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
