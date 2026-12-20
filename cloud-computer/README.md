# Optionaler Linux-Arbeitsplatz für Nemo

Der Haupt-Worker bleibt ohne Desktop funktionsfähig. Die Cloudflare-Veröffentlichung richtet keinen Rechner ein. Wähle zwischen dem vorhandenen SSH-Helfer und einem separaten HTTPS-Dienst. Beide verwenden den gleichen virtuellen Desktop mit Xvfb und Openbox. Ein Monitor, ein Desktop auf dem Host und eine Weiterleitung von X11 sind entbehrlich.

## Einrichtung über SSH

Diese Variante eignet sich für einen eigenen Linux-Rechner, auf den du dich bereits mit einem SSH-Schlüssel anmelden kannst. Für fremden Code oder einen Rechner mit persönlichen Daten zuerst eine isolierte VM einrichten und deren SSH-Alias verwenden. Container teilen den Kernel mit dem Host. Reserviere ausreichend Platz und begrenze den Speicher für Docker-Volumes. Für den ersten Build braucht Docker Internetzugriff.

1. Auf dem Ziel ein eigenes unprivilegiertes Konto mit Python 3, [Rootless Docker](https://docs.docker.com/engine/security/rootless/) und cgroups v2 verwenden. CPU-, Speicher- und Prozesslimits müssen aktiv sein. Die Systemzeit muss stimmen. Prüfe mit `ssh mein-server docker info`, ob dieselbe SSH-Anmeldung die Rootless-Engine erreicht. Bei fehlenden Limits helfen die [Hinweise zu Rootless-Limits](https://docs.docker.com/engine/security/rootless/tips/). Der Helfer setzt kein sudo ein und akzeptiert keinen Root-Zugang.
2. In Nemo **+ → SSH-Rechner → Desktop einmalig einrichten** öffnen und den aktualisierten Helfer herunterladen. Der öffentliche Download enthält alle nötigen Dateien. Im Git-Checkout muss das Verzeichnis `cloud-computer` neben dem Skript stehen. Im lokalen Downloadordner `mein-server` durch deinen bestehenden SSH-Alias ersetzen. Auf Windows kannst du lokal `py` verwenden.

   ```sh
   python3 nemo-ssh-status.py mein-server --setup-desktop
   ```

   Der explizite Aufbau erstellt das Image `nemo-ssh-offline:1`. Er kann mehrere Minuten dauern und benötigt mehrere GB Speicherplatz. Lediglich den Aufbau bei Image-Updates wiederholen. Der Helfer merkt sich die geprüfte Image-ID und verweigert bei einem abweichenden Image den Start.
3. Beende gegebenenfalls den bisherigen Befehlshelfer mit Strg+C. Verwende den **Befehlscode** deiner bestehenden Kopplung. Falls du bisher nur den Systembericht genutzt hast, richte unter „Programmaufträge aus dem Chat“ den Befehlszugang ein. Starte lokal den Helfer und gib den Code nur bei der verdeckten Eingabe ein.

   ```sh
   python3 nemo-ssh-status.py mein-server --jobs --desktop
   ```

   Der Helfer muss während der Bedienung laufen. Bestehende Optionen für lokale Programme und die Befehlsobergrenze bei Bedarf weiter angeben. Ohne weitere Optionen bleiben gewöhnliche Befehle auf „Nur lesen“.
4. Unter **+ → SSH-Rechner → Aktualisieren** den Desktop separat freigeben. **Cloud-Computer öffnen** führt in den persönlichen Bereich oder das aktuelle Projekt. Freigabe bestätigen, dann **15 Minuten starten** und bei Bedarf **Kontrolle übernehmen**. Im Coding-Tab lassen sich die ausgewählten Dateien nach eigener Prüfung auf demselben SSH-Ziel in einem temporären Container testen.
5. Mit **Computer stoppen** beenden. Das Schließen des Fensters lässt den Desktop bis zum Ablauf weiterlaufen. Unter `/work` gespeicherte Dateien bleiben je Bereich im Docker-Volume. Ein gestoppter Desktop kann gesichert und zurückgesetzt werden. Der Browser erreicht nur die lokale Vorschau im Container. Das gemeinsame Limit pro UTC-Tag beträgt vier Starts einschließlich Tests und Sicherungen.

Die Einrichtung öffnet keinen weiteren Port. Die SSH-Schlüssel bleiben auf dem Gerät mit dem Helfer. Der angemeldete Browser, Nemo und der Helfer übertragen Bildschirmbilder, Eingaben und ausgewählte Texte. Diese Daten gehen über Cloudflare. Weder der Desktop noch das Sprachmodell erhalten den SSH-Schlüssel oder den Befehlscode. Ohne aktive Desktop-Freigabe liefert der Worker keine Bildschirmaufträge aus. Zum Sperren unter **+ → SSH-Rechner** das Häkchen entfernen. Die Sperre wird sofort angefordert. Falls Nemo sie nicht bestätigen kann, den lokalen Befehlshelfer mit Strg+C beenden und den Dialog aktualisieren. Bei Widerruf, Helferneustart oder abgelaufener Sitzung erneut freigeben. Ein Widerruf löscht keine Nutzerdaten und beendet keinen bereits gestarteten Container.

### Optionaler Selbsttest auf dem Linux-Ziel

Mit dem neuen Download kannst du nach dem Aufbau und vor dem Start des Befehlshelfers die vorhandene Einrichtung prüfen. Ersetze `mein-server` durch deinen SSH-Alias. **Der Test verbraucht einen der vier täglichen Starts** und benötigt keinen Kopplungs- oder Befehlscode.

```sh
python3 nemo-ssh-status.py mein-server --check-desktop
```

Der Test verwendet das lokal geprüfte Image und einen eigenen kurzlebigen Container. Er prüft die tatsächlichen CPU-, Speicher- und Prozesslimits im Container, die Netzwerkisolation, den virtuellen Bildschirm mit 1280 × 800 Pixeln, die JPEG-Ausgabe, eine virtuelle Mausbewegung und das Vorhandensein der Programme. Auf dem Host wird der Mauszeiger nicht bewegt. Es wird kein Projektlaufwerk eingebunden. Der Helfer zeigt den Fortschritt im Terminal und übermittelt keine Bildschirmbilder an Nemo. Der Container wird danach entfernt und hat für den Fall eines Verbindungsabbruchs ein eigenes Zeitlimit von 60 Sekunden.

Der Test ist eine lokale Betriebsprüfung. Die Freigabe und Steuerung im Web-Dialog sowie das Speichern von Projektdateien solltest du anschließend mit einem leeren Testprojekt überprüfen. Ein automatischer Start durch den Agenten ist ausgeschlossen.

### Fehlersuche am SSH-Ziel

Der Helfer unterscheidet im lokalen Terminal zwischen einem fehlenden Docker-Befehl, einer nicht erreichbaren Engine, einem falschen Docker-Kontext und fehlenden Ressourcenlimits. Er nennt betroffene Limits einzeln. Prüfe bei einem Fehler mit der gleichen SSH-Anmeldung `ssh mein-server docker info` und kontrolliere insbesondere den aktiven Kontext, `rootless`, den cgroup-Treiber und die Warnungen zu CPU, Speicher und Prozesszahl. Wenn sich die gespeicherte Image-ID geändert hat, prüfe die Ursache und wiederhole bei einem beabsichtigten Update den lokalen Aufbau.

Fehlt der Schalter, prüfe, ob der aktuelle Download mit `--jobs --desktop` läuft, und aktualisiere den SSH-Dialog. Bei gesperrtem Zugriff auch die beiden Dienste „Cloud-Computer“ und „SSH-Leseabfragen“ im Agentenbereich prüfen. Bei einem Verbindungsabbruch zuerst den Desktop-Status aktualisieren. Eingaben werden nie automatisch wiederholt. Bewahre das private Verzeichnis `~/.local/state/nemo-ssh-desktop` auf dem Ziel zusammen mit seinen Docker-Volumes auf. Es enthält den Image-Bezug, die Zuordnung der Projektlaufwerke und die Startzähler.

## Einrichtung des separaten HTTPS-Dienstes

Für diese Variante eine isolierte Linux-VM mit einem leeren, separaten Docker-Konto verwenden. Den Dienst nicht auf dem persönlichen PC oder auf einem Server mit Nutzerdaten installieren.

1. Einen eigenen unprivilegierten Benutzer für [Rootless Docker](https://docs.docker.com/engine/security/rootless/) mit cgroup v2, systemd und delegierten CPU-, Speicher- und Prozesslimits anlegen. Die [Hinweise zu Rootless-Limits](https://docs.docker.com/engine/security/rootless/tips/) beachten. Auf dem Host ein eigenes begrenztes Dateisystem für Docker-Volumes, Überwachung und Kostenlimits einrichten. Der Dienst kann unbegrenzten Plattenverbrauch auf dem Host nicht selbst verhindern.
2. In diesem Verzeichnis mit `docker build --pull -t nemo-offline:1 .` das Image erstellen. `python3 -m unittest -v test_broker` benötigt keinen Container. Zuerst mit `python3 broker.py --check` den Rootless-Dienst, Ressourcenlimits und das lokale Image ohne Start prüfen. Anschließend vor der Freigabe mit `python3 smoke.py` den Start, Bildschirm, Programme, Dateierhalt und Wiederherstellung an einem leeren Testprojekt prüfen. Dieser Test erzeugt und entfernt eigene Test-Volumes. Keine Produktivdaten einsetzen.
3. Einen zufälligen Schlüssel mit 32 Byte erzeugen, etwa mit `openssl rand -hex 32`. Ihn ausschließlich als `AGENT_DESKTOP_KEY` im Secret-Speicher der VM und in den Worker-Secrets hinterlegen. Beide Seiten nutzen die 64 kleinen Hexzeichen direkt als HMAC-Schlüssel. Schlüssel weder in die Versionsverwaltung noch in das Image übernehmen.
4. Den Dienst unter dem unprivilegierten Docker-Nutzer mit `python3 broker.py` starten. `DESKTOP_STATE` auf einen absoluten, dauerhaft gesicherten SQLite-Pfad außerhalb des Build-Kontexts setzen. Ein einzelner Prozess verwaltet diesen Pfad. Der Dienst hört ausschließlich auf `127.0.0.1:8714`. Die Systemuhren müssen synchron sein.
5. Über einen geschützten HTTPS-Eingang ausschließlich `POST /v1/desktop` weiterleiten. Verbindungen und Anfragen begrenzen, keine Anfragekörper oder Signaturen protokollieren und keine Antworten zwischenspeichern. Nur Requests bis 100.000 Byte zulassen. Keine Docker-Schnittstelle, VM-Verwaltung oder Desktop-Ports veröffentlichen. Auf dem Worker `AGENT_DESKTOP_URL` als reine HTTPS-Origin ohne abschließenden Schrägstrich, Pfad oder Port konfigurieren. Bei einer Schlüsselrotation beide Seiten anpassen. Zum Deaktivieren die Worker-Konfiguration entfernen und den Dienst stoppen.

### Versionsprüfung und Betrieb

Verwende das aktuelle Image mit der Kennzeichnung `dev.nemo.desktop.protocol=2` und dem Benutzer `1000:1000`. Der Broker prüft die Kennzeichnung, das Arbeitsverzeichnis, den Benutzer sowie unerwartete Volumes und Einstiegspunkte. Nach einem Update das neue Image kontrolliert bauen, prüfen und den Broker neu starten. Während eines laufenden Dienstes bleibt die zuvor geprüfte lokale Image-ID fest. Das ersetzt keine Prüfung des Ursprungs und der Inhalte eines Images.

Der HTTPS-Eingang muss den eigentlichen JSON-Inhalt unverändert übertragen und jeweils genau einen Header für Länge, Inhaltstyp und Signatur weiterreichen. Der Dienst verarbeitet maximal zwölf gleichzeitige Verbindungen. Bei hoher Last den Status prüfen. Bestätigte Aktionen werden nicht automatisch wiederholt.

## Verhalten und Grenzen

- **Trennung.** Der Eigentümer öffnet einen Arbeitsplatz über die Agentenübersicht. Eine zufällige Kennung verbindet einen Bereich mit seinem Volume. Der Agentenplaner erhält keinen Zugang zur Fernsteuerung. Der Dienst sieht weder Chatverläufe noch API-Schlüssel der Modelle. Texte werden nur auf ausdrückliche Auswahl übertragen.
- **Sitzung.** Zuerst wird nur der Status abgefragt. Ein Start zählt gegen das Tageslimit. Eine Ansichtsfreigabe gilt bis zu 20 Minuten, ein Container läuft höchstens 15 Minuten. Der Bildschirm wird in kurzen Abständen als JPEG aktualisiert. Der zuletzt übernommene Tab steuert Tastatur, Maus und Dateitransfer. Die Eingabe sensibler Daten vermeiden.
- **Programme.** Dateien, Editor, Firefox, Writer, Calc und ein Terminal für Python und Node.js. Die lokale Vorschau zeigt `/work` auf Port 8000. Ein eigener temporärer Entwicklungsserver kann auf einem anderen lokalen Port laufen. Der Container hat kein externes Netzwerk. Er erhält weder den Docker-Socket noch Hostverzeichnisse. Die gesonderte Cloud-Browser-Funktion im Agenten bleibt ein eigenes Werkzeug.
- **Leistung.** Ein CPU-Kern, 1.536 MiB Speicher, 384 Prozesse und höchstens vier Starts pro Host und UTC-Tag als Standard. `DESKTOP_STARTS_PER_DAY` erlaubt 1 bis 48 Starts. Der Sicherungshelfer zählt ebenfalls. Ein fehlgeschlagener Start kann das Kontingent verbrauchen. Laufende VM-, Speicher- und Übertragungskosten sind nicht Teil des Modellbudgets.
- **Daten.** Nur `/work` ist dauerhaft. „Projekt sichern“ kopiert das gestoppte Projekt in ein neues Volume. Erst nach erfolgreicher Kopie wird die bisherige Sicherung ersetzt. „Wiederherstellen“ tauscht Projekt und Sicherung. Zum Rückgängigmachen erneut tauschen. Diese Sicherung auf demselben Host ersetzt kein unabhängiges Backup. Nach einem Reset oder Archivieren wird die Kennung bei Nemo entfernt. Das Volume bleibt auf dem Host, bis der Betreiber es nach Prüfung löscht. SQLite-Metadaten gemeinsam mit den Volumes sichern.
- **Ausfälle.** Bei Verbindungsfehlern vor einem erneuten Befehl den aktuellen Zustand prüfen. Die Oberfläche sendet keine Eingaben automatisch erneut. Der Host muss Image und Betriebssystem aktuell halten. Vor der Freigabe mit zwei Testbereichen und zwei Tabs insbesondere Kontrolle, Trennung, Widerruf, Ablauf und Rücksicherung ausprobieren. Die Isolierung eines Containers genügt nicht zum Ausführen unbekannter Software aus unzuverlässiger Quelle.

## Tests aus Coding

Ab v32.2 die aktuellen Dateien von Broker und Image gemeinsam einspielen. Öffne **Coding → Dateien → Linux-Tests**, prüfe die Dateiauswahl und bestätige den einzelnen Start. Wähle höchstens acht Dateien und insgesamt 48.000 UTF-8-Bytes. Der Modus Syntax prüft JavaScript, Python und JSON, ohne die geprüften Programme zu starten. Node führt die ausgewählten Dateien mit der Endung `.test.js`, `.test.mjs` oder `.test.cjs` aus. Python sucht per unittest nach `test*.py` im Stammverzeichnis. Benötigte Module mit auswählen. Pakete werden nicht heruntergeladen.

Jeder Lauf nutzt einen eigenen kurzlebigen Container ohne Netzwerk und ohne Desktop-Volume. Er benötigt einen Start aus demselben Tageslimit. Für die Prüfprogramme sind sieben Sekunden vorgesehen, der Containerbefehl endet nach spätestens zehn Sekunden. Das Protokoll ist begrenzt und stammt aus potenziell fremdem Code. Es erteilt keine Freigaben. Die Startgrenzen und die Vertrauensgrenze der isolierten VM gelten auch hier.

## Optionaler Autostart als unprivilegierter Benutzer

Die mitgelieferte `nemo-desktop.service` ist für eine systemd-Benutzersitzung mit lokalem Rootless-Docker-Socket und einer eigenen VM vorgesehen. Die Einrichtung oben und der erfolgreiche Test mit `python3 smoke.py` gehen der Aktivierung voraus. Verwende bei einer bestehenden Installation unbedingt denselben SQLite-Pfad wie bisher. Beende den bisherigen Broker vor der Umschaltung. Die Vorlage nimmt eine Neuinstallation unter `~/.local/state/nemo-desktop` an.

```sh
umask 077
install -d -m 700 ~/.config/nemo-desktop ~/.local/state/nemo-desktop ~/nemo-desktop ~/.config/systemd/user
install -m 600 broker.py check.py ~/nemo-desktop/
install -m 600 nemo-desktop.service ~/.config/systemd/user/
```

Hinterlege mit dem lokalen Secret-Manager eine nur für diesen Benutzer lesbare Datei `~/.config/nemo-desktop/desktop.env` (Modus 0600) mit der Zeile `AGENT_DESKTOP_KEY=…`. Ergänze bei Bedarf `DESKTOP_STATE` und `DESKTOP_STARTS_PER_DAY`. Niemals echte Schlüssel im Repository oder im Chat ablegen. Danach als Docker-Benutzer prüfen und aktivieren.

```sh
systemd-analyze --user verify ~/.config/systemd/user/nemo-desktop.service
systemctl --user daemon-reload
systemctl --user enable --now nemo-desktop.service
systemctl --user status nemo-desktop.service
```

Für den Betrieb ohne aktive Anmeldung muss der Betreiber die Benutzersitzung auf der VM entsprechend einrichten. Kontrolliere nach dem Neustart zuerst den Status und führe einen Test mit unkritischen Beispieldaten aus. Mit `systemctl --user disable --now nemo-desktop.service` wird nur der Dienst abgeschaltet. Projekt- und Sicherungsvolumes bleiben erhalten.
