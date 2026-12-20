# Nächste Testpakete für Nemo Chat

## Geplante Erweiterungen

Stand 19. Dezember 2026 · Diese Übersicht enthält geplante Erweiterungen und bereits umgesetzte Punkte. Reihenfolge und Versionsnummern sind offen. Die [offenen Praxistests](OFFENE_ARBEITEN.md) bleiben separat erfasst.

### Ausbau des persönlichen KI-Agenten

Stand 19. Dezember 2026. Grundlage sind die bestehenden getrennten Agentenbereiche, Ziele, Werkzeuge, Freigaben und Hintergrundläufe. Die folgenden Punkte beschreiben den Ausbau. Jede Freigabe bleibt auf ihren Bereich begrenzt.

- [x] **Übersicht.** Status, laufende und abgeschlossene Aufgaben, offene Fragen und Freigaben, letzte Aktivität, nächste Ausführung und Verbrauch je Bereich anzeigen. Auf Handy und Desktop direkt zu den passenden Aktionen führen.
- [x] **Autonomie.** Fünf Stufen anbieten. 0 reagiert nur manuell, 1 schlägt Arbeit vor, 2 bereitet Entwürfe vor, 3 führt vereinbarte Ziele aus und 4 stößt innerhalb festgelegter Zuständigkeiten selbstständig Folgeschritte an. Bestehende Einstellungen bei der Migration erhalten. Eine höhere Stufe erteilt keine Werkzeugrechte.
- [x] **Langzeitgedächtnis.** Persönliches, Projekte, Entscheidungen mit Begründung, Erfahrungen, Aufgaben, Beziehungen, Verlauf und Regeln getrennt pflegen. Quellen und Zeitbezug anzeigen. Ähnliche Begriffe finden, Widersprüche und veraltete Angaben zur Prüfung vorlegen. Einträge korrigieren, vergessen und nach Monaten mit einer kurzen oder ausführlichen Zusammenfassung weiterarbeiten.
- [x] **Projektarbeit.** Ziele in priorisierte Meilensteine mit Abhängigkeiten aufteilen, den Stand nach jedem Lauf sichern und offene Entscheidungen dem Nutzer vorlegen. Nach einer Pause am richtigen Schritt weiterarbeiten.
- [ ] **Cloud-Computer.** Isolierte Linux-Arbeitsbereiche mit dauerhaftem Projektspeicher, Browser, Office, Python, Node.js und temporären Entwicklungsservern. Live-Ansicht und Übernahme, Wiederherstellung sowie Grenzen für CPU, Speicher, Netzwerk, Laufzeit und Kosten vorsehen. Der Nutzer-PC bleibt getrennt.
- [x] **Spezialisten.** Recherche, Entwicklung, Organisation und unabhängige Prüfung koordinieren. Bei Bedarf Frontend, Backend und Tests getrennt bearbeiten. Jeder erhält nur seinen Teilauftrag und die benötigten Informationen. Der Hauptagent prüft und vereint die Ergebnisse.
- [x] **Proaktive Hinweise.** Wichtige Änderungen etwa bei Preisen, Fristen, Terminkonflikten oder Builds melden. Zuständigkeiten, Ruhezeiten, Häufigkeit und Wichtigkeit berücksichtigen, Wiederholungen vermeiden und Wochenberichte ermöglichen.
- [ ] **Verbindliche Grenzen.** Regeln je Bereich festlegen und technische Sperren, Tagesbudgets, erlaubte Dienste und Empfänger auch bei Hintergrundarbeit und Teilaufträgen serverseitig durchsetzen. Vertrauliche Aufträge bei fehlendem lokalen Modell anhalten. Externe, schreibende oder kritische Aktionen verlangen eine eigene Bestätigung.
- [ ] **Übergabe an den Coding-Tab.** Freigegebene Fehlerprotokolle und GitHub-Änderungen überwachen, einen abgegrenzten Auftrag mit Projektstand übergeben, Tests und Screenshots prüfen lassen und vor der Veröffentlichung die Zustimmung einholen. Danach Build prüfen und Projektgedächtnis aktualisieren.

Der Linux-Broker prüft vor dem Start die Ressourcenlimits und die lokal installierte Image-Version. Die Inbetriebnahme auf einer eigenen VM ist noch offen.

