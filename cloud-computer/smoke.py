"""Opt-in deployment check for a clean test VM. No application secrets needed."""
import re
import subprocess
import time
import uuid

import broker


def main():
    broker.check_engine()
    db = broker.database(":memory:")
    space, token = str(uuid.uuid4()), str(uuid.uuid4())
    name = "nemo-desk-" + uuid.UUID(space).hex

    def send(op, **args):
        return broker.control(db, dict(space=space, token=token, op=op, args=args),
                              time.time_ns() // 1000000, cap=6)

    def verify(flag, description):
        if not flag:
            raise RuntimeError(description)

    def read(path):
        return broker.docker("exec", name, "cat", path).strip()

    try:
        for mode, path, text in (
            ("node", "nemo.test.js", "require('node:assert').equal(6*7,42)"),
            ("python", "test_nemo.py", "import unittest\nclass Test(unittest.TestCase):\n def test_ok(self): self.assertEqual(6*7,42)"),
        ):
            result = send("check", mode=mode, files=[{"path": path, "text": text}])
            verify(result["ok"], mode+" fehlgeschlagen")
        verify(send("start")["active"], "Start fehlgeschlagen")
        for _ in range(20):
            try:
                if send("view")["frame"].startswith("/9j/"):
                    break
            except subprocess.CalledProcessError:
                pass
            time.sleep(.5)
        else:
            raise RuntimeError("Kein Bildschirmbild")
        verify(read("/sys/fs/cgroup/memory.max") == b"1610612736", "Speicherlimit")
        verify(read("/sys/fs/cgroup/pids.max") == b"384", "Prozesslimit")
        cpu = read("/sys/fs/cgroup/cpu.max").split()
        verify(len(cpu) == 2 and cpu[0] == cpu[1], "CPU-Limit")
        verify(b"eth0:" not in read("/proc/net/dev"), "Unerwartete Netzwerkkarte")
        broker.docker("exec", name, "which", "node", "python3", "firefox-esr", "libreoffice", "xterm")
        verify(send("take")["take"], "Kontrollübernahme")
        send("file", name="probe.txt", text="Nemo")
        send("program", program="editor")
        time.sleep(2)
        broker.docker("exec", name, "xdotool", "search", "--onlyvisible", "--class", "mousepad")
        verify(read("/work/probe.txt") == b"Nemo", "Übertragung fehlgeschlagen")
        send("stop")
        verify(send("backup")["backup"], "Keine Sicherung")
        send("start")
        send("take")
        send("file", name="neu.txt", text="nach Sicherung")
        send("stop")
        send("restore")
        send("start")
        verify(read("/work/probe.txt") == b"Nemo", "Gesicherte Datei fehlt")
        broker.docker("exec", name, "test", "!", "-e", "/work/neu.txt")
        print("Testarbeitsplatz erfolgreich geprüft.")
    finally:
        send("stop")
        volumes = db.execute("SELECT volume, backup FROM desks WHERE id=?", (space,)).fetchone()
        for volume in volumes or ():
            if re.fullmatch("nemo-[a-f0-9]{32}", volume):
                broker.docker("volume", "rm", volume)
        db.close()


if __name__ == "__main__":
    main()
