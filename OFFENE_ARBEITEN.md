# Offene Praxistests

Stand v32.9 · 23. Dezember 2026

## v32.9 · Geschützte Einladungen

- [x] Passwort und virtuellen Passkey in Chromium geprüft. Die Sitzung bleibt bestehen, die Freigabe gilt nur für Einladungen und endet beim Sperren, Bereichswechsel oder nach fünf Minuten. Bei gesperrtem Passwort ist nur der Passkey verfügbar.
- [ ] Auf dem eigenen Gerät nach mehr als fünf Minuten unter **Einstellungen → Verbindung → Einladungen** entsperren, einen Link erstellen und kopieren. Einstellungen schließen und erneut öffnen. Die Einladungsliste soll erst nach erneuter Bestätigung erscheinen. Auch mit dem Geräte-Passkey prüfen.

## v32.8 · Einladungen auf Workers Free

- [x] Lokales workerd mit temporärer D1 und nachgestellter Grenze von 100 000 PBKDF2-Iterationen. Nach einer abgelehnten Registrierung blieb der Link gültig. Kontoerstellung, erneute Anmeldung, Ablehnung falscher Anmeldedaten und einmalige Einlösung geprüft.
- [x] In Chromium mit Testkonten den vollständigen Link geöffnet, ein Konto erstellt, Passwortanmeldung gesperrt und wieder freigegeben, per Passkey und erneut mit Passwort angemeldet. Auch ein Konto im früheren Format geprüft.
- [ ] Auf Workers Free einen frischen Link in einem separaten Browserprofil öffnen. Es muss **Konto erstellen** erscheinen. Konto anlegen, abmelden und auf einem zweiten Gerät mit demselben Namen und Passwort anmelden. Der eingelöste Link darf kein weiteres Konto anlegen.

## v32.7 · Selbsttest und Abschlussprüfung

