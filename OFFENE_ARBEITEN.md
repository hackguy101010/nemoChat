# Offene Praxistests

Stand v19.7 · 13. Dezember 2026

## GitHub

**Weiterentwicklung zurückgestellt. GitHub ist noch nicht fertig.**

- [ ] Für geprüfte Änderungen einen eigenen Branch vom bestätigten Ausgangsstand erstellen können.
- [ ] Anschließend einen Pull Request mit Vorschau, gesonderter Berechtigung und Bestätigung ermöglichen.
- [ ] Praxistests mit einem echten Konto durchführen und das Verhalten bei häufigen Anfragen erneut prüfen.

Die bisherige Leseansicht wurde vom Nutzer bestätigt. Bei häufigen Abrufen traten GitHub-Limits auf. Die neuen Tests verwenden eine simulierte GitHub-App, einen simulierten Modelldienst und eine lokale Datenbank.

- [ ] [Anmeldung einrichten](INTEGRATIONEN.md#bei-github-anmelden), ein Testrepository wählen und Leserechte speichern. Wiederholte Abrufe und das Verhalten bei GitHub-Limits prüfen.
- [ ] Auf einem Testbranch Erstellen, Ändern und Löschen einzeln erlauben. Eine Vorschau verwerfen, dann eine Testdatei anlegen, bearbeiten und wieder entfernen. Jeden Commit auf GitHub prüfen.
- [ ] Zwei Dateien auf einem Testbranch vormerken, gemeinsam bearbeiten und in GitHub prüfen, ob beide Änderungen unter derselben Commit-ID stehen.
- [ ] Rechte entziehen, abmelden und den Zugriff auf ein nicht freigegebenes privates Repository prüfen.

## Google Kalender

Die automatisierten Tests prüfen die Konfiguration, die Auswahl im mobilen Entwurf, ganztägige Termine, Serien, den Sommerzeitwechsel, mehrere Ergebnisseiten und das Schließen des Dialogs. Die Anmeldung und die Google-Antworten sind simuliert.

- [ ] Nach der [Einrichtung](INTEGRATIONEN.md#google-kalender) mit dem eigenen Konto anmelden und den Hauptkalender laden.
- [ ] Einen Zeitraum mit einem ganztägigen Termin und einer Serie wählen. Titel, lokale Uhrzeit und Enddatum mit Google Kalender vergleichen.
- [ ] Nur einen Eintrag in einen begonnenen Entwurf übernehmen. Beim nächsten Versuch abbrechen und prüfen, dass der Entwurf unverändert bleibt.

## Gmail

- [ ] Nach der [Einrichtung](INTEGRATIONEN.md#gmail) mit einem Testkonto anmelden und nach einer unkritischen E-Mail suchen.
- [ ] Die Textvorschau prüfen, einen Antwortentwurf im Chat vorbereiten und sicherstellen, dass im Postfach keine Nachricht verschickt oder verändert wurde. Auch die Ablehnung der Freigabe prüfen.

### E-Mail-Entwürfe in Gmail noch testen (v19.2)

Die automatisierten Tests verwenden simulierte Google-Antworten. Der Praxistest mit einem echten Testpostfach steht aus.

- [ ] Im Testpostfach eine Nachricht öffnen und **Antwort als Entwurf** wählen. Eigenen Text und KI-Vorschlag vergleichen und die zusätzliche Freigabe zunächst ablehnen. Der Text muss erhalten bleiben.
- [ ] Falls ein zweites Testkonto verfügbar ist, bei der Freigabe das andere Konto auswählen. In keinem der beiden Postfächer darf ein Entwurf entstehen.
- [ ] Dann das gleiche Konto bestätigen. Empfänger, Betreff, Umlaute und Zuordnung zur Unterhaltung in Gmail prüfen. Es darf genau ein Entwurf entstehen und keine Nachricht in „Gesendet“ erscheinen.

## Zurückgestellte Funktionen

GitHub und Google Drive bleiben im Plus-Menü verfügbar. Die weitere Entwicklung folgt später. Die SSH-Weiterentwicklung ist seit v19.6 wieder aktiv.

## Google Drive

**Stand seit v15.0**

Unter **Plus → Google Drive** kann man eine Datei über die Dateiauswahl des Geräts in einen Chatentwurf übernehmen. Außerdem ist eine direkte Google-Anmeldung mit Dateiauswahl vorbereitet. Dafür benötigt der Cloudflare Worker die drei in der [Einrichtungsanleitung](INTEGRATIONEN.md) beschriebenen Google-Werte. Die Verbindung von Google Drive mit ChatGPT richtet die Anmeldung in Nemo nicht ein.

**Bisher geprüft**

Auf der veröffentlichten Website wurde eine lokale Textdatei über die Geräteauswahl angehängt, angezeigt und wieder entfernt. Die automatisierten Tests für die direkte Anmeldung, die Dateiauswahl bei Google und den Download verwenden simulierte Antworten. **Der gesamte Ablauf mit einem echten Google-Konto ist noch ungetestet.** Ob die drei Werte bereits in Cloudflare hinterlegt sind, wurde nicht verifiziert.

**Beim Fortsetzen**

- [ ] Die Google-Konfiguration in Cloudflare prüfen und bei Bedarf nach [Anleitung](INTEGRATIONEN.md) ergänzen. Keine Zugangsdaten ins Repository oder in die Übergabe schreiben.
- [ ] Auf dem Windows-PC und dem Android-Gerät mit einem echten Google-Konto anmelden. Ein unkritisches Dokument, eine Tabelle und eine normale Datei auswählen. Vorschau, Dateiname und Inhalte im Entwurf prüfen.
- [ ] Abbruch, fehlende Freigabe und erneute Anmeldung ausprobieren. Vorhandener Text und Anhänge müssen erhalten bleiben.
- [ ] Ergebnisse festhalten, gefundene Fehler beheben und anschließend den weiteren Funktionsumfang abstimmen. Derzeit übernimmt Nemo eine Kopie. Bei Google-Tabellen wird nur das erste Blatt als CSV importiert.

Relevante Dateien sind [drive.client.js](drive.client.js), [chat.html](chat.html), [worker.js](worker.js) und [tests/browser.test.mjs](tests/browser.test.mjs).

## SSH-Rechner

**Bisherige Praxistests**

- [x] SSH-Verbindung mit dem eigenen Rechner hergestellt.
- [x] Versionsabfrage und Python-Rechnung `5 * 9` mit Ergebnis `45.0` über den bisherigen Helfer getestet.
- [x] Eigenes Programm für die Zeitzone im Terminal freigegeben und `UTC (+0000)` in Nemo erhalten.
- [x] Mit v19.6 Git per APT auf dem SSH-Ziel installiert und anschließend per SSH die Version `git version 2.47.3` abgefragt. Beide Aufrufe lieferten Exitcode 0.

**In v19.7 umgesetzt, am eigenen Gerät noch zu prüfen**

- [ ] **SSH-Kontext.** Auf „Möchtest du die Version prüfen?“ nach einer Git-Installation mit „JA“ antworten. Genau eine SSH-Abfrage der Git-Version erwarten. Bei einem Themenwechsel soll Nemo wieder frei unter den normalen Werkzeugen wählen.
- [ ] **Bestätigungen.** Die Erklärung unter „Wann brauche ich einen Terminalcode?“ mit der Antwort auf „Was kannst du per SSH machen?“ vergleichen. Eingebaute Leseabfragen laufen direkt. Eigene Programme und Adminaktionen benötigen jedes Mal den Terminalcode.
- [ ] **Deinstallation.** Auf einem dafür vorgesehenen Debian-Testsystem den [aktuellen Helfer](nemo-ssh-status.py) mit `--jobs --max-mode admin --allow-remove` starten. Ohne zusätzlichen Haken darf Nemo auch als Administrator keine Paketentfernung anfordern. Nach dem Aktivieren zunächst einen Auftrag mit Enter ohne Code ablehnen. Nur für ein entbehrliches Testpaket einen neuen Auftrag bestätigen, das Ergebnis am Ziel prüfen und die Freigabe zurücknehmen.

**Weitere Tests mit dem [Helfer für v19.7](nemo-ssh-status.py)**

- [ ] Beim Start mit `--jobs --max-mode admin` prüfen, dass „Nur lesen“ aktiv bleibt, bis der Nutzer die Freigabe ändert.
- [ ] „Programme ausführen“ freigeben. `sqrt(81) + 2**5` sollte 41 ergeben. Eine Installation darf in dieser Stufe nicht angeboten werden.
- [ ] Im Adminmodus den ersten Änderungsvorschlag mit Enter im Terminal ablehnen. Prüfen, dass der Rechner unverändert bleibt.
- [ ] Auf einem dafür vorgesehenen Testsystem eine rückgängig zu machende Einstellung und einen selbst hinterlegten sudo-Aufruf einzeln bestätigen. Das Ergebnis jeweils direkt auf dem Ziel überprüfen.
- [ ] Bei einer offenen Rückfrage auf „Nur lesen“ zurückschalten. Den alten Auftrag darf der Helfer nicht mehr starten. Nach einem Neustart die Standardstufe prüfen.
- [ ] Systembericht als Entwurf anhängen, Widerruf des Befehlscodes und vollständiges Entkoppeln prüfen.

Details stehen in der [Anleitung zu SSH-Rechten](ROADMAP.md#ssh-rechte--v196), im [Ablauf für v19.7](ROADMAP.md#ssh-folgefragen-und-deinstallation--v197) und in der [Testübersicht](tests/README.md).
