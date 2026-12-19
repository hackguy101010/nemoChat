FROM debian:bookworm-slim
LABEL dev.nemo.desktop.protocol="2"
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    xvfb xdotool openbox dbus-x11 fonts-dejavu-core xterm pcmanfm mousepad \
    firefox-esr libreoffice-writer libreoffice-calc python3 python3-pil nodejs npm \
    && rm -rf /var/lib/apt/lists/* && useradd --uid 1000 --create-home nemo \
    && install -d -o nemo -g nemo /work && touch /work/.nemo && chown nemo:nemo /work/.nemo
COPY session.sh /opt/nemo/session.sh
COPY display.py /opt/nemo/display.py
COPY check.py /opt/nemo/check.py
ENV DISPLAY=:99 HOME=/home/nemo LANG=C.UTF-8
USER 1000:1000
WORKDIR /work
CMD ["/usr/bin/timeout","--signal=KILL","900","/bin/sh","/opt/nemo/session.sh"]