Für [die aktualisierte Desktop-Ansicht](https://github.com/hackguy101010/nemoChat/commit/76a7934d935b22d10a92febb9d27c742bd57e2d0) bestanden alle 403 Tests der vollständigen Suite. Mit den letzten Anpassungen an Helfer und Einrichtung bestanden 40 gezielte Worker- und Browserprüfungen, 34 Python-Tests sowie der lokale workerd-Test mit der produktiven Klasse `ChatReply` und einer temporären D1. Die gezielten Prüfungen überschneiden sich mit der vollständigen Suite.

**Offen bleibt der reale Containerstart.** Die lokale OpenSSH-Verbindung war echt. Der Test ersetzte Docker durch eine Simulation. Der [optionale Selbsttest](cloud-computer/README.md#optionaler-selbsttest-auf-dem-linux-ziel) mit `--check-desktop` verbraucht einen Start und prüft auf dem eingerichteten Ziel die virtuelle Anzeige, die Maus, die Programme sowie Ressourcen- und Netzwerkgrenzen. Er berührt keine Projektlaufwerke. Danach mit einem leeren Testprojekt die Browser-Steuerung und den Dateierhalt prüfen.

## v32.7 · Desktop-Ansicht und Wiederverbindung

19 gezielte Prüfungen bestanden. Das eingepasste Bild, die Originalgröße und die Steuerung wurden mit einem erzeugten JPEG bei 320 Pixel Breite geprüft. Die Ansicht blendet ungültige, pausierte oder veraltete Bilder aus. Ausstehende Klicks werden bei einem Bildfehler verworfen. Ein Verbindungsfehler bei einer Eingabe führt zu keiner automatischen Wiederholung.

## v32.7 · SSH-Transport

26 gezielte Worker- und Browserprüfungen, 31 Python-Prüfungen einschließlich des lokalen OpenSSH-Tests und die Übergabe von 2,2 Millionen Zeichen unter workerd bestanden. Offen bleibt der Test mit einem echten Rootless-Docker-Dienst und einem virtuellen Bildschirm auf dem Ziel. Die Transportprüfung nutzt ein temporäres Benutzerverzeichnis und simuliert Docker.

## v32.6 · SSH-Rechner ohne grafische Oberfläche

Für [den ersten Stand von v32.6](https://github.com/hackguy101010/nemoChat/commit/372342c9b36311afbec660026d6a4d0857632772) bestanden alle 394 Tests der vollständigen Suite. Nach den Verbesserungen für Einrichtung und Widerruf bestanden 26 gezielte Browser- und Worker-Tests sowie 29 Python-Tests. Bei einer fehlenden Bestätigung für die Sperre bleibt eine Warnung sichtbar. Ein zusätzlicher Handytest prüft die Zielwahl im Coding-Tab und sperrt die Übertragung nach einem Widerruf zwischen Vorschau und Bestätigung. Der Download funktioniert als einzelne Datei mit sechs eingebetteten Quellen. Der separate workerd-Test übertrug eine synthetische Bildantwort mit 2,2 Millionen Zeichen. Keine Verbindung zu einem echten Benutzerrechner, keine Freigabeänderung in Produktion und kein Docker-Build auf dem Ziel.

Offen bleibt der [Praxistest](cloud-computer/README.md#einrichtung-über-ssh) mit eigenem SSH-Alias auf einem isolierten Linux-Ziel. Den aktuellen Download mit `--setup-desktop` einrichten, dann mit `--jobs --desktop` betreiben. Mit „Nur lesen“ und separater Bildschirmfreigabe ein leeres Projekt öffnen. Desktop starten, Bild und Eingaben prüfen, eine Testdatei unter `/work` speichern, stoppen und erneut öffnen. Die Kopplung anschließend mit neu gestartetem Helfer auf zurückgesetzte Rechte prüfen. Einen bestätigten Syntaxlauf aus Coding und die Abgrenzung der Projektlaufwerke prüfen. Vier gemeinsame Starts pro UTC-Tag berücksichtigen.

## v31.0 · Agentensteuerung

Lokal mit simulierten Diensten geprüft. Offen sind die Zustellung von Gerätehinweisen nach einer Ruhezeit auf echten Geräten und ein Abgleich einer konfigurierten Preisobergrenze mit dem Anbietertarif.

## v31.1 · Langzeitgedächtnis und Projektarbeit

Die lokale Prüfung nutzt simulierte Modellantworten. Offen bleibt die Qualität der selbst eingeschätzten Meilensteinabschlüsse und der Zusammenführung in längeren realen Projektläufen.

## v31.2 · Öffentliche Builds und Kalendergäste

Offen bleiben Tests an einem echten Repository mit externem Check-Anbieter und die Zustellung von Google-Kalenderbenachrichtigungen. Seit v32.0 kann der geprüfte Auftrag direkt im Coding-Tab geöffnet werden.

## v31.3 · Wartezeit und Rückmeldung

Im lokalen Vergleich entfällt bei klaren Kurzfragen ein Modellaufruf. Noch offen sind reale Antwortzeiten des Modells und der echte GNOME-Projektverlauf. Der genaue Grund des gemeldeten Nemotron-Timeouts ist aus dem Screenshot allein nicht feststellbar.

## v31.4 · Linux-Arbeitsplatz

Noch nicht bereitgestellt. Vor Aktivierung auf einer eigenen Cloud-VM Image bauen, Limits und Isolation überprüfen und die [Praxistests](cloud-computer/README.md) durchführen. Bildschirm, Start und Speicherung wurden hier mit einem Dienstersatz geprüft. Die Desktop-Übernahme bleibt manuell. Seit v32.4 lässt sich ein geprüfter Coding-Bericht gezielt in einem Arbeitslauf verwenden.

## v31.5 · Freigabe und Tageslimit im Cloud-Browser

Lokale Tests decken konkurrierende Modellaufrufe, abgelaufene Freigaben, einen Anbieterfehler und ein ausgeschöpftes Budget nach der Werkzeugwahl ab. Auf dem echten Gerät nach einem Neuladen den Hinweis bei erreichtem Tageslimit prüfen.

## v31.6 · Unterbrochene Textschritte

Mit simulierten Ausfällen sind Wiederaufnahme von Schritt 2, verlorener Worker, Projekttrennung, Sperren, Einmaligkeit und der Entwurf auf 320 Pixel Breite geprüft. Offen bleibt die Antwortzeit unter realer NVIDIA-Last. Ein alter Timeout vor diesem Update enthält keinen Fortsetzungspunkt.

## v31.7 · Ausstehender Projektabgleich

In Chromium blockierte ein absichtlich angehaltener Abgleich zuvor sowohl die Werkzeugwahl als auch die Freigabe. Die Tests bestätigen den direkten Start, Stopp während des Abgleichs und die Ablehnung einer veralteten Quelle. Offen ist die Prüfung mit einem großen echten Projekt über eine langsame Mobilfunkverbindung.

## v31.8 · Gemeinsame Antwort bei knappen Limits

Mit simulierten Modellantworten und lokaler Datenbank geprüft. Bei knappen Aufruf- und Cent-Limits erhalten die Subagenten weniger Versuche. Ein ausgefallener Beitrag lässt den Meilenstein offen. Bei der Praxisprüfung nach einem Tageswechsel auch die Berechnung mit dem eingerichteten Preis abgleichen.

Für [v31.6](https://github.com/hackguy101010/nemoChat/commit/726f54ad0f5f35dcb61f4603a8a7f3f51b7636d7) bestanden 340 Tests in der vollständigen Suite sowie 11 Tests des SSH-Helfers und 4 Tests des Linux-Dienstes. Für v31.8 bestanden 153 unterschiedliche gezielte Tests, darunter der Projektauftrag mit simuliertem Modellwechsel und drei Punkten während der Bearbeitung.

## v31.9 · Direktantworten

Lokal reproduziert und behoben. Bei „Wie viel ist 17 + 5?“ verwarf der Agent die gültige Modellantwort `22` und verbrauchte einen weiteren Aufruf. 21 gezielte Tests mit simulierten Modellen bestanden. Reale Latenzen bei NVIDIA bleiben offen.

## v31.10 · Antwort nach öffentlicher Recherche

Beim simulierten Abbruch nach den vier Freigaben für Dresden–Leipzig konnte zuvor ein offener Tab die Antwort nicht fortsetzen. Nach der Änderung erzeugen selbst zwei parallele Hintergrundläufe nur eine Antwort. Karte, Wetter und Verkehr bleiben erhalten. Zweiter Ausfall, Widerruf, private Quellen und Tageslimit sind lokal geprüft. Eine echte Unterbrechung auf Cloudflare steht als Praxistest aus.

## v31.11 · Mehrere ausgeschlossene Dienste

Lokal mit bereits erteilten und gemischten Freigaben geprüft. Vor der Korrektur berücksichtigte die automatische Werkzeugwahl bei „Ohne Gmail, Kalender und Google Drive“ nur Gmail zuverlässig. Die Tests verwenden simulierte Vorschläge. Mit echten Diensten bleibt die Prüfung von Widerrufen auf mehreren Geräten offen.

## v31.12 · Rückfragen im Chat

In Chromium von 320 × 530 bis 1360 × 820 einschließlich Querformat geprüft. Auf echten Geräten bleiben der Fokus nach dem Sprung zur Frage und das Verhalten bei geöffneter Bildschirmtastatur zu prüfen.

## v31.13 · Senden bei Netzwechsel

Lokal mit verlorener HTTP-Antwort, vorübergehend fehlender Verbindung und einer parallelen Nachricht geprüft. Im Praxistest beim Wechsel von WLAN zu Mobilfunk Verlauf, Sendebestätigung und einen neu bearbeiteten Entwurf abgleichen. Nur die letzte Bestätigung pro Bereich ist verfügbar.

## v31.14 · Statusabfragen zwischen den Schritten

Im lokalen Chromium-Test ohne Netzunterbrechung entfallen bei der Suche drei direkte Statusabfragen. Regelmäßige Abgleiche bei längeren Läufen bleiben aktiv. Die Latenz der produktiven Dienste wurde nicht gemessen.

## v31.15 · Ortsabfragen bei Tagesausflügen

Der lokale Test umfasst zwei getrennte Aufträge sowie leere und fehlgeschlagene Ortsabfragen. Für echte Reisen bleiben Ortsauswahl und Dienstverfügbarkeit bei mehrdeutigen Namen zu prüfen.

## v31.16 · Drehung und lange Nachrichten

Die Bearbeitungsanzeige wurde in Chromium mit wechselnden Fenstergrößen, einem wachsenden Entwurf und reduzierter Bewegung geprüft. Noch offen ist die Kombination aus Bildschirmtastatur und Drehung auf iOS und Android.

## v31.17 · Antwortzeit mit Begrüßung

Fünf kurze Testfragen nach einer Begrüßung benötigen lokal je einen Modellaufruf. Die tatsächliche Wartezeit beim Anbieter und die Qualität der Antworten unter Last sind offen.

## Dienste und Laufgrenzen · v31.18

Mit lokalen Diensten geprüft. Bei bestehenden Dauerfreigaben die gewünschte Diensteliste vor und nach einem Wechsel des Geräts kontrollieren.

## Coding im Projekt · v32.0

Die Vorschau führt kein JavaScript aus. Lokale Entwürfe gehen beim Schließen verloren. GitHub und der Linux-Adapter sind seit v32.1 und v32.2 angebunden. Gesamte Entwicklungszyklen, Teamarbeit und interaktive Website-Tests bleiben separat zu prüfen.

## GitHub im Coding-Tab · v32.1

Ein verschobener Branch erfordert erneutes Öffnen und Abgleichen. Lokale Entwürfe vorher herunterladen. Die Tests verwenden kontrollierte GitHub-Antworten. Es wurde kein Test-Commit in ein fremdes Repository geschrieben.

## Isolierte Linux-Tests · v32.2

Cloudflare baut den Worker. Für den Desktop und die isolierten Tests fehlen eine bereitgestellte eigene VM, der neue Image-Build sowie der Test von Rootless Docker, Benutzer-Dienst und HTTPS-Eingang. Der lokale Test prüft Auswahl, Begrenzungen, simulierte Containeraufrufe und feste Beispieldateien. Er ersetzt den VM-Test nicht.

## Direkte Antworten und wirksame Sperren · v32.3

Der Widerruf während einer offenen Google-Kontoauswahl ist mit lokaler Antwort getestet. Ein realer Termin wurde nicht verschoben. Die Einsparung betrifft die Zahl der Modellanfragen. Die Antwortzeit des externen Modells bleibt variabel.

## Mobile Bearbeitung und Coding-Berichte · v32.4

Die vollständige Testsuite für v32.2 bestand lokal mit 381 Tests. Für v32.3 bestanden 46 gezielte Tests. Die mobile Darstellung wurde im Browser bis 320 Pixel Breite geprüft. Die systemd-Vorlage muss auf der VM mit `systemd-analyze --user verify` geprüft werden. Der lokale Aufruf konnte sein Arbeitsverzeichnis nicht einrichten.

## Build-Status zum geprüften Commit · v32.5

Die 29 gezielten Tests für v32.4 und die 29 gezielten Tests für v32.5 bestanden. Die zehn lokalen Broker-Tests einschließlich signiertem HTTP-Aufruf und Ablehnung einer Wiederholung sind grün. Die neue Image-Prüfung wurde mit Testdaten geprüft. Die Prüfung mit `python3 broker.py --check` auf der Ziel-VM steht noch aus. Der neue Abruf öffentlicher Checks ist mit simulierten GitHub-Antworten geprüft. Private Check-Protokolle, automatische Screenshot-Auswertung, Pull Requests und Entwicklungsgruppen sind im Coding-Tab noch offen. Die Linux-Anbindung erfordert weiterhin die eigene VM.

## Übergabe für KI-Agenten

**Diese fünf Prüfbereiche sind noch offen.** Für [v30.37](https://github.com/hackguy101010/nemoChat/commit/3b859e379868d0c8be2b2bf7d091c1006a6c4e7f) bestanden 314 automatisierte Tests und 11 zusätzliche Tests des SSH-Helfers. Externe Dienste und Geräte wurden dabei teilweise simuliert.

1. **Echte NVIDIA-Modelle.** Im Snake-Testprojekt die neueste HTML-Fassung überarbeiten lassen. Bei einer langen Codeantwort und nach „Erneut versuchen“ die Nachrichtennummer, das Dateiende und die Vollständigkeit des Codes prüfen. Der Agent soll bereits erledigte Werkzeugaufrufe nicht wiederholen.
2. **Hintergrundaufträge über mehrere Tage.** Einen mehrstufigen Auftrag im Testprojekt starten, den Tab schließen und auf einem zweiten Gerät Fortschritt, Benachrichtigung und Ergebnis prüfen. Auf doppelte Ausführungen achten.
3. **Anmeldung und externe Dienste.** Mit getrennten Testkonten den zweiten Passkey, die Sperre des [Passwortmanagers](#passwortmanager) und den Widerruf von Freigaben für [Plugins und SSH](#plugins-und-ssh) im Chat und im Agenten prüfen.
4. **Agentengedächtnis über mehrere Wochen.** Bei langen Verläufen prüfen, ob ältere Entscheidungen korrekt wiedergefunden werden. Suchzeit, D1-Speicherverbrauch und laufende Kosten mit Datum und Verlaufslänge festhalten.
5. **Echte Smartphones.** Mit geöffneter Bildschirmtastatur im Hoch- und Querformat lange Entwürfe bearbeiten, Freigaben lesen und ablehnen sowie im Verlauf suchen. Prüfen, ob alle Schaltflächen erreichbar bleiben und der Entwurf erhalten bleibt.

Die Einzelprüfungen stehen weiter unten, insbesondere im Abschnitt [KI-Agent](#ki-agent). Dort nach dem jeweiligen Praxistest Version, Datum, Gerät oder Modell und Ergebnis ergänzen. Fehlende Zugänge als offen vermerken. Keine Zugangsdaten oder privaten Inhalte ins Repository übernehmen.

**Bei der Datenbereinigung beachten.** Zum entfernten KI-Assistenten gehören nur die lokalen Schlüssel `nc.assistant.v1` und `nc.assistant.grants.v1` im jeweiligen Kontobereich. Die Nachrichtenrolle `assistant`, Chats, Projekte, Agentendaten und gemeinsame Abhängigkeiten müssen erhalten bleiben.

## Speichern bei langsamer Verbindung · v30.37

- [x] Schnelle Folge von 30 Einstellungsänderungen aus einer älteren Version geprüft. Nur den letzten Stand bereinigen. Ein zweiter Test verwendet zwei Chromium-Tabs.

- [x] Mit verzögerten HTTP-503-Antworten für Notizen, Freigaben, neue Ziele und einmalige Aufträge geprüft. Die Werte blieben erhalten und die vorher bearbeitbaren Felder wurden wieder freigegeben.

## Lange Texte einfügen · v30.36

- [x] Zu langen Code, markierten Text, Windows-Zeilenumbrüche, Emoji, Notizen, Ziele und eine zu lange Quellenadresse in Chromium geprüft. Die bisherigen Werte blieben erhalten. Keine Modellanfrage.

## Stopp und Vorschläge bei parallelen Änderungen · v30.35

- [x] Den Auftrag von Berlin zu Dresden gewechselt, zwei Vorschläge nacheinander erzeugt und verspätete Klicks nachgestellt. Alte Aktionen hatten keine Wirkung. Der Server lehnte beim aktuellen Stand auch eine abweichende Auftragskennung ab.

## Unterbrochene Bereinigung des früheren Assistenten · v30.34

- [x] Mit blockierter Löschung und anschließend freigegebenem Zugriff getestet. Nach Erfolg keine weiteren Versuche. Ein gespeicherter Chat mit einer normalen KI-Antwort, Agentendaten, ähnlich benannte Einträge und ein anderes Konto blieben unverändert.

## Freigaben bei wenig Bildschirmhöhe · v30.33

- [x] Bei 320 × 530, 645 × 320 und 360 × 430 die Erreichbarkeit von Titel, Aufrufdetails, Schaltflächen und Entwurf mit einer zusätzlichen Zielrückfrage geprüft. Eine Ablehnung behält den Text und führt keine Suche aus.

## Vorlesen bei parallelen Agentenaufträgen · v30.32

- [x] Zweiten Tab mit Abbruch und neuer fertiger Antwort zwischen zwei Abfragen simuliert. Die fremde Antwort blieb stumm und die Aufnahme aus. Zwei reguläre Gesprächsrunden mit lokaler Teststimme, lange Ausgabe und Stopp geprüft.

## Kartenmessungen im Agenten · v30.31

- [x] Im mobilen Agenten mit zwei Dresdner Orten, 527 m direkter Strecke, einem einzelnen Kartenpunkt und einem 12.000 Zeichen langen Entwurf geprüft. Keine automatische Übermittlung ans Modell. Die Messung im normalen Chat und die Kartensteuerung bleiben erhalten.

## Google-Verbindungen im Agenten · v30.30

- [x] Mobil mit simuliertem Google-Dialog geprüft. Veraltete Anmeldecodes werden verworfen. Ein Abbruch gibt die Schaltflächen wieder frei. Nach einer Änderung in einem zweiten Tab kann ein alter Trennen-Knopf die aktuelle Verbindung nicht löschen.

## Suche im Agentenverlauf · v30.29

- [x] Mit zwölf Einträgen in Chromium bei 320 × 570 geprüft. Eine verspätete Antwort wird ignoriert, nach HTTP 503 bleiben die ersten zehn Treffer erhalten. Der nächste Klick ergänzt genau die zwei fehlenden Einträge. Keine Modellanfrage.

## Zeitvorschläge für Ziele · v30.28

- [x] Wochentage, Abendzeiten, mehrere Uhrzeiten, Negationen und irreführende Wortteile geprüft. Die Vorschau allein speichert keinen Zeitplan.

## Projektwechsel im KI-Agenten · v30.27

- [x] Verzögerte Statusabfrage und Projektliste, eine unvollständige Übersicht und das Archivieren des aktuell geöffneten Projekts mit zwei getrennten Entwürfen getestet.

## Lokale Dateivorschau im Agenten · v30.26

Auf dem Desktop einen Ordner wählen, dann die Auswahl eines anderen Ordners abbrechen. Auf dem Handy eine lange Textdatei öffnen. Die Vorschau und den Kürzungshinweis prüfen, anschließend abbrechen.

## Freigaben bei Speicherfehlern · v30.25

Im zweiten Tab das Konto wechseln und im ersten Tab eine ausstehende Chataktion beobachten. Der alte Tab muss den Kontowechsel erkennen. Die Schalter beider Konten unabhängig prüfen.

## Ziele auf dem Handy bearbeiten · v30.24

Einen Wochenplan mit leerem Zeitfeld auf „Alle 6 Stunden“ umstellen. Zwischen Wetter und Websuche wechseln und kontrollieren, dass die Eingaben getrennt bleiben. Einen neuen Dialog auf leere Eingabefelder prüfen.

## Gestückelte Werkzeugaufrufe im Chat · v30.23

Eine Ortsanfrage im Chat und eine mit Hintergrundverarbeitung prüfen. Nach einem Verbindungsabbruch kontrollieren, dass kein Aufruf doppelt erfolgt.

## Ausgeschlossene Dienste im Agenten · v30.22

Im persönlichen Agenten „Wetter in Dresden ohne Verkehr und ohne Websuche“ prüfen. Nur Wetter freigeben. Die Freigaben eines Projektagenten und des normalen Chats anschließend vergleichen.

## Chatkopf und Modellhinweise · v30.21

Bei einem langen Projektnamen zwischen Hoch- und Querformat wechseln. Die Dateiauswahl, das Modellmenü und die Eingabe mit eingeblendeter Bildschirmtastatur prüfen.

## Werkzeugwahl bei abweichenden Modellantworten · v30.20

Den Tagesausflug Dresden–Leipzig und eine einfache Websuche mit jeweils einmaliger Freigabe prüfen. Bei einem Fehler nur die angezeigte Phase und Dienstmeldung ohne private Inhalte festhalten.

## Kalendervorschau im KI-Agenten · v30.19

Mit einem Testkalender auf Desktop und Handy eine Zeitumstellung und eine Überschneidung prüfen. Ohne Versand abbrechen. Beim erneuten Öffnen müssen die vorherigen Termine fehlen.

## Einladungen bei langsamer Verbindung · v30.18

Auf dem Handy bei langsamer Verbindung direkt einen Link erstellen. In einem zweiten Fenster einlösen und im ersten widerrufen. Den Hinweis und den Zugang des erstellten Kontos prüfen.

## Ausgeschlossene Werkzeuge und Projektquellen · v30.17

- [x] Die Werkzeugwahl mit erteilten Dauerfreigaben, widersprüchlichen Modellvorschlägen und expliziten Ausschlüssen im Auftrag getestet.

## Ungespeicherte Eingaben im Agenten · v30.16

- [x] Verbindungsfehler beim Speichern von Freigaben, Arbeitsnotizen und Zielen sowie beim einmaligen Senden eines geänderten Entwurfs simuliert. Ein zweiter Tab behielt seine neuere Notiz.

## Bestätigungen in mehreren Tabs · v30.15

- [x] Fragewechsel mit verspätetem Klick, Escape bei Texteingabe, Richtungszeichen und HTML im Suchbegriff, mehrere Freigaben nacheinander und kleine Bildschirme in Chromium geprüft.

## Freigaben auf kleinen Bildschirmen · v30.14

- [x] Bei 320 × 570 und 608 × 340 Pixeln die Bedienelemente, die Zuordnung aller Rechte, das Speichern einer einzelnen Änderung und den Abbruch vor dem Zurücksetzen geprüft.

## Anmeldung und Abmeldung · v30.13

- [x] In Chromium geprüft, dass ein altes Fenster das frühere Passwortfeld bei geöffnetem aktuellem Tab nicht dauerhaft zurückschreibt. Neuere Einstellungen und fremde Konten bleiben unverändert.
- [x] Einen Verbindungsabbruch nach der Erneuerung simuliert. Abmelden mit dem bisherigen Cookie beendet auch die erneuerte Sitzung. Ein Konto kann keine fremde Sitzung beenden.

## Projektchat beim Modellwechsel · v30.12

- [x] Geänderte Quelle während eines Modellaufrufs bei HTTP 400, 410, 503 und 524 geprüft. In allen vier Fällen blieb es bei einem Antwortaufruf. Verdeckte Textblöcke und reguläre Code-Tags geprüft.

## Verbindungsabbrüche im KI-Agenten · v30.11

- [x] Fehlende Serverantwort vor und nach dem Auftragsschritt, eine unterbrochene Statusabfrage und die Rückkehr ins Netz in Chromium simuliert. Nur ein Suchaufruf und eine Freigabe.

## Bereinigung des früheren Chat-Modus · v30.10

- [x] Direkteinstieg, altes Browserfenster, getrennte Konten, eine fehlgeschlagene Löschung und ähnlich benannte Einträge in Chromium geprüft.

## Neustart nach einer Zeitüberschreitung · v30.9

- [x] Alte Statusmeldung im mobilen Chromium nachgestellt. Aufruf ohne Klick, Entwurf, erneute Freigabe, konkurrierende Anfragen, andere Werkzeuge, gesperrte und gleichnamige Quellen geprüft.
- [ ] Bei einer gespeicherten Zeitüberschreitung den Chattitel prüfen und mit „Erneut versuchen“ die Antwort eines echten Modells prüfen.

## Projektchat nach einer Unterbrechung · v30.8

- [x] In Chromium drei Fassungen in den Nachrichten 18, 20 und 22 und eine Zeitüberschreitung nach dem Einlesen simuliert. Nur Nachricht 22 samt CSS und JavaScript ging an die Antwortmodelle. Der zweite Versuch lief automatisch.
- [x] Abgelaufene Reservierung mit zwei gleichzeitig gestarteten Zeitgebern, verspätete Antwort, geänderte Quelle, Stopp, Widerruf, Modellzugang und Teilantworten geprüft. HTTP 524 auch in der Worker-Laufzeit mit temporärer D1-Datenbank simuliert.
- [ ] Im persönlichen Snake-Projekt mit echten Modellen die gewählte Nachrichtennummer und die Vollständigkeit des überarbeiteten Codes prüfen.

## Chat und KI-Agent · v30.7

- [x] In Chromium mit gespeicherten Freigaben des entfernten Modus neu geladen. Die Werkzeugschalter des Chats, die übrigen Plus-Einträge und die Tastaturbedienung der Einstellungen geprüft.
- [x] Im KI-Agenten einen Browserauftrag gestartet und eine Eingabe abgelehnt. Die Testseite blieb unverändert. Die Freigaben aus dem Chat gelten weiterhin getrennt.

## Modellzugang pro Einladung · v30.6

- [x] Registrierung mit beiden Freigaben, unveränderbare Auswahl beim Einlösen, getrennte NVIDIA-Schlüssel, KI-Stimmen, eigene Modellprofile und die Sperre zentraler Bilderzeugung in der lokalen Worker-Laufzeit mit temporärer D1-Datenbank geprüft.
- [x] Bestehende Konten und noch offene Links beim Umstieg geprüft. In Chromium die Auswahl am Link und die Schlüsselverwaltung auf einem schmalen Bildschirm getestet.
- [ ] Die Freigaben der gewünschten NVIDIA-Modelle und Magpie mit einem echten persönlichen Schlüssel prüfen. Die automatisierten Tests simulieren die Anbieter.

## Chat- und Projektdateien · v30.2

- [x] In Chromium geprüft, dass die beiden Bereiche auf Desktop und bei 320 Pixel Breite funktionieren. HTML-Download mit über 41.000 Zeichen, gleichnamige Dateien, Projektgrenzen, fertige Antworten bei offener Liste und erneutes Öffnen nach einem Neuladen geprüft.
- [ ] Im bestehenden Snake-Projekt die HTML-Vorschau und den Download aus beiden Übersichten auf den eigenen Geräten prüfen. Bei einem zweiten Gerät die Kennzeichnung fehlender lokaler Originale kontrollieren.

## Konten und Passkeys · v30.0

- [x] Eigentümerkonto und eingeladenes Konto in Chromium mit virtuellen Passkeys geprüft. Sperren, andere Passwortsitzungen beenden, letzten Passkey schützen und Passwort wieder zulassen funktionieren für das jeweils gewählte Konto.
- [x] Paralleles Einlösen desselben Links, gesperrte Benutzernamen, Namenskonflikt, Ablauf, Widerruf und Rollenprüfung lokal getestet. Getrennte Chats, Projekte und Erinnerungen mit identischen Kennungen sowie Projektdateien und eigene Modellschlüssel im gebauten Worker mit temporärer D1-Datenbank geprüft.
- [ ] Anmeldung und zweiten Passkey mit echten Geräten und voneinander getrennten Browserprofilen prüfen. Vor einem Wechsel der Domain oder der Worker-Secrets die Anmeldung für alle betroffenen Konten sicherstellen.

## Prüfungen bestehender Funktionen

- [x] **v29.10 · Anmeldung und Verbindungsfehler.** Parallele Anfragen bei abgelaufener Sitzung, Abbruch, fehlgeschlagene Erneuerung, Offline-Modus, HTML-Fehlerseiten und fehlende Bestätigung des Abgleichs in Chromium geprüft.

- [x] **v29.9 · Einstellungen in mehreren Tabs.** Zwei Chromium-Tabs mit gemeinsamem Speicher geprüft. Deaktivierte Tools blieben beim Senden aus. Modellwahl, Systemanweisung, Aussehen und Wartelimits blieben nach Änderungen im älteren Tab gespeichert.

- [x] **v29.8 · Lokale Wiederherstellung und Schreibfehler.** Neuere und ältere Textkopien, Dateizuordnung und wiederholtes Speichern nach abgebrochener IndexedDB-Transaktion in Chromium geprüft. Die Abgleichposition und Löschbestätigungen wurden erst nach dem erfolgreichen Versuch aktualisiert.

- [x] **v29.7 · Vollständiger Chatabgleich.** 125 Einträge mit gleichen Zeitstempeln und 50 Löschungen, gleichzeitige Änderungen und UTF-8-Grenze lokal geprüft. In workerd mit temporärer D1 zusätzlich 34 Löschungen über zwei Seiten abgeglichen.

- [x] **v29.6 · Einstellungen bei wenig Platz und Wartelimits pro Modell.** Tastatur und sichtbare Felder bei 320 × 280 und 640 × 320 Pixeln geprüft. Modellspezifische Zeiten für Kimi und Nemotron gewechselt, entfernt, verworfen und gespeichert.

- [x] **v29.5 · Berechtigungen und Aktualisierung geteilter Chats.** In getrennten Browserfenstern für Eigentümer und Gäste geprüft. Die Anzeige bleibt beim Rollenwechsel eindeutig und verschwindet nach dem Widerruf. Verzögerte Abfragen und ein vorübergehender Verbindungsfehler verursachten keine doppelten Beiträge.

- [x] **v29.4 · Eigene API-Modelle.** Ladefehler, erneutes Öffnen während des Speicherns, veraltete Antworten und der Wechsel zwischen gültigen und ungeeigneten Endpunkten in Chromium geprüft.

- [x] **v29.3 · Lange Antworten und Freigaben im KI-Agenten.** In Chromium mit 320 Pixeln Breite geprüft. Die simulierte lokale Stimme liest den vollständigen Text mit Emoji. Ein verspätetes Ereignis nach dem Stoppen startet keine weitere Wiedergabe.

- [x] **v29.2 · Sichtbare Zugangsdaten.** Anmeldung mit falschem Passwort, virtuellem Passkey und zweitem Tab, manuelles Kopieren von SSH-Codes und automatische Sperre während einer Löschbestätigung in Chromium geprüft.

## Passwortmanager

- [x] Mit simulierten Konten im lokalen Worker und Chromium geprüft. Erstellung, verschlüsselter Speicher, falsches Masterpasswort, Kontenverwaltung, genaue Zielwebsite, einmalige Freigabe, Chatfreigabe, Widerruf und erneute Abfrage in einer Abzweigung.
- [ ] Auf PC und Smartphone mit einem Testkonto die Anmeldung über den veröffentlichten Cloud-Browser in Chat und Agent testen. Nach Sperre, Tabwechsel und Neuladen die Freigaben prüfen. Keine echten Zugangsdaten im Chat angeben.
- [x] Mehrere Tabs in Chromium geprüft. Änderungen sperren den anderen Tab. Selbst bei deaktivierten Tab-Benachrichtigungen konnte ein veralteter Stand die neueren Einträge nicht überschreiben.
- [x] Die automatische Sperre nach fünf Minuten und die Einzelfreigabe im KI-Agenten lokal geprüft. Eine Testseite, die das Passwort im Klartext zurückgab, führte zum Abbruch vor der Modellanfrage.

## KI-Agent

- [x] **Projektchat bei HTTP 503 · v30.4.** „Siehst du es jetzt?“ ohne ausgewählten Chat und ohne Modellaufruf im mobilen Browser geprüft. In der Worker-Laufzeit mit temporärer D1 die einmalige Freigabe geprüft. Mit simulierten Modellfehlern den Wechsel und das Lesen des freigegebenen Codes geprüft.
- [x] **Snake-Projekt live · v30.4.** Laut Nutzertest hat der Agent den richtigen Chat und zwei gleichnamige HTML-Fassungen gefunden. Die Antwort auf „Und?“ scheiterte danach mit HTTP 410.
- [x] **Rückfrage · v30.5.** In Chromium zwei gleichnamige HTML-Fassungen, den Wechsel nach simuliertem HTTP 503 und 410 und die Übergabe der vollständigen neueren Fassung geprüft. Weitere Tests decken einmalige Freigaben, Löschung und Sperrung ab.
- [ ] **Snake-Projekt live · v30.5.** „Siehst du es jetzt?“ und danach „Und?“ senden. Nachrichtennummern und Kürzung mit den gespeicherten Fassungen vergleichen. Prüfen, ob ein Modell mit konkreten Angaben zur neuesten Fassung antwortet.

- [x] **Erzeugter Code · v30.3.** Mit einem nachgestellten Snake-Projekt in Chromium geprüft, dass der Agent das Projekt übernimmt, noch ausstehende Nachrichten abgleicht und trotz falschem Vorschlag des simulierten Planungsmodells die HTML-Datei findet. Auf dem Handyformat zusätzlich das Ordnersymbol, einen Projektwechsel und die Ablehnung der Lesefreigabe geprüft.

- [x] **Projektchats lesen · v30.1.** In Chromium „Jetzt solltest du es sehen“ mit einem längeren HTML-Beitrag und einem neueren zweiten Chat geprüft. Getrennte Freigabe, vollständigen Code, Kürzung bei Überlänge, Projektsperre, veraltete Auswahl, Löschen nach dem Abruf und ein dauerhaftes Ziel geprüft. In workerd mit temporärer D1 geprüft, dass nur sichtbare Texte desselben Projekts an das simulierte Antwortmodell gehen.
- [ ] **Projektchat live prüfen.** Im eigenen Snake-Projekt den Chat mit dem HTML-Code öffnen, über den Ordner den Dateinamen prüfen und zum KI-Agenten wechseln. Projekt, Chattitel und Freigabe prüfen. „Lies den Code aus dem Projektchat und nenne zwei vorhandene Funktionen.“ Einmal erlauben, Titel und Funktionsnamen vergleichen. Bei „Für Agenten“ danach „Jetzt solltest du es sehen“ prüfen. Kein Kopieren des Codes erforderlich.

- [x] **v29.1 lokal geprüft.** Mit zehn früheren Beiträgen und vielen Suchbegriffen in `workerd` mit temporärer D1 den Abbruch vor der Modellantwort reproduziert. Nach der Korrektur treffen Archivfund, Kartendaten und Antwort ein. Den Auftrag Dresden–Leipzig mit vier simulierten Diensten im bestehenden Projekt separat geprüft.
- [x] Im Chromium-Test drei Teile einer langen simulierten Codeantwort zu einer Antwort mit allen drei GNOME-Dateien zusammengefügt. Stopp, begrenzte Fortsetzung und einmaligen Werkzeugabruf auch bei unterbrochenem JSON geprüft.
- [ ] **Längere Codeantwort mit NVIDIA.** Im bestehenden Projekt eine Erweiterung mit `metadata.json`, `extension.js` und `prefs.js` anfordern. Bei einer Fortsetzung Dateigrenzen und die letzten Zeilen prüfen. Für diesen Test keinen API-Schlüssel in die Nachricht schreiben.

- [x] **v28.1 lokal geprüft.** Den gemeldeten Ausflug Dresden–Leipzig im Projekt und im Browser mit simulierten Diensten getestet. Bei Ausfall der Antwort bleiben Wetter, Verkehr und Karte sichtbar. Zusätzlich überprüft sind native Funktionsaufrufe, fehlende Websuche, Modellwechsel, Widerruf und die Fortsetzung nach einem gespeicherten Kartenabruf in `workerd` mit D1.
- [ ] **Praxistest des gemeldeten Fehlers.** Version prüfen und den [Tagesausflug](README.md#werkzeuge-ausprobieren-und-fehler-einordnen) im Projekt erneut absenden. Bei aktivierten Nachfragen jede Quelle einmal erlauben. Die Orte, Luftlinie, Verkehrsmeldungen und Quellen mit den echten Diensten prüfen. In einem Bereich mit mindestens zehn Beiträgen die fertige Antwort und die Karte prüfen. Ältere Fehler aus v27.2 lassen sich ohne genauere Meldung nicht eindeutig zuordnen.

- [x] **v28.0 lokal geprüft.** Wiederholte Läufe, Rückfrage, Fortsetzung, identische Quellen, Einmalfreigabe, gesperrte Quellen, Abbruch, Konflikte und Terminbestätigung, Stimme und Push. Die externen Dienste waren simuliert.
- [ ] **Erster echter Dauerauftrag.** In einem Testprojekt montags ein Briefing mit öffentlicher Suchanfrage einrichten. Ersten Lauf sofort starten. Danach auf dem zweiten Gerät kontrollieren, einmal freigeben und die spätere Rückfrage prüfen. Währenddessen ein zweites Ziel ohne Quelle laufen lassen. Am Ende beide Ziele entfernen.
- [ ] **Apps.** Mit Testkonten Google separat verbinden. Eine Mail filtern, einen Textauszug aus Docs, Sheets und Slides sowie überlappende Kalendereinträge prüfen. Einen eigenen Testtermin nur mit einwilligenden Gästen verschieben. Konflikt bei gleichzeitiger Bearbeitung und Trennen der Konten testen. Je einen Testkanal in Slack und Teams einschließlich abgelaufenem Token prüfen.
- [ ] **Windows und Android.** Tab schließen, Mitteilung antippen und richtigen Bereich nach Anmeldung prüfen. Benachrichtigungen der Aufgabenplanung separat belassen. Diktat, Browsergespräch, Unterbrechung und Entzug des Mikrofons testen.
- [ ] **Dauerbetrieb.** Über mehrere Wochen Laufkosten, Pausen, Erkennung wichtiger Änderungen und Zuverlässigkeit der Arbeitsstände protokollieren. Kalenderhinweise mit echten Daten prüfen, bevor man sich darauf verlässt.

- [x] v27.2 lokal mit simulierten Diensten geprüft. Automatische Planung, gesperrte und doppelte Aufrufe, getrennte Freigaben, Gmail-Auswahl, Karte mit Messmodus, Bildabruf, Ablehnen von Python, Cloud-Browser und konkurrierende Tabs.
- [ ] **Werkzeugwahl live testen.** In einem Projekt die Websuche sperren und Wetter einmal erlauben. Im persönlichen Agenten den Unterschied prüfen. Danach Wetter und Karte kombinieren und den Tab nach den Freigaben schließen. Die Ergebnisse nach dem Öffnen kontrollieren.
- [ ] Mit Testdaten die Google-Dienste, GitHub-Dateiauswahl, SSH-Leseabfragen, Python-Ausgabe, lokale Dateien, Erinnerungen und Cloud-Browser im geöffneten KI-Agenten prüfen. Dabei normale Chatfreigaben ausgeschaltet lassen. Kontoverbindungen, erforderliche Gerätekopplung sowie die Schalter für das Speichern von Erinnerungen und Dateien beachten.

- [x] v27.1 mit simulierten NVIDIA-Antworten getestet. Modellwechsel zwischen Planung, Code und Dokumentation, Anzeige im Verlauf und in Suchtreffern, ungültige Auswahl, Überlastung ohne doppelte Werkzeuge, Stopp vor dem Ersatzaufruf und Zurücksetzen geprüft.
- [ ] **Automatische Modellwahl live prüfen.** Im KI-Agenten Planung, Python-Beispiel und Anleitung anfordern. Bei jedem Ergebnis Modell und Arbeitsart prüfen. Anschließend „Jetzt prüfen“ testen. Verfügbarkeit der sechs Textmodelle mit dem eingerichteten NVIDIA-Zugang, Antwortqualität, Laufzeit und mögliche Wechsel auf Ersatzmodelle festhalten.

- [x] Mit lokalem Worker, temporärer D1 und simulierten Diensten den Auftrag ohne geöffneten Tab fortsetzen, Berechtigungen einzeln prüfen, Stopp und Widerruf während einer Antwort testen. Die [Testübersicht](tests/README.md) beschreibt den Umfang.
- [x] In Chromium zwischen Chat, persönlichem Agenten und Projekt wechseln. Einen älteren Beschluss aus einem mehrseitigen Testverlauf finden. Eine Datei nur in der Vorschau auswählen. Dialogbreite bei 320 Pixeln prüfen.
- [ ] In der angemeldeten Installation einen dreistufigen Auftrag starten, den Tab schließen und die Zwischenergebnisse später auf einem zweiten Gerät prüfen. Verbrauch und Laufzeiten mit echten NVIDIA-Antworten beobachten.
- [ ] In einem Testprojekt stündliche Prüfungen einschalten, ein neues offenes Ziel in die Fakten schreiben und den Vorschlag prüfen. Einmalig freigeben, beim nächsten Mal ablehnen. Hintergrundprüfung am Ende deaktivieren.
- [ ] Arbeitsnotizen nach mehreren Wochen auf ausgelassene und überholte Entscheidungen prüfen. Relevanz der älteren Fundstellen, Suchdauer und D1-Verbrauch bei langen Verläufen messen.
- [ ] Auf Windows und Android Ordnerauswahl bzw. Dateiauswahl, lange Berechtigungsdialoge, Wechsel zwischen Geräten und Bedienung mit geöffneter Tastatur prüfen.
- [ ] Vor neuen schreibenden Werkzeugen den Rechteumfang und die Bestätigung jeder folgenreichen Einzelaktion separat prüfen.

## Aussehen

- [ ] Auf einem Smartphone in **Einstellungen → Aussehen** die Option **System** speichern und das Farbschema des Geräts wechseln. Prüfen, ob Chat und Aufgabenansicht mitwechseln.

## Wartelimit

- [ ] Auf dem Smartphone unter **Modell & Antworten** ein abweichendes Limit für ein Modell speichern und nach einem Modellwechsel prüfen.

## Hinweise und Bestätigungen

- [x] **v25.4** in Chromium mit lokalem Worker geprüft. Beim simulierten Cloudflare-Limit bleibt die bisherige Antwort nach „Neu generieren“ erhalten. Escape schließt die Rückfrage im Gmail-Beispiel und lässt den Entwurf geöffnet. Bei 320 Pixel Breite kann man lange Hinweise scrollen und die Schaltfläche erreichen.
- [ ] Auf einem echten Smartphone das Verwerfen eines Entwurfs bei geöffneter Tastatur abbrechen. Prüfen, ob der Text und der Fokus im ursprünglichen Dialog erhalten bleiben.

## Langzeitgedächtnis und Dateien

- [x] v27.1 in Chromium mit simuliertem Modell geprüft. Wiederholungen in verschiedenen Chats zusammengefasst, Quellen gefiltert, Text bearbeitet, Vorschlag nach Bestätigung gespeichert und im nächsten Chat abgerufen. Schmale Ansicht mit 260 Nachrichten und geänderte Projektzuordnung getestet.
- [ ] **v27.1 live ausprobieren.** Unter **Plus → Gedächtnis & Dateien → Aus Chats** ein Projekt wählen, eine alte Entscheidung suchen und die Quelle prüfen. In einem Chat ohne Projekt „Ich nutze Linux mit KDE.“ schreiben, dann unter Tools die Einbeziehung älterer Chats im normalen Chat aktivieren. In einem neuen Chat ohne Projekt „Was ist ein Linux-Kernel?“ fragen. Quelle kontrollieren und den Vorschlag verwerfen. Prüfen, wie gut die Treffer bei langen Verläufen passen.

- [x] Vorschläge in Chromium mit simulierten Antworten geprüft. Bearbeiten, Bestätigen, Verwerfen, Abbrechen, doppelte Einträge, temporäre Aussagen, separate Deaktivierung und die Projektvorauswahl auf einem schmalen Bildschirm getestet.
- [ ] **v25.1 live ausprobieren.** Langzeitgedächtnis einschalten. „Ich bevorzuge kurze Antworten. Was bedeutet DNS?“ senden. Vorschlag prüfen und speichern. In einem neuen Chat dieselbe Vorliebe wiederholen und prüfen, dass kein doppelter Vorschlag erscheint. In einem Projekt „Wir haben uns für TypeScript entschieden.“ senden und die Projektauswahl prüfen. **Verwerfen** und danach **Erinnerungen vorschlagen** ausschalten. Gespeicherte Notizen sollten weiterhin verfügbar sein.

- [x] In Chromium mit simuliertem Modell beide Schalter getrennt geprüft. Erinnerungen gespeichert, in einem neuen Chat abgerufen, bearbeitet und gelöscht. Schmale Ansicht, Abbruch, Textauszug, gleichnamige Dateien, Vorschau, erneutes Anhängen und lokale Kopien nach dem Löschen des Ursprungschats getestet.
- [x] Geschützte API, Projektgrenzen, parallele Änderungen, Auflösen eines Projekts und Speichern mit temporärer D1-Datenbank geprüft.
- [ ] In der veröffentlichten App eine harmlose Vorliebe mit „Merke dir: Ich möchte kurze Antworten.“ speichern. In einem neuen Chat prüfen, dann ändern und löschen. Eine Projekterinnerung in einem zweiten Projekt auf Abgrenzung prüfen.
- [ ] Die Dateisuche separat einschalten und eine Testdatei aus einem anderen Chat öffnen. „Lokal behalten“ ausprobieren, anschließend die lokale Kopie löschen. Auf einem zweiten Gerät prüfen, welche Auszüge synchronisiert wurden.

## Cloud-Browser

- [x] **v25.3** im lokalen Worker und in Chromium mit simulierten Cloudflare-Limits geprüft. Einmaliger automatischer Start, Abbruch des Wartens, belegte Browserplätze, unklare Antworten, Tageswechsel und Schutz vor doppelten Aktionen sind abgedeckt.
- [ ] Bei einer realen Begrenzung die Anzeige mit den [Cloudflare-Limits](https://developers.cloudflare.com/browser-run/limits/) und der tatsächlichen Browsernutzung im Dashboard vergleichen.
- [x] **v25.2** in Chromium mit simulierten Kimi-Antworten geprüft. Reine Denkausgabe, gestückelte Antwort, unterbrochener Datenstrom, ungültige Element-ID, HTTP 503, Pause und HTTP 403 getestet. Der erneute Modellaufruf hat keinen Klick doppelt ausgelöst.
- [ ] **Kimi K3.1 Pro live.** Den folgenden Wikipedia-Auftrag im Chat und über Plus mit Kimi und Nemotron vergleichen. Falls Nemo pausiert, die sichtbare Statusmeldung und den letzten Schritt prüfen.
- [x] v24.2 in Chromium mit simulierten Modellentscheidungen geprüft. Einen verschobenen Link nach automatischer Aktualisierung neu gewählt, „Deutschland“ nach mehrmaligem Scrollen erreicht und ein weiter unten liegendes Formular trotz später Adressänderung genau einmal ausgefüllt. Vor der Weitergabe privater Inhalte nach einem Seitenwechsel erneut nach der Freigabe gefragt.
- [ ] **Wikipedia ohne Suche.** Auf der veröffentlichten Website mit dem gewählten KI-Modell den Auftrag „Öffne wikipedia.org und navigiere nur über Links zum Artikel Deutschland. Verwende keine Suche und dokumentiere den Klickpfad.“ testen. Den angegebenen Weg mit dem Protokoll unter **Schritte** vergleichen.
- [ ] **Automatische Aktualisierung.** Auf einer Seite testen, auf der sich vor dem Klick ein Link verschiebt. Prüfen, ob Nemo die Ansicht selbst aktualisiert, den richtigen Link neu auswählt und ohne Klick auf „Aktualisieren“ weiterarbeitet.
- [ ] **Automatisches Scrollen.** Auf dem PC und Smartphone einen Link und ein Formular auswählen, die erst nach mehrmaligem Scrollen sichtbar sind. Prüfen, ob Nemo selbstständig nach unten scrollt, den richtigen Link öffnet und ein Testfeld genau einmal ausfüllt. Das Formular nicht absenden.

- [x] Lokalen Worker mit zwei isolierten Chromium-Kontexten geprüft. Navigation, Eingabefeld, Enter, Scrollen, Ergebnisprüfung, Upload, Abbruch, Übernahme, Schalter im Chat, fremde Anmeldung und Sitzungsende getestet. Cloudflare-Bindung und Modellantworten simuliert.
- [x] Wikipedia und einen Link auf der veröffentlichten Seite geöffnet laut Rückmeldung zu v24.0.
- [x] v24.1 im lokalen Worker mit der eigenen öffentlichen Adresse und der echten Nemo-Anmeldeseite geprüft. Im nachgebildeten mobilen Upload-Ablauf mit Testdaten Anmeldung und Video getrennt freigegeben, Fortsetzung, Modellanfragen und Widerruf geprüft. Die Datei war größer als 2 MiB.
- [ ] Nach dem Deployment mit Cloudflare Browser Run die eigene Adresse im Chat öffnen und einen unkritischen Test-Upload auf einer eigenen Seite prüfen. Keine echten Zugangsdaten im Chat angeben.
- [ ] Die Live-Ansicht mit dem Cloudflare-Konto öffnen, eine harmlose Suche selbst ausführen, anschließend in Nemo aktualisieren und die Sitzung beenden.
- [ ] Sicherheitsabfragen, abgelaufene Sitzungen und tatsächliche Unterstützung externer Plattformen wie Instagram mit einem dafür vorgesehenen Testkonto prüfen.

## Plugins und SSH

- [x] In Chromium mit simulierten Diensten die getrennten Schalter, die Auswahl für GitHub, Gmail, Kalender und Drive, Abbruch sowie begrenzte SSH-Leseabfragen geprüft. Plus-Menü, Tools und Gmail auch bei 370 Pixel Breite angesehen.
- [ ] Mit echten Konten und dem produktiven Modell prüfen, ob Nemo bei passenden Fragen das erwartete Plugin öffnet und nach der Freigabe korrekt antwortet.
- [ ] Mit einem gekoppelten Rechner den Zeitstempel des letzten Systemberichts und eine Versionsabfrage am laufenden Helfer vergleichen.

## Neue Modelle und eigene API-Endpunkte

- [x] Lokale Tests in Chromium und im Cloudflare-Worker mit Testdatenbank und simulierten Anbietern. Modellauswahl, verschlüsselte Speicherung, Bearbeitung, Löschung, gesperrte Weiterleitungen und Hintergrundantworten geprüft.
- [ ] Auf der veröffentlichten Website die vier neuen NVIDIA-Modelle mit dem vorhandenen Zugang testen.
- [ ] **Chrom AI Models mit API-Schlüssel** in Chrome auf der veröffentlichten Website testen. Unter „Eigene API-Modelle“ den Endpunkt und einen echten API-Schlüssel hinterlegen, das Modell auswählen und eine Textantwort, einen unterstützten Werkzeugaufruf und ggf. einen Bildanhang prüfen. Anbieter können dafür Kosten berechnen.

## Quellen für geplante Aufgaben

- [x] Projekt, alle Chats und Entzug der Freigabe in Chromium auf Desktop und Mobilgerätegröße geprüft. Bestehende Projektzeitpläne und die Migration beider Tabellen mit einer alten Testdatenbank geprüft.
- [x] Im lokalen Cloudflare-Worker die übermittelten Modellanfragen samt Subagenten kontrolliert. Ältere Treffer, lange Nachrichten, gelöschte und unvollständige Chats, Projektgrenzen, stille Weitergabe früherer Ergebnisse und Pausieren beim Auflösen der Quelle abgedeckt.
- [ ] In der eigenen Installation einen regulären Termin mit synchronisierten Beispielchats prüfen. Keine echten privaten Chatdaten für den automatisierten Test verwendet.

## Werkzeugaufrufe und Modellwarteschlange

- [x] Im lokalen Worker die Verbindung während einer simulierten Bilderzeugung getrennt, anschließend eine abgewiesene Modellrunde wiederholt und dasselbe Bild und die Antwort zweimal abgerufen.
- [x] In Chromium zwei aufeinanderfolgende Websuchen ohne geöffneten Chat, Quellen und die einmalige Anzeige eines vor dem Schließen sichtbaren Schritts geprüft. Überlastung, gekürzte und abweichende Wiedergaben nach den ersten Wörtern simuliert.
- [ ] Angemeldet mit Nemotron 3 Ultra Wetter oder einen Ortsvergleich per normaler Textnachricht anfordern. Nach der Speicherbestätigung schließen, später öffnen und Vollständigkeit sowie einmalige Anzeige der Ergebnisse prüfen.
- [ ] Echte Modellüberlastung beobachten. Die genaue Ursache des 503 nach dem ersten sichtbaren Text in v23.8 ließ sich aus dem Screenshot allein nicht feststellen.

## Normale Textantworten im Hintergrund

- [x] In der lokalen Cloudflare-Laufzeit mit SQLite-Durable-Objects und simuliertem Modell den Abruf ohne vorherige Verbindung, einen Abbruch nach dem ersten Textstück, denselben Auftrag mit doppelter ID und Stopp während der Ausgabe geprüft.
- [x] In Chromium das Verlassen und Wiederöffnen des Chats, die nächste Frage, erneuten Abruf nach Netzausfall und Stopp geprüft. Beim Wiederöffnen werden Werkzeugaufrufe nicht ausgeführt.
- [ ] Auf der eigenen Installation eine lange normale Textantwort starten, **Auf dem Server gespeichert** abwarten, den Tab schließen und im selben Browser den Chat wieder öffnen. Mit echtem Energiesparmodus wiederholen. Auf vollständige Ausgabe ohne Doppelung achten.

## Kompakte Eingabezeile

- [x] Zentrierung und Abstand der Symbole in Chromium bei sieben Fensterbreiten von 320 bis 1920 Pixeln geprüft. Die Auswahl der Denkstufe per Maus, Touch und Tastatur getestet.

## Bilder, Eingabefeld und Hintergrundaufträge

- [x] Bild per Plus-Menü und automatisch über das Chatmodell in Chromium angezeigt. Die Modellantworten waren simuliert. Auch fehlende Bindung, ungültige Daten und Überlastung geprüft.
- [x] Breite des Eingabefelds bei 320, 390, 1024 und 1440 Pixeln getestet.
- [x] In der lokalen Worker-Laufzeit einen Textauftrag mit D1 angenommen, danach ohne aktiven Chat über den Zeitgeber mit simulierter Modellantwort ausgeführt und das Ergebnis separat abgerufen. In Chromium das Verlassen und erneute Öffnen des Chats mit simuliertem Auftrag geprüft.
- [ ] Angemeldet auf Cloudflare ein Bild über **Plus → Bild erzeugen** erstellen und anschließend mit automatischer Werkzeugwahl ausprobieren.
- [ ] Auf dem eigenen Gerät einen Hintergrundauftrag bestätigen lassen, den PC in den Energiesparmodus versetzen und nach dem Aufwecken das Ergebnis öffnen.

## Tools

- [x] In Chromium mit simuliertem SSH-Rechner beide Zugänge verglichen, den Schalter gespeichert, nach dem Neuladen einen deaktivierten Auftrag geprüft und die manuelle Auswahl wieder aktiviert.
- [ ] Am eigenen Gerät über **Einstellungen → Tools → SSH-Rechner einrichten** die vorhandene Verbindung mit **Plus → SSH-Rechner** vergleichen.

## Vorlesehinweis

- [x] In Chromium Abbrechen, Ausblenden, Neuladen, erneutes Einschalten und den Wechsel von einer lokalen zu einer entfernten Browserstimme geprüft.
- [ ] Auf dem eigenen Handy den Hinweis im Chat ausblenden und dieselbe Stimme im Wetterbericht verwenden. Unter **Einstellungen → Stimmen** den Hinweis wieder einschalten.

## Stimmenauswahl

- [x] In Chromium Suche mit mehreren Wörtern, Sortierung, Filter, nachgeladene Stimmen, leere Trefferliste, Hörproben, Abbruch und Stimmwechsel in der Pause geprüft. Das Fenster im hellen und dunklen Design, im Hochformat, im Querformat und am Desktop kontrolliert.
- [ ] Auf dem eigenen Handy mit geöffneter Bildschirmtastatur nach einer Stimme suchen, die Hörprobe starten und im Player die Stimme wechseln. Im Querformat mit langen Stimmnamen wiederholen.

## Lokal oder Cloud

- [x] In Chromium mit simulierten Browserstimmen geprüft, dass die Auswahl zwischen lokal, Cloud und unbekannt unterscheidet. Die Anzeige nennt auch bei Kimi und eigenen Modell-IDs die NVIDIA-Cloud.
- [ ] Auf Windows und Android unter **Einstellungen → Stimmen** die angebotenen Browserstimmen vergleichen. Eine lokale Stimme vor dem Vorlesen wählen, die Angabe im Player prüfen und einen Wetterbericht mit derselben Stimme öffnen.
- [ ] Unter **Wetter & Verkehr → Wer erhält welche Daten?** einen Ort mit einer Strecke und der direkten Autobahnabfrage A4 vergleichen. Die Liste soll sich schon vor dem Abruf ändern.

## KI-Stimmen

- [x] Praxistest der KI-Stimmen am 15. Dezember 2026 durch den Nutzer bestätigt. Die Sprachausgabe funktioniert wie gewünscht.

- [x] NVIDIA-Anfrage mit Testschlüssel, deutsche Stimmnamen, Sitzungsschutz und Audioantwort lokal geprüft. Die mobile Simulation spielt WAV-Testdateien ab und prüft Pause, Fortsetzen, Wechsel und Abbruch.
- [ ] Eine längere Antwort mit einer KI-Stimme vorlesen lassen. Danach bei einem Wetterbericht die gespeicherte Stimme und den Wechsel zu einer Browserstimme im Player prüfen.

## Wetter, Verkehr und Vorlesen

- [x] Öffentliche Daten für Dresden und Leipzig sowie Autobahnmeldungen für die A4 geprüft. Ausfall der Umkreissuche für Dresden mit gekennzeichneter Auswahl abgefangen.
- [x] Lokalen Aufgabenlauf mit Testdaten und temporärer D1-Datenbank sowie Vorlesen im simulierten Mobilbrowser geprüft.
- [ ] Nach der Anmeldung auf Cloudflare unter **Plus → Wetter & Verkehr** eigene Strecke und Ort kontrollieren. Für eine spätere Stunde nur geplante Maßnahmen erwarten.
- [ ] Bei Bedarf ein Briefing mit dem eigenen Gerät bis zur Benachrichtigung testen und anschließend wieder deaktivieren.
- [ ] Auf Android und iOS eine lange Antwort und einen Bericht anhören. Beim Scrollen Stimme und Tempo wechseln, pausieren, fortsetzen und stoppen. Auch ohne installierte deutsche Stimme prüfen.

## Anmeldung und Passkeys

[Bedienung und Sitzungsdauer](ROADMAP.md#anmeldung-und-passkeys--v220)

- [x] Anmeldung mit dem bisherigen App-Passwort auf der veröffentlichten Website. Vom Nutzer für v22.0 bestätigt.
- [x] Anmeldung per Passkey auf der veröffentlichten Website. Vom Nutzer für v22.0 bestätigt.
- [ ] Nach dem Neuladen prüfen, ob die bisherigen Einstellungen außer dem Passwort erhalten sind und der Verbindungstest funktioniert.
- [ ] Chat und Aufgaben in zwei Tabs öffnen. Nach mehr als zehn Minuten weiterarbeiten und die automatische Erneuerung prüfen. Anschließend abmelden. Beide Tabs sollen zur Anmeldung zurückkehren.
- [ ] Einen Test-Passkey entfernen. Den Eintrag bei Bedarf auch aus dem Geräte-Passkey-Manager löschen. Auf einem weiteren Gerät den Zugang mit dem App-Passwort prüfen.

Die automatisierten Tests verwenden eine lokale Datenbank und einen virtuellen Authenticator in Chromium. Für die offenen Tests werden ein echtes Gerät und die Zugangsdaten der Installation gebraucht.

## Fotos und Screenshots

[Bedienung und Grenzen der Bildanalyse](ROADMAP.md#fotos-und-screenshots-lesen--v210)

- [ ] Einen Screenshot mit einer bekannten Fehlermeldung einfügen. Unter **Bildanalyse → Fehler** einen Bereich auswählen, **Übernehmen** und ohne eigene Frage senden. Wortlaut und Fehlercode mit dem Bild vergleichen.
- [ ] Am Handy ein Foto im Hochformat anhängen und **Bedienung** wählen. Prüfen, ob Nemo die Schaltflächen richtig verortet. Eine Rückfrage zum selben Bild stellen.
- [ ] Zwei Bilder mit **Text** und **Tabelle** in einer Nachricht senden. Zeilen, Zahlen, leere Zellen und eine absichtlich unleserliche Stelle kontrollieren.
- [ ] Bei einem unkritischen Testbild einen Ausschnitt übernehmen, im Entwurf zurücksetzen und neu wählen. Nach dem Senden die Vorschau öffnen und prüfen, dass nur der letzte Ausschnitt sichtbar ist.

## Chats teilen

[Bedienung und Grenzen der Chatfreigabe](ROADMAP.md#einzelne-chats-per-link-teilen--v200)

- [ ] Einen Testchat mit zwei Nachrichten und zwei unkritischen Dateien öffnen. Unter **⋯ → Chat teilen** eine Nachricht abwählen, eine Datei freigeben, **Nur ansehen** wählen und den Link in einem privaten Browserfenster ohne Anmeldung öffnen. Es dürfen nur der gewählte Titel, die freigegebenen Texte und die ausgewählte Datei erscheinen.
- [ ] Einen zweiten Link mit **Mitarbeiten** in einem getrennten Gastfenster öffnen. Zuerst ohne KI schreiben, danach mit **Nemo antwortet mit** eine kurze Frage stellen. Im ursprünglichen Chat **Gemeinsamen Verlauf öffnen** und antworten. Beide Gäste sollen die neuen Beiträge sehen. Der Leselink darf keine Schreibmöglichkeit bieten.
- [ ] Im privaten Eingabefeld weiterschreiben. Diese Nachricht darf bei keinem Gast erscheinen. Prüfen, dass weder andere Chats noch private Projektdateien oder Werkzeuge zugänglich sind.
- [ ] Den Mitarbeitslink widerrufen und beide Gastfenster aktualisieren. Nur der Leselink darf noch funktionieren. Mit einem befristeten Link nach Ablauf auch den Download testen. Schließlich den gemeinsamen Verlauf löschen und prüfen, dass der private Chat erhalten bleibt.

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

GitHub und Google Drive bleiben im Plus-Menü verfügbar. Die weitere Entwicklung folgt später. Die [SSH-Praxistests für v19.7](#ssh-v197-später-am-eigenen-rechner-testen) sind für später vorgemerkt.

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

### SSH v19.7 später am eigenen Rechner testen

**Noch offen.** Der Praxistest für Folgeantworten und das Entfernen von Paketen ist auf später verschoben. Git muss für den ersten Test weder neu installiert noch entfernt werden.

#### Helfer starten

1. Beende den bisherigen Befehlshelfer mit **Strg+C**. Lade den [aktuellen Helfer](nemo-ssh-status.py) in einen neuen Ordner. Alternativ kannst du ihn dort mit folgendem Befehl herunterladen.

   ```bash
   curl -fLO https://nemo-chat.hackguy-101010.workers.dev/nemo-ssh-status.py
   ```

2. Für den bisherigen SSH-Alias `localhost` genügt zum Lesen der erste Befehl. Für den späteren Deinstallationstest beende den Helfer und nutze den zweiten Befehl auf einem dafür vorgesehenen Debian-Testsystem. Ersetze bei einem anderen Ziel `localhost` durch den passenden Alias.

   **Nur lesen**

   ```bash
   python3 nemo-ssh-status.py localhost --jobs
   ```

   **Administration mit optionaler Deinstallation**

   ```bash
   python3 nemo-ssh-status.py localhost --jobs --max-mode admin --allow-remove
   ```

3. Füge den Befehlscode aus Nemo nur im Terminal des Helfers ein. Falls er fehlt, kannst du unter **Plus → SSH-Rechner** den bisherigen Befehlszugang widerrufen und erneut aktivieren. Lass das Terminal offen.
4. Öffne [Nemo Chat](https://nemo-chat.hackguy-101010.workers.dev/) und wähle **Plus → SSH-Rechner → Aktualisieren**. Jede neue Helfersitzung beginnt mit **Nur lesen**. Die Startoptionen legen die maximal möglichen Rechte fest. Die gespeicherte Freigabe gilt für alle Chats dieser Verbindung.

#### Folgeantworten und Bestätigungen

- [ ] **SSH-Kontext prüfen.** Aktiviere unter **Einstellungen → Tools** die Schalter **Automatische Tool-Aufrufe** und **SSH-Rechner verwenden**. Wähle **Plus → SSH-Rechner → Auftrag im Chat schreiben** und sende „Zeige mir die Zeitzone. Schließe mit der Frage ‚Möchtest du die Git-Version prüfen?‘ ab.“ Antworte im selben Chat nur mit „JA“. Erwarte genau eine SSH-Abfrage mit `git --version` und keinen Browser-Python-Aufruf. Wechsle anschließend das Thema und prüfe, dass Nemo wieder die normalen Werkzeuge wählen kann.
- [ ] **Bestätigungen vergleichen.** Frage „Was kannst du per SSH machen?“ und vergleiche die Antwort mit **Wann brauche ich einen Terminalcode?** Die eingebauten Versions- und Zeitzonenabfragen sowie freigegebene Python-Rechnungen und Pandoc-Umwandlungen laufen direkt. Jedes eigene Programm und jede Adminaktion brauchen einen neuen Einmalcode. Ein „Ja“ im Chat erteilt keine Rechte.

#### Deinstallation schrittweise prüfen

- [ ] **Sperre prüfen.** Starte den Helfer mit dem zweiten Befehl und aktualisiere den SSH-Dialog. Wähle **Administration** und **Administration freigeben**. Lass **Deinstallationen erlauben** ausgeschaltet. Eine Anfrage wie „Deinstalliere per SSH das Paket git“ darf keinen Entfernungsauftrag auslösen.
- [ ] **Ablehnen testen.** Aktiviere den Haken **Deinstallationen erlauben** und wähle **Mit Deinstallationen freigeben**. Nenne im Chat ausdrücklich ein entbehrliches, installiertes Testpaket. Prüfe Ziel und Paketname bei `/usr/bin/dpkg --remove` im Terminal. Drücke Enter ohne Code. Das Paket muss installiert bleiben.
- [ ] **Optional tatsächlich entfernen.** Nur wenn das Testpaket wirklich entfernt werden darf, fordere die Entfernung erneut an. Prüfe den Auftrag und gib den angezeigten Einmalcode innerhalb von 30 Sekunden im Terminal ein. Kontrolliere Exitcode und Paketstatus auf dem Ziel. Die eingebaute Aktion fordert weder `purge` noch `autoremove` an.
- [ ] **Rechte zurücknehmen.** Entferne den Haken und wähle **Deinstallationen sperren**. Wechsle anschließend zu **Nur lesen** und speichere mit **Freigabe übernehmen**. Wartende Aufträge verfallen. Laufende Programme können weiterarbeiten.

**Weitere Tests mit dem [Helfer für v19.7](nemo-ssh-status.py)**

- [ ] Beim Start mit `--jobs --max-mode admin` prüfen, dass „Nur lesen“ aktiv bleibt, bis der Nutzer die Freigabe ändert.
- [ ] „Programme ausführen“ freigeben. `sqrt(81) + 2**5` sollte 41 ergeben. Eine Installation darf in dieser Stufe nicht angeboten werden.
- [ ] Im Adminmodus den ersten Änderungsvorschlag mit Enter im Terminal ablehnen. Prüfen, dass der Rechner unverändert bleibt.
- [ ] Auf einem dafür vorgesehenen Testsystem eine rückgängig zu machende Einstellung und einen selbst hinterlegten sudo-Aufruf einzeln bestätigen. Das Ergebnis jeweils direkt auf dem Ziel überprüfen.
- [ ] Bei einer offenen Rückfrage auf „Nur lesen“ zurückschalten. Den alten Auftrag darf der Helfer nicht mehr starten. Nach einem Neustart die Standardstufe prüfen.
- [ ] Systembericht als Entwurf anhängen, Widerruf des Befehlscodes und vollständiges Entkoppeln prüfen.

Details stehen in der [Anleitung zu SSH-Rechten](ROADMAP.md#ssh-rechte--v196), im [Ablauf für v19.7](ROADMAP.md#ssh-folgefragen-und-deinstallation--v197) und in der [Testübersicht](tests/README.md).