**v32.7** ergänzt einen [optionalen Test für den SSH-Rechner ohne grafische Oberfläche](cloud-computer/README.md#optionaler-selbsttest-auf-dem-linux-ziel). Der Aufruf prüft die virtuelle Anzeige, die Maus und die Isolation in einem eigenen Container ohne Projektlaufwerk.

**v32.7** zeigt den Desktop eingepasst oder in Originalgröße. Bei Verbindungsverlust blendet Nemo alte Bilder aus, verwirft wartende Eingaben und lädt nur die Ansicht erneut. Der SSH-Helfer fängt verlorene Abholantworten und unterbrochene Ergebnisübertragungen beim SSH-Desktop ab. Die lokale Prüfung verwendet eine echte OpenSSH-Verbindung mit Einmalschlüsseln und eine simulierte Docker-CLI.

**v32.6** erweitert **+ → SSH-Rechner** um den Linux-Arbeitsplatz und isolierte Coding-Tests über die bestehende Kopplung. Der lokale Helfer benötigt eine explizite Desktop-Option, die Sitzung eine eigene Freigabe. Die Befehlsrechte bleiben unabhängig. Bei zwei verfügbaren Rechnern wird das gewählte Ziel bei der Bestätigung angezeigt. Der [Praxistest auf einem Linux-Ziel ohne GUI](cloud-computer/README.md#einrichtung-über-ssh) steht noch aus.

**v32.5** zeigt öffentliche GitHub- und Cloudflare-Checks zum ausgewählten oder gerade veröffentlichten Commit im Coding-Tab. Prüfergebnisse können in den Berichtsentwurf übernommen werden. Dafür ist kein Modellaufruf nötig.

**v32.4** verbindet Testausgabe, Bericht und einmaligen Start am Arbeitsziel. Die mobile Werkzeugleiste passt sich dem verfügbaren Platz an. Der Editor kann lange Zeilen auf Wunsch umbrechen.

**v32.3** vereinheitlicht gesperrte Dienste in den Dialogen und prüft vor der Kalenderabfrage erneut die Berechtigung. Direkte Übersetzungen und Entfernungsfragen sparen einen Planungsschritt beim Modell.

**v32.2** ergänzt getrennte, bestätigte Syntax-, Node.js- und Python-Prüfungen im Coding-Tab und eine Dienstvorlage für die eigene Linux-VM. Der produktive VM-Test ist offen.

**v32.1** ergänzt Branch-Auswahl, Dateibaum, Einzelübernahme und gemeinsame GitHub-Veröffentlichung mit geprüfter Vorschau. Pull Requests, Issues und Konfliktauflösung im Editor sind noch offen.

**v32.0** verbindet den Coding-Tab mit Zielen, geprüfter Übergabe und manuellem Rückbericht. Projektgetrennte Entwürfe, neun Modi, lokale Bearbeitung, statische HTML-Vorschau und einzeln bestätigte Änderungen sind verfügbar.

**v31.18** begrenzt Agentendienste und Arbeitsschritte je Bereich. Eindeutige Wetterfragen brauchen keine Modellplanung.

**v31.17** erkennt einfache Fragen auch nach einer kurzen Begrüßung und vermeidet eine zusätzliche Modellanfrage für die Werkzeugwahl.

**v31.16** hält den sichtbaren Bearbeitungshinweis bei Größenwechseln im Bild und erhält beim Nachlesen die Scrollposition.

**v31.15** vermeidet doppelte Ortsabfragen zwischen Wetter, Verkehr und Karte. Für Dresden und Leipzig sinkt die Zahl der Anfragen an den Ortsdienst im erfolgreichen Testlauf von fünf auf zwei.

**v31.14** gibt nach gespeicherten Agentenschritten den Stand direkt an den offenen Tab zurück. Im lokalen Suchtest entfallen drei zusätzliche Abfragen. Ausstehende Freigaben bleiben verbindlich.

**v31.13** gleicht nach unterbrochenem Senden die letzte Bestätigung im selben Agentenbereich ab. Bearbeitete Entwürfe bleiben erhalten, auch wenn sie wieder denselben Text enthalten.

**v31.12** zeigt bei offenen Zielen die Frage im Chat an und öffnet sie direkt in der Zielliste. Ein paralleler Auftrag lässt die Frage lesbar und sperrt die Antwort bis zum Abschluss.

**v31.11** berücksichtigt Ausschlusslisten über mehrere Dienste in der automatischen Werkzeugwahl, auch bei bereits erteilten Freigaben.

**v31.10** setzt nach einem abgebrochenen Worker die Antwort auf bereits abgeschlossene öffentliche Abfragen einmal fort. Das gilt auch für das Beispiel Dresden–Leipzig.

**v31.9** behebt unnötige Modellwechsel bei kurzen Antworten wie einer einzelnen Zahl und verkürzt die Modellanfrage für eindeutige Kurzfragen.

**v31.8** berücksichtigt die Abschlussantwort bei parallelen Teilaufträgen. Fehlende Beiträge verhindern den automatischen Abschluss eines Ziels oder Meilensteins.

**v31.7** löst das Absenden im Projekt vom laufenden Chatabgleich. Der Agent wartet erst beim freigegebenen Lesen des ausgewählten Chats.

**v31.6** erlaubt einen bewussten neuen Versuch je unterbrochenem Textschritt. Die automatische Werkzeugwahl wird dabei nicht wiederholt.

**v31.5** berücksichtigt die Modellaufrufe des interaktiven Agentenbrowsers im Tagesbudget des Bereichs. Nach der Werkzeugwahl wird das verbleibende Budget erneut geprüft.

**v31.4** enthält die optionale Linux-Anbindung und den Dienst im Verzeichnis `cloud-computer`. Die Einrichtung auf einer eigenen Cloud-VM und der Test mit einem echten Container stehen aus. Die Arbeitsfläche akzeptiert manuelle Eingaben und geprüfte Textdateien. Es gibt keine autonome Maus- oder Tastatursteuerung durch das Modell.

**v31.3** zeigt laufende Arbeit direkt im Agentenchat mit drei Punkten, verkürzt klare Textanfragen und unterteilt wiederholte Arbeit ohne Werkzeuge in eine begrenzte Runde mit Zwischenständen.

**v31.2** ergänzt die öffentliche GitHub-Beobachtung mit begrenzten Fehlerhinweisen, einen lokalen Übergabetext für Coding und eine optionale Empfängerliste vor dem Verschieben von Terminen. Eine Übergabe mit Rückkanal, Tests, Screenshots und Veröffentlichung benötigt den geplanten Coding-Tab. Die Überwachung liest nur den aktuellen Stand des Standardbranches.

**v31.1** ergänzt 100 manuelle, belegbare Einträge je Bereich, einen begrenzten deutschen Synonymabgleich, die Prüfung gleicher Themen mit abweichenden Angaben, geordnete Meilensteine mit einer Priorität je Ziel und bis zu drei frei wählbare Spezialisten je Ziel.

**v31.0** enthält zusätzlich die Modellsperre, UTC-Tageslimits, Regeln, Zuständigkeiten und die Steuerung der Gerätehinweise. Die Stufe 4 ist für den ersten Ausbau auf einen eigenen Textentwurf je Tag begrenzt.

### Entwicklungsplan für den Coding-Tab

Der folgende Plan präzisiert den [Coding-Tab](#coding-tab). Die ersten Funktionen sind seit v32.0 verfügbar. Teilweise umgesetzte Punkte bleiben offen.

- [ ] **Arbeitsfläche.** Explorer und Git links, Editor mit Tabs, Änderungsvorschau und Website in der Mitte, Agent, Planung und Freigaben rechts. Unten Build-, Test- und Terminalausgaben der Cloud-Umgebung anzeigen. Auf dem Handy zwischen den Ansichten wechseln.
- [ ] **Werkzeuge.** Syntaxhervorhebung, Vervollständigung, Formatierung, projektweite Suche, Änderungen an mehreren Dateien, Refactoring, Fehleranalyse, Dokumentation, Abhängigkeiten, ungenutzten Code und Entwicklungsdatenbanken unterstützen.
- [x] **Arbeitsmodi.** Fragen, Planen, Bearbeiten, Agent, Debugging, Review, defensive Sicherheitsprüfung, Design und Optimierung mit passenden Rechten anbieten.
- [ ] **Entwicklungszyklen.** Auftrag und Dokumentation lesen, Problem auswählen, Änderungen umsetzen, Build und Tests ausführen, Fehler korrigieren und Fortschritt sichern. Zeit-, Token- und Kostenlimits, erlaubte Pfade, Änderungsarten, Commit-Regeln und Abbruch bei wiederholten Fehlern beachten.
- [ ] **Live-Vorschau.** Desktop, Tablet, Smartphone, helle und dunkle Darstellung, Vorher-Nachher-Vergleich, Überlappungen, Konsole, Formulare und Interaktionen prüfen. Nutzer können Elemente markieren und Änderungen beschreiben.
- [ ] **Git und Veröffentlichung.** Branches, Pull Requests, Issues, Konflikte, teilweise Übernahme, Wiederherstellung, aussagekräftige Commits, GitHub Actions und Cloudflare-Builds unterstützen. Vor jedem Schreiben den aktuellen Stand prüfen.
- [ ] **Projektgedächtnis.** Vorhandene README, ROADMAP, AGENTS, OFFENE_ARBEITEN, ARCHITECTURE, DECISIONS, CHANGELOG, SECURITY und TESTING berücksichtigen und Übergaben mit Quellen und Stand dokumentieren.
- [ ] **Entwicklungsteams.** Architektur, Frontend, Backend, Tests, Sicherheit, Design und unabhängiges Review in getrennten Arbeitskopien koordinieren. Ergebnisse vor der Übernahme gemeinsam prüfen.

### Wartung bestehender Funktionen

Die [Übergabe für KI-Agenten](OFFENE_ARBEITEN.md#übergabe-für-ki-agenten) fasst die ausstehenden Praxistests mit echten Modellen, Konten und Geräten sowie die Langzeitprüfungen zusammen.

- [x] **Ältere Tabs · v30.37.** Schnelle Schreibvorgänge für Einstellungen gemeinsam verarbeiten, damit beim Entfernen eines früheren Passwortfelds die neueren Einstellungen bewahrt werden.

- [x] **Lokale Dateivorschau im Agenten · v30.26.** Beim Wechsel zur nächsten Auswahl entfernt Nemo die vorherige Ordnerliste und Vorschau. Die Vorschau kennzeichnet gekürzten Text und lässt sich mit der Tastatur lesen.
- [x] **Freigaben bei Speicherfehlern · v30.25.** Sind lokale Einstellungen beim Start nicht lesbar, bleiben automatische Werkzeuge, SSH, Cloud-Browser und Plugins aus. Beim erneuten Lesen behält der Tab seine Schalter. Ein fehlgeschlagener Leseversuch überschreibt keine Einstellungen.
- [x] **Ziele auf dem Handy bearbeiten · v30.24.** Beim Wechsel der Quelle bleibt die Eingabe je Dienst im geöffneten Dialog erhalten. Stündliche und sechsstündliche Ziele lassen sich auch mit zuvor geleertem Uhrzeitfeld speichern. Nur die ausgewählte Quelle wird übernommen.
- [x] **Gestückelte Werkzeugaufrufe im Chat · v30.23.** Der normale Chat und die Hintergrundverarbeitung setzen gestückelte Aufrufe einheitlich zusammen. Fehlt der Abschluss oder wechseln Kennungen innerhalb eines Aufrufs, wird die betroffene Gruppe verworfen.
- [x] **Ausgeschlossene Dienste im Agenten · v30.22.** Bei automatischer Werkzeugwahl berücksichtigt der Agent ausdrückliche Einschränkungen wie „Wetter ohne Verkehr und ohne Websuche“ auch bei einer Dauerfreigabe. Die Einstellung selbst bleibt erhalten.
- [x] **Chatkopf und Modellhinweise · v30.21.** Auf schmalen Handys steht im Projektchat mehr Platz für Titel, Projekt und Modell zur Verfügung. Der leere Chat zeigt den Hinweis zum Denkaufwand nur bei sichtbarer Auswahl.
- [x] **Werkzeugwahl bei abweichenden Modellantworten · v30.20.** Der KI-Agent versteht auch einzeln zurückgegebene Funktionsaufrufe und Listen von Vorschlägen. Dafür gelten dieselben Freigaben wie bisher. Widersprüchliche Aufrufe werden verworfen.
- [x] **Kalendervorschau im KI-Agenten · v30.19.** Die Vorschau zeigt Zeitverschiebungen und prüft Überschneidungen auch mit geladenen Serien und ganztägigen Terminen. Nach Änderungen an der Auswahl ist eine neue Bestätigung erforderlich.
- [x] **Einladungen bei langsamer Verbindung · v30.18.** Ein später eintreffender Listenstand lässt den neu erstellten Link sichtbar. Beim Widerruf zeigt Nemo die Kennung und den Modellzugang und meldet, wenn der Link bereits ungültig war.

### Chat und KI-Agent · v30.7

- [x] Den persönlichen Assistenten aus dem Plus-Menü und den Einstellungen entfernen. Seine lokalen Freigaben verfallen beim Laden. Der [KI-Agent](README.md#ki-agent--v291) bleibt in der Seitenleiste erreichbar. Das Plus-Menü behält alle anderen Werkzeuge.

### Modellzugang pro Einladung · v30.6

- [x] Beim Erstellen jedes Einladungslinks zwischen einem geteilten NVIDIA-Zugang und eigenen API-Schlüsseln wählen. Die Freigabe am Link und bei offenen Einladungen anzeigen.
- [x] Integrierte Chatmodelle und Stimmen mit dem eigenen NVIDIA-Schlüssel verwenden. Bei fehlendem oder ungültigem Schlüssel bleibt der zentrale Zugang gesperrt. [Eigene API-Modelle](README.md#modellzugang-pro-einladung--v306) funktionieren unabhängig davon.

### Konten und Passkeys · v30.0

- [x] Passwortanmeldung pro Konto mit einem bestätigten Passkey sperren oder wieder zulassen. Der letzte Passkey bleibt bei gesperrtem Passwort erhalten.
- [x] Neue Konten ausschließlich über einmalige, widerrufbare Einladungslinks des Eigentümers erstellen. Gültigkeit 24 Stunden.
- [x] Bestehende Daten beim bisherigen Konto belassen und Chats, Projekte, Dateien, Erinnerungen und eigene Modelle getrennter Konten unabhängig verwalten. [Bedienung und Zugriffsrechte](README.md#konten-und-passkeys--v300)

### Verbesserungen bestehender Funktionen

- [x] **v30.2 · Chat- und Projektdateien.** Eigene Anhänge und KI-Ergebnisse getrennt zählen und anzeigen. Erzeugte Dateien aus früheren Nachrichten einschließlich Code, Bildern und Python-Ausgaben mit Ursprung, Vorschau und Download auflisten. [Bedienung](README.md#dateien-im-chat-und-projekt--v302)

- [x] **v29.10 · Anmeldung und Verbindungsfehler.** Während die Sitzung erneuert wird, kannst du einzelne Anfragen abbrechen. Andere Anfragen laufen weiter. Bei Verbindungsproblemen unterscheiden die Hinweise zwischen einem Offline-Gerät, einem unerreichbaren Dienst und einer fehlenden Bestätigung des Abgleichs.

- [x] **v29.9 · Einstellungen in mehreren Tabs.** Offene Tabs im selben Browserprofil übernehmen gespeicherte Änderungen an den Schaltern für Tools, Plugins, SSH, Cloud-Browser und Gedächtnis. Die Modellauswahl im bereits geöffneten Chat bleibt erhalten. Das Speichern einer Nachricht überschreibt keine Einstellungen aus einem anderen Tab.

- [x] **v29.8 · Lokale Wiederherstellung und Schreibfehler.** Bei einem Schreibfehler versucht Nemo, eine Textkopie im Browser abzulegen. Beim Neustart nutzt Nemo die neuere Fassung und berücksichtigt ausstehende Löschungen. Dateien werden anhand ihrer Kennung zugeordnet. Der nächste Abgleich setzt am letzten lokal gespeicherten Stand an.

- [x] **v29.7 · Vollständiger Chatabgleich.** Bei gleichen Zeitstempeln berücksichtigt der Abgleich die Chatkennung. Zu große Texte bleiben lokal und blockieren den Abgleich anderer Chats nicht. Der Worker lehnt unvollständige Chatdaten vor dem Schreiben ab.

- [x] **v29.6 · Einstellungen bei wenig Platz und Wartelimits pro Modell.** In niedrigen Fenstern lassen sich die Tabs seitlich bewegen. In mehrzeiligen Ansichten funktionieren auch die Pfeiltasten nach oben und unten. Änderungen an mehreren Wartelimits bleiben bis zum Speichern oder Abbrechen erhalten.

- [x] **v29.5 · Berechtigungen und Aktualisierung geteilter Chats.** Beim Kopieren zeigt Nemo die Rolle, Kurzkennung und Laufzeit des erstellten Links. Neue Einstellungen gelten für den nächsten Link. Nach dem Senden lädt der gemeinsame Chat die Beiträge sofort, auch wenn eine ältere Abfrage noch läuft.

- [x] **v29.4 · Eigene API-Modelle.** Der Dialog prüft die Adresse vor der Schlüsseleingabe. Nach einem Ladefehler lässt sich die Liste direkt erneut abrufen. Eine verspätete Antwort kann weder ein neues Formular zurücksetzen noch eine spätere Modellwahl überschreiben.

- [x] **v29.3 · Lange Antworten und Freigaben im KI-Agenten.** Auf kleinen Bildschirmen beginnen neue Freigaben mit Zweck und Ziel. Lange Antworten öffnen sich am Anfang. Bereits angezeigte Bilder bleiben bei Aktualisierungen erhalten. Die lokale Stimme liest auch über 5.000 Zeichen hinaus.

- [x] **v29.2 · Sichtbare Zugangsdaten.** Nemo verdeckt eingeblendete Passwörter und SSH-Codes nach 30 Sekunden und beim Wechsel in einen anderen Tab. Nach einem Anmeldefehler ist das Eingabefeld wieder verdeckt. Sperrt sich der Passwortmanager, schließt sich auch eine offene Löschbestätigung.

### Eigenständiger KI-Agent · v30.37

- [x] **Speichern bei langsamer Verbindung · v30.37.** Freigaben, Gedächtnis und Zieleditor zeigen den laufenden Speichervorgang an. Bereits übermittelte Eingaben lassen sich bis zur Antwort nicht mehr versehentlich überschreiben.

- [x] **Lange Texte einfügen · v30.36.** Zu große Textblöcke werden im Agenten nicht mehr unbemerkt am Zeichenlimit abgeschnitten. Der Hinweis berücksichtigt die Auswahl und enthält keine Ausschnitte der Zwischenablage.

- [x] **Stopp und Vorschläge bei parallelen Änderungen · v30.35.** Ein verzögerter Klick kann keinen anderen Auftrag stoppen und keinen neueren Vorschlag übernehmen oder verwerfen. Ein Stopp bleibt bei einem weiteren Schritt desselben Auftrags gültig.

- [x] **Unterbrochene Bereinigung des früheren Assistenten · v30.34.** Blockiert der Browser einen Löschversuch, versucht Nemo beim Zurückkehren in den Tab nur die fehlgeschlagenen Einträge erneut.

- [x] **Freigaben bei wenig Bildschirmhöhe · v30.33.** Auf kompakten Bildschirmen teilen sich die ausstehende Freigabe und der Entwurf einen Scrollbereich. Die Anfrage bleibt auch bei langer Eingabe, Projektangabe und Verbindungshinweis lesbar.

- [x] **Vorlesen bei parallelen Agentenaufträgen · v30.32.** Nach einem Abbruch oder einer zwischenzeitlichen anderen Anfrage liest der Sprachmodus die neue Antwort nicht automatisch vor und startet das Mikrofon nicht erneut.

- [x] **Kartenmessungen im Agenten · v30.31.** Auch beim direkten Aufruf von /agent landen Start, Ziel, Wegpunkte und Streckenlänge im Entwurf. Die Übernahme prüft das geöffnete Kartenfenster und die Textlänge.

- [x] **Google-Verbindungen im Agenten · v30.30.** Nach dem Schließen oder Wechseln des Bereichs kann eine alte Google-Anmeldung keine Verbindung mehr in einem neu geöffneten Dialog herstellen. Änderungen aus anderen Tabs aktualisieren die Liste.

- [x] **Suche im Agentenverlauf · v30.29.** Beim Ändern der Suchanfrage verschwinden alte Treffer sofort. Das Nachladen kann nach einem Fehler auf derselben Seite fortgesetzt werden. Die Suche findet auch großes ẞ.

- [x] **Zeitvorschläge für Ziele · v30.28.** Wochentag und Uhrzeit im vorhandenen Zieleditor prüfen. Wortteile wie „halbstündlich“ lösen keinen stündlichen Vorschlag mehr aus.

- [x] **Projektwechsel im KI-Agenten · v30.27.** Veraltete Projektlisten ignorieren und laufende Statusabfragen beim Wechsel abbrechen. Den angezeigten Bereich sofort an die Auswahl anpassen.

- [x] **Ausgeschlossene Werkzeuge und Projektquellen · v30.17.** Ausdrückliche Einschränkungen auch bei dauerhafter Freigabe und abweichenden Modellvorschlägen berücksichtigen.

- [x] **Ungespeicherte Eingaben im Agenten · v30.16.** Bei Fehlern im Dialog bleiben bearbeitete Ziele, Notizen und Freigaben zur Prüfung offen. Konflikte mit Änderungen aus anderen Tabs kenntlich machen.

- [x] **Bestätigungen in mehreren Tabs · v30.15.** Freigaben an die angezeigte Anfrage binden. Werkzeugdaten getrennt von Nemos Hinweisen anzeigen.

- [x] **Freigaben auf kleinen Bildschirmen · v30.14.** Die Auswahl gruppieren, den Bereich beim Zurücksetzen benennen und die Eingabe im Querformat kompakter darstellen.

- [x] **Projektchat beim Modellwechsel · v30.12.** Gültigkeit der Quelle auch vor einem Ersatzmodell und vor einer erneuten Anfrage mit geänderten Optionen prüfen. Unvollständige Denkblöcke auslassen.

- [x] **Verbindungsabbrüche im KI-Agenten · v30.11.** Vor dem erneuten Anstoßen eines unterbrochenen Arbeitsschritts den Serverstand abgleichen. Verbindungsprobleme im Agenten anzeigen.

- [x] **Bereinigung des früheren Chat-Modus · v30.10.** Die beiden alten lokalen Einträge auch beim direkten Agentenstart und nach Schreibvorgängen älterer Tabs entfernen.

- [x] **Beendete Projektchat-Aufträge · v30.9.** Alte Zeitüberschreitungen mit dem ursprünglichen Datum anzeigen und den letzten reinen Projektchat-Auftrag nach einer Zeitüberschreitung per Klick mit aktuellen Freigaben neu starten.

- [x] **Antwort nach einer Unterbrechung · v30.8.** Den geprüften Projektchatauszug für bis zu zwei automatische Wiederaufnahmen verwenden. Einmalige Freigaben bleiben auf denselben Auftrag beschränkt. Bei der Frage nach der neuesten HTML-Datei die jüngste passende Antwort mit zugehörigem CSS und JavaScript bevorzugen.

- [x] **Rückfragen und HTTP 410 · v30.5.** „Und?“ im Projektchat mit erneut geprüfter Lesefreigabe beantworten, gleichnamige Dateien nach Nachricht unterscheiden und bei HTTP 410 im selben Zeitbudget auf ein anderes Modell wechseln.

- [x] **Zugriff bei Modellstörungen · v30.4.** Kurze Zugriffsfragen direkt im Worker beantworten. Bei der Werkzeugwahl bis zu drei Modelle versuchen und bei Ausfällen für erkannte Projektchat-Aufträge die vorhandene Lesefreigabe prüfen.

- [x] **Erzeugten Code im Projektchat finden · v30.3.** Die Dateiübersicht über das Ordnersymbol neben der Modellauswahl öffnen. Beim Wechsel zum Agenten das Projekt übernehmen und den gewählten Chat mit Freigabestatus anzeigen. Erzeugte Codedateien im Chat erkennen und bei Antworten mit Dateinamen belegen. [Anleitung](README.md#code-aus-einem-projektchat-verwenden--v303)

- [x] **Projektchats lesen · v30.1.** Eigene Freigabe für Nachrichten und Code im geöffneten oder jüngsten synchronisierten Projektchat. Bei Rückfragen den Auszug auch bei leerer Werkzeugplanung berücksichtigen. Titel, Umfang und Kürzung am Ergebnis anzeigen. Für dauerhafte Ziele als eigene Quelle verfügbar.

- [x] **Antworten in längeren Projekten · v29.1.** Frühere Beiträge auch ab zehn Nachrichten für Aufträge mit vielen Suchbegriffen lesen. Angefangene Antworten bei gemeldetem Längenlimit bis zu zweimal fortsetzen. Markdown-Codeblöcke bis zum letzten Zeichen erhalten. [Anleitung](README.md#werkzeuge-ausprobieren-und-fehler-einordnen)

- [x] **Zuverlässigere Werkzeugaufrufe · v28.1.** Werkzeugdaten vor der Antwort speichern. Bei Modellwechseln die gespeicherten Ergebnisse nutzen. Fehler nach Phase unterscheiden und beim Ausfall der Antwort verfügbare öffentliche Ergebnisse und Karten anzeigen. [Beispiel Dresden–Leipzig](README.md#werkzeuge-ausprobieren-und-fehler-einordnen).
- [ ] Kombination aus Wetter, Verkehr, Websuche und Karte mit den echten Diensten im Projekt prüfen. Bei Fehlern Phase, Modell und Status erfassen.

- [x] **Ziele und Routinen · v28.0.** Projektarbeit über mehrere Läufe, Briefings und Beobachtungen. Eigener Arbeitsstand, feste Quellen, Rückfragen, Wiederaufnahme und Pause. [Beispiel und Bedienung](README.md#ein-ziel-über-wochen-verfolgen).
- [x] **Quellen und Kalender.** Gesonderte Lesezugriffe für Google Kalender, Gmail, Docs, Sheets, Slides und je einen Slack- und Teams-Kanal. Konflikthinweise mit Zeitvorschlag. Eigene Einzeltermine nur in einer getrennten Vorschau mit Bestätigung verschieben.
- [x] **Sprache und Ergebnisse.** Diktieren, unterbrechbares Browsergespräch ohne Werkzeuge, Vorlesen, Speichern und Teilen.
- [ ] Die [Praxistests](OFFENE_ARBEITEN.md#ki-agent) für echte Konten, Mikrofon und Push abschließen. Kosten und Häufigkeit über mehrere Wochen messen. Zeitzonenwechsel, Fehlalarme und verpasste Änderungen auswerten.
- [ ] Für eine spätere Erweiterung isolierte, länger laufende Cloud-Arbeitsbereiche mit Ressourcenlimits prüfen. Aktuell gibt es Worker-Aufträge und einen interaktiven Cloud-Browser. Telefonanrufe, Chatbots in Slack und Teams sowie ausgehende Nachrichten sind offen.

- [x] **Automatische Werkzeugwahl · v27.2.** Im Agentenchat nur das Ziel eingeben. Der Agent plant Werkzeuge, Plugins und Schrittzahl. Eigene Freigaben je Funktion und Bereich verwalten. Serveraktionen im Hintergrund ausführen und für lokale Schritte oder Konten auf den geöffneten Agenten warten.
- [ ] Folgeaufrufe für komplexe Recherchen prüfen. Derzeit werden pro Auftrag bis zu fünf verschiedene Werkzeuge vor dem Lesen fremder Inhalte eingeplant.

- [x] **Automatische Modellwahl · v27.1.** Je Schritt eines von sechs NVIDIA-Textmodellen passend zur Arbeitsart wählen, bei Ausfällen ein Ersatzmodell versuchen und das verwendete Modell im Verlauf anzeigen.
- [x] Eigener Eintrag neben Chats und Projekten mit [Anleitung](README.md#ki-agent--v291). Persönlicher Bereich und ein unabhängiger Verlauf je Projekt.
- [x] Aufträge im Hintergrund mit gespeicherten Zwischenergebnissen, begrenzter Schrittzahl und Stopp. Offene Freigaben blockieren die Ausführung.
- [x] Regelmäßige, abschaltbare Prüfungen auf offene Aufgaben und Fristen. Vorschläge als bearbeitbaren Entwurf anbieten. Neue Ergebnisse und Rückfragen in der Seitenleiste anzeigen.
- [x] Eigene, serverseitig geprüfte Regeln für Projektkontext, Websuche, Browser und den Versand lokal ausgewählter Textauszüge. Einmal, bis zum Einsatzende, dauerhaft oder gesperrt.
- [x] Langfristige Nutzung mit festen Vorgaben, bearbeitbarer Arbeitsnotiz, seitenweisem Verlauf, Stichwortsuche und automatischer Auswahl älterer Beiträge.
- [ ] Die Trefferqualität bei sehr langen Verläufen mit unterschiedlichen Begriffen für dasselbe Thema messen. Quellenbezüge der Arbeitsnotiz und eine Löschfunktion für einzelne Beiträge ergänzen.
- [x] Optionale Push-Hinweise pro Gerät für Rückfragen und fertige Agentenaufträge. Die Anmeldung ist von den Zeitplänen getrennt.

### Werkzeuge und Gedächtnis im Chat

- [x] **Automatische Auswahl im Chat.** Nemo wählt je nach Auftrag öffentliche Werkzeuge, Browser, verbundene Plugins, SSH-Leseabfragen und Subagenten. Für persönliche Daten öffnet er die vorhandenen Auswahl- und Anmeldedialoge.
- [x] **Langzeitgedächtnis · v25.0.** Bestätigte Vorlieben, Entscheidungen und Ziele nutzen, einsehen, korrigieren und löschen. Dateisuche separat schalten.
- [x] **Erinnerungsvorschläge · v25.1 und v27.1.** Neue und nach Freigabe frühere eigene Nachrichten auswerten. Nur nach Bestätigung speichern.
- [x] **Aus Chats · v27.1.** Frühere Nachrichten im Browser nach möglichen Erinnerungen durchsuchen, Quellen prüfen und wiederkehrende Wünsche erkennen. Passende Vorschläge im normalen Chat optional einschalten.
- [ ] **Weitere Werkzeuge und Anmeldungen.** Weitere Konten und mehrstufige Aufträge einbinden. Fehlende Anmeldungen nur über geschützte Dialoge anfordern. Zugangsdaten gehören weder in den Chat noch ins Modellgedächtnis.
- [ ] **Rollen und Rechte ausbauen.** Benutzerdefinierte Rollen sowie getrennte Lese- und Schreibrechte je Ordner und Konto ergänzen. Für Hintergrundaufträge müssen Berechtigungen auch serverseitig verbindlich sein. Subagenten dürfen keine weitergehenden Rechte bekommen.
- [ ] **Weitere Freigaben und Übergaben.** Bei neuen schreibenden Diensten vor riskanten oder unwiderruflichen Aktionen Ziel, Daten und Folgen anzeigen. Zahlungen, externe E-Mails und unwiderrufliche Änderungen erfordern jedes Mal eine ausdrückliche Bestätigung. Eine Vorliebe allein erteilt keine Berechtigung.
- [ ] **Weitere Prüfungen.** Code in einer isolierten Umgebung testen, Berechnungen unabhängig nachrechnen und verbleibende Unsicherheiten sichtbar machen. Proaktive Vorschläge für unstrukturierte Projektverläufe und Benachrichtigungen bei geschlossenem Chat ausbauen.

### Bedienung

- [x] **v25.6** · Eigener Tab **Aussehen** mit Hell, Dunkel und System, sofortiger Vorschau und lokaler Speicherung.
- [x] **v25.5** · Allgemeines und modellspezifisches Wartelimit direkt unter der Modell-ID einstellen.
- [x] **v25.4** · Einheitliche Hinweise und Bestätigungen in Chat, Plugins, Einstellungen und Aufgabenplanung. Lange Meldungen lassen sich auf kleinen Bildschirmen scrollen. Nach dem Schließen kehrt der Fokus zum vorherigen Dialog oder zum betroffenen Eingabefeld zurück.

### Cloud-Browser

- [x] **v25.3** · Cloudflare-Limits unterscheiden, kurze Startsperren automatisch abwarten und das bestätigte Tageslimit mit Ortszeit anzeigen.
- [x] **v25.2** · Unvollständige Kimi-Antworten erkennen und denselben Browserschritt einmal neu anfragen.
- [x] **v24.0** · [Interaktiver Cloud-Browser](#interaktiver-cloud-browser--v240) mit separater Sitzung, Seitenansicht, KI-Navigation, manueller Live-Übernahme, Pause und einmaligen Freigaben.
- [x] **v24.2** · Geänderte Seiten automatisch neu prüfen und für Links oder Formulare im Hauptdokument scrollen.
- [x] **v24.1** · [Cloud-Browser im Chat](#cloud-browser-im-chat--v241) mit automatischer Bedienung, Vorschau und widerrufbaren Freigaben für Anmeldungen, private Angaben und Uploads.

### Coding-Tab

- [x] **v32.0** · Eigener Tab mit projektgetrennten Entwürfen, Übergabe vom Agentenziel, Codeprüfung und Rückbericht. Der Agent-Modus erstellt einen Vorschlag pro Auftrag. Weiterarbeit und Anwendung erfordern eine Entscheidung.
- [ ] Einen eigenen Arbeitsbereich für Softwareprojekte anbieten. Dort kann die KI den freigegebenen Projektstand erfassen, Arbeitsschritte planen, mehrere Dateien bearbeiten, Tests in einer isolierten Entwicklungsumgebung ausführen und Fehler beheben. Änderungen und Prüfergebnisse sollen vor der Übernahme nachvollziehbar sein.
- [ ] Eine optionale Anbindung an Visual Studio Code prüfen. Der Coding-Tab erhält dadurch keinen allgemeinen Zugriff auf den Nutzer-PC.

### Ereignis-Trigger und Hintergrundaufträge

- [ ] Die vorhandenen Zeitpläne für wiederkehrende Aufträge ergänzen, etwa für ein morgendliches Briefing. Zusätzlich sollen neue E-Mails, Kalenderänderungen und Webhooks automatisch passende Aufträge starten können.
- [ ] Pro Auslöser Quelle, Bedingungen, Auftrag und erlaubte Aktionen festlegen. Bei fehlender Freigabe pausiert der Auftrag und benachrichtigt den Nutzer. Ein eingehendes Ereignis erteilt selbst keine Berechtigung.

### Dauerhafte Freigabe lokaler Ordner

- [ ] Nutzer wählen einzelne Geräteordner aus und können die Freigabe jederzeit widerrufen. Nur diese Ordner bleiben für die KI erreichbar. Andere Ordner dürfen weder sichtbar noch zugänglich sein, auch über Verknüpfungen. Lese- und Schreibrechte werden je freigegebenem Ordner getrennt vergeben.

### Terminal-Sandbox auf dem eigenen PC

**Gesperrt bis zur ausdrücklichen Genehmigung der Implementierung durch den Nutzer.** Der Eintrag in der Roadmap ist keine Genehmigung.

- [ ] Erst nach dieser Freigabe eine abgeschottete Sandbox für fest definierte, rein lesende Terminalabfragen konzipieren und umsetzen. Zugriff nur im freigegebenen Bereich. Keine Änderungen oder Löschungen, keine Installationen, keine beliebigen Befehle und kein Start von Programmen oder Skripten. Auch eine Schreibfreigabe für einen Ordner hebt diese Grenzen nicht auf.

### Wetter- und Verkehrs-APIs

- [x] **v23.0** · Wettervorhersagen und aktuelle Verkehrsdaten für gewählte Orte, Strecken und Zeiten abrufen. Quelle und Datenstand anzeigen. Die Ergebnisse sollen auch für Briefings und Erinnerungen verfügbar sein.

### Text-to-Speech

- [x] **v23.0** · Lange Antworten und Wetter- und Verkehrsberichte abschnittsweise vorlesen, Stimme und Tempo wählen, pausieren und fortsetzen. Die mobile Bedienung ist mit Touch-Simulation geprüft. Der Nutzer hat die KI-Stimmen im Praxistest bestätigt. Plattformübergreifende Tests sind separat erfasst.
- [x] **v23.1** · [Deutsche KI-Stimmen mit Hörprobe](#ki-stimmen--v231) für Antworten und Berichte.
- [x] **v23.2** · [Lokal oder Cloud](#lokal-oder-cloud--v232) bei der Stimm- und Modellauswahl anzeigen. Vor dem Wetter- oder Verkehrsabruf erklären, wer welche Angaben erhält.
- [x] **v23.3** · [Stimmenauswahl](#stimmenauswahl--v233) mit Suche, Gruppen und Hörproben für KI- und Browserstimmen in Chat, Bericht und Player.
- [x] **v23.4** · [Vorlesehinweis](#vorlesehinweis--v234) mit Ausblendoption und eigener Tab für Stimmen in den Einstellungen.
- [x] **v23.5** · [Tools](#tools--v235) als eigener Tab mit Schaltern für automatische Tool-Aufrufe und SSH sowie einem zweiten Zugang zur SSH-Verwaltung.
- [x] **v23.6** · [Bilderzeugung und Eingabefeld](#bilderzeugung-und-eingabefeld--v236) mit FLUX.1 Schnell auf Cloudflare Workers AI und breiterer Texteingabe.
- [x] **v23.7** · [Kompakte Eingabezeile](#kompakte-eingabezeile--v237) mit Tacho, Mikrofon und Sendepfeil.
- [x] **v23.8** · [Textantworten bei geschlossenem Tab](#textantworten-bei-geschlossenem-tab--v238) nach dem normalen Senden auf dem Server weiterverarbeiten und im selben Chat abrufen.
- [x] **v23.9** · [Werkzeugaufrufe und Teilantworten im Hintergrund](#werkzeugaufrufe-und-teilantworten-im-hintergrund--v239) speichern und bei überlasteten Modellen erneut anfragen.
- [x] **v23.10** · [Projekt- und Chatzugriff pro Aufgabe](#projekt--und-chatzugriff-pro-aufgabe--v2310) ein- und ausschalten und die Quelle auswählen.
- [x] **v23.11** · Vier weitere NVIDIA-Modelle und eigene Chat-APIs.
- [x] **v23.12** · [Plugins und SSH](#plugins-und-ssh--v2312) getrennt schalten und im Chat automatisch auswählen lassen.

### Passwortmanager für Chat und KI-Agent

**v29.0** bringt den [lokalen Passwortmanager](README.md#passwortmanager--v290) unter **Einstellungen → Tools**. Der Cloud-Browser im Chat und über Plus kann nach Freigabe einen passenden Zugang verwenden. Der KI-Agent verwendet einen Zugang nur für den einzeln bestätigten Schritt.

- [x] Zugangsdaten geschützt speichern und denselben Eintrag in mehreren Chats verwenden können. **Jeder Chat braucht vor der ersten Nutzung eines Eintrags eine eigene ausdrückliche Freigabe.** Das gilt auch für abgezweigte Chats. Eine gemerkte Regel darf diese Rückfrage nicht überspringen.
- [x] Konto, Zieldienst und Zweck anzeigen. Nutzer können eine einzelne Nutzung oder die Nutzung im aktuellen Chat erlauben, ablehnen und Freigaben widerrufen. Die Anmeldung erfolgt ohne Offenlegung des Passworts gegenüber dem Modell.

### Cloudflare-Hosting

- [ ] Ein Werkzeug zur Bereitstellung von Websites auf Cloudflare ergänzen. Vor dem Veröffentlichen Konto, Zielprojekt, Dateien und Änderungen anzeigen. Erst nach Freigabe hochladen und danach Adresse und Status der Website anzeigen. Die vorhandene Dokumentationssuche bleibt separat verfügbar.

Umgesetzt sind das [Teilen einzelner Chats in v20.0](#einzelne-chats-per-link-teilen--v200), die [Bildanalyse für Fotos und Screenshots in v21.0](#fotos-und-screenshots-lesen--v210) und die [Anmeldung in v22.0](#anmeldung-und-passkeys--v220). Die offenen Praxistests stehen in der [Testliste](OFFENE_ARBEITEN.md).

## Versionierung

Ab jetzt gibt es für Nutzer genau zwei Versionsbestandteile **X.Y**. Bereits veröffentlichte Versionsnummern bleiben in der Historie erhalten.

- **X** steigt bei einem großen Update mit einem neuen Funktionsbereich. **Y** startet dann bei **0**.
- **Y** steigt pro veröffentlichtem Update mit Fehlerbehebungen, Verbesserungen oder kleineren Unterfunktionen. Mehrere Testschritte für denselben Ausbau bleiben innerhalb derselben Hauptversion. Auch reine Fehlerkorrekturen erhalten keine dritte Zahl.
- Änderungen nur an der Roadmap, Dokumentation oder Testliste lassen die App-Version unverändert.

Die SSH-Erweiterung folgte als **v19.7** auf **v19.6**. Die Chatfreigaben kamen mit **v20.0**, die erweiterte Bildanalyse mit **v21.0**. Die neue Anmeldung mit Passkeys ist **v22.0**. Die Umstellung der Routen auf Hono folgte als **v22.1**. Wetter, Verkehr und Vorlesen kamen mit **v23.0**. Die KI-Stimmen folgten mit **v23.1**. **v23.2** zeigt die Verarbeitungsorte und Empfänger an. **v23.3** ergänzt die durchsuchbare Stimmenauswahl. **v23.4** verschiebt sie in die Einstellungen. **v23.5** ergänzt den Tab Tools. **v23.6** wechselt den Bilddienst und verbreitert das Eingabefeld. **v23.7** zentriert die Eingabezeile und fasst die Bedienelemente rechts als Symbole zusammen. **v23.8** lässt normale Textantworten bei geschlossenem Tab weiterlaufen. **v23.9** ergänzt automatische Werkzeugaufrufe, Zwischenstände und Wiederholungen bei überlasteten Modellen. **v23.10** ergänzt die Quellenauswahl je Zeitplan. **v23.11** ergänzt vier NVIDIA-Modelle und eigene Chat-APIs. **v23.12** trennt die automatische Auswahl von Tools, Plugins und SSH. **v24.0** führt den interaktiven Cloud-Browser ein. **v24.1** integriert ihn mit Vorschau und Freigaben in den Chat. **v24.2** aktualisiert veraltete Ansichten automatisch und meldet dem Modell, in welche Richtung es scrollen kann. **v25.0** ergänzt das Langzeitgedächtnis und den Zugriff auf Dateien aus anderen Chats. **v25.1** ergänzt lokale Erinnerungsvorschläge. **v25.2** verbessert die Browsersteuerung mit Kimi K3.1 Pro. **v25.3** behandelt Cloudflare-Browserlimits direkt in Nemo. **v25.4** vereinheitlicht Hinweise und Bestätigungen im Nemo-Design. **v25.5** verschiebt das Wartelimit zu den Modelleinstellungen. **v25.6** ergänzt den Tab Aussehen. **v27.0** ergänzt den eigenständigen KI-Agenten mit Langzeitkontext, Projektarbeit und regelmäßigen Hintergrundprüfungen. **v27.1** ergänzt die Modellwahl je Schritt und die Suche nach Erinnerungen in älteren Chats. **v27.2** ergänzt die automatische Werkzeugwahl. **v28.0** führt dauerhafte Ziele, freigegebene Hintergrundquellen, Push-Hinweise und Sprachgespräche ein. **v28.1** trennt den Werkzeugabruf von der abschließenden Antwort. **v29.0** ergänzt den verschlüsselten Passwortmanager mit Freigabe je Chat. **v29.1** korrigiert die Suche in älteren Agentenbeiträgen und ergänzt die automatische Fortsetzung langer Antworten.

## Eingabe und Hinweise · v9.6

Im Plus-Menü stehen Symbole neben Datei, Websuche und Bild. Während einer Chatantwort lässt sich ein Texthinweis ergänzen. Er geht mit dem nächsten Modellaufruf in die Bearbeitung ein. Ist die laufende Textantwort bereits fertig, setzt Nemo sie bei Bedarf mit dem Hinweis fort. Stopp ist eine eigene Schaltfläche. Bei einer direkt gestarteten Bilderzeugung bleibt das Eingabefeld für den nächsten Entwurf verfügbar.

## Eingabefeld und Werkzeugwahl · v9.7

Im Nachrichtenfeld zeigt ein Stift die normale Eingabe an. Bei einem Anhang oder einer manuellen Werkzeugwahl erscheint das passende Symbol. Manuelle Websuche und Bildgenerierung gelten jeweils für die gesendete Nachricht. Der nächste Entwurf beginnt wieder mit normaler Werkzeugwahl. Nemo kann im Chat weiterhin selbst Werkzeuge aufrufen.

## Wiederkehrende Aufgaben

| Testpaket | Was sich ausprobieren lassen soll |
|---|---|
| Zeitplan als Entwurf speichern · v9.7 | Auftrag in eigenen Worten beschreiben. Die KI erfasst Aufgabe, Wiederholung und Uhrzeit. Die Uhrzeit lässt sich auch direkt auswählen und korrigieren. Bei „abends“ fragt Nemo nach einer genauen Uhrzeit. Vor dem Speichern sind Auftrag, Uhrzeit und Zeitzone sichtbar. |
| Automatische Ausführung · v9.8 | Im Zeitplan „Automatisch ausführen“ einschalten und speichern. Die Übersicht zeigt den nächsten Termin in der gewählten Zeitzone. Nemo bearbeitet den Auftrag serverseitig und kann dafür das Web durchsuchen. Unter „Ergebnisse“ stehen Antworten, Webquellen und der Ausführungsstatus. Zum Pausieren die Option ausschalten und speichern. |
| Browser-Benachrichtigungen · v9.9 | Unter „Geplante Aufgaben“ Benachrichtigungen für dieses Gerät einschalten. Eine fertige Aufgabe löst auch bei geschlossenem Tab eine Mitteilung aus. Antippen öffnet die zugehörige Antwort. Das Gerät lässt sich dort wieder abmelden. |

## Dateivorschau und Chatliste · v9.10

Anhang vor dem Senden oder in der Nachricht anklicken. PDFs lassen sich durchblättern, Bilder vergrößern und Audio- und Videodateien abspielen. Die Schaltfläche „Vorschau“ öffnet unterstützte Python-Ausgabedateien, „Seitenvorschau“ öffnet eine HTML-Vorschau rechts. Auf dem Desktop lassen sich die Trennlinien ziehen oder mit den Pfeiltasten verschieben. Das Menü links blendet die Chatliste ein und aus. Auf kleinen Bildschirmen erhält die Vorschau den ganzen Bildschirm.

## Office-Vorschau · v9.11

Excel-Arbeitsblätter wechseln, Word-Dokumente lesen und PowerPoint-Folien durchblättern. Die Dateivorschau öffnet lokale Anhänge und von Python erstellte Dateien im Chat. Sie unterstützt XLSX, DOCX und PPTX sowie die älteren Office-Formate XLS, DOC und PPT. Der Browser lädt die Anzeige erst beim Öffnen einer Office-Datei.

## Projekte und gemeinsamer Kontext · v9.12

„Neues Projekt“ legt einen Projekteintrag mit Namen und gemeinsamen Fakten an. Über das Plus am Projektnamen beginnt ein Projektchat. Bestehende Chats lassen sich unter „Chat verwalten“ zuordnen oder herausnehmen. Verzweigungen übernehmen die Projektzuordnung. Die Projektübersicht öffnet sich über den Namen in der Chatliste oder im Chatkopf. Optional kann Nemo kurze Auszüge aus den drei zuletzt aktiven anderen Projektchats als Hintergrund für Antworten verwenden.

## Projektdateien und Galerie · v9.13

„Dateien hinzufügen“ in der Projektübersicht speichert Fotos und Dateien für alle Projektchats. Nemo erhält Dateinamen und Textauszüge. Bei Fragen zu Bildern oder Nennung des Dateinamens kann es bis zu zwei Vorschaubilder verwenden. Python liest die Originale unter `projekt/Dateiname`. Je Projekt stehen 32 MiB für bis zu 32 Dateien mit höchstens 8 MiB pro Datei zur Verfügung.

„Aus den Projektchats“ sammelt die Anhänge, generierten Bilder, HTML-/SVG-Codeblöcke und Python-Ausgaben der zugehörigen Chats. Neue Python-Ausgaben werden im Chat auf dem Gerät gespeichert. Fehlt bei älteren oder synchronisierten Ausgaben das Original, zeigt die Übersicht den verfügbaren Namen oder Textauszug.

## Modellauswahl im Chat · v9.14

Oben im Chat lässt sich zwischen Nemotron 3 Ultra, Nemotron 3.5 Super VL, Kimi K3.1 Pro, Mistral Large 4, Qwen4 35B, MiniMax M3.1 Flash, GLM-5.3 Flash, einer eigenen NVIDIA-Modell-ID und gespeicherten API-Modellen wechseln. Die Auswahl wird auf diesem Gerät gespeichert und gilt ab der nächsten Antwort. Mit Kimi laufen Text- und Bildfragen über `moonshotai/kimi-k3.1-pro`. Für Kimi stehen die Denkstufen Niedrig, Mittel und Hoch zur Verfügung.

## PDFs im Projektchat · v9.14.2

Unter dem Chatkopf lassen sich Projektdateien direkt öffnen. Beim Antworten liest Nemo passende PDFs aus den gespeicherten Originalen. Textauszüge enthalten Seitenangaben. Für lange Dokumente wertet Nemo ohne Seitenangabe eine Auswahl von Seiten aus. Eine Frage wie „Was steht auf Seite 25?“ berücksichtigt die genannte Seite direkt. Bei Scans können bis zu zwei Seitenbilder mitgegeben werden. Sind mehrere PDFs im Projekt, lässt sich die Datei mit ihrem Namen oder durch Öffnen ihrer Vorschau auswählen.

## Geplante Weiterarbeit im Projekt · v9.15

In der Projektübersicht führt „Aufgabe planen“ zum Zeitplaner für dieses Projekt. Nach Auswahl von Wochentagen und Uhrzeit startet „Automatisch ausführen“ die regelmäßige Bearbeitung. Ein Klick auf einen gespeicherten Auftrag in der Projektübersicht öffnet seine Ergebnisse. „Zeitpläne verwalten“ erlaubt Bearbeiten, Pausieren und Löschen.

Mit dem Projekt als freigegebener Quelle nutzt ein Lauf die aktuellen Projektfakten, Dateinamen und vorhandenen Textauszüge. Bei aktivierter Chatfreigabe kommen kurze Beiträge aus synchronisierten Projektchats hinzu. Das letzte erfolgreiche Ergebnis desselben Auftrags kann in den nächsten Lauf einfließen. Die Projektchats erhalten Auszüge aus den drei jüngsten erfolgreichen Projektläufen. Beim Auflösen eines Projekts werden seine Zeitpläne pausiert. Frühere Ergebnisse bleiben in der allgemeinen Aufgabenübersicht verfügbar.

## Automatische Werkzeugwahl bei Bildanhängen und ausgeschaltetem Denken · v9.16

Bei eingeschalteter automatischer Werkzeugnutzung kann eine Chatantwort auch mit Foto oder ausgeschaltetem Denkmodus die Websuche und Bilderzeugung verwenden. Die Websuche setzt einen eingerichteten Suchdienst voraus. Lehnt ein Modell die Werkzeugparameter ab, kann dasselbe Modell zwischen einer direkten Antwort, einer Websuche und einem neuen Bild wählen. Suchergebnisse und erzeugte Bilder erscheinen wie bisher im Chat. Das eingestellte Wartelimit gilt auch für die separate Modellentscheidung.

## Subagenten für geplante Aufgaben · v9.17

Im Zeitplan lässt sich „Subagenten bei Bedarf einsetzen“ einschalten. Einfache Aufträge kann Nemo direkt beantworten. Für einen umfangreichen Auftrag kann es zwei bis drei voneinander unabhängige Teilaufträge festlegen. Diese werden parallel vom Modell bearbeitet und können jeweils eine Websuche verwenden. Projektzeitpläne geben ihren freigegebenen Projektkontext mit.

Unter „Ergebnisse“ stehen die gemeinsame Antwort sowie die einzelnen Teilaufträge mit Status, Beitrag und Quellen. „Aktualisieren“ zeigt den Zwischenstand. Bei einem Wiederholungsversuch werden gespeicherte erfolgreiche Teilbeiträge weiterverwendet.

## Sofortaufträge mit Subagenten im Chat · v9.18

Bei eingeschalteter automatischer Werkzeugwahl kann Nemo einen sehr komplexen Auftrag direkt im normalen Chat und im Projektchat an zwei oder drei Subagenten verteilen. Sie arbeiten im geöffneten Tab parallel mit dem gewählten Chatmodell und dem Gesprächskontext. Bei Bedarf ist eine öffentliche Websuche möglich. Im Chat lassen sich Status und Teilbeiträge öffnen. Nemo verwendet die Beiträge für die abschließende Antwort. „Stopp“ beendet die laufenden Teilaufträge.

Ein Projektlink aus dem Aufgabenplaner öffnet die Projektübersicht einmalig. Beim Neuladen startet die Chatseite mit einem leeren Chat.

## Direkter Start klarer Teilaufträge · v9.18.1

Bei aktivierter automatischer Werkzeugnutzung kann der Chat ausdrücklich formulierte Teilaufträge direkt starten. Zum Beispiel können die Recherche zu Veranstaltungsorten und die Ausarbeitung eines Workshopplans parallel beginnen. Das funktioniert auch mit ausgeschaltetem Denken. Bei weniger eindeutig gegliederten Aufträgen entscheidet weiterhin das Modell über die Aufteilung.

Das Wartelimit gilt für den Beginn jedes Modellaufrufs. Die Fehlermeldung unterscheidet, ob der Browser auf Antwortheader, den ersten Modellinhalt oder einen Wiederholungsversuch gewartet hat. Scheitern alle Teilaufträge, zeigt der Chat die Fehler an und beendet den Versuch.

## Microsoft Learn als MCP-Erweiterung · v9.19

Im Plus-Menü durchsucht „Microsoft Learn“ die offizielle Dokumentation für die nächste Nachricht. Der Chat zeigt die Suchfrage und die gefundenen Quellen an. Für die manuelle Suche gehen bis zu 400 Zeichen der Nachricht an Microsoft. Im automatischen Modus kann das Modell eine kurze öffentliche Suchfrage formulieren. Die Dokumentationssuche benötigt keinen separaten API-Schlüssel.

### v9.19.1

Der Worker aktiviert `fetch_redirect_error`, damit Cloudflare den von der Microsoft-Learn-Erweiterung verwendeten Redirect-Modus akzeptiert.

## Kartensuche · v10.0

Über **Plus → Kartensuche** sucht eine Nachricht direkt nach einem Ortsnamen oder einer Adresse. Photon liefert bis zu fünf Treffer aus OpenStreetMap. Ein Klick auf einen Treffer öffnet eine verschiebbare, zoombare Karte in der vorhandenen Seitenvorschau. Die Treffer bleiben im Chat für Rückfragen verfügbar.

Im normalen Chat kann das Modell bei eingeschalteter automatischer Werkzeugwahl selbst eine Ortsanfrage stellen. Die Kartenansicht lädt beim Öffnen eines Treffers.

## Browser-Recherche · v11.0

Über **Plus → Browser-Recherche** lassen sich ein oder zwei HTTPS-Links zusammen mit einer Frage senden. Der Cloudflare-Browser liest die Seiten nacheinander. Im Chat steht bei jedem Link der gelesene Auszug oder der Grund, weshalb der Abruf gescheitert ist. Nemo kann die Inhalte mit nummerierten Quellen vergleichen und bei Rückfragen auf die letzte Browser-Recherche zurückgreifen.

Diese erste Version unterstützt Artikel der deutschen und englischen Wikipedia, MDN, Microsoft Learn und Produktseiten von Geizhals.de und Idealo.de. Bei eingeschalteter automatischer Werkzeugwahl kann das Modell den Browser auch für Links in einer normalen Nachricht verwenden. Weitere Schritte sind die Bedienung interaktiver Seiten mit Maus und Tastatur und die SSH-Anbindung.

### v11.0.1

Das eingestellte Wartelimit gilt bis zur ersten Modellausgabe. Während einer laufenden Ausgabe zeigt der Chat Pausen ab fünf Sekunden an. Nach 60 Sekunden ohne weiteren Denktext, Antworttext oder Werkzeugdaten beendet er den blockierten Modellaufruf. Ein Abschlusssignal des Modells verarbeitet der Chat sofort.

Liefert Kimi nur Denktext und beendet sich oder bleibt hängen, versucht der Chat es einmal mit niedrigem Denkaufwand. Vorhandene Werkzeugergebnisse bleiben im Gespräch. Bei HTTP 503 berücksichtigt der Chat die vom Dienst angegebene Wartezeit und das verbleibende Zeitbudget. Nach „Neu generieren“ kann eine neue Fehlermeldung die alte ersetzen, wenn der vorherige Versuch kein nutzbares Ergebnis hatte.

### v11.0.2

Bricht die Übertragung nach einem Teil der Antwort ab, versucht Nemo einmal, beim vorhandenen Text weiterzuschreiben. Das Modell erhält die bisherige Ausgabe und wiederholt beim Anschluss deren letzte Zeichen. Nemo fügt nur den anschließenden Text an. Bleibt der Versuch erfolglos, lässt sich die Teilantwort über **Antwort fortsetzen** wieder aufnehmen. Das gilt auch für gespeicherte Teilantworten mit dem Verbindungsfehler aus v11.0.1. Die Fortsetzung verwendet das bisherige Modell und führt keine Werkzeuge erneut aus.

### Interaktive Wikipedia-Suche · v11.1

Über **Plus → Wikipedia-Suche** nimmt Nemo in der ersten Zeile einen Suchbegriff an. Weitere Zeilen gehören zur Frage im Chat. Der Browser bedient das deutsche Wikipedia-Suchformular per Tastatur, öffnet den ersten Artikeltreffer per Mausklick und liefert einen Auszug mit Quellenlink. Im Chat lassen sich die ausgeführten Schritte aufklappen. Bei eingeschalteter automatischer Werkzeugwahl kann das Modell dieselbe Recherche aus einer normalen Nachricht heraus starten.

### Preisvergleich per Produktname · v11.2

**Plus → Preisvergleich** sucht über die eingerichtete Tavily-Websuche je eine Produktseite von Geizhals.de und idealo.de. In die erste Zeile gehört das Produkt mit möglichst genauer Variante. Weitere Zeilen können die Vergleichsfrage enthalten. Der Recherchebrowser liest die gefundenen Seiten. Pro Portal zeigt der Chat den Auszug und den Abrufzeitpunkt oder den Grund für den fehlenden Abruf. Bei eingeschalteter automatischer Werkzeugwahl und verfügbarer Websuche kann das Modell den Preisvergleich auch im normalen Chat nutzen.

### v11.2.1

Bei HTTP 429 berücksichtigt der Preisvergleich die von Cloudflare angegebene Wartezeit. Bei einer kurzen Sperre (bis 15 Sekunden) versucht er den direkten Abruf des betroffenen Portals einmal erneut. Meldet Cloudflare ein Tageslimit, entfällt der zweite Versuch. Ohne Zeitangabe wartet Nemo für den einen Versuch zehn Sekunden.

Bleibt der Browser begrenzt, kann Nemo den von Tavily mitgelieferten Seitentext desselben Produkt-Treffers verwenden. Ist nur der Suchtreffer verfügbar, erscheint er als Hinweis. Quellenansicht und Modellkontext unterscheiden diesen Datenstand von einem direkten Seitenabruf. Ein bereits gelesenes Portal bleibt im Vergleich erhalten.

### Zwei Orte auf einer Karte · v11.3

**Plus → Kartensuche** versteht zwei Ortsnamen mit einem Pfeil dazwischen, etwa `Semperoper Dresden → Frauenkirche Dresden`. Der Chat zeigt für A und B den gewählten Photon-Treffer mit Adresse und Quellenlink. Aus beiden Kartenpunkten berechnet Nemo die ungefähre Luftlinie. Die Seitenvorschau zeigt beide Markierungen gemeinsam und lässt sich verschieben und zoomen. Mit „Beide Orte zeigen“ passt sie den Ausschnitt wieder an. Fehlt ein Ort, bleibt der vorhandene Treffer sichtbar. Im normalen Chat steht der Vergleich bei eingeschalteter automatischer Werkzeugwahl ebenfalls zur Verfügung.

## Dokumentations-Plugins · v12.0

**Plus → Cloudflare Docs** durchsucht die offizielle Cloudflare-Dokumentation über den öffentlichen MCP-Server. Nemo sendet bei manueller Wahl die ersten 400 Zeichen der Nachricht als Suchfrage und zeigt bis zu fünf Dokumentationsseiten mit Quellenlinks an. Die Auswahl gilt für eine Nachricht. Bei eingeschalteter automatischer Werkzeugwahl kann Nemo selbst eine kurze Suchfrage für Cloudflare Docs formulieren. Microsoft Learn bleibt im selben Menü verfügbar.

Zum Ausprobieren: „Wie löse ich mit einem Cron Trigger einmal täglich einen Cloudflare Worker aus? Zeige mir ein Beispiel aus der offiziellen Dokumentation.“

## Eigene Rechner über SSH · v13.0

Der [virtuelle Desktop über SSH](cloud-computer/README.md#einrichtung-über-ssh) verwendet den Befehlscode. Eine reine Statuskopplung, die Freigabe einer Chat-Aktion oder „Administration“ allein geben keinen Bildschirm frei.

**Plus → SSH-Rechner** koppelt einen Rechner pro Nemo-Installation. Ein lokaler Python-Helfer ruft Betriebssystem, Kernel-/Systemversion, Architektur und logische CPU-Anzahl per OpenSSH ab und sendet den Bericht über HTTPS an Nemo. Der Helfer läuft unter Windows, macOS oder Linux mit Python 3 und einem eingerichteten SSH-Schlüsselzugang. Ziele sind Linux, macOS und Windows mit OpenSSH und PowerShell. Der SSH-Schlüssel bleibt lokal. D1 speichert den letzten Bericht, seinen Empfangszeitpunkt und einen Hash des separaten Schreibcodes. Der Code lässt sich im erstellenden Tab erneut kopieren. Geht er verloren, kann die Kopplung getrennt und neu erstellt werden.

Im Dialog stehen der Download und die Befehle für einen einzelnen Abruf oder regelmäßige Berichte mit `--watch 60`. „Aktualisieren“ liest den zuletzt empfangenen Bericht. „Status an Nachricht anhängen“ übernimmt ihn als Textdatei in den aktuellen Entwurf. „Verbindung trennen“ widerruft den Schreibcode und löscht den gespeicherten Bericht. Bereits an Chats angehängte Kopien gehören zum jeweiligen Verlauf.

## DeepWiki für öffentliche GitHub-Repositories · v13.1

**Plus → DeepWiki** liest die Themenübersicht eines von DeepWiki erfassten öffentlichen GitHub-Repositories. In die erste Zeile gehört `Besitzer/Repository` oder der HTTPS-Link zur GitHub-Projektstartseite. In den folgenden Zeilen kann eine öffentliche Frage mit bis zu 400 Zeichen stehen. Mit Frage ruft Nemo die Antwort aus dem Projektwiki ab. Der aufklappbare Suchschritt zeigt den verwendeten Auszug und den Link zum Wiki.

Bei eingeschalteter automatischer Werkzeugwahl kann Nemo DeepWiki für einen einzelnen GitHub-Repositorylink in der aktuellen Nachricht verwenden. Der externe Dienst erhält den Repository-Namen und die Suchfrage. Die Inhalte beziehen sich auf den Index von DeepWiki.

### Programmaufträge aus dem Chat · v13.2

In **Plus → SSH-Rechner** lässt sich für eine bestehende Kopplung ein eigener Befehlszugang aktivieren oder widerrufen. Den aktualisierten Python-Helfer mit dem bisherigen SSH-Ziel und `--jobs` starten und seinen Befehlscode einfügen. Für ein Windows-Ziel kommt `--windows` hinzu. Mit `--python python` oder `--python python3` lässt sich ein anderer installierter Interpreter auswählen.

**Auftrag im Chat schreiben** verwendet den SSH-Rechner für eine Nachricht. Bei eingeschalteter automatischer Werkzeugwahl kann Nemo einen ausdrücklich an SSH gerichteten Auftrag auch im normalen Chat bearbeiten. Der Helfer startet die gewählte Aktion per OpenSSH auf dem lokal eingestellten Ziel. Nemo erhält Exitcode, Standardausgabe und Fehlerausgabe. Der aufklappbare Schritt zeigt die übermittelte Eingabe und das Ergebnis. Ein offline gemeldeter Helfer wird im Chat angezeigt.

Verfügbar sind numerische Python-3-Ausdrücke mit Grundrechenarten und ausgewählten mathematischen Funktionen, Markdown-zu-Klartext mit Pandoc und Versionsabfragen für Python, Git, Node.js und FFmpeg. Der Helfer muss während des Auftrags laufen. Stopp beendet das Warten und fordert den Abbruch eines ausstehenden Auftrags an. Eine bereits gestartete SSH-Ausführung kann bis zum lokalen Zeitlimit weiterlaufen.

### Eigene SSH-Programme · v13.3

Im Dialog **Plus → SSH-Rechner → Eigene Programme einrichten** stehen Beispieldateien für ein Windows- und ein Linux-/macOS-Ziel bereit. Der Eintrag `zeitzone` fragt die lokale Zeitzone ab. Bis zu zwölf Einträge geben Namen, Beschreibungen, absolute Programmpfade und feste Argumente an. Der aktualisierte Helfer liest die JSON-Datei beim Start mit `--jobs --programme nemo-programme.json`. Auf dem Ziel wird der im Helfer gewählte Python-3-Interpreter zum Starten der Programme verwendet.

Nemo erhält die Namen und Beschreibungen der angebotenen Aktionen. Pfade und Argumente kommen aus der lokalen Datei. Bei jedem eigenen Programm zeigt der Helfer die tatsächlichen Argumente im Terminal und wartet bis zu 30 Sekunden auf den angezeigten Bestätigungscode. Nach der Freigabe prüft er, ob der konkrete Auftrag noch aktiv ist. Die Ausgabe und der Exitcode erscheinen im Chat.

## Einmalige Hintergrundaufträge aus dem Chat · v14.0

**Plus → Im Hintergrund bearbeiten** erstellt aus der nächsten Nachricht einen einzelnen Text- oder Rechercheauftrag. Nach der Speicherbestätigung darf der Tab geschlossen werden. Der Server übernimmt die Ausführung über die bestehende minütliche Aufgabenwarteschlange. Das Aufgabenmodell entscheidet, ob es Webquellen oder zwei bis drei Teilbeiträge braucht.

Als Gesprächskontext erhält der Auftrag bis zu sechs vorherige Textnachrichten mit jeweils bis zu 1000 Zeichen. Bei Projektchats nutzt er zusätzlich den gespeicherten Projektkontext mit Fakten und verfügbaren Dateiauszügen. Der Link im Chat und **Geplante Aufgaben → Einmalige Hintergrundaufträge** führen zu Status, Teilbeiträgen, Quellen und Ergebnis. Die offene Ergebnisansicht aktualisiert sich während der Bearbeitung. Bereits aktivierte Gerätebenachrichtigungen gelten auch für diese Aufträge.

### Hintergrundaufträge direkt im Gespräch · v14.1

Im geöffneten Chat zeigt Nemo den Status eines Hintergrundauftrags und die Beiträge der Subagenten an. Laufende Aufträge werden alle 15 Sekunden abgefragt. Die fertige Antwort erscheint mit ihren Quellen an der Stelle der Speicherbestätigung. Nach dem erneuten Öffnen des Chats lädt Nemo die Antwort aus der Aufgabenverwaltung. Das gilt auch für Aufträge ab v14.0.

Sobald das Ergebnis zu sehen ist, kann man direkt dazu weiterfragen, es kopieren oder vorlesen lassen. Über „Details öffnen“ erreicht man die Aufgabenansicht. Wer dort einen Auftrag löscht, entfernt auch die zugehörige Antwort aus der Anzeige im Chat, sobald der Chat erneut geladen wird.

### Hintergrundaufträge abbrechen und erneut starten · v14.2

Im Chat und in der Detailansicht unter „Geplante Aufgaben“ lässt sich ein wartender oder laufender Hintergrundauftrag mit „Abbrechen“ beenden. Bereits gesendete Anfragen an externe Dienste können noch zu Ende laufen. Nemo verwirft verspätete Antworten des abgebrochenen Versuchs.

„Erneut starten“ stellt einen abgebrochenen oder fehlgeschlagenen Auftrag mit seinem gespeicherten Gesprächskontext wieder in die Warteschlange. Fertige Teilbeiträge werden übernommen. Nemo führt offene und fehlgeschlagene Teile erneut aus und erstellt die gemeinsame Antwort. Der ursprüngliche Link führt auch nach dem Neustart zum Auftrag.

### Interaktive Suche auf Vergleichsportalen · v14.3

Unter **Plus → Preisvergleich** gilt „Direkt in den Portalen suchen“ für eine Nachricht. Die erste Zeile enthält den Produktnamen und die Variante, die weiteren Zeilen die Frage. Der Recherchebrowser öffnet Geizhals.de und idealo.de nacheinander, gibt den Suchbegriff ein und öffnet einen passenden Produkttreffer. Das Portal kann auch direkt zur Produktseite weiterleiten. Im Chat zeigt der aufklappbare Schritt den Ablauf je Portal und die Herkunft der Preisangaben.

Scheitert die direkte Suche, kann Nemo mit der eingerichteten Websuche eine Produktseite finden. Wenn die Websuche keinen passenden Treffer liefert oder kein Schlüssel eingerichtet ist, kann Nemo die Portalsuche auch automatisch versuchen. Der Preisvergleich nutzt nur die öffentliche Produktbezeichnung. Bei Rückfragen stehen die Auszüge im Gespräch zur Verfügung.

### Preisvergleich · v14.3.1

Die direkte Suche öffnet Geizhals und idealo in zwei Tabs derselben Browsersitzung. Auf der Produktseite wartet Nemo auf Preisangaben und berücksichtigt auch Text außerhalb des Hauptbereichs. Bei einer vorübergehenden Begrenzung berücksichtigt der Browser eine Wartezeit von bis zu 25 Sekunden für einen zweiten Versuch. Wenn ein Portal ausfällt, kann Nemo den Vergleich mit Daten der Websuche ergänzen. Die Quellenansicht kennzeichnet die Herkunft je Portal.

Vor dem Kürzen der Auszüge entfernt Nemo Bildadressen, Weiterleitungslinks, ungültige Platzhalter und Preise für ganze Variantengruppen. Zusammenhängende Textabschnitte halten die Angebotsdaten beieinander. Bereits gespeicherte Auszüge werden beim Anzeigen und bei Rückfragen ebenfalls bereinigt.

### Preisvergleich bei Schutzseiten · v14.3.2

Nemo prüft den gelesenen Produkttext auf Schutzseiten, Preisangaben und Bezug zur Anfrage. Wenn der direkte Abruf keine verwertbaren Preisdaten liefert, prüft Nemo den Seitenauszug und den Suchtreffer aus der Websuche. Ein Preis allein im Titel gilt als unbestätigter Hinweis. Fehlen verwertbare Angaben, zeigt Nemo den Grund und den gefundenen Produktlink. Bei Problemen mit der Startseite unterscheidet der Browser HTTP-Fehler, fehlende Antworten und Weiterleitungen.

### Portalvergleich und lokale Abrufzeit · v14.3.3

Wenn der Browser ein Produkt auf dem Portal gefunden hat und im ersten Auszug der Preis fehlt, liest Nemo die geprüfte Produktadresse nochmals direkt. Bei erfolgreichem Ersatzabruf steht der Verlauf in den aufklappbaren Schritten. Die Antwort erhält dieselbe lokale Abrufzeit mit Zeitzone wie die Quellenansicht.

Bei einem passenden Modell mit numerischer Kennung kann der Chat einen Gleichstand direkt anzeigen. Dafür müssen ein ausdrücklich als günstigster Gesamtpreis ausgewiesenes idealo-Angebot und ein gleich günstiges Geizhals-Angebot mit eindeutigem Gratisversand vorliegen. Die Auswertung bezieht sich auf die gelesenen Angebote.

### Interaktive Karten steuern und messen · v14.4

Unter **Plus → Kartensuche** einen Ort eingeben oder zwei Orte mit einem Pfeil trennen, etwa `Semperoper Dresden → Frauenkirche Dresden`. Den Treffer oder **Beide Orte auf der Karte zeigen** öffnen. Findet Nemo nur einen der beiden Orte, öffnet sich auf Wunsch dessen Einzelkarte.

Die Karte lässt sich mit Maus, Touch und Pfeiltasten verschieben. **+** und **−** zoomen, **A** und **B** zentrieren die Orte und **Pos1** zeigt die Übersicht. **Messen** oder **M** startet die Messung. Tippe auf das Ziel oder verschiebe die Karte unter dem Fadenkreuz. Angezeigt wird die ungefähre Luftlinie zu den markierten Orten. **In Chatentwurf übernehmen** ergänzt die Koordinaten und Entfernungen unter dem vorhandenen Text. Erst beim Senden geht der Entwurf an Nemo. **Esc** beendet zuerst die Messung und schließt anschließend die Karte.

Wenn Karte und Chat nebeneinander sichtbar sind, kann Nemo mit automatischer Werkzeugwahl die angezeigte Karte bedienen. Beispiele sind „Zeig mir Punkt B auf der Karte“, „Vergrößere die Karte“ und „Starte die Messung“. Eine Nachricht steuert höchstens eine Ansichtsfunktion. Schließt oder wechselst du die Karte, verfällt der Auftrag. Die Steuerung übermittelt keine Bildschirmbilder und übernimmt keine Messpunkte. Rückfragen bei geöffneter Vorschau funktionieren auch in Chats ohne Projekt.

Die [Browsertests](tests/README.md) lassen sich mit `npm test` wiederholen.

### Genaue Kartenpunkte · v14.4.1

Beim Wechsel zwischen A und B und beim Einblenden der Messung behält Nemo die exakten Koordinaten bei. Dadurch zeigt das Fadenkreuz am ausgewählten Ort auch auf großen Bildschirmen 0 m an. Die Messung bleibt beim Ändern der Fenstergröße erhalten.

## Google Drive · v15.0

**Plus → Google Drive** bietet die Dateiauswahl des Geräts und optional die direkte Anmeldung mit Google an. [Einrichtung, Formate und Test mit einer eigenen Datei](INTEGRATIONEN.md) beschreiben beide Wege. Der Direktzugriff braucht die drei Google-Einstellungen in Cloudflare. Dateien werden an den aktuellen Entwurf angehängt. Textdateien lassen sich jetzt auch direkt aus dem Entwurf heraus öffnen.

Die automatischen Tests verwenden simulierte Antworten für die Google-Anmeldung, die Dateiauswahl und den Download. Offen bleibt der Test mit einem echten Google-Konto nach Einrichtung des Direktzugriffs.

### Wege mit Zwischenpunkten messen · v15.1

Unter **Plus → Kartensuche** zum Beispiel `Semperoper Dresden → Frauenkirche Dresden` suchen. Die Karte öffnen und **Messen → Weg messen** wählen. A und B bleiben als Start und Ziel stehen. Tippe auf die Abbiegungen von A in Richtung B. Vier Zwischenpunkte ergeben fünf Teilstrecken. Du kannst weitere Punkte setzen. Bei einer Suche nach nur einem Ort beginnt die Messung dort und endet am letzten gesetzten Punkt.

Zum Korrigieren einen nummerierten Punkt verschieben. **Rückgängig** entfernt den letzten Punkt, **Neu starten** entfernt alle selbst gesetzten Punkte. **Weg zeigen** passt den Kartenausschnitt an. Mit den Pfeiltasten lässt sich die Karte unter dem Fadenkreuz bewegen. **Punkt setzen** oder die Eingabetaste auf der Karte übernimmt diese Position. Die Rücktaste entfernt den letzten Punkt.

Ein Klick auf die Gesamtlänge zeigt die einzelnen Abschnitte. Nemo addiert die direkten Entfernungen zwischen aufeinanderfolgenden Punkten. Setze an Kurven mehr Punkte, damit die Linie dem tatsächlichen Weg folgt. Die Summe wird vor dem Runden berechnet. **Weg in Chatentwurf übernehmen** ergänzt die Koordinaten, die Teilstrecken und die Gesamtlänge. Beim Wechsel zur Luftlinie bleiben die Punkte erhalten, bis die Kartenansicht geschlossen wird.

## Google Kalender · v16.0

Unter **Plus → Google Kalender** einen Zeitraum wählen und mit **Beispiel ausprobieren** die Auswahl ohne Anmeldung testen. Bei [eingerichtetem Google-Zugang](INTEGRATIONEN.md#google-kalender) lädt Nemo auf Wunsch Termine aus dem Hauptkalender. Die ersten sieben Tage ab heute sind voreingestellt. Nur angekreuzte Termine werden an den aktuellen Entwurf angefügt. Ein Wechsel des Zeitraums entfernt die bisherige Auswahl.

Der Test mit einem echten Kalender steht aus. Seit v28.0 sind Terminänderungen und Hintergrundzugriff im eigenständigen KI-Agenten gesondert verfügbar.

## Gmail · v17.0

Öffne **Plus → Gmail → Beispiel ausprobieren**, suche nach „Workshop“ und öffne die Nachricht. Mit **Antwort im Chat vorbereiten** ergänzt Nemo deinen Entwurf um die Bitte, eine Antwort zu formulieren, und den zitierten Mailtext. Du kannst den Text vor dem Senden bearbeiten. Alternativ übernimmt **In Chatentwurf übernehmen** nur das Zitat mit Betreff und Absender.

Mit [eingerichtetem Gmail-Zugriff](INTEGRATIONEN.md#gmail) kannst du dein Postfach durchsuchen. Nemo zeigt zunächst sechs Treffer und lädt beim Öffnen die Nachricht. Der Zugriff ist lesend. Der Test mit einem echten Konto steht aus.

## GitHub · v18.0

Über **Plus → GitHub** einen GitHub-Link zur Projektstartseite oder `Besitzer/Repository` eingeben. Ein leerer Branch öffnet den Standardbranch. Die Schaltfläche **Nemo Chat öffnen** lädt den aktuellen Quellcode dieser App. Öffne beispielsweise `README.md`, wähle die Datei aus und navigiere zu `tests/README.md`. Nach der Übernahme liegen beide Textkopien im Entwurf. Eine mögliche Frage lautet „Welche Tests sollte ich vor dem Veröffentlichen ausführen?“

Der angezeigte Commit ist verlinkt. Beim Navigieren und Lesen bleibt dieser Stand erhalten. Erst erneutes Öffnen aktualisiert ihn. [Die Anleitung](INTEGRATIONEN.md#github) erklärt die optionale GitHub App für private Repositories.

## GitHub-Anmeldung und Dateibearbeitung · v19.0

Über **Plus → GitHub** direkt bei GitHub anmelden, Repositories laden und den Zugriff für die Sitzung pro Repository speichern. Die Rechte für Lesen, Ändern, Erstellen und Löschen lassen sich einzeln begrenzen. [Einrichtung und Test](INTEGRATIONEN.md#bei-github-anmelden) beschreiben die GitHub App und die beiden Cloudflare-Variablen.

Nemo zeigt den KI-Vorschlag als farbigen Vergleich mit dem Ausgangsstand. Ein bestätigter Vorschlag erzeugt einen Commit für eine Datei auf dem angezeigten Branch. Der Worker prüft die Freigabe und bindet den Vorschlag an den Ausgangscommit. GitHub muss den erwarteten Branch-Stand beim Speichern bestätigen. Geladene Dateien und Unterordner werden im Dialog wiederverwendet.

### Gemeinsame GitHub-Änderungen · v19.1

Über **Für Commit vormerken** bis zu sechs Änderungen im selben Repository und Branch sammeln. Erstellen, Ändern und Löschen lassen sich kombinieren. Die KI erhält alle betroffenen Dateien und einen gemeinsamen Auftrag. Nemo prüft die Dateiliste und die Rechte und zeigt für jede Datei einen eigenen Vergleich. Die abschließende Bestätigung gilt für den gesamten Commit. [Beispiel mit README und Kurzanleitung](INTEGRATIONEN.md#bei-github-anmelden).

## Gmail-Antworten als Entwurf · v19.2

Öffne unter **Plus → Gmail** eine Nachricht und wähle **Antwort als Entwurf**. Schreibe selbst oder fordere einen **KI-Vorschlag** an. Erst **Antwort ersetzen** übernimmt den Vorschlag. Über **Entwurf prüfen** kannst du Postfach, Empfänger, Betreff und Inhalt kontrollieren und zur Bearbeitung zurückkehren.

Das Beispiel endet ohne Speicherung. Mit einem [eingerichteten Postfach](INTEGRATIONEN.md#antwort-als-entwurf) kannst du den Entwurf nach Bestätigung in Gmail ablegen. Es gibt keinen Versand aus Nemo. Die automatisierten Tests verwenden simulierte Dienste.

## Chatverwaltung und Einstellungen · v19.3

Über **⋯ → Chat verwalten** lässt sich der Titel ändern oder vorschlagen, ein Projekt auswählen und der Chat anpinnen. Beim Löschen eines Chats und beim Auflösen eines Projekts öffnet Nemo eine eigene Bestätigung. **Abbrechen** führt zur Bearbeitung zurück.

Unter **Einstellungen → Modell & Antworten** findest du Modell-ID, Wartelimit, Temperatur und eigene Anweisungen. Unter **Verbindung** findest du Abmeldung, Passkeys und Verbindungstest. Die automatische Werkzeugwahl steht unter **Tools**. **Speichern** übernimmt die Änderungen aller Tabs.

## Modellauswahl und Aufgaben im Chat · v19.4

Das Menü oben im Chat zeigt das aktive Modell mit einem Häkchen und nennt den Anbieter. **Eigene Modell-ID** führt direkt zur Eingabe in den Einstellungen. Bei den drei bisherigen Modellen lässt sich der Denkaufwand neben dem Eingabefeld wählen. Bei den neuen Modellen entscheidet der Anbieter. Beide Menüs unterstützen Pfeiltasten, Eingabe und Escape. Das Plus-Menü gruppiert die Einträge unter **Werkzeuge**, **Recherche** und **Verbindungen**.

**Geplante Aufgaben** öffnet sich über dem aktuellen Chat. Auch aus einem Projekt und über **Details öffnen** bei Hintergrundaufträgen erreichst du diesen Dialog. Nachrichtenentwürfe und Eingaben im Projekt bleiben erhalten. Bei ungespeicherten Änderungen am Zeitplan fragt Nemo vor dem Verwerfen nach. Benachrichtigungen können über die bisherige Adresse `/aufgaben` weiterhin direkt zum Ergebnis führen.

## Symbole im Plus-Menü · v19.5

Gmail, Google Drive, Google Kalender und GitHub zeigen ihre Logos im Plus-Menü und in den Dialogtiteln. Alle Grafiken sind direkt in Nemo eingebunden. Eine einheitliche Büroklammer kennzeichnet **Datei anhängen**, Anhänge im Eingabefeld und gesendete Dateien. Bildvorschauen bleiben erhalten.

### v19.5.1

Der Zeiger im Chat und im Auswahlmenü folgt dem Denkaufwand. Bei **Aus** steht er grau auf null. Bei Kimi zeigt **Niedrig** einen kleinen Ausschlag. **Mittel** steht senkrecht und **Voll** bzw. **Hoch** am rechten Anschlag. Das Symbol wird mit steigender Stufe dunkler und ist auch auf schmalen Bildschirmen sichtbar.

### v19.5.2

Im Plus-Menü verwenden die Logos für GitHub, Gmail, Google Kalender und Google Drive dieselbe Symbolgröße wie Browser-Recherche und Wikipedia. Die Dialogtitel behalten ihre größeren Logos.

## SSH-Rechte · v19.6

Unter **Plus → SSH-Rechner** zeigt Nemo die aktive Freigabe und die lokale Obergrenze an. Jede neue Helfersitzung beginnt mit **Nur lesen**. Die Auswahl gilt für alle Chats mit diesem Rechner. Die KI kann die Stufe nicht über das SSH-Werkzeug umstellen.

| Stufe | Zusätzliche Möglichkeiten |
| --- | --- |
| Nur lesen | Systembericht anhängen, Zeitzone und Versionen von Python, Git, Node.js, FFmpeg und Pandoc abfragen |
| Programme ausführen | Zahlen mit Python auswerten, Markdown mit Pandoc in Text umwandeln und geprüfte lokale Programmaufrufe verwenden |
| Administration | Auf Linux einzelne APT-Pakete installieren, mit systemd die Zeitzone oder den Hostnamen ändern und eigene feste Befehle mit optionalem sudo freigeben |

### Vorhandenen Helfer aktualisieren

1. Beende den laufenden Befehlshelfer mit **Strg+C** und lade den [neuen Helfer](nemo-ssh-status.py) herunter. Der alte Befehlshelfer unterstützt die Freigabeprüfung nicht. Die bestehende Kopplung und der separate Befehlscode bleiben gültig. Falls der Befehlscode fehlt, kannst du in Nemo den Befehlszugang widerrufen und erneut aktivieren.
2. Ersetze `mein-server` durch deinen bisherigen SSH-Alias, etwa `localhost`. Starte den Helfer mit `python3 nemo-ssh-status.py mein-server --jobs`. Die Obergrenze ist damit `read`. Hänge für weitere Rechte `--max-mode run` oder `--max-mode admin` an. Bei eigenen Programmen kommt `--programme nemo-programme.json` hinzu. Bei einem Windows-Ziel verwende zusätzlich `--windows`.
3. Füge den Befehlscode nur im lokalen Terminal ein. Öffne in Nemo **Plus → SSH-Rechner → Aktualisieren**. Wähle die gewünschte Stufe und bestätige sie. Auch mit `--max-mode admin` bleibt die erste Stufe aktiv, bis du die Freigabe änderst.
4. Über **Auftrag im Chat schreiben** kannst du zum Beispiel „Prüfe die Git-Version“ senden. Unter Administration ist „Installiere per SSH das Paket git und prüfe danach die Git-Version“ möglich. Prüfe Ziel, Programm und Argumente im Terminal. Der dort erzeugte Kurzcode gilt nur einmal und 30 Sekunden. Enter ohne Code lehnt ab.
5. Kehre nach einer Änderung zu **Nur lesen** zurück und bestätige die Auswahl. Wartende Aufträge verfallen. Ein bereits gestartetes Programm kann auf dem Ziel weiterlaufen. Prüfe bei einem Verbindungsabbruch zuerst den tatsächlichen Zustand. Starte keine Installation ungeprüft erneut.

### Grenzen und eigene Programme

Nemo übergibt einen Aktionsnamen und gegebenenfalls einen einzelnen Wert. Der lokale Helfer legt das Programm und seine Argumente fest. Der Chat hat keine freie Shell. Die Befehlsausgabe geht an Nemo und an das ausgewählte Modell. Verwende keine Geheimnisse in den Argumenten oder Ausgaben.

- Für eigene Programme und die eingebauten Adminaktionen ist Python 3 auf dem Ziel nötig. Jeder eigene Programmaufruf erfordert ebenfalls eine einmalige Bestätigung im Terminal.
- **Programme ausführen** akzeptiert für eigene Programme nur die genauen Kombinationen aus `local_level` im Helfer. Darunter sind das Zeitzonenbeispiel, `/usr/bin/uptime` oder `/usr/bin/nproc` ohne Argumente. Alle anderen eigenen Programme brauchen die Adminstufe, auch Skripte und Paketmanager.
- Die eingebaute Installation verwendet `/usr/bin/apt-get` mit einem einfachen Paketnamen aus den eingerichteten Quellen. Sie erlaubt keine Paketentfernung und fordert kein Upgrade eines bereits installierten Zielpakets an. Abhängigkeiten können mitinstalliert werden. Für Einstellungen nutzt der Helfer `timedatectl` und `hostnamectl`. Die Werkzeuge müssen auf dem Linux-Ziel vorhanden sein.
- Eigene Einträge in `nemo-programme.json` können auf Unix-Zielen mit `"sudo": true` erhöht ausgeführt werden. Beispiel für eine Abfrage der Systemzeit mit erhöhten Rechten

```json
[
  {
    "name": "systemzeit",
    "beschreibung": "Zeitstatus mit Administratorrechten abfragen",
    "programm": "/usr/bin/timedatectl",
    "argumente": ["status"],
    "sudo": true
  }
]
```

Der Helfer verwendet bei einer root-Anmeldung direkt die vorhandenen Rechte. Sonst ruft er den festgelegten Befehl über `/usr/bin/sudo -n --` auf. Fehlt die Berechtigung für diesen Aufruf, kann die Aktion fehlschlagen. Nemo nimmt keine sudo-Passwörter entgegen und ändert keine sudo-Regeln. Windows-Ziele unterstützen weder sudo noch die eingebauten Linux-Änderungen.

## SSH-Folgefragen und Deinstallation · v19.7

### Folgefragen im selben Chat

Bei aktiver automatischer Werkzeugwahl ordnet Nemo passende Folgefragen dem unmittelbar vorherigen SSH-Dialog zu. Nach der erfolgreichen Installation von `git` und der Frage „Möchtest du die Version prüfen?“ löst „JA“ direkt die eingebaute Git-Versionsabfrage aus. Auch „Und Python?“ kann Nemo als SSH-Folgefrage bearbeiten. Eine andere Werkzeugwahl hat Vorrang. Vor dem Auftrag lädt Nemo die aktuelle Freigabe. Hat sich die Helfersitzung geändert, wähle den Rechner erneut aus.

### Welche Bestätigung ist nötig?

Die Freigabestufe legt fest, was Nemo anfordern darf. Ob du für einen einzelnen Auftrag einen Kurzcode eingeben musst, hängt zusätzlich von der konkreten Aktion ab.

| Aktion innerhalb der aktiven Freigabe | Einmalcode im Terminal des Helfers |
| --- | --- |
| Eingebaute Versionsabfragen und Zeitzone lesen | Nein |
| Eingebaute Python-Rechnung und Pandoc-Textumwandlung | Nein |
| Jedes eigene Programm aus der JSON-Datei, auch die eigene Zeitzonenabfrage | Ja |
| Installation, Deinstallation, Änderung von Zeitzone oder Hostname und sudo | Ja |

Der Helfer zeigt Ziel und Argumente an. Prüfe beides. Gib den angezeigten Code innerhalb von 30 Sekunden nur dort ein und bestätige mit Enter. Enter ohne Code lehnt ab. Ein „Ja“ im Chat schaltet keine Rechte frei.

### Ein Debian-Paket entfernen

1. Beende den bisherigen Befehlshelfer mit **Strg+C** und lade den [aktuellen Helfer](nemo-ssh-status.py) herunter. Der Helfer aus v19.6 unterstützt die bisherigen Aktionen weiterhin.
2. Ersetze `mein-server` durch deinen SSH-Alias und starte `python3 nemo-ssh-status.py mein-server --jobs --max-mode admin --allow-remove`. Füge den Befehlscode im Terminal ein.
3. Öffne **Plus → SSH-Rechner → Aktualisieren**. Die Sitzung startet mit **Nur lesen**. Wähle **Administration**, setze zusätzlich **Deinstallationen erlauben** und bestätige mit **Mit Deinstallationen freigeben**. Ohne Haken bleiben Deinstallationen gesperrt.
4. Nenne in einem ausdrücklichen Auftrag genau ein Paket. Der Helfer zeigt den geplanten Aufruf von `/usr/bin/dpkg --remove` mit dem Paketnamen an. Prüfe den Namen vor der Terminalbestätigung.
5. Entferne den Haken und wähle **Deinstallationen sperren** oder kehre zu **Nur lesen** zurück und speichere. Dies verwirft wartende Aufträge für alle Chats der Verbindung. Ein laufender Auftrag kann weiterarbeiten.

Die eingebaute Aktion benötigt Python 3, `dpkg-query` und `dpkg` auf dem Ziel. Sie prüft den Paketstatus und lehnt unter anderem als essenziell oder geschützt markierte Pakete ab. Sie fordert weder `purge` noch `autoremove` an und erzwingt keine Entfernung bei Abhängigkeitskonflikten. Windows-Ziele unterstützen sie nicht. Eigene Programme und Skripte können unabhängig davon Nebenwirkungen haben. Prüfe ihre Funktion vor der Aufnahme in die lokale Programmliste und jeden Aufruf vor der Freigabe.

## Einzelne Chats per Link teilen · v20.0

### Link erstellen

1. Öffne in der Chatliste **⋯ → Chat teilen**. Prüfe den sichtbaren Titel und öffne die Vorschau. Entferne Haken bei Nachrichten, die privat bleiben sollen. Anhänge und erzeugte Bilder sind standardmäßig abgewählt. Bis zu acht verfügbare Dateien mit zusammen 5 MiB sind möglich.
2. **Nur ansehen** erlaubt das Lesen der gemeinsamen Beiträge und das Herunterladen der freigegebenen Dateien. Mit **Mitarbeiten** können Gäste zusätzlich Textnachrichten schicken und optional mit Nemo weiterschreiben. Die KI nutzt die gemeinsamen Texte, keine Dateien, privaten Projekte, sonstigen Chats oder Werkzeuge.
3. Wähle eine Stunde, einen Tag, sieben Tage (Standard), 30 Tage oder unbefristeten Zugang. Bestätige die Auswahl und wähle **Link erstellen → Kopieren**. Jeder mit dem Link kann seine Rechte ohne Konto und App-Passwort nutzen. Teile ihn nur mit den gewünschten Personen. Die vollständige Adresse wird nur beim Erstellen angezeigt.

### Gemeinsam schreiben

Jeder Chat hat höchstens einen gemeinsamen Verlauf. Alle seine Links zeigen dieselbe Auswahl und die späteren gemeinsamen Beiträge. Über **Gemeinsamen Verlauf öffnen** kannst du mit deinen Gästen schreiben. Das normale Eingabefeld im privaten Chat bleibt privat. Bearbeiten oder Löschen einer einzelnen privaten Nachricht ändert eine bereits freigegebene Kopie nicht.

Der gemeinsame Verlauf aktualisiert sich bei sichtbarem Tab alle zehn Sekunden und über den Aktualisieren-Knopf. Beim Schreiben ist **Nemo antwortet mit** abschaltbar. Pro Mitarbeitslink sind 30 KI-Anfragen je UTC-Kalendertag möglich. Sie nutzen das im Worker konfigurierte Modellkonto. Wenn sich der Verlauf beim Schreiben geändert hat, bleibt der Entwurf erhalten. Prüfe den neuen Stand, bevor du erneut sendest.

### Zugriff beenden

Unter **⋯ → Chat teilen → Aktive Links** lässt sich jeder Link einzeln widerrufen. Du erkennst ihn an Rolle, Kurzkennung und Erstellungszeit. Bereits heruntergeladene oder kopierte Inhalte lassen sich dadurch nicht zurückholen. **Gemeinsamen Verlauf und alle Links löschen** entfernt den geteilten Bereich samt Dateikopien. Du kannst danach eine neue Auswahl veröffentlichen. Beim Löschen des gesamten Chats entfernt der Server die Freigabe mit dem nächsten erfolgreichen Abgleich.

Der Worker nutzt die bestehende Datenbankbindung `DB`. Er speichert eine eigene Auswahl für diesen Chat und je Link einen Hash der Zufallskennung. Die Kennung steht im URL-Fragment der Gastseite `/geteilt`. Die Gast-API prüft sie pro Abruf, Download und Nachricht sowie erneut vor dem Speichern der KI-Antwort. Die Verwaltungs-API erfordert das App-Passwort. Denkprozesse, Werkzeugprotokolle, private Dateikennungen und Einstellungen werden nicht automatisch übernommen. **Prüfe die ausgewählten Texte und Dateien auf private Angaben**, auch wenn sie aus KI-Antworten stammen.

## Fotos und Screenshots lesen · v21.0

1. Hänge im Chat ein Foto oder einen Screenshot an oder füge ein kopiertes Bild ein. Du kannst direkt eine Frage dazu senden. Ohne eigene Frage erstellt Nemo einen passenden Auftrag.
2. Unter **Bildanalyse** wählst du für jedes Bild einzeln **Automatisch**, **Text**, **Tabelle**, **Fehler** oder **Bedienung**. Die Auswahl erscheint am Anhang.
3. Für kleine Schrift oder einen einzelnen Dialog ziehst du im Bild mit Finger oder Maus einen Rahmen auf. Mit den Pfeiltasten verschiebst du die Auswahl, mit Umschalt und Pfeiltasten änderst du ihre Größe. Unter **Bereich in Pixeln festlegen** lassen sich auch exakte Werte eingeben.
4. Prüfe den Bereich mit **Ausschnitt ansehen** und wähle **Übernehmen**. Solange die Nachricht im Entwurf ist, kannst du über **Bildanalyse → Ganzes Bild → Übernehmen** zum Original zurückkehren. **Abbrechen** verwirft die aktuellen Änderungen.

Bei einer Auswahl hängt Nemo nur den Ausschnitt als neue PNG-Datei an. Sie behält den ursprünglichen Dateinamen mit dem Zusatz „-Ausschnitt“. Das Original bleibt während der Bearbeitung im Browser. Am Anhang steht die Auflösung, die das Modell erhält. Nemo bereitet die Modellvorschau lokal mit höchstens 2.048 Pixeln an der längsten Seite, rund 2,4 Megapixeln und maximal 190.000 Zeichen pro Bild vor. Wenn möglich bleibt ein Screenshot als PNG verlustfrei. Fotos und größere Bilder können komprimiert oder verkleinert werden.

Das Bildmodell soll unleserliche Stellen mit `[unleserlich]` markieren, Fehlermeldungen wörtlich zitieren und sichtbare Bedienelemente räumlich zuordnen. Vergleiche wichtige Zahlen und Codes mit dem Original. Die Erkennung hängt von Bildqualität und Modell ab. **Bild erzeugen** verarbeitet eine Textbeschreibung. Für die Analyse eines vorhandenen Bildes genügen der normale Chat und der Anhang.

## Zurückgestellte Arbeiten

Die [Liste der offenen Praxistests](OFFENE_ARBEITEN.md) umfasst Bildanalyse, Chatfreigaben, GitHub, Google Kalender, Gmail, Google Drive und SSH. Die Weiterentwicklung von GitHub und Drive ist zurückgestellt. Bei GitHub stehen ein eigener Branch für geprüfte Änderungen und ein anschließender Pull Request aus. Die bisherige Funktion für gemeinsame Commits bleibt verfügbar.

## Anmeldung und Passkeys · v22.0

Mit v22.0 gab es einen gemeinsamen Zugang pro Installation. Seit [v30.0](#konten-und-passkeys--v300) besitzt jedes Konto eigene Passkeys.

1. Öffne Chat oder Aufgaben über HTTPS. Melde dich mit dem bisherigen App-Passwort an. Bei dieser Anmeldeart sendet der Browser es einmal im verschlüsselten HTTPS-Aufruf an den Worker. Spätere API-Aufrufe nutzen die Sitzung. Der frühere Zugang per Bearer-Passwort entfällt.
2. Unter **Einstellungen → Verbindung** einen optionalen Gerätenamen eintragen und **Passkey hinzufügen** wählen. Die Einrichtung mit Geräte-PIN, Gesicht oder Fingerabdruck bestätigen. Für das Hinzufügen und Entfernen ist eine höchstens fünf Minuten alte Anmeldung erforderlich. Bei Bedarf abmelden und erneut anmelden.
3. **Abmelden** beendet die Sitzung dieses Browsers, auch in weiteren geöffneten Nemo-Tabs. **Mit Passkey anmelden** verwendet die Gerätebestätigung ohne Übertragung des App-Passworts. Ein Passkey ist an die Website gebunden. Der private Schlüssel bleibt beim Passkey-Anbieter.
4. Über **Entfernen** wird der Zugang für diesen Passkey gesperrt. Nemo beendet alle damit gestarteten Sitzungen. Den Eintrag im Passkey-Manager des Geräts kann man zusätzlich löschen. Bei gesperrtem Passwort einen zweiten Passkey als Reserve einrichten.

### Sitzungen und lokale Daten

- Der Worker signiert mit `jose` ein zehn Minuten gültiges Access-JWT. Bei jeder geschützten Anfrage prüft er Signatur, Gültigkeit und den Sitzungseintrag in D1. Das Abmelden wirkt dadurch auch vor Ablauf des JWT.
- Das zufällige Refresh-Token gilt maximal 30 Tage ab Anmeldung. Der Browser sendet es nur an `/api/auth/`. Bei der Erneuerung wird es ersetzt. D1 enthält nur Prüfsummen der Refresh-Tokens. Die erneute Verwendung eines verbrauchten Tokens widerruft die betroffene Sitzung. Parallele Tabs stimmen die Erneuerung über Web Locks ab.
- Die Sitzungscookies haben `Secure`, `HttpOnly` und `SameSite=Strict`. Die Anmelde-API prüft den Ursprung und verlangt JSON mit einem eigenen Header. Fehlversuche sind pro IP begrenzt. `SimpleWebAuthn` prüft die einmalige Challenge, die Domain, den Ursprung und die lokale Nutzerbestätigung.
- Seit v30.13 beendet **Abmelden** die Sitzung auch dann, wenn der Browser nach der Erneuerung nur das vorige Refresh-Cookie hat. Die Prüfung bleibt auf das aktuelle Konto beschränkt.
- Beim Laden entfernt Nemo das bisherige Feld `nc.cfg.pw`. Seit v30.13 entfernt ein offener aktueller Tab das Feld auch dann, wenn ein anderer Tab es erneut in die Einstellungen desselben Kontos schreibt. Die Sitzungscookies sind für JavaScript unlesbar. Chatverlauf, Entwürfe und andere lokale Daten bleiben wie bisher im Browserprofil. Abmelden löscht diese Daten nicht. Auf einem fremden Gerät ein eigenes Browserprofil oder ein privates Fenster verwenden und danach schließen.
- Die Gastseite `/geteilt` und die Schnittstellen für den SSH-Helfer behalten ihre separaten Berechtigungen. Der Service Worker entfernt die alten Nemo-Caches. Zum Öffnen von Chat und Aufgaben braucht es eine Verbindung.

### Cloudflare und Betrieb

Die vorhandenen Bindungen `APP_PASSWORD` und `DB` sind erforderlich. Der Worker erstellt seine Tabellen mit dem Präfix `auth_` und erzeugt einmalig 32 zufällige Bytes pro D1-Datenbank. Daraus, aus dem Worker-Secret `APP_PASSWORD`, einem optionalen zusätzlichen `JWT_SECRET` und dem Ursprung der Installation leitet er über HKDF den Signierschlüssel ab. Der fertige Schlüssel wird weder ins Repository geschrieben noch an den Browser gesendet. Vor einem Wechsel von Domain oder Secrets den Zugang zu den betroffenen Konten sicherstellen. Änderungen können Sitzungen, Passkeys des Eigentümers und hinterlegte Modellschlüssel unbrauchbar machen. Eine Passwortsperre bleibt bestehen. Vor dem Umzug bei Bedarf mit Passkey das Passwort wieder zulassen und danach Passkeys neu einrichten.

Der Worker prüft die Sitzung zentral vor den geschützten Routen. `auth.js` verarbeitet Anmeldung, Erneuerung und Passkeys. `session.client.js` übernimmt die Browserseite. [Wrangler](https://developers.cloudflare.com/workers/wrangler/) dient der lokalen Entwicklung, dem Build und der Veröffentlichung des Workers. Die Anwendungslogik läuft im Worker.

## Backend mit Hono · v22.1

Die privaten API-Routen haben eine gemeinsame Prüfung für Herkunft und Sitzung. Für die Bedienung bleibt alles beim Alten. Bereits ausgestellte Sitzungen und registrierte Passkeys bleiben verwendbar. Für das Update sind keine neuen Cloudflare-Einstellungen erforderlich.

Der [Framework-Vergleich](BACKEND.md) dokumentiert die Entscheidung und beschreibt, wo weitere Routen registriert werden. Die automatisierten Tests prüfen jetzt auch die Cloudflare-Laufzeit mit einer temporären lokalen D1-Datenbank.

## Wetter, Verkehr und Vorlesen · v23.0

Öffne **Plus → Wetter & Verkehr**. Wähle **Wetter**, **Verkehr** oder **Beides** und gib einen öffentlichen Ort ein. Für eine Strecke ergänze das Ziel. **Verkehr** akzeptiert auch eine einzelne deutsche Autobahn wie `A4`. Der Dialog zeigt den ersten Treffer der Ortssuche. Prüfe bei gleichnamigen Orten die Region und ergänze bei Bedarf die Postleitzahl.

- **Wetter** zeigt für jeden gewählten Ort Temperatur, Wetterlage, Wind, Niederschlagswahrscheinlichkeit, die folgenden bis zu vier Stunden und eine aufklappbare Siebentagesübersicht. Die Tageswerte stehen für Tiefst- und Höchsttemperatur sowie die höchste stündliche Niederschlagswahrscheinlichkeit. Die gewählte Uhrzeit gilt jeweils am Ort. Bei einer Strecke gelten die Angaben für Start und Ziel zur gewählten Ortszeit. Nemo berechnet keine Ankunftszeit.
- **Verkehr** berücksichtigt deutsche Autobahnen in beiden Richtungen. Bei einem Ort werden Meldungen im Umkreis von etwa 20 km gefiltert, bei Strecken nahe den vom Routenplaner ermittelten Autobahnabschnitten. Nemo prüft bis zu vier Autobahnen und zeigt maximal zwölf Meldungen. Verzögerungen gehören zur jeweiligen Fahrtrichtung und Meldung. Die tatsächliche Verkehrslage kann abweichen. Eine leere Liste bestätigt keine freie Fahrt.
- **Jetzt** zeigt bei Verkehr auch aktuelle Warnungen, soweit verfügbar mit Geschwindigkeit und Zeitverlust. Für spätere Stunden in Berliner Zeit zeigt Nemo nur Sperrungen und Baustellen mit passendem Zeitfenster. Eine Stauvorhersage ist damit nicht möglich. Fehlende Daten und Ausfälle einzelner Dienste sind ausgewiesen.
- **In Entwurf** ergänzt die aktuelle Nachricht mit Bericht und Quellen. Der Text wird erst beim Senden an das Chatmodell übergeben. Im normalen Chat kann Nemo bei aktivierten Werkzeugen selbst Daten abrufen, etwa auf „Wie wird das Wetter in Dresden morgen um 8 Uhr?“ oder „Gibt es aktuell Staus zwischen Dresden und Leipzig?“.
- **Briefing planen** öffnet einen ungespeicherten Vorschlag für täglich 07:00 Uhr. Prüfe Wochentage, Zeitzone, Ausführungszeit und Aktivierung. Erst **Speichern** übernimmt den Zeitplan. Bei jeder Ausführung ruft Nemo die Daten neu ab. Ergebnisse und Benachrichtigungen verwenden die vorhandenen geplanten Aufgaben. Für Benachrichtigungen muss das Gerät dort angemeldet sein.

### Beispiele für den Zeitplan

| Auftrag | Ergebnis beim Ausführen |
| --- | --- |
| `/wetter Dresden` | Aktuelles Wetter mit Wochenüberblick |
| `/verkehr A4` | Aktuelle Meldungen für die A4 |
| `/fahrt Dresden → Leipzig` | Wetter an beiden Orten und aktueller Autobahnverkehr |
| `/fahrt Dresden → Leipzig \| +1 08:00` | Wetter und bekannte Baustellen und Sperrungen für morgen um 08:00 Uhr |

Den Befehl als ganzen Auftrag verwenden. Hinter dem senkrechten Strich steht der relative Tag von `+0` bis `+6` mit voller Stunde. So bleibt „morgen“ auch bei wiederkehrenden Aufträgen korrekt. Die Ausführungszeit des Briefings ist davon unabhängig. Wähle für den aktuellen Verkehr einen Auftrag ohne Zeitangabe. Diese Befehle brauchen weder Modellschlüssel noch Projekt- oder Chatkontext.

### Datenquellen und Privatsphäre

- Die bestehende Ortssuche über [Photon](https://photon.komoot.io/) erhält die Suchbegriffe. [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright) liefern die Kartengrundlage. Für die Streckenberechnung erhält [OSRM von FOSSGIS](https://routing.openstreetmap.de/) die Koordinaten von Start und Ziel. [Overpass](https://overpass-api.de/) erhält für die Umkreissuche den gerundeten Ort. Bei Ausfall gibt es für einige Städte eine gekennzeichnete Auswahl wichtiger Autobahnen.
- Wetterdaten von [Open-Meteo](https://open-meteo.com/) unter [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Nemo fragt Koordinaten ab, rundet Modellwerte und übersetzt Wettercodes. Für die private Nutzung ist kein neuer Schlüssel erforderlich. Bei einer anderen Nutzung die [Nutzungsbedingungen](https://open-meteo.com/en/terms) prüfen.
- Der [Verkehrsdienst der Autobahn GmbH](https://www.autobahn.de/betrieb-verkehr/baustellenkarte) erhält Autobahnnummern. Nemo filtert die Meldungen im Worker. Die Ansicht zeigt die Abrufzeit, bei Verkehr zusätzlich den ältesten verfügbaren HTTP-Zeitstempel. Beginn und Ende beziehen sich auf das Ereignis. Antworten mit mehr als 15 Minuten altem HTTP-Datum verwirft Nemo. Der Worker darf Wetterantworten fünf Minuten und Verkehrsmeldungen eine Minute zwischenspeichern.

### Sprachausgabe

Unter einer Antwort oder im Bericht **Vorlesen** wählen. Die Leiste bleibt beim Scrollen erreichbar. Stimme und Sprechtempo von 0,75× bis 2× merkt sich der Browser auf diesem Gerät. Nur die beiden Einstellungen werden dafür gespeichert. Codeblöcke, Formeln und lange Links werden beim Vorlesen gekürzt. **Pause** und **Fortsetzen** verwenden die letzte gemeldete Wortgrenze. Ohne Wortgrenzen beginnt der aktuelle kurze Abschnitt erneut. **Stopp**, ein Chatwechsel oder das Schließen des Berichts beendet die Wiedergabe.

Nemo nutzt die Sprachausgabe des Browsers. Stimmen und Verfügbarkeit hängen vom Betriebssystem ab. Die automatische Auswahl bevorzugt lokale deutsche Stimmen. Bei Online-Stimmen kann der Sprachdienst den Text verarbeiten.

## KI-Stimmen · v23.1

1. Unter **Einstellungen → Stimmen** die aktuelle Stimme antippen und nach **KI** filtern. Aus zehn deutschen Stimmen wählen, etwa Mia, Pascal oder Aria. Die Hörprobe liest einen festen Beispielsatz vor. Beim Wechsel der Stimme endet die laufende Probe.
2. **Übernehmen → Speichern** wählen. Unter der Antwort oder im Bericht auf **Vorlesen** tippen. Die Auswahl gilt auf diesem Gerät auch für weitere Chats und Berichte.
3. In der Leiste lassen sich Stimme und Tempo ändern. Eine neue Stimme beginnt am Anfang des laufenden Abschnitts. Beim Ändern des Tempos und nach **Pause → Fortsetzen** läuft dieselbe Aufnahme weiter. Blockiert das Gerät den automatischen Start, **Fortsetzen** antippen.
4. Über **Einstellungen → Stimmen** eine Browserstimme wählen oder im Player auf den Stimmnamen tippen und die neue Stimme mit **Übernehmen** bestätigen. Damit endet die Nutzung von Magpie für künftige Vorlesevorgänge, bis erneut eine KI-Stimme gewählt wird.

### Verarbeitung und Verfügbarkeit

Für die [Sprachausgabe von NVIDIA Magpie](https://build.nvidia.com/nvidia/magpie-tts-multilingual/api) verwendet der Worker den vorhandenen `NVIDIA_API_KEY`. Die [Stimmen für Deutsch](https://docs.nvidia.com/nim/speech/latest/reference/support-matrix/tts.html) werden über die geschützte Route `POST /api/speech` angefragt. Der Schlüssel bleibt im Worker. Für den gewählten Text und für Hörproben wird das NVIDIA-Kontingent genutzt. Zugriff und Verfügbarkeit hängen vom NVIDIA-Konto ab.

Nemo sendet den vorzulesenden Text in kurzen Abschnitten an NVIDIA. Projektdateien, Denkprozess und Gesprächsverlauf werden nicht mitgeschickt. Angaben, die bereits in der Antwort selbst stehen, sind Teil des vorgelesenen Textes. Für vertrauliche Antworten empfiehlt sich eine lokale Browserstimme. Bei einer mit „Cloud“ markierten Browserstimme verarbeitet ein externer Sprachdienst den Vorlesetext.

Der Player lädt höchstens einen Folgeabschnitt vor. Bei **Stopp**, Stimmwechsel und Chatwechsel verwirft er die temporären Audiodaten und bricht ausstehende Anfragen ab. Bereits an NVIDIA übermittelte Abschnitte können dabei schon verarbeitet worden sein. Das Vorlesen speichert auf dem Gerät nur Stimme und Tempo als Einstellung.

Wenn die KI-Stimme nicht verfügbar ist, kann man die Anfrage wiederholen oder zur Browserstimme wechseln. Bei einem abgelehnten Zugriff die Freigabe für Magpie im NVIDIA-Konto prüfen. Den Schlüssel nur in Cloudflare hinterlegen.

## Lokal oder Cloud · v23.2

Der [Vorlesehinweis](#vorlesehinweis--v234) zeigt vor dem Start, wo die Sprachausgabe erfolgt. Unter **Einstellungen → Stimmen** kannst du eine deutsche Magpie-Stimme oder eine Browserstimme auswählen. Beim Wechsel aktualisiert der Player die Angabe.

| Anzeige | Was mit dem Vorlesetext geschieht |
| --- | --- |
| Lokal | Laut Browser erzeugt dein Gerät die Sprache. Nemo schickt für diesen Vorlesevorgang keinen Text an seinen Sprachdienst. |
| NVIDIA-Cloud | Cloudflare leitet den Vorlesetext abschnittsweise an NVIDIA Magpie weiter. Bei der Hörprobe ist es nur der feste Beispielsatz. |
| Cloud bei einer Browserstimme | Der Browser nutzt einen externen Sprachdienst. Steht etwa Microsoft oder Google am Anfang des Stimmnamens, zeigt Nemo diesen Hinweis an. Den tatsächlichen Empfänger kann Nemo dabei nicht verifizieren. Fehlt ein erkennbarer Name, steht dort „Anbieter unbekannt“. |
| Ort unbekannt | Der Browser nennt keinen eindeutigen Verarbeitungsort. Die Stimme kann einen Cloud-Dienst nutzen. |

Die automatische Auswahl bevorzugt eine deutsche lokale Stimme. Die Angaben beruhen auf [localService](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService) und dem Stimmnamen. Wenn eine ausdrücklich gewählte Browserstimme fehlt, öffnet **Vorlesen** die Auswahl erneut. „Lokal“ gilt nur für die Sprachausgabe. Chat, Synchronisierung und Werkzeuge haben eigene Datenwege.

### Modelle und Empfänger

Im Modellmenü und unter **Einstellungen → Modell & Antworten → Welche Daten gehen an welche Cloud?** siehst du die Dienste. Alle Modellanfragen in dieser Installation laufen über den Cloudflare Worker.

| Funktion | Empfänger und Daten |
| --- | --- |
| Integrierte Modelle und eigene NVIDIA-Modell-IDs | NVIDIA erhält die Modellanfrage mit Nachrichten und Anweisungen sowie je nach Auftrag Bildern, Dateiauszügen, Projektdaten und Werkzeugergebnissen. Moonshot AI entwickelt Kimi. Nemo nutzt dafür die NVIDIA-API. |
| Eigene API-Modelle | Der angezeigte Endpunkt erhält Nachrichten, Kontext, automatische Titelanfragen und gegebenenfalls Bilder, Dateiauszüge und Werkzeugergebnisse über Cloudflare. Bei Vermittlern wie OpenRouter kann ein weiterer Anbieter die Anfrage verarbeiten. |
| Bildanalyse und Bilderzeugung | Der Browser erstellt den Bildausschnitt lokal. Die Bildvorschau geht beim Senden an den ausgewählten eigenen Endpunkt oder bei integrierten Modellen an das Bildmodell bei NVIDIA. Seit v23.6 erhält Cloudflare Workers AI für FLUX.1 Schnell die Bildbeschreibung, ggf. mit Projektfakten. Bei automatischer Werkzeugwahl formuliert das gewählte Chatmodell die Bildbeschreibung. |
| Aufgaben und gemeinsame Chats | Die KI erfasst Zeitpläne mit dem gewählten NVIDIA-Modell. KI-Aufträge zur Laufzeit und KI-Antworten in geteilten Chats nutzen Nemotron 3 Ultra bei NVIDIA. Bei geteilten Chats erhält das Modell nur den gemeinsamen Textkontext. |
| Wetter und Verkehr | **Plus → Wetter & Verkehr → Wer erhält welche Daten?** nennt je nach Eingabe Photon, Open-Meteo, OSRM, Overpass oder die Autobahn GmbH. Die [direkten Abfragen und Briefing-Befehle](#wetter-verkehr-und-vorlesen--v230) laufen ohne Chatmodell. Bei Fragen im Chat gehen die Frage und abgerufene Werkzeugergebnisse an NVIDIA. |

Die Anzeige benötigt keine zusätzlichen Berechtigungen oder Cloudflare-Einstellungen.

## Stimmenauswahl · v23.3

Unter **Einstellungen → Stimmen** auf die aktuelle Stimme tippen. Im Player öffnet der Stimmname dieselbe Auswahl. Ohne gespeicherte Wahl nutzt Nemo die automatische Browserstimme.

- **Alle** zeigt die zehn KI-Stimmen in alphabetischer Reihenfolge. Darunter stehen die Browserstimmen nach Verarbeitungsort gruppiert. Innerhalb jeder Gruppe kommen deutsche Stimmen zuerst, dann weitere Sprachen. **Automatisch** steht bei der Stimme, die der Browser aktuell verwenden würde.
- **KI** zeigt die deutschen Magpie-Stimmen. **Lokal** enthält nur vom Browser als lokal gemeldete Stimmen. **Cloud** umfasst NVIDIA und die als entfernt gemeldeten Browserstimmen. Stimmen ohne eindeutige Angabe findest du unter **Alle → Ort unbekannt**.
- Die Suche filtert auf deinem Gerät. Du kannst mehrere Wörter kombinieren, etwa `Deutsch Microsoft` oder `Magpie Mia`. Die Suche bleibt erhalten, wenn der Browser Stimmen nachlädt. Das Kreuz im Suchfeld löscht die Eingabe.
- Wähle eine Stimme aus. Über den Knöpfen siehst du den [Verarbeitungsort](#lokal-oder-cloud--v232). Tippe auf die Zeile für weitere Angaben und den Beispielsatz. **Hörprobe** liest nur diesen Satz und speichert keine Auswahl.
- In den Einstellungen mit **Übernehmen → Speichern** bestätigen. Im Player reicht **Übernehmen**. Eine vorher pausierte Wiedergabe bleibt pausiert.

## Vorlesehinweis · v23.4

Unter einer Antwort und im Wetter- und Verkehrsbericht gibt es für die Sprachausgabe nur noch **Vorlesen**. Das Fenster nennt die Stimme und den [Verarbeitungsort](#lokal-oder-cloud--v232). Erst die Bestätigung startet die Wiedergabe. **Abbrechen** und Escape verwerfen auch ein gesetztes Häkchen.

**Beim nächsten Mal nicht mehr anzeigen** überspringt das Fenster für dieselbe Stimme und denselben Datenweg auf diesem Gerät. Ändert sich die automatisch gewählte Browserstimme oder ihr Verarbeitungsort, fragt Nemo erneut. Unter **Einstellungen → Stimmen → Hinweis vor dem Vorlesen** lässt sich der Hinweis wieder aktivieren. Mit **Speichern** bestätigen.

## Tools · v23.5

Unter **Einstellungen → Tools** steht **Automatische Tool-Aufrufe** ganz oben. Die bisherige Einstellung aus dem Modellbereich bleibt erhalten. Der Schalter **SSH-Rechner verwenden** steuert neue SSH-Aufträge im Chat dieses Browsers. Beide Schalter werden mit **Speichern** übernommen.

- Bei aktivem SSH-Schalter kann man den SSH-Rechner wie bisher ausdrücklich auswählen, auch wenn automatische Tool-Aufrufe ausgeschaltet sind. Es gelten weiterhin die Freigaben des gekoppelten Rechners.
- Beim Ausschalten bleiben Kopplung und bestehende Freigaben erhalten. Bereits gestartete Aufträge können weiterlaufen. Die Verwaltung bleibt zugänglich, etwa um eine Verbindung zu trennen.
- **SSH-Rechner einrichten** und **Plus → SSH-Rechner** öffnen denselben Dialog für Kopplung, Status, Zugriffsrechte, Chat-Aufträge und Anleitungen. Änderungen in diesem Dialog werden direkt wirksam. **Abbrechen** in den Einstellungen macht sie nicht rückgängig.

## Bilderzeugung und Eingabefeld · v23.6

Über **Plus → Bild erzeugen** lässt sich eine Bildbeschreibung direkt senden. Wenn automatische Tool-Aufrufe aktiv sind, kann das Chatmodell das Werkzeug für einen Bildwunsch selbst aufrufen. Beide Wege verwenden [FLUX.1 Schnell](https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/) über die Bindung `AI` des Cloudflare Workers. Die bisherige NVIDIA-Adresse für die Bilderzeugung entfällt. Die Bildanalyse bleibt unverändert.

Das Eingabefeld nutzt den verfügbaren Platz zwischen dem Plus und den Bedienelementen rechts. Anhänge, Hinweise und Statusmeldungen folgen der Breite des Chatbereichs. Der Verlauf behält seine Lesebreite.

Für eine Recherche mit möglichen Teilaufträgen wähle **Plus → Im Hintergrund bearbeiten**. Warte vor dem Schließen auf die Speicherbestätigung oder den Status „In der Warteschlange“. Der Worker speichert den Auftrag in D1 und prüft die Warteschlange jede Minute. Das Ergebnis erscheint beim erneuten Öffnen des Chats und unter **Geplante Aufgaben → Einmalige Hintergrundaufträge**. Seit v23.8 laufen auch normale Textantworten nach der Speicherbestätigung weiter. Die Bilderzeugung ist im Hintergrundmodus nicht verfügbar.

## Kompakte Eingabezeile · v23.7

Die Eingabezeile sitzt mittig im Chat und ist höchstens 960 Pixel breit. Auf schmalen Bildschirmen nutzt sie den verfügbaren Platz. Rechts am Textfeld stehen Tacho, Mikrofon und Sendepfeil. Der Tacho zeigt die aktuelle Denkstufe mit seinem Zeiger an. Ein Klick oder Tipp öffnet die Auswahl. Wenn du mit der Maus über dem Tacho bleibst, erscheint der Name der Stufe. Screenreader lesen ihn ebenfalls vor.

## Textantworten bei geschlossenem Tab · v23.8

Schicke deine Textnachricht wie gewohnt ab. Sobald **Auf dem Server gespeichert** erscheint, kannst du den Tab schließen oder den Computer in den Energiesparmodus versetzen. Die Modellanfrage läuft mit dem gewählten Modell, der Denkstufe und dem übermittelten Kontext weiter. Bei offenem Tab erscheint die Antwort wie bisher Stück für Stück.

- Öffne den Chat im selben Browser und Profil erneut. Nemo lädt die Antwort anhand ihrer lokal gespeicherten Kennung. Nach einer Netzunterbrechung versucht Nemo den Abruf automatisch. Bei Bedarf kannst du **Antwort abrufen** wählen. Ein erneuter Abruf schickt die Frage kein zweites Mal ans Modell.
- **Stopp** oder **Abbrechen** verwirft den Auftrag auf dem Server. Die bereits angezeigte Teilausgabe kann im Chat stehen bleiben. Für gespeicherte Anfragen gilt seit v23.9 die unten beschriebene Wartezeit.
- Cloudflare speichert die Modellanfrage bis zum ersten gesicherten Zwischenstand und ersetzt sie durch die Ausgabe. Für den Abruf ist die Antwort dort bis zu sieben Tage verfügbar. Danach wird dieser Zwischenspeicher aufgeräumt. Bereits geladene Antworten bleiben im normalen Chatverlauf.
- Das gilt für neue Textnachrichten mit verfügbarem Browserspeicher. Bei Anhängen, Bildkontext, SSH, manuellen Werkzeugen, Bearbeitungen, erneuter Generierung und sehr großen Modellanfragen bleibt der Tab erforderlich. Ohne Speicherbestätigung kann die Verarbeitung beim Schließen abbrechen.
- Nachträgliche Hinweise brauchen den geöffneten Chat. Beim Wiederöffnen zeigt Nemo gespeicherte Ergebnisse an. Ein Abruf startet keine Werkzeuge. Für eigenständige Recherche mit Quellen und Teilaufträgen nutze **Plus → Im Hintergrund bearbeiten**.

## Werkzeugaufrufe und Teilantworten im Hintergrund · v23.9

Aktiviere **Einstellungen → Tools → Automatische Tool-Aufrufe** und sende eine normale Textnachricht. Probiere etwa „Finde die Semperoper und die Frauenkirche in Dresden und vergleiche die Orte auf einer Karte“. Warte auf **Auf dem Server gespeichert**. Öffne den Chat später im selben Browserprofil. Du siehst die Antwort und die zugehörigen Werkzeugergebnisse. **Stopp** beendet die weitere Verarbeitung. Bereits abgeschickte externe Anfragen können dabei noch abgeschlossen werden.

- Bei nativen Werkzeugaufrufen kann der Server die Websuche, Wetter und Verkehr, Ortssuche und Ortsvergleich, Wikipedia, unterstützte Links und Preisportale, Microsoft Learn, Cloudflare Docs, DeepWiki, Bildgenerierung und vom Modell angeforderte Teilaufträge bearbeiten. Je nach Werkzeug erhalten die bereits konfigurierten Dienste die gleichen Eingaben wie bei geöffnetem Chat. Ergebnisse gehen zur Auswertung an das ausgewählte Modell.
- Für Python im Browser und die Steuerung einer geöffneten Karte muss der Tab offen bleiben. Das gilt auch für gemeinsame Aufrufe mit solchen Werkzeugen, SSH, manuell über **Plus** gestartete Werkzeuge, Anhänge, vorab im Browser aufgeteilte Aufgaben und Modelle ohne native Werkzeugaufrufe. Kontoaktionen und Freigaben werden im Hintergrund nicht ausgeführt.
- Bei HTTP 503 vor der Ausgabe versucht Nemo dieselbe Modellrunde nach 2, 5 und 10 Sekunden erneut. Längere Wartehinweise des Anbieters haben Vorrang. Das Zeitfenster für den Start der Wiederholungen beträgt 90 Sekunden. Der Chat zeigt den Versuch an. Bei einer endgültigen Absage kannst du **Neu generieren** wählen. Eine leere Fehlermeldung aus v23.8 wird dabei durch einen neuen Auftrag ersetzt.
- Nemo sichert Zwischenstände im Browser und auf dem Server. Beim Wiederverbinden ergänzt es den vorhandenen Text. Falls nur ein Teil vorliegt, wähle **Antwort fortsetzen** und lass den Tab für die Fortsetzung offen. Bei einem Ausfall können die letzten Zeichen seit dem letzten Speicherstand fehlen.

## Projekt- und Chatzugriff pro Aufgabe · v23.10

Unter **Geplante Aufgaben** einen Zeitplan öffnen oder neu anlegen. Unter **Subagenten bei Bedarf einsetzen** den Schalter **Zugriff auf Projekt oder Chats erlauben** aktivieren. Quelle auswählen und **Zeitplan speichern**. Die Auswahl ist unabhängig von der Subagenten-Option und der Zuordnung zu einem Projekt. Bei neuen Aufgaben ist der Zugriff aus. Bisherige Projektzeitpläne behalten ihren Projektzugriff.

| Einstellung | Woher Nemo den Kontext nimmt |
| --- | --- |
| Aus | Die Aufgabe erhält keine Projekt- oder Chatdaten. |
| Ein Projekt | Gespeicherte Fakten, Dateinamen und Textauszüge des ausgewählten Projekts. Für Chattexte muss im Projekt **Auszüge aus anderen Projektchats mitverwenden** aktiviert sein. |
| Alle Chats | Nemo durchsucht die synchronisierten Unterhaltungen inklusive Projektchats unabhängig vom projektinternen Schalter. Projektfakten und Projektdateien werden bei dieser Auswahl nicht zusätzlich geladen. |

Ein Beispiel für **Alle Chats** ist „Finde offene Fragen zum Umzug und fasse die nächsten Schritte zusammen“. Bei einem einzelnen Projekt bietet sich „Vergleiche den aktuellen Stand mit dem letzten Bericht und liste offene Punkte auf“ an.

Die Auswahl gilt für jeden künftigen KI-Lauf inklusive aktivierter Subagenten. Nemo wählt anhand von Begriffen aus dem Auftrag und der Aktualität kurze Textstellen aus. Pro Lauf sind bis zu 24.000 Zeichen Nachrichtentext möglich. Die Auswahl kann Lücken haben. Gelöschte oder nur lokal gespeicherte Chats, getrennt gespeicherte Denkprozesse, Werkzeugdaten und Anhänge werden nicht als Chattext geladen. Die ausgewählten Inhalte gehen über Cloudflare an Nemotron 3 Ultra bei NVIDIA. Die Direktbefehle `/wetter`, `/verkehr` und `/fahrt` verwenden kein Chatmodell und benötigen diese Freigabe nicht.

Zum Entziehen den Schalter ausschalten und speichern. Frühere Ergebnisse bleiben im Aufgabenverlauf. Ergebnisse aus **Alle Chats** oder einem fremden Projekt fließen nicht automatisch als Hintergrundmaterial in die Chats des zugeordneten Projekts ein. Wird das Quellprojekt aufgelöst, pausiert die Aufgabe. Bei einer allgemeinen Aufgabe kann anschließend eine neue Quelle gewählt werden.

## Plugins und SSH · v23.12

Unter **Einstellungen → Tools** entscheiden drei unabhängige Schalter, was Nemo im normalen Chat selbst auswählen darf. Mit **Speichern** werden sie für diesen Browser übernommen.

- **Automatische Tool-Aufrufe** steuert z. B. Websuche, Wetter und Python.
- **Plugins verwenden** ist anfangs ausgeschaltet. Nach dem Einschalten kann Nemo GitHub, Gmail, Google Kalender oder Google Drive auswählen. Bei einem direkten Link zur Startseite eines GitHub-Repositories kann Nemo mit vorhandenen Rechten den letzten Commit und die Einträge im Stammverzeichnis abrufen. Für Dateiinhalte, E-Mails und Termine öffnet sich die passende Auswahl. Erst nach Freigabe setzt Nemo die Antwort mit diesen Inhalten fort. Schließen überspringt das Plugin. Manuell bleiben alle vier Dienste unter **Plus → Plugins** erreichbar.
- **SSH-Rechner verwenden** erlaubt Nemo, bei passenden Fragen den letzten Systembericht abzurufen. Für die Zeitzone oder die Version von Git, Python, Node.js, Pandoc oder FFmpeg braucht der Helfer eine aktive Lesefreigabe. Beispiel „Welche Git-Version läuft bei mir?“ Für weitergehende Aufträge gelten die bisherigen SSH-Rechte und Bestätigungen. Die Verwaltung bleibt unter **Plus → Verbindungen → SSH-Rechner**.

Für die persönliche Auswahl und SSH muss der Chat geöffnet bleiben. Beim späteren Abrufen einer gespeicherten Antwort startet Nemo keine persönliche Abfrage. Nach einer automatischen Plugin-Auswahl oder einer automatischen SSH-Leseabfrage schließt Nemo die Antwort ohne weitere Werkzeugaufrufe ab. [Einrichtung und Datenübertragung](INTEGRATIONEN.md#automatische-auswahl-im-chat)

## Interaktiver Cloud-Browser · v24.0

Historischer Ablauf. Für die aktuelle Version gilt [Cloud-Browser im Chat](#cloud-browser-im-chat--v241).

1. **Plus → Cloud-Browser** öffnet einen Dialog. Eine öffentliche HTTPS-Adresse eintragen oder den Wikipedia-Vorschlag wählen. Erst **Öffnen** startet eine eigene Sitzung in Cloudflare Browser Run. Die Website hat ein separates Browserprofil. Die vorhandene Browser-Recherche für Artikel und Produkte bleibt bestehen.
2. **Selbst bedienen.** In das Seitenbild tippen, mit den Pfeilen scrollen und mit **Aktualisieren** eine neue Ansicht abrufen. Für erkannte Textfelder erscheint eine Eingabe. Über **Seitentext** lässt sich der sichtbare Text prüfen und bearbeiten.
3. **Mit Nemo arbeiten.** Einen Auftrag eintragen. **Öffnen & starten** oder **Nemo starten** erlaubt bis zu acht Schritte pro Durchlauf. Nemo liest sichtbare Texte und Bedienelemente, kann scrollen und schlägt Klicks, Eingaben oder Enter vor. Vor jedem solchen Vorschlag den angezeigten Inhalt und das Ziel prüfen. **Einmal erlauben** führt diesen Schritt aus. **Ablehnen** oder **Pause** stoppt die weitere Steuerung. Eine bereits übermittelte Aktion kann noch ankommen. Bei einem Wechsel in den Hintergrund pausiert die KI.
4. **Live übernehmen** pausiert Nemo und fordert einen privaten, kurz gültigen Link an. **Live-Ansicht öffnen** öffnet den Tab bei Cloudflare. Dort selbst mit Maus und Tastatur arbeiten. Link geheim halten. Passwörter und Codes gehören ausschließlich auf die geprüfte Zielseite. Schließe den Live-Tab und wähle **Aktualisieren**, bevor du die Aufgabe fortsetzt. Die Vorschau im Dialog aktualisiert sich nach Schritten und auf Anforderung.
5. **Datei übertragen.** Wenn ein Dateifeld erkannt wird, eine lokale Datei bis 2 MiB wählen. Vor dem Übertragen Dateiname, Größe und Website prüfen. Eine Freigabe gilt einmalig. Die Website kann sofort mit der Verarbeitung beginnen. Für sensible oder verbindliche Schritte wie Bezahlen und Versenden selbst übernehmen.
6. **Ergebnis prüfen.** Bei manuellem Start wird der freigegebene Text an den bestehenden Chatentwurf angehängt. Bei einer Anfrage aus dem laufenden Chat wird er nach **Für Antwort freigeben** direkt für die Antwort verwendet. Beides beendet die Sitzung. **Beenden** verwirft die Auswahl. Die abgeschlossenen Aktionen auf der Website bleiben wirksam.

Unter **Einstellungen → Tools** lässt sich **Cloud-Browser vorschlagen** unabhängig von anderen Werkzeugen einschalten. Bei einem Link im normalen Chat kann das Modell den Dialog mit der Nutzeradresse öffnen. Die Person bestätigt den Start. Aus einem gespeicherten Hintergrundauftrag oder bei dessen späterem Abruf startet keine interaktive Sitzung.

**Daten und Grenzen.** Cloudflare betreibt die Sitzung. Zielseiten erhalten die dort eingegebenen Daten und freigegebenen Dateien. Mit KI-Auftrag erhält das ausgewählte Modell über Cloudflare den Auftrag, die Seitenadresse ohne Suchparameter und Fragment, Titel, sichtbare Textauszüge, Bedienelemente und bisherige KI-Schritte. Dies kann nach einer Anmeldung persönliche Daten umfassen. Empfänger ist NVIDIA oder der ausgewählte eigene API-Anbieter. Das Seitenbild und der private Live-Link gehen nicht an das Modell. Bei erkannten Passwort- und Codefeldern pausiert Nemo. Eine automatische Erkennung kann Felder übersehen. Keine Geheimnisse im Auftrag oder in URLs angeben.

Die Sitzung nutzt das Cloudflare-Kontingent und kann nach zwei Minuten Inaktivität ablaufen. Die KI arbeitet im Hauptdokument einer Seite. Manche Websites blockieren Cloud-Browser oder benötigen eine persönliche Übernahme, etwa bei eingebetteten Formularen, Anmeldungen oder Sonderfenstern.

## Cloud-Browser im Chat · v24.1

1. **Auftrag eingeben.** Im normalen Chat eine öffentliche HTTPS-Adresse und die Aufgabe angeben. Für bekannte Seiten wie Instagram genügt auch der Name. Das Modell kann `cloud_browser` als Werkzeug wählen. Ausdrückliche Browser- und Videoaufträge können direkt starten. Auch die eigene öffentliche Nemo-Adresse ist erreichbar. Der separate Cloudflare-Browser übernimmt keine lokale Anmeldung.
2. **Mitverfolgen.** Der Chat zeigt die Website, das aktualisierte Seitenbild und die letzten Schritte. Nemo klickt, scrollt, wartet und füllt gewöhnliche Felder ohne einzelne Bestätigung aus. Nach bis zu 24 Schritten ist **Fortsetzen** möglich. **Pause** hält die weitere Steuerung an. Schon übermittelte Aktionen können wirksam bleiben.
3. **Anmelden.** Bei einem unterstützten Anmeldeformular die angezeigte Website prüfen. Den Passwortmanager wählen oder die separaten Anmeldefelder nutzen. Die Freigabe umfasst das Anmelden und die Verarbeitung der danach sichtbaren Kontoinhalte auf dieser Website für den Auftrag. Erkannte andere private Seiteninhalte und persönliche Eingaben haben eigene Freigaben.
4. **Datei übertragen.** Für „Lade auf Instagram mein Video hoch“ einen einzelnen Anhang mitsenden oder die Datei bei Aufforderung auswählen. Die Upload-Freigabe zeigt die Zielwebsite an. Ein Dateifeld kann eine Übertragung sofort auslösen. Eine eingefügte Datei ist noch kein Beleg für eine Veröffentlichung. Pro Auftrag ist ein automatischer Upload bis 64 MiB möglich.
5. **Entscheiden.** **Einmal zulassen** speichert keine Regel. **Für diesen Chat** gilt für den aktuellen Chat auf diesem Gerät. **Immer zulassen** bleibt für andere Zwecke wie Uploads verfügbar. Anmeldungen sind an HTTPS-Ursprung, Chat und Modell gebunden. Tresorfreigaben im Passwortmanager widerrufen. Manuelle Anmeldungen und andere Regeln unter **Einstellungen → Tools → Browser-Freigaben verwalten** widerrufen. Bereits erfolgte Übertragungen bleiben wirksam.
6. **Weiterarbeiten.** Nach der Freigabe setzt Nemo den Auftrag fort. Das Ergebnis geht im Chat direkt in die Antwort ein. Der manuelle Dialog über Plus behält die Entwurfsprüfung. Die automatische Nutzung lässt sich unter **Einstellungen → Tools** ausschalten.

**Browserlimits ab v25.3.** Eine Antwort mit HTTP 429 kann eine kurzfristige Begrenzung, belegte Browserplätze oder das Tageslimit bedeuten. Solange Cloudflare beim Start keinen Tab zugeteilt hat, wartet Nemo bei einer kurzen Sperre auf den angegebenen Zeitpunkt und versucht den Start einmal erneut. Ohne Zeitangabe wartet es 20 Sekunden. Bei mehr als 25 Sekunden Wartezeit oder bestätigtem Tageslimit erscheint ein Hinweis. Ein laufender Auftrag wird bei einer solchen Ablehnung nicht erneut abgesendet. Nemo zeigt den Hinweis im Chat direkt an, sodass das Modell keine Vermutungen über das Kontingent oder einen Klickpfad ergänzt.

**Kimi K3.1 Pro ab v25.2.** Für die Steuerung des Cloud-Browsers verwendet Nemo niedrigen Denkaufwand. Es verarbeitet die vollständige Antwort und prüft das Ziel in der aktuellen Ansicht. Bei leerer, abgebrochener oder ungültiger Ausgabe und kurzen Dienststörungen stellt Nemo die Modellanfrage einmal erneut. Bereits übermittelte Browseraktionen werden dabei nicht wiederholt. Bleibt die Entscheidung unklar, pausiert der Browser. **Fortsetzen** startet einen neuen Durchlauf auf der aktuellen Seite.

**Automatische Aktualisierung ab v24.2.** Passt das Ziel vor einem Schritt nicht mehr zur Ansicht, verwirft Nemo die Aktion und ruft die aktuelle Ansicht im selben Tab ab. Im KI-Modus prüft Nemo die Freigaben erneut und plant mit den aktuellen Bedienelementen weiter. Nach drei aufeinanderfolgenden Änderungen pausiert Nemo. Im manuellen Modus wird die Ansicht ebenfalls aktualisiert. Einen verworfenen Klick führst du bei Bedarf selbst neu aus. Nach einer bewussten Live-Übernahme bleibt die Rückgabe an Nemo manuell.

Nemo erkennt, ob sich das Hauptdokument nach unten oder oben scrollen lässt. Es kann mehrere überlappende Ausschnitte prüfen, etwa um Links und Formularfelder weiter unten zu erreichen. Jeder Scrollschritt zählt zum Limit von 24 Schritten. Für eingebettete Bereiche oder Seiten mit eigener Scrollsteuerung kann die Live-Übernahme nötig sein.

**Daten und Grenzen.** Website und Cloudflare verarbeiten die dort verwendeten Anmeldedaten und Dateien. Anmeldefelder werden getrennt von Chat und Modellanfragen verarbeitet. Das gewählte Modell bei NVIDIA oder dem eigenen API-Anbieter erhält über Cloudflare Auftrag, Seitentitel, Adresse ohne Query und Fragment, sichtbare Textauszüge, Bedienelemente und Schritte. Das Vorschaubild und der Live-Link bleiben außerhalb der Modellanfrage. Das Ergebnis wird Teil der Chatantwort. Für normale Chat-Anhänge gelten die bestehenden Speicher- und Synchronisierungsregeln. Wer eine Datei nur für die Website verwenden möchte, wählt sie im Browser aus.

Die Erkennung privater Inhalte ist heuristisch. Im Hauptdokument werden gängige Formulare unterstützt. Sicherheitsabfragen, eingebettete Formulare, Zahlungs- und Löschvorgänge oder Sperren der Website können eine manuelle Übernahme erfordern. Der Tab muss für die Steuerung geöffnet bleiben. Die Cloudflare-Sitzung kann nach zwei Minuten Inaktivität ablaufen.

## Update zur Roadmap · Weitere Bereiche im Tab Tools

Diese Übersicht zeigt den Ausbau unter **Einstellungen → Tools**. Die Termine für offene Punkte stehen noch aus.

- [x] Cloud-Browser mit automatischer Bedienung im Chat, Vorschau und Freigaben je Website · v24.1
- [x] Gedächtnis zwischen Chats mit einsehbaren, korrigierbaren und löschbaren Einträgen und separater Dateisuche · v25.0
- [x] Passwortmanager mit separater Freigabe je Chat
- [ ] Dauerhaft verbundene lokale Ordner mit getrennten Lese- und Schreibrechten
- [ ] Terminal-Sandbox auf dem eigenen PC. Für die Umsetzung bleibt die ausdrückliche Genehmigung erforderlich.

## Benutzerdefinierte Modelle

### Eigener API-Endpunkt und API-Schlüssel · v23.11

- [x] Benutzerdefinierte Modelle als eigene Einträge anlegen, bearbeiten und im Chat auswählen. Für jeden Eintrag einen Anzeigenamen, die Modell-ID, die URL des API-Endpunkts und den API-Schlüssel hinterlegen. In dieser ersten Ausbaustufe ist ausschließlich die API-Anbindung mit eigener URL und Schlüssel vorgesehen.
- [x] Den Schlüssel geschützt speichern und nur an den zugehörigen Endpunkt senden. In der Modellauswahl anzeigen, wo das Modell läuft und welcher Dienst die Chatdaten erhält. Unbekannte Angaben klar kennzeichnen.

Wähle oben im Chat **Eigene API-Modelle …** oder unter **Einstellungen → Modell & Antworten** den Punkt **Eigene API-Modelle verwalten**. Wähle eine Vorlage oder trage die Daten selbst ein. **Speichern & nutzen** aktiviert das Modell sofort auf diesem Gerät. Im selben Dialog lassen sich gespeicherte Modelle bearbeiten oder löschen. Das Löschen des aktiven Eintrags wechselt auf diesem Gerät zum letzten NVIDIA-Modell zurück.

Nemo unterstützt öffentliche HTTPS-Endpunkte für OpenAI-kompatible Chat Completions mit Bearer-Schlüssel. Bild- und Werkzeugunterstützung hängen vom Modell ab. Bei einem eigenen Endpunkt bleiben auch Bildfragen bei diesem Dienst. Für Zeitpläne, gemeinsame Chats und KI-Vorschläge in Gmail und GitHub bleiben die bisherigen NVIDIA-Wege bestehen.

### Späteres Update · Kontoanmeldung und lokale Erkennung

- [ ] Claude und ChatGPT als benutzerdefinierte Modelle über die Anmeldung beim jeweiligen Anbieter einbinden. Nutzer sollen weder eine Endpunkt-URL noch einen API-Schlüssel eingeben müssen. Vor der Umsetzung prüfen, welche offiziellen Anmeldeverfahren den Modellzugriff aus Nemo erlauben.
- [ ] Eine lokal laufende Ollama-Instanz und ihre installierten Modelle automatisch erkennen. Nutzer können gefundene Modelle direkt übernehmen und im Chat als lokal auswählen, ohne URL oder API-Schlüssel einzugeben.

## Langzeitgedächtnis und Dateien · v25.0

In **Einstellungen → Tools** gibt es die beiden unabhängigen Schalter **Langzeitgedächtnis** und **Dateien aus allen Chats**. Beide sind standardmäßig aus und werden auf diesem Gerät gespeichert. **Plus → Gedächtnis & Dateien** öffnet die Verwaltung, sobald mindestens eine Funktion aktiv ist. Über die Einstellungen kannst du auch bei ausgeschalteten Funktionen gespeicherte Einträge und lokale Kopien löschen.

### Erinnerungen

Schreibe im normalen Chat „Merke dir: Ich nutze Linux.“ oder wähle unter einer Nachricht **Merken**. Prüfe den Inhalt und wähle den Geltungsbereich. Der Befehl öffnet zunächst den Editor. Erst die Bestätigung speichert die Notiz. In Projektchats ist das aktuelle Projekt vorausgewählt. Beim Auflösen des Projekts werden die zugehörigen Notizen gelöscht.

Nemo speichert bis zu 100 Notizen mit je 1.000 Zeichen in Cloudflare D1. Für eine private Chatfrage erhalten Einträge mit passenden Suchbegriffen und Einträge zum aktuellen Projekt Vorrang. Bis zu 20 Notizen mit insgesamt höchstens 6.000 Zeichen können das ausgewählte Modell erreichen, auch allgemeine Vorlieben ohne Worttreffer. Unter der Antwort steht, wie viele Erinnerungen berücksichtigt wurden. Speichere keine Zugangsdaten. Die Notizen geben keine Werkzeuge oder Konten frei.

### Erinnerungsvorschläge · v25.1

Bei aktivem Langzeitgedächtnis ist **Einstellungen → Tools → Erinnerungen vorschlagen** voreingestellt. Der Schalter lässt sich unabhängig von der Nutzung gespeicherter Notizen abschalten. Die Erkennung läuft beim normalen Senden im Browser anhand deutscher und einiger englischer Formulierungen. Sie braucht keine weitere Modellanfrage. Sie prüft die eigene neue Nachricht ohne Anhänge. Modellantworten und Dateien bleiben ausgenommen. Für ältere Chats gelten die nachfolgenden Einstellungen.

Schreibe zum Beispiel „Wir haben uns für TypeScript entschieden. Wie richten wir das Projekt ein?“ Unter der fertigen Antwort erscheint höchstens ein Vorschlag mit dem Originalsatz und dem Geltungsbereich. **Vorschlag prüfen** öffnet den Editor. Erst **Erinnerung speichern** übernimmt die Notiz. **Verwerfen** unterdrückt denselben Wortlaut im selben Geltungsbereich vorübergehend in diesem Tab. Die App speichert die Vorschlagskarte nicht im Verlauf. Sie verschwindet auch beim Weiterschreiben oder Neuladen.

Erkannte Fragen, einmalige Wünsche, Hinweise auf Zugangsdaten und bereits gleichlautende Notizen werden übersprungen. Die Regeln können etwas übersehen oder einen unpassenden Satz auswählen. Prüfe deshalb Text und Geltungsbereich vor dem Speichern. Über **Merken** kannst du weiterhin selbst einen Eintrag anlegen.

### Erinnerungen aus früheren Chats · v27.1

Mit aktiviertem Langzeitgedächtnis öffnet **Plus → Gedächtnis & Dateien → Aus Chats** eine lokale Suche. Wähle Chats ohne Projekt, ein bestimmtes Projekt oder alle privaten Chats einschließlich der Projekte. Beim Öffnen ist der aktuelle Bereich ausgewählt. Die Suche prüft die verfügbaren eigenen Textnachrichten ohne Anhänge im gewählten Bereich. Sie überspringt als geteilt erkannte Chats, Modellantworten, Werkzeugmodi und erkannte Zitate. Der eigenständige KI-Agent hat sein eigenes Gedächtnis.

Die Liste gruppiert gleichlautende Aussagen pro Bereich und zeigt häufigere Treffer zuerst. Für wiederkehrende Wünsche wie „Antworte auf Deutsch.“ braucht es zwei verschiedene Chats. Eine klare Entscheidung wie „Wir haben uns für TypeScript entschieden.“ genügt einmal. Die Erkennung verwendet Sprachmuster und kann Aussagen übersehen oder überholte Angaben finden. Mit dem Suchfeld filterst du die Vorschläge nach Text, Projekt und Chatnamen. Nach jeweils 20 Treffern kannst du weitere anzeigen.

**Vorschlag prüfen** öffnet den Originalsatz mit dem Bereich des Ursprungschats. Prüfe Text und Geltungsbereich. Erst **Erinnerung speichern** legt einen Eintrag in Cloudflare D1 an. **Verwerfen** blendet den Vorschlag vorübergehend im aktuellen Tab aus. Die Suche selbst sendet keine Fundstellen an das Modell und verändert keine bisherigen Chats.

Unter **Einstellungen → Tools** kannst du zusätzlich **Ältere Chats im normalen Chat einbeziehen** einschalten. Das ist zunächst aus und erfordert **Langzeitgedächtnis** und **Erinnerungen vorschlagen**. Wenn die neue Nachricht selbst keinen Vorschlag ergibt, sucht Nemo anhand gemeinsamer Begriffe in bis zu 20 anderen Chats mit jeweils bis zu 30 letzten Nachrichten. Innerhalb eines Projekts zählen nur Chats dieses Projekts, außerhalb nur Chats ohne Projekt.

### Dateien

Die Suche berücksichtigt verfügbare Chat-Anhänge und erzeugte Dateien, auch aus anderen Projekten. Reine Cloud-Browser-Uploads bleiben ausgenommen. Du kannst nach Dateiname oder Ursprungschat filtern, eine Vorschau öffnen und die Datei erneut anhängen. Originale bleiben im bisherigen Browser. Auf anderen Geräten stehen je nach Synchronisierung Textauszüge oder Bildvorschauen zur Verfügung. Eine mit **Lokal behalten** angelegte Kopie bleibt bis zum Löschen der Kopie oder der Browserdaten erhalten.

Nemo sendet auf Nachfrage bis zu 50 Dateinamen oder bei eindeutig genannten Dateien bis zu drei Textauszüge von je maximal 6.000 Zeichen über Cloudflare an das gewählte Chatmodell. Bei gleichen Namen die gewünschte Datei über die Liste anhängen. Für die Bildanalyse ein Bild erneut anhängen. Bei automatisch abgerufenen Dateidaten werden für diese Antwort keine weiteren Werkzeuge angeboten.

Diese Funktionen erweitern die normale private Chatantwort. Freigegebene Gastchats und geplante Aufgaben erhalten keinen eigenen Zugriff auf das Gedächtnis. Bereits gestartete Aufträge, versandte Inhalte und bisherige Antworten bleiben beim Abschalten oder Löschen unverändert.
