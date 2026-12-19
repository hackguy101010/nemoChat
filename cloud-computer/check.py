"""Fixed entry point of a disposable offline container, never a host shell."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time


def validate(payload):
    files = payload.get("files")
    mode = payload.get("mode")
    if mode not in ("syntax", "node", "python") or not isinstance(files, list) or not 1 <= len(files) <= 8:
        raise ValueError(400)
    result = {}
    for item in files:
        if not isinstance(item, dict):
            raise ValueError(400)
        path, text = item.get("path"), item.get("text")
        if (not isinstance(path, str) or not isinstance(text, str) or "\0" in text or len(path) > 160 or
                not re.fullmatch(r"(?:[a-zA-Z0-9_][a-zA-Z0-9_-]{0,40}/){0,5}[a-zA-Z0-9_][a-zA-Z0-9._-]{0,70}\.(?:js|mjs|cjs|py|json)", path)
                or "node_modules" in path.split("/") or path in result
                or any(old.startswith(path+"/") or path.startswith(old+"/") for old in result)):
            raise ValueError(400)
        result[path] = text
    if sum(len(s.encode("utf-8")) for s in result.values()) > 48000:
        raise ValueError(400)
    if mode == "node" and not any(p.endswith((".test.js", ".test.mjs", ".test.cjs")) for p in result):
        raise ValueError(400)
    if mode == "python" and not any(re.fullmatch(r"test\w*\.py", p) for p in result):
        raise ValueError(400)
    return mode, result


def examine(payload, root):
    mode, files = validate(payload)
    deadline = time.monotonic() + 7
    lines = []
    ok = True
    for name, text in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("x", encoding="utf-8") as file:
            file.write(text)

    def invoke(argv):
        # The image limits file sizes as well as time, memory, processes and CPU.
        with tempfile.TemporaryFile() as logs:
            try:
                result = subprocess.run(argv, cwd=root, stdin=subprocess.DEVNULL, stdout=logs,
                                        stderr=subprocess.STDOUT, timeout=max(.01, deadline-time.monotonic()),
                                        env={"PATH": "/usr/bin:/bin", "HOME": str(root), "LANG": "C.UTF-8"})
            except subprocess.TimeoutExpired:
                lines.append("Zeitlimit erreicht.")
                return False
            logs.seek(0)
            output = logs.read(12001).decode("utf-8", errors="replace")
            if output:
                lines.append(output[:12000]+(" …" if len(output) > 12000 else ""))
            return result.returncode == 0

    if mode == "node":
        tests = sorted(p for p in files if p.endswith((".test.js", ".test.mjs", ".test.cjs")))
        ok = invoke(["node", "--test", *tests])
    elif mode == "python":
        ok = invoke(["python3", "-I", "-B", "-m", "unittest", "discover", "-s", ".", "-p", "test*.py", "-v"])
        if any("Ran 0 tests" in s for s in lines):
            ok = False
    else:
        for name, text in files.items():
            try:
                valid = True
                if name.endswith(".py"):
                    compile(text, name, "exec", dont_inherit=True)
                elif name.endswith(".json"):
                    json.loads(text, parse_constant=lambda value: int(value))
                else:
                    valid = invoke(["node", "--check", name])
                lines.append(name+(" · Syntax OK" if valid else " · Fehler"))
                ok = ok and valid
            except (ValueError, SyntaxError, RecursionError) as error:
                lines.append(name+" · "+str(error)[:350])
                ok = False
    return {"ok": ok, "output": "\n".join(lines)[:12000]}


if __name__ == "__main__":
    if os.getuid() != 1000 or not Path("/opt/nemo/check.py").is_file():
        raise SystemExit("Nur für das isolierte Nemo-Image.")
    with tempfile.TemporaryDirectory() as work:
        result = examine(json.load(sys.stdin), Path(work))
        print(json.dumps(result, ensure_ascii=False))
