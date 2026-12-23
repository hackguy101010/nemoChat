# Backend von Nemo Chat

## Selbsttest des SSH-Desktops · v32.7

Der lokale Aufruf `--check-desktop` wählt im festen SSH-Einstieg den Modus `diagnose`. Ein Paket von Nemo wird ausschließlich im Modus `packet` verarbeitet. Der Selbsttest ist weder als Agentenwerkzeug noch als Desktop-Operation erreichbar und wird nicht automatisch ausgeführt.

Nach der Prüfung von Engine und Image-ID reserviert der Test einen Start in derselben SQLite-Datenbank wie die normalen SSH-Desktop-Sitzungen. Der Container verwendet die regulären Limits, ein leeres `tmpfs` unter `/work` und eine maximale Laufzeit von 60 Sekunden. Das Aufräumen bezieht sich nur auf die vollständige, geprüfte ID des gestarteten Testcontainers. Der Test meldet keine Bilddaten an den Worker.

## Verbindungsabbrüche beim SSH-Desktop · v32.7

Bei Verlust der ersten Abholantwort darf der Helfer nach vier Sekunden dieselbe Auftragsnummer erneut erhalten. Sobald die Prüfung der Bestätigung beginnt, ist die Übergabe gesperrt. Der aktualisierte Helfer darf nach einem frühen Transportfehler nur das Ergebnis einmal erneut übermitteln. SSH-Eingaben und Containerstarts werden nie automatisch wiederholt.

Bei einer geänderten Freigabe, dem Abmelden des Helfers, einem entfernten Befehlszugang oder einer gelösten Kopplung wird ein wartender Abruf für die betroffene Sitzungsrevision zusätzlich abgebrochen. Die Berechtigungsprüfung in D1 bleibt maßgeblich. Eine bereits übergebene Aktion kann am Ziel weiterlaufen.

## Linux-Desktop über den SSH-Helfer · v32.6

Der vorhandene Befehlszugang kann optional Bildschirmaktionen übernehmen. `office/build.mjs` bettet den lokalen Broker, den SSH-Einstieg und den festen Docker-Baukontext in den Download `/nemo-ssh-status.py` ein. Nur der lokale Aufruf mit `--setup-desktop` baut das Image. `--jobs --desktop` prüft Linux, Rootless Docker, cgroups v2 und die lokal hinterlegte Image-ID. SSH-Host, Python-Einstieg und Quelldateien stammen aus dem lokalen Helfer. Der Worker liefert ausschließlich ein Datenpaket. Im SSH-Modus gibt es keinen Broker-Port, kein Worker-Secret für den Rechner und keine zusätzliche Cloudflare-Bindung.

- **Kopplung.** Protokoll 2 meldet optional `canDesktop`. Nur die angemeldete Verwaltung kann `allowDesktop` setzen. Der zusätzliche Suffix `+desktop` der gespeicherten Obergrenze und Stufe wird vor der Auswertung gewöhnlicher Befehle abgetrennt. Der Wechsel der Freigabe erzeugt eine neue Revision. Ältere Helfer, Windows und erneute Anmeldungen starten ohne Desktop.
- **Bereich.** Beide Dienste `computer` und `ssh` müssen zugelassen sein. Der Betrachter ist an die aktuelle Sitzung und Revision gebunden. Die Gegenstelle erhält eine eigene zufällige Steuerkennung. Die Projektlaufwerke der zwei Transportwege haben getrennte IDs. Ein gesperrtes oder verlorenes Ziel löst keinen Wechsel zum anderen Rechner aus. Coding-Tests erfordern pro Lauf eine neue Prüfung der Dateiauswahl.
- **Transport.** `ssh-desktop.js` verwendet einen eigenen Namensraum der vorhandenen Durable-Object-Klasse `ChatReply`. Ein Objekt hält höchstens einen laufenden Auftrag für 26 Sekunden im Arbeitsspeicher. Normale Antworten verwenden UUIDs und einen anderen internen Host. `poll` übergibt nur die Auftrags-ID und die Freigaberevision. `deskConfirm` prüft zusätzlich die Bereichsrevision und darf das Paket höchstens einmal ausliefern. `deskResult` übermittelt das Ergebnis unter derselben Kennung. Der Worker prüft die Freigabe und Bereichsrevision erneut vor der Anzeige. Eingaben, Dateiinhalte und Bilder landen weder in `ssh_requests` noch im persistenten Objektspeicher. Große Antworten bis 2,4 MB werden ausschließlich für Desktop-Ergebnisse des authentifizierten Helfers akzeptiert.
- **Linux-Ziel.** `cloud-computer/ssh_bridge.py` verarbeitet pro SSH-Aufruf ein Paket über stdin. Es nutzt das lokale private Zustandsverzeichnis, eine Dateisperre, Zeitfenster und einmalige UUIDs. Der Broker erlaubt nur seine vorhandenen Desktop- und Testaktionen. Rootless-Container haben kein externes Netz, keine Host-Verzeichnisse und keine Docker-Schnittstelle. Nur der explizite Image-Bau lädt Pakete. Der Desktop endet nach 15 Minuten, die Volumes bleiben erhalten. Bei einem Verbindungsabbruch kann ein bereits bestätigter Schritt ausgeführt worden sein.

