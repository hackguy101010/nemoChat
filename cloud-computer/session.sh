#!/bin/sh
set -eu
umask 077
Xvfb :99 -screen 0 1280x800x24 -nolisten tcp -noreset &
for i in $(seq 1 40); do
    if xdotool getdisplaygeometry >/dev/null 2>&1; then break; fi
    sleep .1
done
# This server is reachable exclusively on the container's own loopback.
python3 -m http.server 8000 --bind 127.0.0.1 --directory /work &
pcmanfm /work &
exec dbus-run-session openbox
