# Nemo Chat lokal testen

## Lokaler OpenSSH-Test · v32.7

Nach `node office/build.mjs` mit `python3 tests/test_ssh_transport.py -v` starten. Auf Linux braucht der Test einen Benutzer ohne Root-Rechte, Python unter `/usr/bin/python3` und die Programme `ssh`, `sshd` und `ssh-keygen`. Der SSH-Server läuft mit `-i` über private Prozessleitungen und temporäre Schlüssel. Es gibt keinen Netzwerk-Listener und keine Verbindung zu einem echten Benutzerrechner. Der unveränderte Download spricht über OpenSSH mit dem echten Broker, einer temporären SQLite-Datenbank und einer simulierten Docker-CLI. Getestet werden Einrichtung, der explizite Selbsttest mit simulierter Docker-CLI, Start, Bilddaten, Kontrollwechsel, UTF-8-Datei, Schutz vor wiederholter Ausführung und Stopp. Für einen echten Docker- und Xvfb-Test auf dem Ziel siehe [Selbsttest](../cloud-computer/README.md#optionaler-selbsttest-auf-dem-linux-ziel).

Die Worker-Tests unter `SSH desktop` decken verlorene Abholantworten und vier Widerrufswege ab. Die Chromium-Tests mit erzeugten JPEGs prüfen eingepasste Bilder und Klickkoordinaten bei 320 Pixel Breite, das Ausblenden beim Tabwechsel, beschädigte Bilder, die Wiederaufnahme nach einem Fehler und das Verwerfen unsicherer Eingaben. `python3 tests/test_ssh.py` prüft zusätzlich die erneute Übertragung eines Ergebnisses nach einem Verbindungsfehler.

## SSH-Desktop · v32.6

- `node --test --test-name-pattern='^SSH |^Agent Linux|^Agent desktop|^Coding Linux|^Release versions' tests/browser.test.mjs` prüft die Kopplung, getrennte Freigaben, alte Helfer, das Öffnen bei 320 Pixel Breite, die Bildrückgabe, doppelte Bestätigung, sofortigen Widerruf, Verbindungsfehler beim Sperren, den Einstieg aus den Einstellungen, geänderte Bereichsrechte und die Einzelprüfung im Coding-Tab.
- `node tests/ssh-exchange.mjs` prüft Kopplung, Helferanmeldung, Freigabe, einzelnes Abholen und Widerruf in einer lokalen workerd-Instanz mit temporärer D1. Der Test verwendet die produktive Klasse `ChatReply` und eine synthetische Antwort von 2.200.000 Zeichen. Die Rolle des angemeldeten Besitzers wird lokal simuliert.
- `node office/build.mjs` und anschließend `python3 tests/test_ssh.py` prüfen den Helfer einschließlich getrennter CLI-Modi, SSH-Argumenten, Bestätigung und Übertragung über stdin. Der Download wird einzeln in ein temporäres Verzeichnis kopiert. Alle sechs eingebetteten Dateien müssen den geprüften Quellen entsprechen.
- `python3 -m unittest discover -s cloud-computer -v` prüft zusätzlich den lokalen SSH-Einstieg mit simulierter Docker-Engine, den festen Build-Kontext, die Image-ID und den Wiederholungsschutz über einzelne Aufrufe hinweg. Die Tests benötigen keinen SSH-Zielrechner.

## HTTP und Startprüfung des Linux-Dienstes

Die Tests unter `cloud-computer` enthalten einen echten lokalen HTTP-Aufruf mit temporärem Schlüssel, eine Wiederholung derselben Anfrage und die Prüfung von Inhaltstyp und Signatur. Die Engine- und Image-Prüfung arbeitet mit Testdaten. Für die dedizierte VM bleiben `python3 broker.py --check` und `python3 smoke.py` erforderlich.

## Build-Status zum geprüften Commit · v32.5

`Coding public checks` und die mobile GitHub-Strecke prüfen die Zuordnung zum vollständigen Commit, die Trennung von Kontotoken und die Übergabe an einen Entwurf. `Coding JSON formatting` prüft große Zahlen, doppelte Schlüssel, Escapes und sichtbare Markierungen für Richtungswechsel.

## Mobile Bearbeitung und Coding-Berichte · v32.4

`Coding narrow editor` prüft das Dateimenü und den Download bei 320 Pixel Breite. `Coding report` und `Coding reviewed report` prüfen die Freigabe am sichtbaren Ziel, den Schutz vor geänderten Berichten und die Trennung von weiteren Läufen.

## Direkte Antworten und wirksame Sperren · v32.3

`Agent direct distances`, `Agent direct quoted`, `Agent service ceiling` und `Agent calendar review` prüfen Modellaufrufe und Einzelfreigabe, kombinierte Fragen, eine leere Diensteliste, gesperrte Projekttitel und einen parallelen Widerruf während der Google-Kontoauswahl.

## Isolierte Linux-Tests · v32.2

`Coding Linux` prüft einmalige Testfreigaben, Größen- und Pfadgrenzen, ungültige Modi, gesperrte Dienste, verworfene Vorschauen und als Text angezeigte Protokolle. `python3 -m unittest discover -s cloud-computer` testet die Broker-Schnittstelle und feste Programme ohne Docker. `cloud-computer/smoke.py` ist nur für die dedizierte Test-VM bestimmt.

## GitHub im Coding-Tab · v32.1

`Coding GitHub` simuliert die OAuth-Sitzung, getrennte Modell- und GitHub-Berechtigungen, unveränderliche Vorschauen, geänderte Branches und die mobile Bestätigung. Auch nach Abbruch wird kein Schreibvorgang ausgelöst.

## Coding im Projekt · v32.0

`Coding` prüft Dateiauswahl, Berechtigung und Budget, eindeutige Ersetzungen, lokale Änderungen während einer Prüfung, Projektwechsel, gesperrte Vorschauinhalte und eine vollständige mobile Übergabe mit Rückbericht ohne Modellaufruf. Die Sitzungstests prüfen auch `/coding`.

## Dienste und Laufgrenzen · v31.18

`Agent direct weather` prüft die Antwort bei nur einer verbleibenden Modellanfrage. `Agent service` prüft eine aktive Diensteliste, erhaltene Dauerrechte, pausierte Ziele, ältere Clients, Projekttrennung und mobile Bedienung.

## Fragen mit Begrüßung · v31.17

`Agent direct questions after greetings` zählt Modellaufrufe und kontrolliert den unveränderten Auftrag. Gegenbeispiele enthalten Kalender-, Wetter- und Projektfragen, eine zusätzliche Recherche oder eine Anweisung in der zweiten Zeile.

Ein lokaler Vergleich der beiden Worker-Builds in Chromium mit denselben simulierten Diensten ergab die folgenden Aufrufzahlen. Gezählt sind die Modellaufrufe und zusätzliche GET-Anfragen des offenen Tabs an den Agentenbereich zwischen Absenden und Ausgabe. Die Zahlen messen keine Antwortzeiten bei NVIDIA. Bei langen Läufen oder Netzfehlern kann der Tab weitere Abgleiche benötigen.

| Eingabe | Modellaufrufe v31.8 → v31.17 | Zusätzliche Abfragen v31.8 → v31.17 |
| --- | --- | --- |
| Hallo, was ist HTML? | 2 → 1 | 2 → 0 |
| Wie viel ist 17 + 5? | 2 → 1 | 0 → 0 |
| Kannst du mir helfen? | 2 → 1 | 2 → 0 |
| Suche nach Museen | 2 → 2 | 3 → 0 |

Bei der Rechenfrage lieferte das Modell ausschließlich die Zahl `22`. In v31.8 folgte darauf eine Fehlermeldung. In v31.17 erscheint die Zahl direkt als Antwort. Die Websuche wurde in beiden Versionen nach einmaliger Freigabe genau einmal ausgeführt.

## Bearbeitungsanzeige · v31.16

`Agent keeps working dots in view` prüft einen langen Auftrag von 1280 × 820 bis 320 × 490. Beim Ändern der Fenstergröße und beim Tippen bleiben die Punkte sichtbar. Manuelles Zurückscrollen, Eingabefokus und die Einstellung für reduzierte Bewegung werden berücksichtigt.

## Ortsabfragen · v31.15

`Agent trip resolves`, `Agent trip lets a later approved service` und `Travel Worker treats ordinary place lookups` prüfen die Zahl der Ortsanfragen pro Auftrag, Teilausfälle, die Reihenfolge der Kartenpunkte und die Trennung von normalen Chatabfragen.

## Weniger Statusabfragen · v31.14

`Agent foreground search`, `Agent reads back a dropped search checkpoint` und `Agent ignores a saved planner response` zählen die Anfragen bei einer kurzen Suche, simulieren eine verlorene Antwort nach dem Abruf und halten eine Freigabe bis nach dem Stoppen zurück. Sie prüfen auch, dass keine Rohdaten des Werkzeugs im Zwischenstand ankommen.

## Sendebestätigung · v31.13

`Agent reconciles`, `Agent keeps an unsent draft` und `Agent send receipts` prüfen Verbindungsabbrüche vor und nach dem Speichern, fremde Sendungen mit identischem Text, neue Entwürfe, Bereichstrennung, den Abschluss im Hintergrund und die unveränderten Freigabeprüfungen.

## Rückfragen und mobile Ansicht · v31.12

Mit langen Zieltexten und einer offenen Frage prüft Chromium den Sprung zum Fragetext, die Sichtbarkeit der drei Punkte bei Größenwechseln und den Erhalt beider Entwürfe. Der zweite Test öffnet eine ausstehende Berechtigung und kontrolliert, dass bis zur Entscheidung keine Suche erfolgt.

## Werkzeugwahl mit Ausnahmen · v31.11

`Agent respects whole service exclusion lists` und `Agent direct prohibitions` prüfen Aufzählungen, nachfolgende positive Anweisungen, englische Formulierungen, gemeinsame Wetter- und Verkehrsvorschläge sowie ausdrücklich werkzeugfreie Aufträge. Die Bereichsrechte müssen unverändert bleiben.

## Ausfall nach dem Werkzeugabruf · v31.10

Die Tests `Agent public answer` verzögern eine Modellantwort über die Frist hinaus und lassen zwei Hintergrundläufe konkurrieren. Sie prüfen außerdem einen offenen Tab, einen zweiten Ausfall, vorhandene Kartendaten, gesperrte Quellen und das Tagesbudget. Der Test zählt die einzelnen Dienstaufrufe und verwirft den verspäteten ersten Modelltext.

## Kurze Modellantworten · v31.9

`Agent direct scalar` und `Agent direct short introductions` prüfen einzelne Zahlen einschließlich großer Ganzzahlen, zitierte Texte, boolesche Werte und die Zahl der Modellaufrufe. Unvollständige Antworten, verborgener Modelltext und Werkzeugvorschläge dürfen keine Schnellantwort auslösen.

## Modellbudget bei Teilaufträgen · v31.8

`Agent parallel contributors`, `Agent goal protects`, `Agent goal with only one model request` und `Agent contributor option retry` prüfen konkurrierende Aufgaben, einen Ausfall mit Kostenlimit, die Wiederholung ohne Modelloptionen nach einem Tageswechsel und einen Tagesbeginn mit genau einem verfügbaren Aufruf. Die Abschlussantwort muss noch möglich sein. Ein unvollständig geprüftes Ziel darf nicht als abgeschlossen gelten.

Der Chromium-Test `Agent project loop` führt einen mehrstufigen Projektauftrag mit simuliertem Modell-Timeout aus. Er prüft die Anzeige beim Planen, während der Ersatzanfrage, nach dem Zwischenergebnis und beim Abschluss.

## Verzögerter Chatabgleich · v31.7

`Agent starts planning and answering`, `Agent waits for project sync` und `Agent rejects stale pinned chat` halten einen Abgleich künstlich an. Der erste Test prüft die frühzeitige Anzeige im mobilen Projektchat. Die weiteren Tests prüfen die Freigabe, Stopp, erneutes Senden und einen Wechsel der Auswahl.

## Textantwort nach einem Timeout · v31.6

Die fünf Tests `Agent text retry` prüfen unter anderem eine unterbrochene Schleife, die Gültigkeit nach einem Neuladen, alte Revisionen, Tageslimits und eine verspätete Antwort. Lokale Dateien, Suchergebnisse, Teilantworten und abgelehnte Anfragen bleiben vom neuen Versuch ausgeschlossen.

## Tagesbudget · v31.5

Die Tests `Agent browser decisions`, `Agent budget reservations` und `Agent declines unnecessary approvals` simulieren Anbieterfehler, konkurrierende Entscheidungen und das Ende des Budgets direkt nach der Werkzeugwahl. `Release versions` vergleicht Seitenleiste, Anmeldung, MCP-Client und Übergabedokument.

## Cloud-Computer · v31.4

`python3 -m unittest discover -s cloud-computer -v` prüft Signatur und Wiederholungsschutz, Tab-Wechsel, Ablauf, Parameter, Startlimit und Volume-Tausch mit einem simulierten Docker-Prozess. `Agent Linux companion` und `Agent desktop in Chromium` testen Worker und Browser mit einem lokalen Dienstersatz. Vor realer Nutzung den [Praxistest](../cloud-computer/README.md) in einem isolierten Testsystem durchführen.

## Direkte Antworten und Anzeige · v31.3

Die Tests `Agent direct`, `Agent shows three dots` und `Agent bounded loop` prüfen den direkten Weg, die Rückkehr nach einer verlorenen Antwort, Werkzeugsperren, Zwischenstände, Abbruch, reduzierte Bewegung und Mobilansicht. Die bisherigen Planner-Fehlertests verwenden ausdrücklich Aufträge mit möglichem Quellenbedarf.

Lokaler Vergleich mit fünf Nachrichten in Chromium bei 150 ms simulierter Modellverzögerung je Anfrage und 40 ms zusätzlicher Verzögerung je Agenten-HTTP-Anfrage. Median vom Klick bis zur sichtbaren Antwort vor der Änderung 843 ms, danach 346 ms. Modellanfragen ohne Ersatzversuch je Nachricht von zwei auf eine. Keine Messung am externen Dienst.

## Build-Überwachung und Übergabe · v31.2

`Agent build watch` simuliert eine Folge aus Fehler, gleichem Stand und erfolgreichem Build. `Agent calendar review` prüft falsche Adressen, veraltete Freigaben und Sperren. `Agent coding handoff` prüft auf einem schmalen Bildschirm den lokalen Export ohne private Notizen.

## Langzeitgedächtnis und Projektarbeit · v31.1

`Agent records` und `Agent milestones` prüfen Quellengrenzen, Alterung, Abweichungen, Löschung, Wortgruppen, ausgeschaltetes Gedächtnis, Entwürfe auf 320 Pixeln, getrennte Teilaufträge, Tagesverbrauch, Rückfragen und das Fortsetzen in einem späteren Cron-Lauf.

## Agentensteuerung · v31.0

Die Tests unter `Agent ` prüfen die Budgetreservierung bei einem Modellwechsel, die Sperre externer Aufträge, getrennte Bereiche, einen proaktiven Entwurf ohne Werkzeuge, die Zeitumstellung in Berlin und den Wechsel von 320 Pixeln zum Desktop. `Routing runs` prüft außerdem zeitversetzte Aufrufe mit workerd und D1.

## KI-Agent und Kontentrennung · v30.28 bis v30.37

Mit `node --test --test-name-pattern='Agent |Session |Chat removes obsolete' tests/browser.test.mjs` prüfst du den Agenten und die Sitzung mit lokalen Testdaten. Die vollständige Testsuite läuft mit `npm test`.

- Zwei Tabs simulieren unter anderem verspätete Freigaben, geänderte Vorschläge und eine fremde Antwort im Sprachmodus. Google-Anmeldungen und Sprachdienste sind simuliert.
- Die Tests für den früheren Assistenten prüfen die exakten lokalen Schlüssel, getrennte Konten, alte Tabs, einen blockierten Löschversuch und normale Chatantworten mit der Rolle `assistant`.
- Für die Bedienung werden unter anderem längere Entwürfe auf kleinen Bildschirmen, Zeitangaben, Kartendistanzen, die Suche im Verlauf, zu lange Texte und verzögerte Speichervorgänge geprüft. Während eines simulierten Fehlers bleiben die Eingaben im offenen Dialog erhalten.

Für einen zusätzlichen Gerätetest mit einem Testkonto kannst du eine Notiz bei langsamer Verbindung speichern. Achte auf den Speicherhinweis und prüfe nach einem Verbindungsfehler, ob der Text im offenen Dialog weiter bearbeitbar ist.

## Projektwechsel im KI-Agenten · v30.27

Mit `node --test --test-name-pattern='Agent switches projects immediately|Agent ignores a delayed project list|Agent keeps the selected project' tests/browser.test.mjs` prüfst du eine langsame Statusabfrage, verspätete Projektlisten und den Wechsel nach einer bestätigten Archivierung. Die Tests verwenden getrennte Entwürfe im persönlichen Bereich und im Projekt.

## Lokale Dateivorschau im Agenten · v30.26

`Agent local picker` simuliert Ordnerwechsel, Abbruch, verspätete Fehler und Lesevorgänge, Richtungszeichen im Dateinamen, Binärdaten und ein Emoji an der Schnittstelle. Nur der bestätigte Auszug erreicht das Testmodell.

## Freigaben bei Speicherfehlern · v30.25

`Session reloads on`, `Session legacy cleanup` und `Tab settings` prüfen den Kontowechsel nach Erneuerung sowie simulierte Lese- und Schreibfehler im lokalen Speicher. Bei einem normalen Konflikt bleibt der Tab offen.

## Ziele auf dem Handy bearbeiten · v30.24

`Agent routine editor` prüft bei 320 Pixeln Breite Fehlermeldung und Fokus, ausgeblendete Uhrzeit, getrennte Eingaben, gespeicherte Quelle und einen neuen leeren Dialog.

## Gestückelte Werkzeugaufrufe im Chat · v30.23

`Chat tool fragments` und `Durable tools assemble` prüfen vollständige und unterbrochene Datenpakete, Lücken, wechselnde Kennungen, nicht angebotene Werkzeuge und gemischte Formate. Die Testdienste zählen die tatsächlichen Ausführungen.

## Ausgeschlossene Dienste im Agenten · v30.22

`Agent narrows standing` prüft neun Aufträge mit widersprechenden Modellvorschlägen, darunter die kombinierte Wetter- und Verkehrsfunktion. `Agent honors explicit` prüft sechs Varianten für einen reinen Textauftrag.

## Chatkopf und Modellhinweise · v30.21

`Model picker shows` prüft die Modellhinweise beim Wechsel und den Platz für Projekt, Modell, Titel und Senden bei 320, 390, 736 und 1280 Pixeln Breite.

## Werkzeugwahl bei abweichenden Modellantworten · v30.20

`Agent normalizes single` und `Agent rejects incomplete` prüfen vier Antwortformen, Einmalfreigabe, gesperrtes Gmail, doppelte Vorschläge, fehlerhafte Argumente und späte Funktionsaufrufe. `Agent day trip` prüft den vollständigen Ablauf mit lokalen Dienstantworten.

## Kalendervorschau im KI-Agenten · v30.19

`Agent routines schedule from chat` prüft bei 320 Pixeln Breite die Zeitumstellung in Berlin, belegte und freie Zeiten, die erneute Bestätigung und genau eine simulierte Änderung mit Versionsprüfung. Es wird keine Einladung versendet.

## Einladungen bei langsamer Verbindung · v30.18

`Session keeps a new invitation` verzögert die erste Liste in Chromium. `Session migrates existing` prüft verbrauchte, widerrufene und abgelaufene Einladungen mit lokaler Datenbank.

`node --test --test-name-pattern='Agent retries an archived|Agent archived timeout|Agent project answer|Routing runs' tests/browser.test.mjs` prüft den Neustart eines alten Projektchat-Auftrags nach einer Zeitüberschreitung. Die lokale Worker-Laufzeit simuliert eine Folge von HTTP-524-Antworten. Chromium prüft den bestehenden Verlauf mit dem alten Meldungstext, den Neustart per Klick und den Erhalt eines ungesendeten Entwurfs.

Mit `node --test --test-name-pattern='Session preserves|Session switches|Routing runs' tests/browser.test.mjs` prüfst du beide Einladungsoptionen, die Migration alter Einladungen und die Trennung von NVIDIA-Schlüsseln in Chat und Vorlesefunktion. Die Tests verwenden lokale Testschlüssel und simulierte Dienstantworten.

Benötigt werden Node.js ab 22.13 mit node:sqlite und npm. Im Projektordner einmal `npm install` und `npx playwright install chromium` ausführen. Alternativ kann `CHROMIUM_PATH` auf eine bereits installierte Chromium-Datei zeigen. Danach startet `npm test` die Tests.

Der Test baut die Cloudflare-Dateien per Wrangler im Trockenlauf und lädt die erzeugte Oberfläche in Chromium. Chatantworten, Orte, Kartenkacheln und gespeicherte Daten kommen aus lokalen Testfällen. Die Tests brauchen kein Nemo-Passwort, veröffentlichen nichts und verwenden keine produktive Datenbank. Die mobile Ansicht ist eine Touch-Simulation.

Mit `node --test --test-name-pattern='Image generation|Composer fills|Background job|Routing runs' tests/browser.test.mjs` werden die Bildroute mit simulierter Workers-AI-Bindung, beide Aufrufwege, die Breite der Eingabe und das Wiederöffnen eines Chats geprüft. Der Zeitgeber läuft mit temporärer D1 und simulierten Diensten. Es wird kein reales Bildkontingent verbraucht.

Mit `node --test --test-name-pattern='Password vault' tests/browser.test.mjs` prüft Chromium den lokalen Tresor, die automatische Sperre, die mobile Ansicht und die Freigaben im Chat sowie im KI-Agenten. Die lokale Testseite simuliert auch ein Formular, das das Passwort als Seitentext wiedergibt. Die Tests verwenden ausschließlich erfundene Zugangsdaten.

Mit `node --test --test-name-pattern='Cloud browser' tests/browser.test.mjs` läuft das vom Worker erzeugte Playwright-Programm in einem zweiten Chromium-Kontext mit einer lokalen Testseite. Die Tests simulieren Cloudflare-Sitzungen, Live-Links und KI-Antworten. Sie prüfen Freigabe, Pause, Zielwechsel, Einmaligkeit, Smartphone-Steuerung, Sitzungsgrenzen, Abmeldung und Rückgabe in den Chat. Seit v24.1 prüft Chromium auch die echte Nemo-Anmeldeseite auf der lokal nachgebildeten eigenen Domain, den Datentransfer über das DevTools-Protokoll, private Felder, lokale Freigaben und einen mobilen Videoauftrag mit getrennten Freigaben. Das Instagram-Formular und die Datei sind Testdaten. Kein externes Konto wird verwendet.

Mit `node --test --test-name-pattern='Cloud browser limit' tests/browser.test.mjs` werden simulierte Cloudflare-Begrenzungen getestet. Geprüft werden der automatische zweite Start, der Abbruch beim Warten, das Tageslimit und die unveränderte Anzeige des Hinweises ohne Interpretation durch das Chatmodell.

Mit `node --test --test-name-pattern='Cloud browser Kimi' tests/browser.test.mjs` lässt sich die Kimi-Steuerung separat prüfen. Die lokalen Tests liefern JSON und gestückelte Modellantworten, simulieren Fehler und prüfen, welche Aktionen der Browser tatsächlich ausführt.

Mit `node --test --test-name-pattern='Plugin routing' tests/browser.test.mjs` werden die getrennten Schalter für Tools, Plugins und SSH, die Dienstwahl, Freigaben und Abbruch im Chat geprüft. Modell, Konten und SSH-Gerät sind simuliert.

Mit `node --test --test-name-pattern='Travel|Speech|Routing' tests/browser.test.mjs` werden Wetter, Verkehr, Aufgabenlauf und Vorlesen geprüft. Die Wetter-, Orts-, Routen- und Verkehrsdienste sind nachgebildet. Der Laufzeittest führt einen fälligen Verkehrsauftrag mit lokaler Antwort und temporärem D1 aus. Chromium simuliert Wortgrenzen, nachgeladene Stimmen und verspätete Ereignisse nach einem Abbruch. Die Audioausgabe auf realen Geräten bleibt ein Praxistest.

Die Tests mit `node --test --test-name-pattern='Magpie|Routing runs' tests/browser.test.mjs` prüfen das deutsche Anfrageformat und die Ausgabe im Worker. Chromium spielt eigens erzeugte WAV-Testtöne über das Audioelement ab. Die Tests decken Hörproben, Pufferung, Stimmwechsel, fehlende Wiedergabefreigabe, Abbruch, Anbieterfehler und den Wechsel zur Browserstimme ab. Die Produktion und das echte NVIDIA-Konto bleiben unberührt.

Mit `node --test --test-name-pattern='Durable text|Durable tools|Routing runs|Routing requires' tests/browser.test.mjs` werden Wiederverbindung, Abbruch, ausbleibende Werkzeugausführung beim erneuten Abruf und die Zugriffsprüfung getestet. Der lokale Worker verwendet die produktive Durable-Object-Konfiguration mit simulierten Modell- und Bildergebnissen. Geprüft werden auch Überlastung, Antwortfragmente nach Neustart, Werkzeugfolgen ohne geöffneten Tab, Quellen, doppelte Aufrufe und unvollständige oder nicht angebotene Werkzeuge. Die Tests benötigen keine Cloudflare- oder NVIDIA-Anmeldung.

Die Routingtests laufen mit `node --test --test-name-pattern=Routing tests/browser.test.mjs`. Sie prüfen die privaten API-Routen, getrennte Gastzugänge, Streaming und Abbruch, URL-Varianten und die Fehlerausgabe. Ein Test nutzt die mit Wrangler installierte Laufzeit `workerd` mit deren lokalem D1-Modus (`--experimental`). Er prüft Anmeldung, Cookies, Synchronisierung, Passkey-Optionen, Aufgaben, Erneuerung und stündliche Bereinigung. Die eigens dafür erzeugte Datenbank wird mit dem Testverzeichnis entfernt. Die Konfiguration übernimmt nur Kompatibilitätsdatum und Flags aus `wrangler.jsonc`.

Mit `node --test --test-name-pattern='Session migrates|Session switches|Routing runs' tests/browser.test.mjs` prüfst du die Kontoumstellung, konkurrierende Registrierungen, virtuelle Passkeys für beide Kontotypen und die Trennung von Konto- und Projektdaten im gebauten Worker mit temporärer D1-Datenbank.

Mit `node --test --test-name-pattern=Session tests/browser.test.mjs` laufen die Anmeldungstests. Sie verwenden eine lokale SQLite-Datenbank, den gebauten Worker und einen virtuellen WebAuthn-Authenticator in Chromium. Sie prüfen unter anderem die Migration des alten Passwortfeldes, den Ablauf der Cookies, Rotation und Wiederverwendung des Refresh-Tokens, zwei parallele Tabs, Passkey-Registrierung, Anmeldung, Entfernen und Abmelden. Die Funktionstests verwenden ein vom Worker signiertes Sitzungscookie. Die Fälle `Session logout after` und `Routing runs` simulieren eine verlorene Antwort auf die Erneuerung und prüfen die Abmeldung mit dem vorherigen Cookie, einschließlich der Kontogrenze. `Session removes a password` prüft das erneute Schreiben des alten Passwortfeldes bei gleichzeitig geänderten Einstellungen in einem zweiten Tab.

Mit `node --test --test-name-pattern='Nemo dialogs' tests/browser.test.mjs` lassen sich auch die Nemo-Hinweise ab v25.4 prüfen. Die Tests simulieren eine beim Neugenerieren abgewiesene Cloud-Browser-Anfrage, brechen das Verwerfen eines Gmail-Entwurfs ab und prüfen den Fokus bei ungültigen Eingaben. Lange Meldungen müssen auf einem schmalen Bildschirm lesbar bleiben und als Klartext erscheinen.

Die Dialogtests prüfen Chatnamen, KI-Titelvorschläge, Projektwechsel, Anpinnen, Löschbestätigungen, beide Einstellungsbereiche und die erste Anmeldung. Sie prüfen auch die Bedienung mit Tastatur und Touch sowie die Darstellung bei 320 Pixel Breite. Einzeln starten mit `node --test --test-name-pattern="Nemo dialogs" tests/browser.test.mjs`.

Die Tests für die Modellauswahl und die Aufgabenansicht laufen mit `node --test --test-name-pattern="Model picker|planner" tests/browser.test.mjs`. Geprüft werden Touch- und Tastaturbedienung, gespeicherte Modelle und Denkstufen, lange Modell-IDs, Chat- und Projektentwürfe, eine simulierte Zeitplanänderung, Hintergrundaufträge, Markdown-Ergebnisse und Direktlinks aus Benachrichtigungen. Die Tests verwenden lokale Beispieldaten.

Nach einer Veröffentlichung zusätzlich die Versionsnummer in der Seitenleiste prüfen. Für einen angemeldeten Funktionstest unter **Plus → Kartensuche** etwa `Semperoper Dresden → Frauenkirche Dresden` suchen, beide Orte öffnen und auf **Messen** tippen. Prüfe, ob die reale Karte lädt und ob **In Chatentwurf übernehmen** den begonnenen Text ergänzt. Ein Test mit dem konfigurierten Modell lässt sich bei geöffneter Karte und automatischer Werkzeugwahl durch „Zeig mir Punkt B auf der Karte“ starten.

Die Drive-Tests simulieren Google-Kontoauswahl, Picker und Downloads. Sie prüfen auch, welche Konfiguration der Worker nach der Sitzungsprüfung zurückgibt. Die Testumgebung ergänzt dafür nur die in Node.js fehlende Workers-Methode `crypto.subtle.timingSafeEqual`. Der [Test mit einem echten Google-Konto](../INTEGRATIONEN.md#die-verbindung-ausprobieren) setzt einen eingerichteten Google-Client voraus.

Für die Wegmessung vier Zwischenpunkte von A nach B setzen und die Gesamtlänge aufklappen. Es müssen fünf verbundene Abschnitte erscheinen. Einen Punkt ziehen, die geänderte Länge prüfen und die Strecke in den Entwurf übernehmen. Die Tests prüfen außerdem einzelne Startorte, Touch, Tastatur, Rückgängig und neue Messungen. Mit `node --test --test-skip-pattern="Drive|Picker" tests/browser.test.mjs` lässt sich diese Gruppe zusammen mit den bisherigen Tests für Karte, Chat und Aufgaben ausführen.

Die Kalendertests verwenden Beispieldaten und eine simulierte Google-Anmeldung. Sie prüfen unter anderem die Zugriffsrechte, die Auswahl im mobilen Entwurf, den 23-Stunden-Tag beim Wechsel zur Sommerzeit, ganztägige Termine, Serien und das Nachladen weiterer Ergebnisse. Mit `node --test --test-name-pattern=Calendar tests/browser.test.mjs` lässt sich diese Gruppe separat starten.

Die Gmail-Tests simulieren Google-Anmeldung, Suche, weitere Seiten und Nachrichteninhalte. Sie prüfen den mobilen Antwortentwurf, ausbleibende Werkzeugaufrufe, die sichere Textanzeige ohne externe Bilder, Ablehnung und Abbruch. Der Entwurfseditor wird mit simulierten Modell- und Gmail-Antworten geprüft. Abgedeckt sind die Vorschau, der Schutz vor Doppelklicks, die getrennte Freigabe, ein Kontowechsel, UTF-8 und Antwortkennungen sowie eine unterbrochene Speicherbestätigung. Mit `node --test --test-name-pattern=Gmail tests/browser.test.mjs` läuft nur diese Gruppe. Die verbleibenden [Praxistests](../OFFENE_ARBEITEN.md) benötigen eigene Konten bzw. Geräte.

Die GitHub-Tests prüfen die Worker-Routen, Signaturen mit temporären RSA-Schlüsseln, Leserechte, Fehlerfälle und die mobile und Desktop-Ansicht. Sie verwenden simulierte Antworten der GitHub-API. Mit `node --test --test-name-pattern=GitHub tests/browser.test.mjs` läuft nur diese Gruppe.

Die Anmeldung wird mit einem simulierten OAuth-Server und einer lokalen SQLite-Datenbank für die D1-Abfragen getestet. Die GitHub-Tests prüfen die Sitzung, getrennte Berechtigungen, den Zwischenspeicher, die Vorschau, die Bestätigung und konkurrierende Branch-Änderungen. Sie schreiben keine echten GitHub-Commits.

Die Tests für gemeinsame GitHub-Änderungen prüfen einen gemischten Commit mit zwei bearbeiteten Dateien, einer neuen Datei und einer Löschung. Weitere Fälle decken doppelte Pfade, Rechteentzug, unvollständige Modellantworten, Manipulation der Dateiliste und Änderungen am Branch ab. Der mobile Test prüft den Ordnerwechsel, den gemeinsamen Auftrag, das Verwerfen der Vorschau nach dem Entfernen einer Datei und die abschließende Bestätigung.

## Fotos und Screenshots

`node --test --test-name-pattern=Vision tests/browser.test.mjs` prüft das Anhängen und Einfügen von Testbildern, die mobile Ansicht, mehrere Schwerpunkte, unlesbare Dateien und Rückfragen. Die Tests dekodieren die tatsächlich gesendeten Bilddaten, prüfen Auflösung, Ausschnitt und Größenlimit und vergleichen sie mit dem gespeicherten Anhang. Ein weiterer Fall prüft die JPEG-Vorschau für Projekte. Der Modelldienst ist simuliert. Die Qualität der Texterkennung mit echten Modellen bleibt ein [Praxistest](../OFFENE_ARBEITEN.md#fotos-und-screenshots).

## Chats teilen

`node --test --test-name-pattern="Chat sharing" tests/browser.test.mjs` prüft die Freigabe mit einer lokalen SQLite-Datenbank und drei isolierten Browserseiten. Die Tests decken die Auswahl von Nachrichten und Dateikopien, die Trennung von Chats und Rollen, unberechtigte API-Zugriffe, den Widerruf in einem offenen Fenster, Ablauf, Löschung und einen konkurrierenden Schreibversuch ab. Ein simulierter Modelldienst prüft den begrenzten Kontext, das Tageslimit und einen Widerruf während einer laufenden Anfrage. Echte Modellaufrufe und das Teilen mit anderen Personen sind separate [Praxistests](../OFFENE_ARBEITEN.md#chats-teilen).

## SSH-Rechte

- `node --test --test-name-pattern=SSH tests/browser.test.mjs` prüft den gebauten Worker, die SQL-Abfragen mit SQLite und das mobile Menü. Simulierte Anfragen durchlaufen die Kopplung, die lokale Obergrenze, Änderungen und Widerruf, eine abgelehnte Freigabe, die einmalige Auftragsbestätigung und die Rückgabe des Ergebnisses in den Chat.
- `python3 tests/test_ssh.py -v` prüft zusätzlich den lokalen Helfer, die Standardstufe, Programmargumente, den Python-Rechner und den sudo-Aufruf. Die Tests ersetzen SSH, sudo und externe Prozesse durch Testobjekte.

Seit v19.7 prüfen die Tests außerdem den Wechsel von einer Git-Installation zur Versionsprüfung mit „JA“, den Wechsel der Helfersitzung und die Abgrenzung zu anderen Themen. Für Deinstallationen prüfen sie die zusätzliche lokale Option, den separaten Schalter auf dem Handy, den Widerruf vor der Ausführung, die Eingabe eines einzelnen Paketnamens und die Ablehnung geschützter Pakete.

Die Tests installieren oder entfernen keine Pakete auf einem SSH-Ziel und ändern keine Systemeinstellungen. Die [Praxistests](../OFFENE_ARBEITEN.md#ssh-rechner) bleiben separat.

## Lokal oder Cloud

Mit `node --test --test-name-pattern='Travel|Speech|Model picker' tests/browser.test.mjs` lassen sich die Anzeigen in Modellauswahl, Wetterdialog, Stimmendialog und Player prüfen. Die simulierten Browserstimmen decken lokale und entfernte Dienste, fehlende Anbieterangaben, eine verspätete Stimmenliste sowie den Ausfall einer gespeicherten Stimme ab. Beim Auswählen einer Browserstimme soll keine Magpie-Anfrage entstehen. Die Tests können weder den tatsächlichen Empfänger einer Browserstimme noch deren Klang auf dem Gerät überprüfen.

## Stimmenauswahl

Mit `node --test --test-name-pattern='Speech picker' tests/browser.test.mjs` die Suche und den Wechsel im Player prüfen. Die Tests simulieren eine verspätete Stimmenliste, verschiedene Sprachen, unbekannte Angaben und lange Namen. Sie prüfen die Reihenfolge, Filter, Umlaute und Sprachkürzel, einen leeren Suchtreffer, die Browserhörprobe und das Schließen ohne Speichern. Der Wechsel während einer Pause muss die Wortposition übernehmen. Die Layoutprüfung umfasst 320 × 560, 670 × 340 und 1280 × 800 Pixel.

Mit `node --test --test-name-pattern='Speech notice' tests/browser.test.mjs` den Hinweis vor der Wiedergabe prüfen. Der Test deckt Abbrechen, Speichern, Neuladen, erneutes Aktivieren und Änderungen der automatischen Stimme ab.

## Einstellungen für Tools

Mit `node --test --test-name-pattern='SSH settings|Nemo dialogs' tests/browser.test.mjs` den Zugriff über beide Menüs, die beiden unabhängigen Schalter, das Neuladen und die Tastaturbedienung prüfen. Der Test verwendet eine lokale SSH-Simulation.

Mit `node --test --test-name-pattern='Task planner|Project planner|Routing runs' tests/browser.test.mjs` werden der Zugriffsschalter im Dialog und auf der eigenen Aufgabenseite, die Migration der bisherigen Tabellen und die gesendeten Modellinhalte in der lokalen Worker-Laufzeit geprüft. Der Test deckt Hauptmodell, Subagenten, Quellenwechsel, Widerruf, nicht verfügbare Projekte und ältere Chatnachrichten ab.

## Chat und KI-Agent · v30.7

Mit `node --test --test-name-pattern='Chat removes obsolete|Agent browser |Agent uses the supplied|Nemo dialogs keep the selected|Routing runs' tests/browser.test.mjs` prüfst du den Übergang vom alten Chatmodus, den Erhalt der Werkzeugschalter, die Navigation durch die fünf Tabs und die getrennten Browserfreigaben im KI-Agenten.

## Eigener KI-Agent · v27.2

Mit `node --test --test-name-pattern='Agent ' tests/browser.test.mjs` laufen auch die Tests der automatischen Planung. Sie prüfen gesperrte und unbekannte Werkzeuge, mehrfache Freigaben, die Trennung von Agent und Chat, veraltete Eingaben und die Speicherung von Karten und Bildern. Chromium verwendet eine Gmail-Beispielnachricht, einen lokalen Cloud-Browser und simulierte Kartendaten. Der Python-Test lehnt die konkrete Ausführung ab.

Mit `node --test --test-name-pattern='Agent workspace|Routing runs|Routing requires|Routing keeps' tests/browser.test.mjs` lassen sich die Tests des KI-Agenten, des Zeitgebers und der privaten Routen gezielt ausführen. `npm test` prüft zusätzlich die bisherigen Funktionen.

- Die Chromium-Oberfläche verwendet den gebauten Worker mit echten Test-Sitzungen. Der Test wechselt zwischen einem Chat, dem persönlichen Bereich und einem Projekt, prüft die Entwürfe, Suchfreigabe, Arbeitsnotiz, Verlaufssuche, Vorschau einer lokalen Datei und Vorschlagsübernahme sowie den Freigabedialog bei 320 Pixel Breite.
- Lokale SQLite-Datenbanken prüfen Projekttrennung, einmalige, einsatzbezogene und dauerhafte Rechte, Ablehnen, Sperren, Projektlöschung, automatische Hintergrundprüfungen, Begrenzung der Schritte und konkurrierende Starts. Eine verzögerte Antwort darf nach Stopp oder Rechteänderung keinen Eintrag und keine Arbeitsnotiz mehr speichern.
- Ein mehrseitiger Testverlauf belegt das Wiederfinden einer alten Entscheidung, das Abschalten der automatischen Auswahl und die Trennung von festen Vorgaben. Die Antworten der externen Dienste sind simuliert. Die Qualität realer Zusammenfassungen lässt sich damit nicht beurteilen.
- Der Test mit `workerd` und temporärer D1 führt einen Auftrag über zwei Takte ohne Browser aus und prüft das Zurücksetzen. Die lokale D1-Nachbildung in `auth-helper.mjs` unterstützt auch SELECT-Ergebnisse innerhalb von Batches für die bestehenden Zeitpläne.

## Chatgedächtnis und Modellwahl · v27.1

`node --test --test-name-pattern='Memory history|Agent |Routing runs' tests/browser.test.mjs` prüft die Suche in Chatverläufen, Geltungsbereiche und Einwilligung sowie die Modellwahl, den Modellwechsel bei Ausfällen, die Weitergabe von Zwischenergebnissen, den Abbruch und die Anzeige des Ergebnisses im Agenten. Die Modellantworten kommen aus lokalen Testfällen. Die Live-Verfügbarkeit beim Anbieter ist in [OFFENE_ARBEITEN.md](../OFFENE_ARBEITEN.md) separat erfasst.

## Dauerhafte Agentenziele · v28.0

`node --test --test-name-pattern='Agent |Routing runs|Routing requires' tests/browser.test.mjs` führt die gezielten Prüfungen aus. Für den Gesamtstand `npm test` und `python3 tests/test_ssh.py -v` ausführen.

- Der lokal gebaute Worker läuft auch in `workerd` mit temporärer D1 und einem Zeitgeber ohne Browser. Die Tests prüfen unter anderem Folgeaufträge, Fragen und Antworten, Pause, Abbruch, Löschung, Revisionswechsel und Zeitzonen.
- Aufrufe mit simulierten Quellen prüfen feste Abfrageziele, abgelehnte und einmalige Rechte, unterdrückte Doppelmeldungen, getrennte Konten, verschlüsselte Erneuerungstoken und das Entfernen einer Verbindung. Für Push gibt es eigene Prüfungen zu Geräteanmeldung, verschlüsseltem Versand und Aufräumen.
- Chromium prüft den Weg von der Eingabe zum Dauerauftrag einschließlich der Ansicht bei 320 Pixeln. Eine simulierte Google-Antwort macht die Terminvorschau prüfbar. Vor Bestätigung darf keine Änderung erfolgen. Eine andere Uhrzeit verwirft die Vorschau. Die bestätigte Änderung enthält die gelesene Version und behält die Dauer bei.
- Der Sprachtest simuliert Mikrofon und lokale Stimme, prüft den Verzicht auf Werkzeugplanung und unterbricht das Gespräch. Echte Konten, Betriebssystemberechtigungen und Push-Zustellung sind Teil der [offenen Praxistests](../OFFENE_ARBEITEN.md#ki-agent).

## Werkzeugaufrufe im KI-Agenten · v28.1

`node --test --test-name-pattern='Agent |Routing runs|Routing requires' tests/browser.test.mjs` testet den Weg von der Planung bis zur Antwort. Der Ausflug Dresden–Leipzig nutzt lokale Testantworten von Geocodierung, Wetter, Routing, Verkehrsdaten, Websuche und NVIDIA. Die Browserprüfung wartet auf alle vier Freigaben und simuliert zwei ausgefallene Modelle vor einer erfolgreichen Textantwort. Andere Fälle prüfen den vollständigen Modellausfall mit erhaltener Karte, fehlende Websuche, gesperrte Funktionen, Widerruf nach dem Abruf, native Aufrufe und die Anzeige des Fehlerorts ohne vertraulichen Antworttext.

Im Test `Routing runs` führt der gebaute Worker die interne Kartensuche mit zwei Testorten aus. Ein weiterer Zeitgeberaufruf liest den gespeicherten Stand aus temporärer D1 und erstellt die Antwort, ohne nochmals die Ortsdaten abzurufen.

## Agentenantworten · v29.1

`node --test --test-name-pattern='Agent |Routing runs' tests/browser.test.mjs` schließt den Fall mit zehn vorherigen Beiträgen und einer langen Suchanfrage ein. Die Prüfung in `workerd` ist wichtig, weil die lokale Node-SQLite-Datenbank die frühere Abfrage mit mehr als fünf SELECT-Teilen akzeptiert. Der Test mit dem Ausflugsauftrag prüft zusätzlich die vier Dienste und die Karte im bestehenden Projekt.

Die Chromium-Prüfung simuliert drei Modellantwortteile für ein GNOME-Projekt mit insgesamt mehr als 18.000 Zeichen. Kontrolliert werden die vollständigen Codeblöcke, die Übergänge, eine einmalige Projektfreigabe und die automatische Fortsetzung. Weitere Tests prüfen das Abbrechen, unterbrochenes JSON, die Obergrenze und den Schutz interner Denkinhalte.

## Projektchats im KI-Agenten · v30.1

`node --test --test-name-pattern='Agent project chat|Routing runs' tests/browser.test.mjs` testet die Auswahl im Projekt, kurze Anschlussfragen, einen langen HTML-Beitrag, getrennte Freigaben, veraltete und gelöschte Chats, einen dauerhaften Auftrag und die Datenbankabfrage in der Worker-Laufzeit. Die Tests verwenden synthetische Chatdaten und simulierte Modellantworten.

## Erzeugte Codedateien im KI-Agenten · v30.3

`node --test --test-name-pattern='Agent uses the opened Snake|Agent recognizes project file' tests/browser.test.mjs` prüft das Ordnersymbol, den Projektwechsel, den Abgleich vor dem Senden und die Übergabe eines älteren HTML-Beitrags an das simulierte Antwortmodell. Auch kurze Rückfragen, lokale Dateien und der ausdrückliche Ausschluss von Projektchats sind abgedeckt.

## Dateien in Chat und Projekt · v30.2

Mit `node --test --test-name-pattern='Chat and project files|Chat files ' tests/browser.test.mjs` prüft Chromium beide Dateigruppen, lange HTML-Downloads, gleichnamige Ergebnisse, Projektgrenzen, die mobile Darstellung und das erneute Öffnen aus dem Browserspeicher. Ein Test hält die Modellantwort zurück, bis die Liste geöffnet ist, und prüft dann die Aktualisierung.

## Projektchat bei Modellstörungen · v30.4

`node --test --test-name-pattern='Agent checks project|Agent checks only|Agent can switch|Agent recovers project|Agent uses the project grant|Routing runs' tests/browser.test.mjs` prüft die Zugriffsfrage ohne Modell, die Freigabe, die Projektauswahl, den dritten Planungsversuch, Zeitüberschreitungen, HTTP 403 und HTTP 503. Modellanfragen sind simuliert.

## Rückfragen und HTTP 410 · v30.5

`node --test --test-name-pattern='Agent follows Siehst|Agent replaces a gone|Agent can plan past|Agent short follow|Agent keeps the checked' tests/browser.test.mjs` testet die Abfolge „Siehst du es jetzt?“ und „Und?“, zwei HTML-Fassungen, den Modellwechsel bei HTTP 410, Ablehnungen sowie die erneute Freigabe. Die Modellantworten und HTTP-Fehler sind simuliert.

## Wiederaufnahme nach dem Projektchat · v30.8

`node --test --test-name-pattern='Agent project answer|Agent project chat|Routing runs' tests/browser.test.mjs` testet die Auswahl der jüngsten HTML-Antwort mit CSS und JavaScript, automatische Wiederaufnahme in Chromium, unterbrochene Teilantworten und abgelaufene Reservierungen mit konkurrierenden Zeitgebern. Die Tests simulieren Modellstörungen und prüfen auch Stopp, geänderte Freigaben, gelöschte Chats, HTTP 403 und die Grenze für Wiederholungen.