[Einrichtung und Betriebsgrenzen](cloud-computer/README.md#einrichtung-über-ssh)

## Startprüfung des Linux-Brokers

`python3 broker.py --check` prüft die Rootless-Engine, Ressourcenlimits und das Image, ohne Container zu starten. Der Broker bindet alle neuen Sitzungen, Sicherungen und Tests bis zu seinem Neustart an die ermittelte Image-ID. Die [Betriebsanleitung](cloud-computer/README.md) beschreibt den aktualisierten Eingang und die gemeinsame Installation von Broker und Image.

## Build-Status zum geprüften Commit · v32.5

`codeBuild` verlangt eine einzelne Bestätigung sowie die Freigabe der Dienste GitHub und GitHub-Builds. Der Abruf verwendet keine Kontotoken. Nur Ergebnisse für den ausgewählten vollständigen Commit werden übernommen. Maximal zwölf Checks und vier Fehlerhinweise werden angezeigt. Der Bereich wird vor der Abfrage und vor der Rückgabe geprüft. Logs und Fehlerhinweise werden als Text dargestellt. Die Formatierung validiert JSON und ändert nur den Leerraum außerhalb von Zeichenketten.

## Mobile Bearbeitung und Coding-Berichte · v32.4

Der manuelle Zielstart `withReport` prüft Bereich, Revision, aktives Arbeitsziel, übereinstimmenden Bericht und einzelne Bestätigung. Er respektiert Diensteliste, Quellenrechte, Modellsperre und Budgets. Nur dieser Auftrag erhält den Bericht in `goalState.codingReport` als nicht vertrauenswürdige Daten. Automatische Folgeläufe übernehmen das Feld nicht. Der normale Arbeitsstand bleibt erhalten.

## Direkte Antworten und wirksame Sperren · v32.3

Vor der Kalenderabfrage wird nach Rückkehr aus der Google-Kontoauswahl die Agentenrevision erneut geprüft. Die Prüfung der Gäste vor der Terminänderung bleibt bestehen. Gespeicherte Rechte werden beim Eingrenzen der Dienste nicht entfernt. Bei vollständig leerer Werkzeugauswahl ist kein Modellaufruf zur Werkzeugwahl nötig. Kurze Übersetzungen und Entfernungsfragen sind eng auf eigenständige Aufträge begrenzt.

## Isolierte Linux-Tests · v32.2

Die manuell bestätigte Desktop-Operation `check` verbraucht eine Agentenrevision und einen Start aus dem Tageslimit des Brokers. Sie gibt keinen Ansichts- oder Steuerungstoken aus. Worker und Broker prüfen Dateityp, Pfade, Modus und Größe. Der Broker startet einen kurzlebigen Container mit festen Argumenten, ohne Netzwerk und ohne das Projektvolume. Die begrenzte Textausgabe geht nur an den berechtigten Bereich. Dienstdateien und Docker-Image gemeinsam aktualisieren. Siehe [Einrichtung](cloud-computer/README.md).

## GitHub im Coding-Tab · v32.1

`codeGit` prüft die GitHub-Freigabe des Agentenbereichs und nutzt die vorhandene Lese- und Rechteprüfung. Die manuelle Vorschau erfordert die passenden GitHub-Rechte, berücksichtigt den aktuellen Branchstand und erlaubt nur Erstellen und Bearbeiten. Ihre Signatur bindet Sitzung, Bereich, Revision, Titel, Dateien und Ablaufzeit. Der normale Chat und Coding haben getrennte Vorschauen. GitHub erhält eine Mutation mit `expectedHeadOid`. Fehler führen zu keiner automatischen Wiederholung.

## Coding im Projekt · v32.0

`/coding` ist Eigentümern vorbehalten. Der Browser trennt Entwürfe im Arbeitsspeicher nach Agentenbereich. Die HTML-Vorschau rekonstruiert eine begrenzte Menge von Elementen in einem Sandbox-Frame ohne Skripte oder externe Quellen. `GET /api/agent?coding=1&space=…` liefert die nötigen Rechte und Zielnamen. `coding`, `codeGrant` und `codeReport` prüfen Herkunft, aktiven Bereich und Revision. Der Modellaufruf unterliegt Diensteliste, Modellsperre und Tagesgrenzen. Nur eindeutige Ersetzungen in ausgewählten Dateien sind zulässig. Keine automatischen Datei- oder GitHub-Aktionen. Der Bericht ist ein manueller Eintrag am Ziel und im Verlauf.

## Dienste und Laufgrenzen · v31.18

Das optionale Feld `control.services` begrenzt die Werkzeuge eines Agentenbereichs zusätzlich zu `permissions`. `null` lässt die bisherige Auswahl bestehen, `[]` sperrt alle Dienste. Gesperrte Ziele pausieren. Die Liste gilt bei Planung, Quellen, Einmalrechten und Hintergrundläufen. `steps` begrenzt einen Lauf auf 1 bis 12 Arbeitsschritte. Modellversuche einschließlich Ersatzmodellen zählen weiterhin separat gegen das Tagesbudget.

## Begrüßungen bei Kurzfragen · v31.17

`quickText` berücksichtigt eine kurze vorangestellte Begrüßung jetzt bei allen Arten von Kurzantworten. Die Klassifikation prüft die verbleibende Frage einschließlich der Ausschlüsse. Der ursprüngliche Wortlaut bleibt im Verlauf und in der Anfrage an das Modell erhalten. Die Entscheidung fällt weiterhin im Worker.

## Gemeinsame Ortsabfrage im Agenten · v31.15

Nur die interne Werkzeugausführung legt pro Aufruf von `publicSources` eine eigene `Map` an. `/places` und `/outlook` verwenden darin erfolgreiche Photon-Ergebnisse für identische Ortsangaben. Laufende Anfragen, leere Treffer und Fehler bleiben getrennt. Das Objekt wird weder in D1 gespeichert noch mit anderen Aufträgen geteilt. Abbruchsignale und die Freigabeprüfung vor jedem Werkzeug bleiben erhalten.

## Rückgabe nach einem Agentenschritt · v31.14

Bei `advance` mit `inline: true` liefert der Worker nach erfolgreicher Speicherung dieselbe gefilterte Ansicht wie beim Lesen des Bereichs. Der Browser prüft Bereich, bisherige Revision und laufenden Auftrag vor der Übernahme. Fälligkeit, Freigaben und Sichtbarkeit gelten für jeden Folgeschritt erneut. Bei einer konkurrierenden Aktualisierung oder einem Antwortverlust wird der Stand wie bisher gelesen. Aufrufe ohne `inline` behalten die knappe Antwort.

## Sendebestätigung pro Agentenbereich · v31.13

Das normale Eingabefeld sendet optional eine zufällige UUID als `requestId`. Der Worker prüft das Format und speichert in derselben revisionsgebundenen Änderung wie den Verlaufseintrag nur die letzte `sendReceipt` aus Kennung und serverseitigem Auftragsschlüssel. Jede weitere Sendung ersetzt oder entfernt die Bestätigung. „Einsatz beenden“ und das Löschen des Bereichs entfernen sie ebenfalls. Die Kennung erteilt keine Rechte und ersetzt weder Revision noch Auftragsschlüssel. Die Wiederherstellung liest den Stand und wiederholt keinen Schreibzugriff. Ältere Clients funktionieren ohne Kennung.

## Ausschlusslisten je Auftrag · v31.11

Der Worker trennt eine Aufzählung von einer neuen Anweisung. Er prüft Ausschlüsse bei der Werkzeugwahl gegen die internen Dienstnamen, auch für kombinierte Wetter- und Verkehrsanfragen. Ein eindeutiger Verzicht auf Werkzeuge überspringt die Planung. Die Textauswertung kann bestehende Rechte für diesen Auftrag einschränken und keine neuen Rechte erteilen. Sie ersetzt die Bereichseinstellungen nicht.

## Wiederaufnahme nach öffentlichen Abfragen · v31.10

Die Wiederaufnahme nach Ablauf der Frist setzt eine gespeicherte Antwortphase voraus. Sämtliche Aktionen und Ergebnisse müssen zu den festgelegten öffentlichen Lesequellen gehören. Aufträge mit lokalen Eingaben, noch laufende Werkzeuge, angebrochene Ausgaben, Hintergrundziele und gemischte private Quellen sind ausgeschlossen. Für Projektchats bleibt die gesonderte Versionsprüfung bestehen. Die Frist für diese öffentlichen Antworten entspricht dem Modellzeitbudget plus 20 Sekunden. Einmalig kann ein anderer Worker die Antwort übernehmen. Revision, Tageslimit und Stopp gelten auch dann. Normale HTTP-Fehler erhalten dadurch keine zusätzlichen Versuche.

## Direkte Modellantworten · v31.9

Eine alleinstehende Zahl ist gültiges JSON. Die Auswertung übernimmt in der Schnellantwort die ursprüngliche Ziffernfolge einschließlich Nachkommastellen. Auch boolesche Werte und einfache zitierte Texte sind zulässig. Die Werkzeugwahl und Hintergrundprüfungen erwarten weiter ihre eigenen Formate. Kurze Anfragen erhalten die Grundregeln, Vorgaben und den bisherigen Kontext. Der aktuelle Auftrag steht nur einmal im Modellkontext. Die Anweisungen zum Lesen von Projektdateien entfallen hier.

## Budget für die Abschlussantwort · v31.8

Nur der Worker kennzeichnet interne Teilaufträge für die niedrigere Aufrufgrenze. Bei aktivem Tageslimit zählt die Datenbank die Versuche der Subagenten einschließlich Ersatzmodell und Optionswiederholung bis höchstens einen Aufruf unter dem Limit. Für das Cent-Limit bleibt entsprechend der konfigurierte Preis eines Versuchs frei. Dieselben Bedingungen gelten für den ersten Eintrag und den Tageswechsel. Unverbrauchte Kapazität wird nicht berechnet. Die normale Reservierung zählt den tatsächlichen Versuch der Abschlussantwort.

## Chatabgleich beim Senden · v31.7

Bei der Auswahl eines Projektchats übernimmt die Agentenseite nur Kennung und Zeitstempel in `chatRef`. Die Werkzeugwahl erhält weiterhin keinen Chatinhalt. Erst ein freigegebener Leseauftrag wartet im sendenden Tab bei ausstehenden lokalen Änderungen bis zu zehn Sekunden auf den regulären Abgleich. Der Abgleich selbst kann im Hintergrund weiterlaufen. Vor dem nächsten Schritt prüft der Tab erneut Bereich und Revision. Der Worker prüft die ursprüngliche Quelle separat. Er weicht bei einer veralteten Auswahl weder auf lokale Texte noch auf einen anderen Chat aus.

## Wiederaufnahme eines Textschritts · v31.6

Ein vorübergehend fehlgeschlagener reiner Textschritt speichert im Bereich nur Schrittzahl, Grenze, nächste Anweisung und Modellprofil mit den Kennzeichen für Kurzantwort und Schleife. `retryText` prüft Revision, letzte Statusnummer, Modellsperre und Tageslimit. Der ursprüngliche Text sowie der letzte abgeschlossene Schritt stammen aus dem Journal. Jeder neue Schreibvorgang in den Agentenstand verwirft den Fortsetzungspunkt. Gelesen-Markierungen ändern die Revision nicht. Nach einem weiteren Fehler desselben Schritts endet die Wiederholung.

Für laufende Kurzantworten beträgt die Frist bei Prozessverlust 45 Sekunden, für reine Textschritte im Loop 95 Sekunden. Der offene Tab kann nach Ablauf den Fehlerzustand direkt speichern. Das löst keine weitere Modellanfrage aus. Für Werkzeuge, lokale Texte, bereits angefangene Modellausgaben und Hintergrundziele greift dieser Weg nicht. Der gesonderte Ablauf für Projektchats bleibt unverändert.

## Modellaufrufe des Agentenbrowsers · v31.5

`POST /api/chat` mit `x-nemo-agent-browser: 1` benötigt zusätzlich `x-nemo-agent-space` und `x-nemo-agent-rev` aus dem bestätigten Aufruf. Der Worker prüft die Revision, die aktuell belegte Browserfreigabe und das vorgesehene Modell. Die Reservierung in D1 prüft die Revision und das Tagesbudget beim Schreiben erneut. Ein abgelehnter Modellversuch bleibt gezählt. Nach Widerruf, Stopp oder einem Wechsel der Revision ist die alte Anfrage ungültig. Ein alter offener Tab muss nach dem Update neu geladen werden.

## Optionaler Cloud-Computer · v31.4

`AGENT_DESKTOP_URL` und das Worker-Secret `AGENT_DESKTOP_KEY` verbinden das Eigentümerkonto mit einem [separat zu installierenden Dienst](cloud-computer/README.md). Ohne Konfiguration bleibt der Zugang geschlossen. Der Worker prüft Herkunft, Bereich, Revision, eigene Freigabe, befristete Ansichtskennung und Parameter. Der Dienst authentifiziert jede signierte Anfrage und verwaltet eine exklusive Steuerung. Eine geänderte Freigabe macht offene Ansichten ungültig. Bereits übermittelte Aktionen können zu Ende laufen.

Es gibt keine allgemeine Prozess- oder Netzwerk-API. Terminal und manuelle Eingaben bleiben im separaten Offline-Container. Der Modellplaner kann dieses Werkzeug nicht aufrufen. Die Anwendung verwaltet keine Hosting-Abrechnung. Die Betreiber begrenzen zusätzliche Containerstarts und müssen Speicher und Kosten auf der Cloud-VM überwachen.

## Direkte Antworten und Arbeitsanzeige · v31.3

`quickText` erspart eindeutigen kurzen Textfragen die Synchronisation eines Projektchats und die Modellplanung. Der Worker entscheidet unabhängig vom Browser erneut. Keine zusätzlichen Werkzeuge oder Rechte, keine Änderung der automatischen Arbeitsnotiz bei Kurzantworten. Jede Anfrage zählt weiter zum Tageslimit. Für die kurze Antwort stehen regulär zwei Modellversuche mit insgesamt 22 Sekunden je Antwortschritt zur Verfügung. Längenfortsetzungen behalten ihren eigenen Schritt.

Bei `advance` kann der Worker nach einem erfolgreichen Abschluss den neuen Stand direkt mitsenden. Der Browser verwirft veraltete Antworten. Bei verlorener Verbindung lädt er den gespeicherten Stand erneut. Die drei Punkte orientieren sich am Auftragszustand und landen weder im Verlauf noch im Modellkontext. Die erkannte Bitte um eine Arbeitsrunde ohne gewählte Werkzeuge bekommt höchstens drei Schritte. Regelmäßige Ziele brauchen weiterhin eine eigene Einrichtung.

## Repository-Quelle und Empfänger · v31.2

`repoWatch` wird nur über ein explizit eingerichtetes Ziel angesprochen. Der Worker liest öffentlich über die feste GitHub-API ohne Anmeldedaten oder Weiterleitungen. Er vergleicht den letzten Stand des Standardbranches mit bis zu zwölf Checks dieses Commits. Aus einem fehlgeschlagenen Check kommen bis zu vier Anmerkungen hinzu. Auszüge sind unzuverlässige Quelldaten für NVIDIA. Ein fehlendes Ergebnis belegt keinen erfolgreichen Build. Bei Rate-Limits kann die Quelle vorübergehend ausfallen.

Vor dem bestätigten Google-PATCH prüft der Worker Bereich, Revision, Kalenderrecht und optional die Empfängerliste. Der Browser übermittelt dafür nur SHA-256-Prüfwerte der normalisierten Gastadressen. Der Worker protokolliert die Prüfwerte nicht. Die manuell hinterlegte Liste selbst liegt in den Bereichseinstellungen. Google-Zugriff und Ereignis-ID bleiben im Browser.

## Einträge, Meilensteine und Spezialisten · v31.1

`agent-records.js` validiert Belege gegen den aktuellen Bereich. Das Modell darf keine Karten ändern. Mit eingeschaltetem Gedächtnis erhält es bis zu sechs passende aktuelle Einträge. Thematisch widersprüchliche Karten und Einträge ab 90 Tagen bleiben bis zur Prüfung aus dieser Auswahl ausgeschlossen. Verlauf und Arbeitsnotiz bleiben eigene Quellen. Der Suchindex erweitert einige deutsche Begriffe mit festen Wortgruppen. Eine umfassende semantische Widerspruchserkennung gibt es nicht.

Eine fällige Aufgabe mit höherer Priorität wird bevorzugt. Bei einer Rückfrage hat die Antwort Vorrang vor einem behaupteten Abschluss. Pro Lauf wird höchstens ein Meilenstein abgehakt. Spezialisten sehen nur den vom Nutzer festgelegten Teilauftrag und die Rollenbeschreibung. Sie haben keine Werkzeuge. Zusammenführung und Prüfung liegen beim Hauptmodell.

## Steuerung und Kosten · v31.0

Die Tabelle `agent_usage` hält nur den letzten UTC-Tag pro Agentenbereich. Modellversuche einschließlich Planung, paralleler Beiträge und Ersatzanfragen werden vor dem Versand in einem revisionsgebundenen D1-Upsert reserviert. Die Uhrzeit der Reservierung zählt, auch bei verspäteten Cron-Läufen. Ein Zurücksetzen des Verlaufs löscht die Zähler nicht. Der nächste UTC-Tag beginnt mit der ersten neuen Reservierung.

Optional legt `AGENT_CENTS_PER_CALL` eine ganzzahlige Preisobergrenze in Cent pro Modellversuch fest. Nur dann kann ein Cent-Limit aktiviert werden. Diese Kalkulation ist kein Abrechnungsdienst und deckt externe Werkzeuge nicht ab. Kostenobergrenze beim Anbieter prüfen. Ist die Konfiguration später nicht verfügbar, blockiert ein gesetztes Cent-Limit weitere Anfragen. Als verbindliche Begrenzung ohne Preisangabe dient die Anfragenzahl. Textregeln sind Modellhinweise, Werkzeugrechte bleiben getrennt. Ruhezeit und Filter wirken auf Gerätehinweise, Ergebnisse bleiben im Agenten lesbar.

## Freigaben bei Speicherfehlern · v30.25

Nach einer erfolgreichen Erneuerung prüft die Seite den einmaligen Wiederholungsversuch ebenfalls auf `409` mit `X-Nemo-Session: changed`. Nur die Antwort der Sitzungsprüfung löst beim Konflikt ein Neuladen aus. Es gibt keinen zweiten Wiederholungsversuch.

## Gestückelte Werkzeugaufrufe im Chat · v30.23

`toolCollector` ordnet die Fragmente in Browser und Worker einer Modellrunde zu. Er prüft höchstens zwölf Positionen, stabile Kennungen, JSON-Objekte und den Abschlussgrund vor dem ersten Aufruf. Der Worker gibt persönliche Aktionen weiterhin nur an die geöffnete Seite ab.

## Ausgeschlossene Dienste im Agenten · v30.22

Nemo filtert Dienstnamen aus der automatischen Planung und prüft die normalisierten Vorschläge erneut. Eine sprachliche Einschränkung gilt nur für den Auftrag. Für eine verbindliche Sperre bleibt **Freigaben → Sperren** maßgeblich.

## Werkzeugwahl bei abweichenden Modellantworten · v30.20

Der Agent verarbeitet `function_call` und Vorschlagslisten ausschließlich in der Planungsphase. `planTools` prüft die normalisierten Vorschläge. Eine Antwort mit einem Aufrufsignal in der Ergebnisphase wird nicht als Text übernommen. Es werden keine zusätzlichen Werkzeuge registriert.

## Freigabe für Einladungen · v32.9

Auch eine gerade erfolgte Anmeldung schaltet die Einladungen nicht automatisch frei. Unter `/api/auth/invites/` prüft `password` das Eigentümerpasswort mit denselben Versuchslimits wie beim Login. Bei gesperrtem Passwort ist diese Methode nicht verfügbar. Für einen Passkey verwenden `options` und `finish` eine einmalige WebAuthn-Anfrage mit dem Zweck `invite`, gebunden an die aktuelle Sitzung. Beide Wege lassen Sitzung, Anmeldezeit und Berechtigung zur Passkey-Verwaltung unverändert.

Der Tab hält die zufällige Freigabe nur im Arbeitsspeicher. D1 speichert in `auth_invite_grants` deren Hash, Sitzungs-ID, gegebenenfalls die Passkey-ID und den Ablaufzeitpunkt. Für Liste, Erstellung und Widerruf prüft der Worker auch innerhalb der Datenbankabfrage die Freigabe, die Sitzung und die weiter erlaubte Anmeldemethode. `lock` widerruft nur diese Freigabe. Beim Schließen entfernt der Tab sofort Link, Liste und Freigabe. Auch wenn der Server dabei nicht erreichbar ist, endet die Freigabe spätestens nach fünf Minuten. Ausgestellte Einladungen bleiben davon unabhängig.

## Einladungen bei langsamer Verbindung · v30.18

`POST /api/auth/invites/revoke` löscht nur eine noch offene Einladung. Das zusätzliche Feld `revoked` ist bei abgelaufenen, bereits eingelösten oder zuvor entfernten Links falsch. Die Eigentümerprüfung und die Grenze von fünf Minuten gelten weiterhin.

## Abmelden nach unterbrochener Erneuerung ab v30.13

Wenn der Worker das Refresh-Token schon ersetzt hat und die Antwort verloren geht, kann der Browser noch das vorherige Cookie besitzen. `/api/auth/logout` ordnet dessen Prüfsumme über `auth_spent.sid` der Sitzung zu. Die Kontoprüfung gilt auch für diesen Fall. Beim Löschen prüft derselbe SQL-Befehl nochmals das Konto und berücksichtigt eine parallel erfolgte Erneuerung. Ein verbrauchtes Cookie erlaubt keine weitere Anmeldung. Die zeitliche Begrenzung der Sitzung und der Signierschlüssel bleiben unverändert.

## Modellzugang pro Einladung ab v30.6

`auth_invites.model_access` speichert die Wahl des Eigentümers. `invites/create` akzeptiert genau `own` oder `shared`. Beim Einlösen kopiert der Worker den Wert im selben D1-Vorgang direkt aus der Einladung nach `auth_members.model_access`. Bereits vor dem Update erstellte Datensätze erhalten bei der Migration `shared`. Die Berechtigung wird für jede Sitzung serverseitig gelesen.

Nur bei `shared` gibt die API den zentralen NVIDIA-Schlüssel und die Workers-AI-Bindung an die freigegebenen Handler weiter. Bei `own` greifen Chat und Magpie auf den persönlichen NVIDIA-Zugang zurück. Die Websuche, öffentliche Seitenabfragen und der Chatabgleich bleiben davon unabhängig. Der separate KI-Agent mit seiner Modellauswahl bleibt dem Eigentümer vorbehalten.

Unter `/api/nvidia-key` dürfen Konten mit `own` die aktuelle Revision lesen, einen Schlüssel hinterlegen, ersetzen oder entfernen. Die Tabelle `nvidia_access` liegt im Namensraum des Kontos. AES-GCM verwendet den kontobezogenen Modellschlüssel und bindet das Geheimnis an die Revision und den NVIDIA-Verwendungszweck. Die API gibt nur die Revision zurück. Veraltete Schreibzugriffe erhalten HTTP 409. Eigene API-Modelle verwenden weiterhin ausschließlich den Schlüssel des jeweiligen Profils.

## Kontogrenzen ab v30.0

Die Installation ergänzt bestehende Sitzungen in D1 um `principal` mit dem Vorgabewert `owner`. Bei der Prüfung müssen der signierte Kontobezeichner und die Sitzung übereinstimmen. Der Header `X-Nemo-Account` schützt vor Schreibzugriffen aus alten Tabs nach einem Kontowechsel. Er vergibt keine Rechte. Für alte Eigentümer-Tabs bleibt der fehlende Header kompatibel.

`auth_members` enthält für jedes neue Konto eine UUID, einen eindeutigen Namen, einen zufälligen WebAuthn-Benutzerbezeichner sowie Salt und Passwortprüfwert. Bei neuen Einladungskonten ab v32.8 erzeugt der Browser einen zufälligen 32-Byte-Salt und leitet mit Web Crypto per PBKDF2-HMAC-SHA-256 in 600 000 Iterationen einen 32-Byte-Anmeldeschlüssel ab. Dieser ist wie ein Passwort zu schützen. Er geht nur per HTTPS an Nemo und wird weder protokolliert noch im Browser gespeichert. Für den Prüfwert in D1 verwendet der Worker einen zweiten, unabhängigen 32-Byte-Salt und zusätzlich 5 000 PBKDF2-HMAC-SHA-256-Iterationen. Die Spalte `salt` enthält den Browser-Salt, `verifier` enthält `v2.<Server-Salt>.<Prüfwert>`. Das Schema bleibt gleich. Die Vorgabe von 15 bis 256 Zeichen prüft im neuen Ablauf der Browser. Der Worker kontrolliert das Format von Schlüssel und Salt und die Einladung.

`POST /api/auth/member/options` liefert für die Anmeldung den Browser-Salt. Für unbekannte Namen und ältere Konten erzeugt der Worker einen stabilen Ersatzwert. Der Hinweis auf ältere Konten gilt für die gesamte Installation. Bestehende Prüfwerte ohne Versionskennung erfordern weiterhin die bisherige serverseitige Prüfung mit dem Passwort. Der Browser wiederholt eine Anmeldung niemals automatisch mit dem Klartextpasswort. Eine alte Registrierungsseite erhält bei einer [Iterationsgrenze der Laufzeit](https://github.com/cloudflare/workerd/issues/1346) einen Hinweis zum erneuten Öffnen des Links. Die Einladung bleibt in diesem Fall gültig.

`auth_password_locks` sperrt die Passwortanmeldung pro Konto. Der Wechsel zwischen beiden Modi erfordert eine neue WebAuthn-Bestätigung für die Sitzung und die gewünschte Aktion. Abmelden und das Entfernen eines Passkeys widerrufen betroffene Sitzungen.

Nur das Eigentümerkonto darf in einem freigeschalteten Einladungsbereich Links ausstellen oder widerrufen. Der Browser entfernt das Fragment von `/einladung#…` aus der Adresszeile und sendet den Wert erst beim Absenden des Formulars an `/api/auth/join`. D1 enthält nur den Hash des zufälligen Tokens. Das Anlegen des Kontos und das Einlösen der Einladung erfolgen in einer D1-Transaktion.

In [api.js](api.js) bleiben neue Routen standardmäßig dem Eigentümer vorbehalten. Für freigegebene Routen erhalten Mitglieder eingeschränkte Bindungen und eigene Tabellen mit dem Präfix `member_<UUID ohne Bindestriche>_`. Neue Tabellennamen, Indexe und Trigger der freigegebenen Routen müssen in der Zuordnung berücksichtigt werden. Werte aus Anfragen bleiben gebundene Parameter. Eigene Modellschlüssel verwenden einen kontospezifischen Ableitungskontext. Der Browser verwendet für neue Konten separate Namen für lokalen Speicher und IndexedDB. Für Geräte mit mehreren Personen sind separate Browserprofile erforderlich, um den Zugriff auf lokale Kopien über die Browserwerkzeuge zu trennen.

### Lokaler Umstieg von v29.10

Für den Umstieg wurde der [Vorgänger v29.10](https://github.com/hackguy101010/nemoChat/commit/c1237c31e86a836f8d9f3e77f850dbb2803142f1) mit Wrangler gebaut. Ein Chromium-Test legte dort eine Sitzung, einen virtuellen Passkey, ein Modellprofil und einen Chat an. Nach dem Wechsel zum neuen Worker konnte der noch offene Tab seine Sitzung mit dem bisherigen Refresh-Cookie erneuern. Chat und Modellprofil blieben erhalten. Mit dem bisherigen Passkey ließ sich die Passwortanmeldung sperren und anschließend eine neue Sitzung starten.

Ein weiterer Test wechselte im selben Browserprofil zwischen zwei eingeladenen Konten. Bei der Rückkehr zum ersten Konto erschien dessen Chat wieder. Weder der serverseitige Abgleich des zweiten Kontos noch seine Anfragen an das simulierte Modell enthielten die erste Unterhaltung. Beide Tests verwendeten eine lokale Datenbank und synthetische Zugangsdaten.

## Entscheidung für v22.1

Nemo nutzt [Hono](https://developers.cloudflare.com/workers/framework-guides/web-apps/more-web-frameworks/hono/) 5.0.3 in der Standardvariante. Die Cloudflare-Installation behält ihren Worker, die D1-Datenbank und den Zeitplan. Anmeldung, Cookies, Passkeys und API-Adressen bleiben erhalten.

Die wichtigste Anforderung war, dass neue private Routen automatisch hinter der Prüfung von Herkunft und Sitzung liegen. Außerdem sollten die vorhandenen Funktionen direkt mit `Request`, `Response` und den Cloudflare-Bindungen weiterarbeiten. Das ist besonders wichtig für laufende Chatantworten, Uploads, mehrere Cookies pro Antwort und getrennte Zugänge für Gäste und Helfer.

## Vergleich am 14. Dezember 2026

Ausgangspunkt war [v22.0](https://github.com/hackguy101010/nemoChat/commit/3d3708b6e02fd0f38ca0ddd22048743a21b69f42). Für den Vergleich wurden die vorhandenen Handler in lokale Prototypen eingebunden. Alle Varianten bestanden 22 grundlegende Prüfungen in `workerd`. Ein zweiter Durchlauf prüfte Statuscode, Sitzungshinweis, Cache-Control und Inhaltstyp von 31 Aufrufen jeweils mit und ohne Anmeldung. Getrennte Tests prüften Cookie-Ausgabe, Rotation, Wiederverwendung des Refresh-Tokens und die Weitergabe des ersten Streaming-Abschnitts.

| Variante | Abweichungen bei 62 Aufrufen | Mehrgröße gzip im Prototyp | Median für 6.000 lokale Anfragen |
| --- | ---: | ---: | ---: |
| Bisheriger Worker | Referenz | 0 KiB | 72,1 ms |
| Hono Standard 5.0.3 | 0 | 11,3 KiB | 79,5 ms |
| Hono Tiny 5.0.3 | 0 | 7,0 KiB | 79,9 ms |
| Hono Quick 5.0.3 | 0 | 10,0 KiB | 84,4 ms |
| itty-router 5.0.24 | 6 | 0,9 KiB | 91,7 ms |
| H3 2.1.1 | 5 | 14,9 KiB | 82,6 ms |

Die Zeiten stammen aus neun Messläufen nach einem Aufwärmlauf unter `workerd` 2026-12-08. Jeder Lauf rief zwölf Pfade je 500-mal ohne Sitzung auf und las die Antworten. Die Messung erfasst vor allem Routing und frühe Ablehnungen. Sie sagt wenig über die Dauer von Modellantworten, Datenbankabfragen oder Netzwerkanfragen aus. Kleine Zeitunterschiede liegen innerhalb der Streuung. Die Prototypen wurden einheitlich mit esbuild gebündelt. Die endgültigen Wrangler-Builds von v22.0 und v22.1 wogen komprimiert 546,81 und 557,90 KiB.

- Der alte Worker war im lokalen Test am schnellsten. Mit jeder Sonderregel wurde die Reihenfolge der Pfadvergleiche in einer einzigen Funktion schwerer zu überblicken.
- Alle drei Hono-Varianten behielten die geprüften Pfadgrenzen bei. Die [Standardvariante](https://hono.dev/docs/concepts/routers) wählt einen zum Routensatz passenden Router. Für die wachsende API war uns diese Flexibilität die rund vier zusätzlichen KiB gegenüber Tiny wert.
- [itty-router](https://itty.dev/itty-router/getting-started) war die kleinste Bibliothek. Wie [H3](https://h3.dev/guide) ordnete der Prototyp einige URLs mit abschließendem Schrägstrich anders zu. Beispielsweise erreichte `/api/ping/` mit Sitzung den Handler für `/api/ping`. Für identisches Verhalten wären zusätzliche Regeln nötig gewesen. Die Abweichungen belegen keine Umgehung der Anmeldung.
- [Express](https://developers.cloudflare.com/workers/tutorials/deploy-an-express-app/) läuft auf Workers über die Node.js-Schnittstelle. Ein Wechsel hätte eine Anpassung der vorhandenen Web-API-Handler erfordert. [Elysia](https://elysiajs.com/integrations/cloudflare-worker) kennzeichnet seinen Cloudflare-Adapter als experimentell. Beide wurden vor den Laufzeittests anhand dieser Kriterien ausgeschieden.

## Prüfung des Versionswechsels

In einem lokalen Chromium-Test wurden unter v22.0 eine Sitzung und ein virtueller Passkey eingerichtet. Bei unverändertem Browserprofil und gleicher Testdatenbank wurde auf den gebauten Worker v22.1 gewechselt. Die bestehende Sitzung, die Erneuerung aus dem noch geöffneten Aufgaben-Tab und die anschließende Anmeldung mit dem bisherigen Passkey funktionierten. Der Test verwendete keine produktiven Zugangsdaten.

## Neue Routen hinzufügen

1. Private Funktionen in [api.js](api.js) nach `api.use('*', …)` registrieren. Die Gruppe läuft unter `/api`. Ein Eintrag für `/projects` bedient also `/api/projects`. Die gemeinsame Prüfung läuft vor dem Lesen des Anfrageinhalts. So kann der Browser nach einer abgelaufenen Sitzung die Anfrage einmal wiederholen.
2. [worker.js](worker.js) registriert die separaten Zugänge für Anmeldung, Gastfreigaben, SSH-Helfer und den GitHub-Rückruf. Jeder hat eigene Prüfungen. Der Worker behält außerdem seinen separaten `scheduled`-Handler. Bei neuen Ausnahmen die Zugriffsgrenzen ausdrücklich testen.
3. [web.js](web.js) liefert Login, Chat, Aufgaben, Gastseite und öffentliche Dateien aus. Chat, Aufgaben und Agent durchlaufen die Seitensitzungsprüfung. Sie dürfen nie in der öffentlichen Dateitabelle stehen.
4. Über [die lokalen Tests](tests/README.md) das Verhalten mit und ohne Sitzung, bei fremder Herkunft sowie mit ungültigen Eingaben prüfen. Externe Dienste werden in den automatisierten Tests simuliert.

## Textantworten im Hintergrund ab v23.8

Für neue Textnachrichten speichert der Browser vor dem Senden eine zufällige UUID an der Antwort in IndexedDB. `POST /api/chat` mit `X-Nemo-Reply` leitet die Modellanfrage an ein eigenes [SQLite-Durable-Object](https://developers.cloudflare.com/durable-objects/) weiter. Erst nachdem Auftrag und [Alarm](https://developers.cloudflare.com/durable-objects/api/alarms/) gespeichert wurden, folgt HTTP 202. Der Alarm startet den Modellaufruf unabhängig von der HTTP-Verbindung. Eine bereits vergebene ID wird abgewiesen. Cloudflare kann einen Alarm nach einem Ausfall erneut zustellen.

`GET /api/chat-reply?id=…` liefert die Ausgabe ab dem ersten Byte. Beim Wiederverbinden gleicht der Browser den vorhandenen Anfang ab und ergänzt die fehlenden Zeichen. Bei einer Abweichung bleibt der vorhandene Text erhalten. `DELETE` markiert den Vorgang als abgebrochen, damit späte Daten das Ergebnis nicht wiederherstellen. Beide Routen sind durch die reguläre Anmeldung und Herkunftsprüfung geschützt. Cookies und der NVIDIA-Schlüssel werden nicht im Objekt gespeichert.

Die Modellanfrage ist auf 1 MiB, die gepufferte Antwort einschließlich Stream-Format auf 6 MiB und die Laufzeit des Modellaufrufs im Alarm auf zwölf Minuten begrenzt. Ein weiterer Alarm löscht das Ergebnis nach sieben Tagen oder die Abbruchmarkierung nach einer Stunde. Es gelten die [Cloudflare-Kontingente für Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/). Die bisherige direkte Streaming-Route bleibt für Anfragen ohne Kennung und Installationen ohne diese Bindung verfügbar.

## Serverseitige Werkzeugaufrufe ab v23.9

Der Chat übermittelt bei nativen Aufrufen zusätzlich `_nemoTools` mit der Protokollversion, vorhandener Quellenanzahl und gegebenenfalls den vom Nutzer angegebenen Links. Der Worker entfernt diese Metadaten vor der Modellanfrage. Ältere Clients verwenden den bisherigen Stream. Ohne Kennung, Werkzeugliste oder Freischaltung gibt es keine serverseitigen Werkzeugaufrufe.

`reply-tools.js` setzt gestreamte Aufrufe zusammen. Nur vollständige, dem Modell angebotene und serverseitig zugelassene Aufrufe werden ausgeführt. `shared-tools.js` bereitet Ergebnisse in Browser und Worker gleich auf. `office/build.mjs` bündelt die Browserfassung beim Wrangler-Build. `tool-routes.js` enthält ausschließlich die zugelassenen Fachdienste. Externe Aufrufe dieser Routen durchlaufen weiterhin die Sitzungsprüfung in `api.js`. SSH, Konto- und Freigaberouten sind für den Werkzeugablauf nicht erreichbar.

Pro Auftrag gelten höchstens zwölf automatische Aufrufe. Nach zwei Wiederholungen identischer Anfragen wird die nächste Modellrunde ohne Werkzeuge gestartet. Bei HTTP 503 wird nur die abgewiesene Modellrunde wiederholt, höchstens dreimal. Vor dem ersten Stream übernimmt ein neuer Alarm die Wiederholung. Innerhalb einer Werkzeugkette bleibt sie im laufenden Alarm. Beim ersten gespeicherten Streamabschnitt ersetzen die Ausgabedaten den dauerhaften Eingabedatensatz. Nach einer Unterbrechung kann der letzte gesicherte Stand abgerufen werden. Der Alarm startet bereits begonnene Werkzeugketten nach einem Neustart nicht erneut.

Der Server kennzeichnet verarbeitete Streams mit `X-Nemo-Tools: 1`. Nummerierte Ergebnisse enthalten Schritte, Quellen und Bilder. Der Browser speichert die letzte verarbeitete Nummer mit der Antwort. Ein wiederholter Abruf führt keine Werkzeuge aus und ergänzt nur fehlende Ergebnisse. Die Größenbegrenzung gilt einschließlich der Werkzeugdaten.

## Cloud-Browser ab v24.0

Die Route `POST /api/cloud-browser` läuft hinter der Herkunfts- und Sitzungsprüfung. Ein zufälliger Schlüssel im Speicher der offenen Browseransicht verweist auf eine Zeile in `auth_browsers`. Sie verknüpft die Nemo-Anmeldung mit der Browser- und Zielkennung von Cloudflare, der Ansichtsgröße, der nächsten Schrittnummer, einer Sperre und dem Ablaufzeitpunkt. Ein atomarer Vergleich der Schrittnummer verhindert wiederholte Ausführung. D1 enthält in dieser Tabelle keine Seitenbilder, Aufgaben, Kennwörter, Live-Links oder Dateiinhalte. Die reguläre Speicherung von freigegebenen Chatantworten bleibt erhalten.

`cloud-browser.js` ruft über die bestehende Bindung `BROWSER` das feste Playwright-Programm in `cloud-page.browser.js` auf. Die erste Ausführung startet eine neue Sitzung. Weitere [Cloudflare-Skripte](https://developers.cloudflare.com/browser-run/script/) verwenden dieselbe Sitzung und denselben Tab. Nur geprüfte Aktionsarten und als JSON kodierte Daten gehen in den Aufruf ein. Die [Live-Ansicht](https://developers.cloudflare.com/browser-run/features/live-view/) verwendet einen privaten Link für den ausgewählten Tab. Der Verbindungsaufbau ist 60 Sekunden lang möglich. Der Tab kann danach verbunden bleiben.

Ab v24.2 bezeichnet `changed` nur vor der Ausführung verworfene Schritte. Der Client übernimmt die neue Schrittnummer und sendet ausschließlich eine Leseanfrage mit `refresh`. Bei einem URL-Wechsel während der Aufnahme wiederholt das Playwright-Programm nur die Beobachtung. Die ursprüngliche Aktion wird dabei nie erneut ausgelöst. Die Modellanfrage enthält für den aktuellen Ausschnitt auch `canScrollUp` und `canScrollDown`.

Nemo fordert bei Beenden, Abmelden oder einem fehlgeschlagenen Schritt den Sitzungsabschluss an. Bei Verbindungsverlust greift das Inaktivitätslimit von 120 Sekunden. Um die Rückkehr aus einer manuellen Übernahme zu erlauben, läuft die D1-Zuordnung nach 30 Minuten ohne Nemo-Anfrage ab. Der stündliche Bereinigungslauf entfernt abgelaufene Einträge. [Cloudflare-Kontingente und Kosten](https://developers.cloudflare.com/browser-run/pricing/) bei der Nutzung berücksichtigen.

### Freigaben und Dateiübertragung ab v24.1

`cloud-access.client.js` verwaltet auf diesem Gerät wiederverwendbare Regeln in IndexedDB. Der Schlüssel der Regel enthält HTTPS-Ursprung, Zweck und gegebenenfalls Chat-ID und Modell. Eine manuell eingegebene, für den Chat gemerkte Anmeldung wird mit AES-GCM und einem nicht exportierbaren Web-Crypto-Schlüssel verschlüsselt. Schlüssel und verschlüsselte Daten liegen im selben Browserprofil. Das schützt nicht vor Code, der mit den Rechten dieser Website läuft, oder vor anderen Nutzern des geöffneten Profils. Einmalige Freigaben werden nicht gespeichert. Widerruf entfernt die lokale Regel. Die Chatlöschung entfernt die zu diesem Chat gehörenden Regeln.

Die Worker-Route nimmt die bestätigte Anmeldung als JSON und die Datei als binären Request mit geprüften Metadaten in `X-Nemo-Upload` entgegen. `cloud-transfer.js` verbindet sich über [connectSession](https://developers.cloudflare.com/browser-run/reference/browser-binding-api/) mit dem bestehenden Tab. Der Worker prüft die Seitenadresse samt Hash, überträgt Dateien bis 64 MiB in Blöcken und verwendet die feste Funktion aus `cloud-receive.browser.js` in einem isolierten JavaScript-Kontext. Anmeldedaten werden als Argumente übergeben. Website und Cloudflare können sie verarbeiten. Es gibt keine zusätzliche Datenbankmigration und keinen neuen API-Schlüssel.

### Passwortmanager ab v29.0

`vault.client.js` verwaltet eine eigene IndexedDB `nemo-vault` im Browserprofil. PBKDF2 mit SHA-256, 600 000 Iterationen und einem zufälligen 16-Byte-Salt leitet aus dem Masterpasswort einen nicht exportierbaren AES-GCM-Schlüssel mit 256 Bit ab. Der Schlüssel bleibt im Arbeitsspeicher. Jeder Schreibvorgang verschlüsselt die gesamte Liste einschließlich Website und Kontoname mit einem neuen 12-Byte-IV. Die Revision wird authentifiziert und innerhalb der Schreibtransaktion geprüft. Änderungen sperren andere geöffnete Tabs über BroadcastChannel.

Freigaben im Tab verweisen auf eine Eintrags-ID für den jeweiligen Chat, Ursprung und Modell. Der Cloud-Browser prüft vor der Übergabe den aktuellen Auftrag und den ausgewählten Eintrag. Der KI-Agent überspringt alle gemerkten Anmeldungen. Alte globale Login-Regeln aus `nemo-browser-access` bleiben zum Löschen sichtbar und werden nicht mehr verwendet. Der Tresor hat keine eigene Serverroute. Nur die genehmigte Anmeldung verwendet den bestehenden Übertragungsweg über Cloudflare. Bei entsperrtem Tresor muss der Code der Nemo-Website und des Browsers vertrauenswürdig sein.

## Eigenständiger KI-Agent ab v27.0

**Früherer Assistent im Chat · v30.34.** Auf angemeldeten Seiten entfernt `session.client.js` ausschließlich `nc.assistant.v1` und `nc.assistant.grants.v1` im über `nemoStorageName` festgelegten Kontobereich des jeweiligen Browserprofils. Ältere Tabs können die Einträge nochmals schreiben. Bei fehlgeschlagenem Löschen merkt sich der aktuelle Tab nur den betroffenen Schlüsselnamen bis zur nächsten Rückkehr. Die Bereinigung liest keine Nutzdaten, durchsucht keine anderen Konten und ändert weder IndexedDB noch D1. Die Rolle `assistant` ist weiterhin Teil normaler Nachrichten.

### Trennung vom normalen Chat ab v30.7

Der Cloud-Browser des KI-Agenten markiert seine Modellanfragen mit `X-Nemo-Agent-Browser: 1`. Der Worker verlangt das Eigentümerkonto, dieselbe Herkunft und JSON. Er lehnt gespeicherte Antworten und mitgesendete Werkzeugmetadaten für diesen Aufruf ab. Die Prüfung dafür, ob eine Interaktion erlaubt ist, bleibt im geöffneten Browser des Agenten.

Alte Tabs mit dem früheren Modus erhalten bei Modellanfragen einen Hinweis zum Neuladen. Beim Laden der Chatseite entfernt Nemo im aktuellen Konto ausschließlich die beiden lokalen Einträge des entfallenen Modus. Agentenverläufe, Berechtigungen, Chatdaten und die Nachrichtenrolle `assistant` bleiben erhalten.

### Seiten, Sitzung und Daten

`web.js` liefert `/agent` als private Seite über die vorhandene Anmeldung aus. Sie lässt sich im gleichnamigen Arbeitsbereich im Chat und eigenständig öffnen. Die Seite lädt Code vom eigenen Ursprung und rendert Modelltext ohne HTML, Bilder oder automatische Werkzeugaktionen. Der eingebettete Client und die Chatseite prüfen Absenderfenster und Ursprung der Navigationssignale. `GET /api/agent` und `POST /api/agent` gehören zur geschützten Hono-Gruppe. Änderungen benötigen den eigenen Ursprung, JSON, `X-Nemo-Agent: 1` und die erwartete Revision. Die Nutzdaten sind auf 100.000 Byte begrenzt. Sucheingaben stehen im POST-Inhalt.

`agent-store.js` richtet in der bestehenden D1-Datenbank die Tabellen `agent_spaces`, `agent_entries`, `agent_entry_models`, `agent_outputs` und `agent_terms` sowie Indizes und einen Trigger für die Projektlöschung ein. Der KI-Agent steht dem Eigentümerkonto zur Verfügung. `personal` und die IDs aktiver Projekte bilden die Bereiche. Seit v30.1 benötigt der Zugriff auf synchronisierte Projektchats die eigene Freigabe `projectChats`. Der Agent erbt keine Rechte aus anderen Funktionen. Ein Wechsel des Geräts oder eine Abmeldung beendet bewusst beauftragte Arbeit nicht. Zum Stoppen des Auftrags und der automatischen Prüfungen **Einsatz beenden** wählen. Dauerfreigaben bei Bedarf zusätzlich zurücknehmen.

### Ausführung und Nebenläufigkeit

`agent.js` speichert vor dem ersten Schritt Ziel, Umfang und benötigte Rechte. Die offene Seite kann jeden fälligen Schritt einschließlich einer ausstehenden Fortsetzung anstoßen. Der vorhandene Minutentakt übernimmt fällige Aufträge auch ohne Browser. Pro Takt kommen höchstens zwei Bereiche hinzu. Das bestehende Aufgabenprogramm und der Agent laufen unabhängig voneinander. Es sind keine zusätzlichen Bindungen oder Secrets erforderlich. Der Agent nutzt `NVIDIA_API_KEY`, für Websuche `TAVILY_API_KEY` und für den Lesebrowser `BROWSER`.

Eine zufällige Revision schützt jede Änderung. Ein Worker reserviert einen gewöhnlichen Schritt für vier Minuten, bei automatischer Werkzeugnutzung für sechs Minuten und bei Zielen für neun Minuten. Nach Ablauf stoppt der Auftrag, damit der Worker eine einmalige Freigabe nicht erneut nutzt. Eine Ausnahme gilt für die reine Antwortphase nach einem bereits gesicherten Projektchatabruf. Bei jedem Zwischenergebnis speichert der Worker den nächsten Schritt und setzt die Fälligkeit frühestens 30 Sekunden nach Beginn des Schritts. Für ausdrücklich gewünschte Arbeitsrunden im Agentenchat sind es fünf Sekunden. Das Modell kann vor dem gewählten Limit abschließen. Stopp, Widerruf, Zurücksetzen und Projektlöschung verwerfen verspätete Ergebnisse. Ein Stopp darf über einen Revisionswechsel hinweg denselben Auftrag anhand seiner zufälligen Kennung beenden. Schon übermittelte Anfragen können beim Empfänger noch verarbeitet werden.

Der Server prüft für den Auftrag alle benötigten Rechte vor dem ersten Zugriff. Berechtigungen gelten je Bereich und Funktion. Bei einer offenen Rückfrage hat der Auftrag keine Fälligkeit. Der Server liest freigegebene Quellen zu Beginn einmal und behält die Auszüge während des Auftrags für Folgeschritte. Der Planer kann Suchbegriffe vorschlagen. Verlinkte Ziele und Repository-Namen werden aus dem Nutzerauftrag ermittelt. Die lokale Auswahl bleibt beim Nutzer. Ergebnisse aus Quellen können den Werkzeugplan nicht erweitern. Über den Ordnerdialog bleiben die Dateihandles auf dem Gerät. Der Server prüft beim Senden das Recht zur Übernahme des Textes. Widerruf löscht frühere Beiträge und darin übernommene Informationen nicht.

Bei aktivierter Prüfung untersucht der Worker den Agentenkontext und gegebenenfalls freigegebene Projektinformationen. Gleicher Inhalt am selben UTC-Tag spart eine erneute automatische Modellanfrage. Ein Vorschlag pausiert weitere Prüfungen bis zur Bearbeitung. Ein Fehler bei einer Prüfung deaktiviert das Intervall. **Jetzt prüfen** erzwingt eine einzelne Prüfung. Prüfungen können weder die Websuche noch den Browser oder lokale Dateien anfordern.

### Synchronisierter Projektchat · v30.9

Bei einer abschließenden Zeitüberschreitung kann der Agent für den letzten Auftrag `retryChat` anbieten. Dazu müssen im Journal ein Nutzerauftrag und direkt danach eine Statusmeldung mit dem einzigen Werkzeug `projectChats` und einer Lesebestätigung stehen. Der Server prüft beim Klick erneut Bereich, Revision, Eintragsnummer und Freigabe. Er liest den Auftrag aus dem Journal. Der Neustart umgeht die Werkzeugplanung und lässt ausschließlich das Lesen des genannten Projektchats zu. Der alte Auftrag bleibt beendet.

Alte Meldungen enthalten nur den Chattitel. Nach der Freigabe muss der geöffnete Chat zum Titel und Projekt passen oder der Titel im Projekt eindeutig sein. Bei fehlender oder mehrdeutiger Quelle stoppt der Auftrag vor der Modellanfrage. Einmalrechte des alten Auftrags werden nicht übernommen.

Bei einer ausdrücklichen Frage nach der neuesten HTML-Datei durchsucht der Worker die ausgewählten Beiträge vor der Verteilung des Zeichenbudgets nach der höchsten passenden Nachrichtennummer. Enthält sie mehrere Codeblöcke, bleiben sie zusammen. Bei Versionsvergleichen oder ausdrücklich genannten Nachrichtennummern bleibt der breitere Kontext erhalten.

Für einen normalen Arbeitsauftrag mit bereits gespeichertem Projektchatauszug beträgt das Zeitbudget pro Antwortanfrage 75 Sekunden und die Reservierung 95 Sekunden. Bei einer unterbrochenen Verbindung oder HTTP 408, 504 oder 524 speichert der Worker den nächsten Versuch unter einer neuen Revision. Läuft die Reservierung ohne Ergebnis ab, kann der geöffnete Agent oder der Zeitgeber die Antwort übernehmen. Pro Auftrag gibt es höchstens zwei Wiederaufnahmen, solange weitere integrierte Modelle verfügbar sind.

Der Worker verwendet den bereits gespeicherten Auszug, die bisherigen Werkzeugergebnisse und gegebenenfalls den angefangenen Antworttext. Er prüft die Projektchatversion vor der Antwort und erneut vor dem Speichern. Änderungen an der Quelle oder den Freigaben, Stopp und HTTP 401 oder 403 verhindern die Fortsetzung. Die Revision schützt gegen doppelte Ergebnisse bei konkurrierenden Zeitgebern oder verspäteten Antworten. Eine noch laufende Werkzeugausführung wird niemals auf diesem Weg wiederholt.

Bei einer reinen Zugriffsfrage im Projekt setzt der Worker selbst `chatCheck`. Der Auftrag benötigt weiterhin die Freigabe `projectChats`. Nach dem Lesen prüft der Worker die Chatversion und speichert eine Statusmeldung mit Titel, Umfang und gegebenenfalls erkannten Dateinamen. Bis zur nächsten Nachricht merkt sich der Projektagent die Chatkennung mit Zeitstempel in `checkedChat`. Änderungen der Freigaben und das Beenden des Einsatzes löschen diese Referenz. Es gibt dafür keinen Aufruf bei NVIDIA. Der Status fließt nicht in den Modellverlauf ein.

„Und?“ mit geöffnetem oder gerade geprüftem Projektchat verwendet direkt `projectChats`. Der aktuell geöffnete Chat hat Vorrang. Der Worker prüft die Freigabe und liest die Quelle erneut. Für die Antwort wählt er bei erkannten Codedateien das Codeprofil. Die Rückfrage übernimmt weder Einzelfreigaben noch den Text des alten Auszugs.

Beim Öffnen aus einem Projektchat übernimmt der Agent das Projekt, sofern kein anderer Bereich ausdrücklich verlinkt ist. Bei ausstehenden Änderungen wartet die Elternseite vor dem Senden auf den aktiven Abgleich und stößt bei Bedarf den regulären Abgleich an. Die Elternseite übermittelt für Textaufträge bei übereinstimmendem Projekt die Kennung und den Zeitstempel des geöffneten Chats. Die Planung sieht nur den Auftrag und die erlaubten Werkzeugnamen. Bei Hinweisen auf einen Chat, vorhandenen Code oder eine kurze Fortsetzung kann der Worker die Quelle auch bei leerem Modellplan ergänzen. Der Standard ist „Nachfragen“. Eine Sperre gilt vor dem Datenbankzugriff. Ziele müssen die Quelle ausdrücklich enthalten.

`agent-project-chat.js` prüft im Eigentümerkonto die Projektzuordnung, den Archivstatus und die Löschmarkierung. Fehlt eine Kennung, wird genau ein Chat nach Aktualisierungszeit gewählt. Bei einer angegebenen, fehlenden oder veralteten Auswahl erfolgt kein Ersatz aus einem anderen Chat. Die Datenbank liefert ausschließlich sichtbaren Text aus Nutzer- und Assistentenbeiträgen. Pro Auftrag gehen höchstens 24 Beiträge und 64.000 Zeichen mit Titel und Kürzungshinweis an das Antwortmodell. Das Ergebnis des Abrufs wird im laufenden Auftrag zwischengespeichert. Vor der Antwort prüft der Worker Projektzuordnung und Änderungszeit erneut. Ein Wechsel der Freigaben beendet laufende Aufträge.

Die Dateiübersicht und der Worker verwenden gemeinsam `generatedCodeFiles` aus `shared-tools.js`. Die Liste `projectChats.files` referenziert erkannte Codeblöcke über die Nachrichtennummer in `projectChats.messages`. Der Code wird nur einmal übertragen. Bei Anfragen nach erzeugtem Code kann die Werkzeugplanung den freigegebenen Projektchat auch dann auswählen, wenn das Modell nur die allgemeine Dateisuche vorgeschlagen hat.

### Automatische Werkzeugwahl · v28.1

Der Agentenchat sendet nur den Auftrag und die Kennung für automatische Planung. Alte Clients können laufende Aufträge mit der bisherigen API beenden. Eindeutige Reiseaufträge mit benanntem Start und Ziel können direkt in feste öffentliche Abfragen übersetzt werden. Andernfalls erhält das Planungsmodell den Auftrag und einen gefilterten Katalog. Auch native Funktionsaufrufe und verschachtelte Argumente werden ausschließlich während der Planung normalisiert. Der Worker validiert Namen, Argumente und Schrittzahl in `agent-tools.js`. Er akzeptiert bis zu fünf unterschiedliche Werkzeuge aus dem zulässigen Katalog. Für neue Funktionen gilt „Nachfragen“. Eine Ablehnung beendet den Auftrag. Ein Stopp verwirft ausstehende Eingaben.

`job.stage` unterscheidet `plan`, `tools` und `answer`. Bei einem automatisch geplanten Einzelauftrag mit Werkzeugen speichert der Worker nach dem Abruf `job.data` und gegebenenfalls die Karte oder das Bild in D1. Der nächste Aufruf übernimmt die Auswertung mit neuer Revision. Ein geöffneter Agent kann den Schritt sofort anstoßen. Ohne Tab übernimmt der nächste Minutentakt. Bei Stopp, Widerruf oder Zurücksetzen kann eine alte Revision keine verspätete Antwort mehr speichern. Nach Abschluss entfällt der temporäre Auftrag.

Im letzten Schritt eines solchen Auftrags akzeptiert Nemo direkte Textantworten. Nur der Planer darf Werkzeuge vorschlagen. Bei einer fehlgeschlagenen Auswertung enthält die Statusmeldung die Phase sowie gegebenenfalls Modell und HTTP-Status. Bereits vorliegende öffentliche Ergebnisse werden nach Werkzeugtyp begrenzt und als Klartext dargestellt. Rohdaten von Konten, privaten Dateien, Projektinhalten und HTTP-Fehlerantworten werden nicht als Ersatzantwort ausgegeben.

Serverwerkzeuge verwenden dieselben Handler wie der Chat. Die Tabelle `agent_outputs` enthält die Werkzeugnamen sowie gegebenenfalls Kartenpunkte und Bilddaten. Bilder werden separat über die Bereichskennung und Beitragsnummer abgerufen. Das Löschen des Eintrags entfernt auch seine Ausgaben.

Interaktive Werkzeuge warten ohne Zeitgeber. Ein aktiver Tab reserviert den nächsten Schritt per `claim` und liefert das Ergebnis mit `input` zurück. Beide prüfen Revision, Auftragskennung und Werkzeug. Ein bereits begonnener Schritt wird nicht automatisch in einem anderen Tab wiederholt. Die Chatseite stellt dem eigenen Agentenfenster die bestehenden Kontodialoge zur Verfügung. Die Websiterechte des normalen Chats werden im Cloud-Browser des Agenten nicht übernommen. Python verwendet eine eigene Sitzung und benötigt eine Bestätigung für den angezeigten Code. SSH bleibt auf den Systembericht und die bekannten Leseabfragen beschränkt.

### Modellwahl des KI-Agenten · v27.1

`agent-model.js` ordnet Arbeitsarten serverseitig sechs eingebauten Textmodellen am vorhandenen NVIDIA-Endpunkt zu. Für den ersten Schritt zählen Auftrag und Werkzeuge. Für Folgeschritte hat ein bekannter Wert von `nextProfile` Vorrang, danach der Text von `next` und das ursprüngliche Ziel. Der Worker akzeptiert ausschließlich die hinterlegten Modell-IDs. Keine Quellen, Zugangsdaten oder Freigaben werden durch die Auswahl erweitert.

Meldet ein Endpunkt HTTP 410, kann ein weiteres, bisher unversuchtes Modell den Platz übernehmen. Die Zeitbudgets gelten auch für diese Ersatzversuche. Pro Phase werden höchstens sechs verschiedene Modelle aufgerufen. Keine Werkzeugausführung wird für einen Modellwechsel wiederholt.

Für die automatische Planung teilen sich regulär bis zu drei Modelle ein Zeitbudget von 80 Sekunden. Scheitert der letzte Versuch mit HTTP 408, 429, einem Serverfehler, einem Verbindungsfehler oder einer Zeitüberschreitung, kann der Worker bei einer erkannten Projektchat-Anfrage ausschließlich das Werkzeug `projectChats` vorschlagen. Die Berechtigungsprüfung bleibt unverändert. Für die Antwort kommen bevorzugt andere Modelle zum Einsatz. Bei Ausfall der Antwort zeigt der Status den abgerufenen Chat und erkannte Dateinamen, aber keinen Quelltext. Außerhalb der oben beschriebenen Projektchat-Antworten gelten folgende Zeitbudgets. Bei automatischen Werkzeugabrufen außerhalb des Codeprofils teilen sich zwei bis drei Modelle 100 Sekunden. Als Ersatz kommt bevorzugt ein bereits erfolgreiches Planungsmodell infrage. Für Programmieraufträge und andere Antworten ohne automatische Werkzeuge stehen bis zu zwei Modelle mit je 80 Sekunden zur Verfügung. Beim Codeprofil sind bis zu 6.000 Ausgabetokens pro Versuch möglich. Bei HTTP 400 oder 422 können optionale Modellparameter im selben Zeitfenster entfallen. Bei Überlastung, fehlendem Modell, Transportfehlern oder unbrauchbarer Ausgabe kann der Worker mit demselben Material wechseln. Ein zuvor ausgefallenes Modell wird im selben Auftrag nach Möglichkeit ausgelassen. Bei HTTP 401 oder 403, expliziter Ablehnung oder einem gestoppten Auftrag erfolgt kein automatischer Wechsel. Die Revision wird vor dem erneuten Aufruf geprüft.

Die Tabelle `agent_entry_models` speichert Modellname und Auswahlgrund in derselben D1-Transaktion wie das Ergebnis. Einträge aus früheren Versionen bleiben ohne Modellangabe lesbar. Ein Fremdschlüssel mit Löschweitergabe entfernt die Angaben zusammen mit dem Verlauf. Die Zuordnung geht weder in die Stichwortsuche noch in den Modellkontext ein.

### Lange Antworten ab v29.1

Meldet ein Modell für einen normalen Arbeitsauftrag `finish_reason=length`, legt der Worker den bisher ausgegebenen Text und die Modell-ID in `job.partial` ab. Der Browser erhält nur den Status `continuing`. Der nächste Aufruf nutzt denselben Schritt und die gespeicherten Quellen. Er sendet den begonnenen Text als Assistentenbeitrag mit einer Aufforderung zum Fortsetzen. Der Agent speichert erst das zusammengesetzte Ergebnis im Verlauf. Das Limit beträgt zwei Fortsetzungen je Auftrag und 64.000 Zeichen je zusammengesetzter Ausgabe. Stopp verwirft den temporären Stand. Die Werkzeugplanung, Hintergrundprüfungen und wiederkehrenden Ziele bleiben von dieser Fortsetzung ausgenommen.

### Langzeitkontext

Der Verlauf bleibt bis zum Zurücksetzen oder Löschen des zugehörigen Projekts in D1. Die Oberfläche lädt jeweils 30 Nachrichten. Die Textsuche durchsucht den Bereich mit einem gebundenen Suchwert und liefert zehn Treffer pro Seite. Das Modell erhält pro Schritt feste Vorgaben, die letzten zehn Gesprächsbeiträge mit bis zu je 2.400 Zeichen und beim Weiterarbeiten das direkt vorherige Ergebnis. Wenn aktiviert, kommen eine bearbeitbare Arbeitsnotiz von bis zu 6.000 Zeichen und bis zu vier ältere Auszüge hinzu.

Der Stichwortindex erfasst bis zu 120 unterschiedliche Begriffe pro Gesprächsbeitrag. Pro Auftrag betrachtet der Worker für bis zu zwölf Begriffe jeweils bis zu 24 frühere Vorkommen. Seit v29.1 verarbeitet eine feste Abfrage alle Suchbegriffe über `json_each` und den Index auf Bereich, Begriff und Beitragsnummer. Damit vermeidet der Worker die [D1-Grenze von fünf Teilabfragen](https://developers.cloudflare.com/d1/platform/limits/) bei `UNION ALL`. Trefferzahl und Aktualität bestimmen die Auswahl. Die Auswahl ist lexikalisch und die Arbeitsnotiz kann Fehler enthalten. D1-Speicher und Lese- und Schreibkontingente müssen insbesondere bei langjähriger Nutzung beobachtet werden. Die App hat kein künstliches Ablaufdatum für ältere Nachrichten.

### Ziele und Routinen · v28.0

`agent-goals.js` prüft bei `goalCreate` pro Bereich bis zu zwölf Ziele. `goalChange` akzeptiert Start, Pause, Entfernen, Fortsetzen und die Antwort auf eine gespeicherte Frage. Ziele und Zugänge liegen im Zustand von `agent_spaces`. Ältere Bereiche ohne Ziele funktionieren weiterhin. Es gibt keine zusätzliche Datenbankbindung. Die Startseite und die ausgelieferte Agentenseite verwenden dieselbe Sitzung.

- `dueTime` bildet die nächste Fälligkeit aus Auftrag, Hintergrundprüfung und aktiven Zielen. Der Minutentakt nimmt pro Bereich zuerst die älteste Fälligkeit. Tages- und Wochenrhythmen verwenden die gespeicherte IANA-Zeitzone und `task-clock.js`. Stundenintervalle zählen ab dem letzten Lauf. Verpasste Zeitpunkte lösen keine Serie nachgeholter Aufrufe aus.
- Bei einer fehlenden Freigabe am geplanten Termin wartet das Ziel mit `permission`. Andere Ziele können weiterlaufen. Ein manuell gestarteter Lauf zeigt die Freigabe im Agentenchat. `once` liegt am aktuellen Auftrag und wird bei späteren Läufen nicht übernommen. Ein reservierter Zielschritt läuft nach neun Minuten ab. Fehler pausieren das Ziel.
- Pro Lauf ruft der Worker vor der Auswertung maximal vier vorab festgelegte Quellen ab. Ein Arbeitsziel kann die gleichen Daten in bis zu drei Schritten verwenden. Modelltexte, Arbeitsstände und abgerufene Inhalte können keine weiteren Ziele, Suchargumente, Empfänger oder Berechtigungen festlegen. Die interaktiven Werkzeuge bleiben getrennt. Auch ein Teamauftrag verwendet nur festgelegte Teilfragen ohne Werkzeuge.
- `checkpoint` speichert maximal 2.400 Zeichen pro Ziel. Der Kontext enthält daneben die Frage und Antwort bei der Wiederaufnahme. Die normalen Grenzen des Agentenkontexts gelten weiterhin. Bei Beobachtungen prüft der Worker zunächst die Prüfsumme der gelesenen Daten. Bei identischen Daten ohne neue Antwort überspringt er die abschließende Modellanfrage. Bei anderen Daten vergleicht das Modell den aktuellen Stand. Eine Bewertung kann falsch sein. Die Erkennung ist keine garantierte Fristüberwachung.
- `agent-feeds.js` verwendet für die [optionalen Konten](INTEGRATIONEN.md#ki-agent-ab-v280) feste API-Ziele. Der Worker tauscht den Google-Code beim Anbieter und verschlüsselt den Erneuerungstoken mit AES-GCM, zufälligem Initialisierungsvektor und Bindung an Bereich und Dienst. Das Schlüsselmaterial wird aus den Google-Clientdaten und `APP_PASSWORD` abgeleitet. Ein Wechsel erfordert eine neue Verbindung. Die Verschlüsselung schützt keine kompromittierte Worker-Laufzeit. Die Kontoübersicht enthält keine Token. Der Kalenderdialog zum Ändern nutzt separat eine interaktive Google-Freigabe im Browser.

### Push für den Agenten

`/api/task-push` unterscheidet den Kanal `agent` von der Aufgabenplanung. Beide verwenden dasselbe Browserabonnement und denselben VAPID-Schlüssel. Die Tabellen `agent_devices` und `agent_deliveries` verwalten Anmeldung und Zustellung getrennt. Beim Abschalten eines Kanals bleibt das Abonnement für den anderen erhalten.

Pro Gerät und Bereich gibt es höchstens einen ausstehenden Hinweis. Beim Lesen, Zurücksetzen oder Entfernen des Bereichs entfällt die ausstehende Zustellung. Nach mindestens zehn Sekunden kann der nächste Takt bis zu vier Hinweise reservieren. Sie verfallen nach 24 Stunden. Der verschlüsselte Inhalt besteht aus Bereichskennung und Hinweisart. `sw.client.js` öffnet `/#agent/<Bereich>`. Der Verlauf erfordert weiterhin die Nemo-Anmeldung. Bereits an den Push-Dienst übermittelte Hinweise lassen sich nicht zurückziehen.

## Chatabgleich ab v29.7

`POST /api/sync` verarbeitet bis zu 60 Einträge und liefert je Seite höchstens 30 zurück. Für die nächste Seite sendet der Client `cursor` als `since` und die letzte Kennung als `after`. Bei alten Daten mit identischem `upd` bestimmt die Kennung die Reihenfolge. Neue Änderungen erhalten innerhalb des Schreibvorgangs eine aufsteigende Position. Das Feld `now` enthält den zuletzt gelesenen Stand. Bei gleichem Änderungszeitpunkt hat die Löschung Vorrang.

`data` enthält außer bei Löschungen ein JSON-Objekt als Zeichenkette mit einer Liste `msgs`. Der Worker prüft die Struktur und die Größe in UTF-8-Bytes vor dem Schreiben der Gruppe. Die bestehende Tabellenstruktur bleibt erhalten.
