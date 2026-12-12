# Offene Praxistests

Stand v19.2 · 12. Dezember 2026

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

GitHub, Google Drive und SSH bleiben im Plus-Menü verfügbar. Die weitere Entwicklung folgt später.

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

**Stand seit v13.0 bis v13.3**

Unter **Plus → SSH-Rechner** sind die Kopplung eines eigenen Rechners, ein lokaler Python-Helfer, Statusberichte und das Anhängen eines Berichts an den Chat vorbereitet. Zusätzlich gibt es einen getrennten Zugang für Programmaufträge, vorgegebene Aktionen und lokal konfigurierbare Programme mit Bestätigung.

**Teststand**

Der Nutzer hat die SSH-Verbindung bestätigt. Offen sind die weiterführenden Programmtests. Die vorhandenen Karten- und Drive-Tests decken SSH nicht ab. Die praktische Erprobung ist derzeit aufwendig. Die Funktion muss noch getestet und weiterentwickelt werden.

**Beim Fortsetzen**

- [ ] Auf einem eigenen Testrechner die Kopplung, den Empfang eines Statusberichts und die Übernahme in einen Entwurf prüfen.
- [ ] Die Python-Berechnung `sqrt(81) + 2**5` prüfen. Erwartet werden 41 bzw. 41.0 und Exit-Code 0.
- [ ] Das eigene Programm `zeitzone` am Terminal bestätigen und die zurückgegebene Zeitzone prüfen.
- [ ] Lokale Bestätigung und Ablehnung eines eigenen Programms prüfen. Auch einen ausgeschalteten Helfer, Zeitüberschreitung und Abbruch testen.
- [ ] Prüfen, ob sich der Befehlszugang separat widerrufen und die Kopplung vollständig trennen lässt.
- [ ] Testergebnisse dokumentieren, Fehler beheben, automatisierte Tests ergänzen und danach die nächsten gewünschten Aktionen mit dem Nutzer festlegen.

Relevante Dateien sind [ssh-resource.client.js](ssh-resource.client.js), [ssh-resource.js](ssh-resource.js), [ssh-commands.js](ssh-commands.js) und [nemo-ssh-status.py](nemo-ssh-status.py). Die bisherige Bedienung ist in der [Roadmap](ROADMAP.md) unter v13.0, v13.2 und v13.3 beschrieben.
