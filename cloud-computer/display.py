"""Inside the offline container. There is no network listener for control."""
import os
import sys
from PIL import ImageGrab

if sys.argv[1] == "frame":
    ImageGrab.grab(xdisplay=":99").convert("RGB").save(sys.stdout.buffer, "JPEG", quality=78)
elif sys.argv[1] == "file":
    data = sys.stdin.buffer.read(80001)
    if len(data) > 80000:
        sys.exit(1)
    # The broker already validated the basename. Never follow or replace files.
    name = sys.argv[2]
    if name != os.path.basename(name):
        sys.exit(1)
    with open("/work/" + name, "xb") as target:
        target.write(data)
else:
    sys.exit(1)
