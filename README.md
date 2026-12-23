# Nemo Chat

Nemo Chat läuft als Web-App auf Cloudflare Workers. Die [Roadmap](ROADMAP.md) enthält den aktuellen Stand, die Bedienung der einzelnen Funktionen und die nächsten Entwicklungsschritte. Die [Liste der offenen Praxistests](OFFENE_ARBEITEN.md) hält fest, was noch zu testen und weiterzuentwickeln ist.

**Für die nächste Projektübergabe** stehen die [noch offenen Praxistests für den KI-Agenten](OFFENE_ARBEITEN.md#übergabe-für-ki-agenten) am Anfang der Prüfliste.

Für die optionale Linux-VM steht eine [Startprüfung für Docker und das lokale Image](cloud-computer/README.md#versionsprüfung-und-betrieb) bereit. Sie benötigt keine Zugangsdaten zu Nemo.

## Zuverlässigere SSH-Verbindung · v32.7

Das Bildschirmbild passt sich dem Fenster an. **Originalgröße** vergrößert es für präzise Klicks. Eine verlorene Verbindung blendet veraltete Bilder und Eingabefelder aus. Mit **Verbindung erneut prüfen** aktualisierst du die Freigabeansicht. Ein Start oder eine Eingabe wird dadurch nicht wiederholt.

Nemo kann verlorene Abholantworten nachholen und beendet wartende Desktop-Anfragen bei Widerruf. Für die erneute Zustellung eines Ergebnisses den aktuellen Helfer aus **+ → SSH-Rechner** laden und mit `--jobs --desktop` neu starten. Bei vorhandener Einrichtung bleibt das Desktop-Image unverändert.

Der [optionale Selbsttest](cloud-computer/README.md#optionaler-selbsttest-auf-dem-linux-ziel) läuft mit `python3 nemo-ssh-status.py mein-server --check-desktop`. Er überprüft auf dem SSH-Ziel den Bildschirm, die virtuelle Maus, die verfügbaren Programme und die Containergrenzen. Er verbraucht einen der vier täglichen Starts und verwendet kein Projektlaufwerk.

## Cloud-Computer auf dem SSH-Rechner · v32.6

Unter **+ → SSH-Rechner** kannst du einen Linux-PC ohne grafische Oberfläche nutzen. Lade dort den neuen Python-Helfer herunter. Voraussetzung ist ein eigenes Linux-Konto mit Rootless Docker und aktiven Ressourcenlimits. Ersetze `mein-server` durch deinen SSH-Alias und führe die Befehle lokal aus.

```sh
python3 nemo-ssh-status.py mein-server --setup-desktop
python3 nemo-ssh-status.py mein-server --jobs --desktop
```

Der erste Befehl baut einmalig das Image. Beim zweiten den Befehlscode eingeben, den Helfer laufen lassen und in Nemo **Aktualisieren → Desktop freigeben → Cloud-Computer öffnen** wählen. Die Stufe für gewöhnliche SSH-Befehle kann auf „Nur lesen“ bleiben. Der virtuelle Bildschirm läuft 15 Minuten. Der Container kann auf die lokale Vorschau zugreifen. Dateien unter `/work` bleiben erhalten. [Einrichtung, Voraussetzungen und Grenzen](cloud-computer/README.md#einrichtung-über-ssh).

## Build-Status zum geprüften Commit · v32.5

Nach dem Öffnen eines öffentlichen Repositorys und nach einem bestätigten Commit kannst du unter **Coding → GitHub → Checks einmal abrufen** den Stand für genau diesen Commit prüfen. Bei noch laufenden Builds später erneut abrufen. Eine Kopie lässt sich im Berichtsentwurf vor der Weitergabe prüfen. Die JSON-Formatierung bewahrt auch lange Zahlen und doppelte Schlüssel. In der Änderungsvorschau kennzeichnet Nemo unsichtbare Richtungswechsel mit ihrem Unicode-Wert.

## Mobile Bearbeitung und Coding-Berichte · v32.4

Auf kleinen Bildschirmen findest du Umbruch, Download und weitere Dateiaktionen unter **•••**. Die Auswahl von **Umbruch** ändert nur die Darstellung. Eine aktuelle Linux-Testausgabe lässt sich in den Berichtsentwurf kopieren. Prüfe den Text und speichere ihn beim Ziel. Um den Bericht für einen Lauf zu nutzen, öffne unter **KI-Agent → Ziele** das aktive Arbeitsziel und wähle **Coding-Bericht → Mit Bericht an NVIDIA starten**. Antworten und Arbeitsstand können daraus abgeleitete Angaben enthalten.

## Direkte Antworten und wirksame Sperren · v32.3

Für kurze Übersetzungen eines zitierten Satzes sowie eindeutige Entfernungsfragen zwischen zwei Orten entfällt der zusätzliche Planungsschritt beim Modell. Die Karte behält ihre eigene Freigabe. Unter **KI-Agent → Übersicht → Steuerung** gesperrte Dienste werden auch in Zielauswahl, Verbindungen und Desktop berücksichtigt. Bei einem gesperrten Projektchat wird dessen Titel ausgeblendet.

## Isolierte Linux-Tests · v32.2

Unter **Coding → Dateien → Linux-Tests** kannst du mit einem eingerichteten [Linux-Dienst](cloud-computer/README.md) bis zu acht ausgewählte Dateien auf Syntax prüfen oder eigene Node.js- und Python-Tests starten. Die Auswahl ist unabhängig von NVIDIA und GitHub. Prüfe den Inhalt vor jedem Start. Das Ergebnis erscheint unter dem Editor und kennzeichnet später geänderte Dateien. Ohne Linux-Dienst bleibt die lokale Bearbeitung verfügbar.

## GitHub im Coding-Tab · v32.1

Unter **Coding → Dateien → GitHub** öffnest du ein Repository und bei Bedarf einen Branch. Die Dateien beziehen sich auf einen festen Commit. Zum Veröffentlichen bis zu sechs Änderungen oder neue Dateien auswählen, einen Commit-Titel angeben und die Vorschau prüfen. Erst **Auf GitHub veröffentlichen** schreibt den geprüften Stand. Für private Repositories und Änderungen zuerst die bestehende GitHub-Verbindung im Chat einrichten. Die Freigabe für NVIDIA ist davon unabhängig.

## Coding im Projekt · v32.0

Öffne **Coding** in der Seitenleiste oder wähle im KI-Agenten unter **Ziele → Coding-Übergabe → In Coding öffnen**. Bearbeite bis zu zwölf UTF-8-Dateien mit Suche, Syntaxfarben, Wortergänzung und Änderungsvergleich. HTML lässt sich statisch mit den geöffneten CSS-Dateien in drei Gerätegrößen prüfen. Die Entwürfe bleiben im Tab. Lade sie vor dem Schließen herunter.

Wähle rechts einen Modus und markiere nur die Dateien, die NVIDIA für den Auftrag erhalten darf. Prüfe jede Änderung vor der lokalen Übernahme. Unter **Bericht an den KI-Agenten** kannst du ein Ziel und einen eigenen Ergebnistext auswählen. Der Bericht startet keinen Modellaufruf.

## Dienste und Laufgrenzen · v31.18

Unter KI-Agent → Übersicht → Steuerung kannst du pro Bereich die Arbeitsschritte eines Laufs begrenzen und „Nur ausgewählte Dienste zulassen“ aktivieren. Eine leere Auswahl sperrt alle Werkzeuge des Agenten. Beim Aufheben gelten bestehende Freigaben wieder. Bei eindeutigen Fragen wie „Wie ist das Wetter in Dresden?“ entfällt die Modellanfrage zur Werkzeugwahl.

## Kurze Fragen mit Begrüßung · v31.17

Auch „Hallo, was ist HTML?“ oder „Guten Morgen Nemo! Wie viel ist 17 plus 5?“ gehen direkt an das Antwortmodell. Bei Fragen zu Wetter, Kalender oder Projektchats prüft Nemo weiterhin die benötigten Werkzeuge und Freigaben.

## Bearbeitungsanzeige auf kleinen Bildschirmen · v31.16

Wenn du gerade die drei Punkte siehst und das Fenster schmaler wird, bleibt die Bearbeitungsanzeige im Bild. Scrollst du zum Nachlesen zurück, kannst du an der gewählten Stelle weiterlesen. Bei aktivierter Bewegungsreduktion bleiben die Punkte ruhig.

## Ortsabfragen auf einer Reise · v31.15

Bei einer Reise von Dresden nach Leipzig können Wetter, Verkehr und Karte die bereits gefundenen Orte im selben Abruf erneut verwenden. Alle Werkzeuge behalten ihre eigenen Freigaben. Leere oder fehlgeschlagene Treffer können bei der nächsten freigegebenen Abfrage neu ermittelt werden.

## Weniger Wartezeit zwischen Agentenschritten · v31.14

Im geöffneten KI-Agenten kann Nemo eine Freigabe oder die fertige Antwort direkt mit dem Ergebnis des jeweiligen Schritts anzeigen. Bricht die Verbindung ab, prüft Nemo weiter den gespeicherten Stand. Vor dem ersten Zugriff gelten dieselben Freigaben wie bisher.

## Sendebestätigung im KI-Agenten · v31.13

Bricht die Verbindung direkt nach dem Senden ab, prüft Nemo beim nächsten Abgleich, ob genau diese Nachricht gespeichert wurde. Nur ein unveränderter, bestätigter Entwurf wird aus dem Eingabefeld entfernt. Wenn die Bestätigung fehlt, bleibt der Text erhalten. Prüfe dann vor einem neuen Versuch den Verlauf.

## Offene Rückfragen im KI-Agenten · v31.12

Über dem Eingabefeld siehst du den Anfang der offenen Frage. „Ansehen“ öffnet die vollständige Frage direkt beim zugehörigen Ziel. Während eines anderen Auftrags kannst du sie schon lesen. Sobald Nemo wieder frei ist, kannst du deinen Antwortentwurf bearbeiten und das Ziel fortsetzen.

## Einzelne Dienste ausschließen · v31.11

„Ohne Gmail, Kalender und Google Drive. Suche Museen.“ schließt die drei genannten Dienste für diesen automatischen Auftrag aus. Dauerhafte Einstellungen bleiben bestehen. Die Erkennung erfasst gängige Formulierungen. Für eine verbindliche Sperre eines Dienstes wähle unter **KI-Agent → Freigaben** die Option **Sperren**.

## Unterbrochene Recherche · v31.10

Hat Nemo zum Beispiel Wetter, Verkehr und Karte bereits gespeichert und fällt die Verarbeitung der Antwort aus, kann der offene Tab oder der nächste Hintergrundlauf die Antwort einmal mit einem anderen Modell fortsetzen. Die Werkzeuge werden dabei nicht erneut ausgeführt. Ein Stopp oder eine geänderte Freigabe beendet den Auftrag.

## Kurze Antworten im KI-Agenten · v31.9

Eine einzelne Zahl wie `22` wird als fertige Antwort angezeigt. Auch kurze Begrüßungen und Fragen wie „Kannst du mir helfen?“ brauchen keine Werkzeugwahl. Bei zusätzlichen Aufträgen wie „Lies meine E-Mails“ bleiben die Freigaben aktiv.

## Tagesbudget für Teilaufträge · v31.8

Bei einem gesetzten Tageslimit bleibt ein Modellaufruf für die gemeinsame Antwort frei. Fehlen einzelne Beiträge der Subagenten, zeigt Nemo deren Anzahl an. Ein Ziel oder Meilenstein bleibt dann offen. Bei einem Ausfall des Hauptmodells kann auch die gemeinsame Antwort scheitern.

## Schnellere Rückmeldung in Projekten · v31.7

Du kannst dem Agenten schreiben, während Nemo den offenen Chat synchronisiert. Die Werkzeugwahl beginnt direkt. Benötigt der Agent den Projektchat, wartet er nach der Freigabe auf dessen Abgleich und zeigt dabei die drei Punkte. Du kannst den Auftrag in dieser Zeit stoppen.

## Nach einer unterbrochenen Textantwort · v31.6

Wenn ein reiner Textschritt wegen Zeitüberschreitung oder eines vorübergehenden Verbindungsfehlers scheitert, kannst du einmal **Erneut versuchen** wählen. Bei einer mehrteiligen Aufgabe beginnt Nemo am abgebrochenen Schritt. Ein neuer Entwurf bleibt im Eingabefeld. Der Versuch zählt zum Tageslimit. Eine neue Nachricht oder geänderte Einstellungen verwerfen das Angebot. Für frühere Fehlermeldungen ohne gespeicherten Stand gibt es diese Schaltfläche nicht.

## Tageslimit im Agentenbrowser · v31.5

Auch die Modellentscheidungen im Cloud-Browser des Agenten zählen zum Tageslimit des aktiven Bereichs. Das gilt ebenfalls für fehlgeschlagene Versuche. Reicht das Limit nach der automatischen Werkzeugwahl nicht für die Antwort, endet der Auftrag vor der Freigabe und vor dem ersten Werkzeugaufruf. Normale Chats behalten ihre eigenen Einstellungen.

## Optionaler Linux-Arbeitsplatz · v31.4

Unter **KI-Agent → Übersicht → Cloud-Computer** lässt sich nach [separater Einrichtung](cloud-computer/README.md) ein Arbeitsplatz öffnen. Er hat eine eigene Freigabe je Bereich. Erst der Startknopf startet eine Linux-Sitzung. Speichere unter `/work`. Nach 15 Minuten endet die Sitzung. Der lokale Entwicklungsserver läuft auf Port 8000, der Container hat keinen Internetzugang. Für Recherche gibt es weiterhin den getrennten Cloud-Browser.

Nach **Kontrolle übernehmen** kannst du mit dem Desktop arbeiten und eine geprüfte Agentenantwort als neue Textdatei übertragen. Vor dem Stoppen speicherst du selbst. Sicherung und Wiederherstellung sind nur bei gestopptem Desktop möglich. Beim Zurücksetzen des Bereichs oder Archivieren des Projekts wird die Verbindung zum Speicher getrennt. Externe Volumes werden dabei nicht gelöscht.

## Rückmeldung im Agentenchat · v31.3

Nach dem Absenden zeigt Nemo, wann der Auftrag angenommen ist. „Ich bearbeite das.“ und drei Punkte stehen unter deiner Nachricht, solange der Agent arbeitet. Die Anzeige macht Platz für nötige Freigaben, Rückfragen und Ergebnisse. Sie erzeugt keinen weiteren Modellaufruf. Einfache Grüße, kurze Begriffsfragen und Rechenfragen überspringen die Werkzeugwahl.

Eine Bitte wie „Arbeite im Loop, prüfe, verbessere und gib mir Feedback“ führt bei einem reinen Textauftrag zu einer Runde mit bis zu drei Schritten. Für regelmäßige Wiederholungen richte unter **Als Ziel** einen Zeitplan ein. Ein Modell kann trotz des kürzeren Ablaufs ausfallen.

## Builds, Übergabe und Kalender · v31.2

Wähle unter **Ziele → Neues Ziel → Änderungen beobachten** die Quelle **GitHub-Builds** und gib ein öffentliches Repository wie `hackguy101010/nemoChat` an. Die getrennte Freigabe erlaubt das Lesen von Commit-Titeln, Checks und kurzen Fehlerhinweisen. Für einen Wochenbericht wähle **Briefing erstellen** mit wöchentlichem Rhythmus. Der Dialog **Coding-Übergabe** am Ziel stellt einen bearbeitbaren Auftrag zum Kopieren und lokalen Speichern bereit.

In **Übersicht → Steuerung** kannst du erlaubte Kalendergäste eintragen und die Beschränkung aktivieren. Dann ist eine Terminänderung nur zulässig, wenn alle weiteren Gäste auf der Liste stehen. Jede Verschiebung erfordert weiter deine Bestätigung.

## Gedächtnis und Projektarbeit · v31.1

Unter **Gedächtnis → Langzeitgedächtnis** kannst du Angaben mit einer Nachricht als Quelle festhalten. Der Überblick und die ausführliche Zusammenfassung entstehen direkt im Browser. Unter **Zur Prüfung** findest du Einträge ab 90 Tagen und abweichende Werte zur gleichen Kategorie und Überschrift. Korrigiere sie, bestätige sie durch erneutes Speichern oder vergiss sie. Löschen entfernt den Eintrag. Der bisherige Gesprächsverlauf bleibt erhalten.

Unter **Ziele → Neues Ziel** legst du die Priorität fest und kannst bis zu zwölf aufeinander aufbauende Meilensteine eintragen. Der Agent speichert den Stand nach jedem Lauf. Prüfe seine Einschätzung, bevor du dich auf einen Abschluss verlässt. Wähle als Quelle **Subagenten**, um bis zu drei Rollen mit eigenen Aufträgen zu beauftragen. Wiederkehrende Ziele senden diese Aufträge bei jedem Lauf erneut.

## KI-Agent steuern · v31.0

Öffne in der Statuszeile die **Übersicht** (auf kleinen Bildschirmen das Kachelsymbol). Dort siehst du Aufgaben, Freigaben, Rückfragen, Termine und die Modellanfragen des jeweiligen Bereichs. Unter **Steuerung** kannst du ein Tageslimit, deine Zuständigkeiten, Ruhezeiten und die Art der Gerätehinweise festlegen.

Bestehende Bereiche beginnen auf Stufe 3 mit unveränderten Freigaben. Stufe 0 beendet automatische Prüfungen, Stufen 0 und 1 pausieren Zeitpläne. Reaktiviere sie später einzeln. Stufe 2 erzeugt bei geplanten Läufen Entwürfe. Stufe 4 darf bei einer neuen Empfehlung aus einer automatischen Prüfung einmal täglich einen zusätzlichen Textentwurf für die festgelegte Zuständigkeit erstellen. Aktiviere dafür auch die Hintergrundprüfung. Die Modellsperre hält Aufträge an, solange kein lokales Modell bereitsteht. Die Daten bleiben im Cloud-Bereich.

## Hinweise zur Bedienung · v30.18 bis v30.26

- **Chat.** Modell und Projekt sind auf kleinen Bildschirmen besser lesbar. Den Denkaufwand kannst du nur bei Modellen mit entsprechender Auswahl einstellen.
- **Werkzeuge.** Browser und Worker prüfen gestückelte Aufrufe vor der Ausführung. Im Agenten gelten auch für einzelne Modellvorschläge die eigenen Freigaben. Hinweise wie „ohne Websuche“ gelten für einen Auftrag. Für eine dauerhafte Sperre nutze die Freigaben.
- **Lokale Dateien.** Eine neue Auswahl verwirft die alte Vorschau. Prüfe den sichtbaren Auszug vor dem Senden. Nemo weist auf Kürzungen hin.
- **Ziele und Kalender.** Quelleneingaben bleiben im offenen Dialog getrennt. Stündliche Ziele brauchen keine Uhrzeit. Vor Terminänderungen zeigt Nemo den Zeitversatz und Überschneidungen mit geladenen Belegungen an.
- **Konten und Einstellungen.** Die Einladungsliste schützt neu erstellte Links vor verspäteten Antworten. Beim Widerruf siehst du, ob der Link noch offen war. Sind gespeicherte Einstellungen beim Start nicht lesbar, bleiben automatische Werkzeuge, SSH, Cloud-Browser und Plugins aus.

Die [Wartungsübersicht](ROADMAP.md#wartung-bestehender-funktionen) enthält die Änderungen je Version. Ergänzend gibt es [lokale Tests](tests/README.md) und [offene Praxistests](OFFENE_ARBEITEN.md).

## Modellzugang pro Einladung · v30.6

Wähle als Eigentümer unter **Einstellungen → Verbindung → Einladungen** vor dem Erstellen des Links den Modellzugang für das neue Konto.

| Auswahl | Integrierte Modelle und KI-Stimmen | Weitere Modelle |
| --- | --- | --- |
| **Eigene API-Schlüssel** (Vorauswahl) | Das neue Konto braucht einen eigenen NVIDIA-Schlüssel. Dein Schlüssel und die Bilderzeugung über dein Cloudflare-Konto sind gesperrt. | Eigene API-Modelle lassen sich auch ohne NVIDIA-Schlüssel nutzen. |
| **Meinen NVIDIA-Zugang mitnutzen** | Die Person nutzt dein NVIDIA-Kontingent. Der Schlüssel bleibt verborgen. Die Bilderzeugung über Cloudflare ist freigegeben. | Eigene API-Modelle bleiben möglich. |

Die Auswahl steht am erzeugten Link und in der Liste der offenen Einladungen. Ist die falsche Option gewählt, widerrufe den Link vor der Registrierung und erstelle einen neuen. Bestehende Konten und vor v30.6 ausgestellte Links behalten ihren geteilten Zugang. Recherchetools wie die Websuche können in beiden Modi das Kontingent der Installation nutzen.

**Als eingeladene Person** öffnest du **Einstellungen → Modell & Antworten**. Unter **Eigener NVIDIA-Zugang** kannst du deinen Schlüssel hinzufügen, ersetzen oder entfernen. Die Änderung gilt sofort für dieses Konto auf allen Geräten. Die integrierten Modelle bleiben in der normalen Modellauswahl. Über **Eigene API-Modelle verwalten** kannst du einen anderen Anbieter mit eigener URL, Modell-ID und passendem Schlüssel einrichten. Ein fehlender oder abgelehnter persönlicher Schlüssel führt zu einem Hinweis. Nemo greift in diesem Fall nie auf den NVIDIA-Zugang des Eigentümers zurück.

## Dateien im Chat und Projekt · v30.2

Öffne das **Ordnersymbol** direkt links neben der Modellauswahl. **Meine Dateien** zeigt deine Anhänge. Unter **Von der KI erstellt** findest du generierte Bilder, Python-Ausgaben wie Tabellen und Diagramme sowie abgeschlossene Codeblöcke aus Antworten. Klicke auf einen Eintrag, um die Vorschau zu öffnen und die verfügbare Datei herunterzuladen. Ohne Dateinamen erhält ein Codeblock einen Namen wie `Code-1.html`.

Über **Alle Projektdateien** oder den Projektnamen gelangst du zur Übersicht aller zugehörigen Chats. Dort stehen direkt im Projekt hochgeladene Dateien ebenfalls unter **Meine Dateien**. Chatname und Nachrichtennummer helfen bei gleichnamigen Ergebnissen. Die Übersicht berücksichtigt auch ältere gespeicherte Nachrichten.

Die Dateien aus Chats bleiben mit ihrer Nachricht verknüpft. Verschiebst du einen Chat, wandern seine Einträge in die andere Projektübersicht. Löschst du ihn, verschwinden sie aus der Übersicht. Bei synchronisierten Anhängen und Python-Ausgaben kann auf einem anderen Gerät nur ein Textauszug oder Dateiname vorliegen. Lade wichtige Ergebnisse vor dem Löschen herunter. **Dateien hinzufügen** im Projekt speichert eine eigene Kopie für alle Projektchats. Das Öffnen der Übersicht ändert keine Freigaben für den KI-Agenten oder das Dateigedächtnis.

## Einladung öffnen · v32.8

Öffne den vollständigen Einladungslink im Browser. Auf der Seite muss **Konto erstellen** stehen. Siehst du **Anmelden**, öffne noch einmal den Original-Link einschließlich des Teils hinter dem Rautezeichen. Der Link gilt 24 Stunden und kann einmal eingelöst werden. Ein erneutes Laden der Seite stellt den Link nicht wieder her.

Für neue Konten übernimmt der Browser einen Teil der Passwortprüfung. Melde dich später wie gewohnt mit deinem Benutzernamen und Passwort oder mit einem Passkey an. Bei älteren Einladungskonten kann nach einem erfolglosen Versuch **Anmeldung für Konten vor v32.8 verwenden** erscheinen. Wähle diese Option nur für ein solches Konto und gib das Passwort erneut ein. Für das Eigentümerkonto ändert sich nichts.

## Anmeldung · v30.13

Nach dem Update alle alten Nemo-Tabs einmal neu laden. Schreibt eine ältere Version das frühere Passwortfeld erneut in den lokalen Speicher, entfernt ein geöffneter aktueller Tab es aus den Einstellungen des betreffenden Kontos. Beim Abmelden erkennt Nemo auch das vorige Refresh-Cookie, falls die Verbindung während der Erneuerung abgebrochen ist.

## Konten und Passkeys · v30.0

Dein bisheriger Zugang heißt **Nemo**. Lass bei der Passwortanmeldung den Benutzernamen leer oder gib Nemo ein. Vorhandene Chats, Projekte und Passkeys gehören weiter zu diesem Konto. Wer bisher das App-Passwort oder einen seiner Passkeys genutzt hat, hatte denselben Zugang. Prüfe deshalb die registrierten Geräte, bevor du andere Personen einlädst.

**Nur mit Passkey anmelden** wird empfohlen.

1. Öffne **Einstellungen → Verbindung**. Innerhalb von fünf Minuten nach dem Anmelden kannst du unter **Passkey hinzufügen** dein Gerät registrieren.
2. Prüfe die Anmeldung mit deinem Passkey. Richte möglichst einen zweiten Passkey auf einem unabhängigen Gerät ein. Wenn du alle Passkeys verlierst und das Passwort gesperrt hast, gibt es keine Wiederherstellung auf der Anmeldeseite.
3. Wähle **Passwort sperren** und bestätige mit einem Passkey. Andere Passwortsitzungen dieses Kontos enden. Der letzte Passkey lässt sich bei gesperrtem Passwort nicht entfernen.
4. Über **Passwort wieder zulassen** kannst du das bisherige Passwort per Passkey wieder aktivieren. Wenn du beide Anmeldearten behalten willst, lasse die Passwortanmeldung aktiv.

**Weitere Personen einladen** kannst du als Eigentümer unter **Einstellungen → Verbindung → Einladungen**. Wähle **Einladungen entsperren** und bestätige mit einem eingerichteten Passkey oder deinem Passwort. Bei gesperrtem Passwort ist nur der Passkey verfügbar. Du bleibst angemeldet.

Wähle den Modellzugang, klicke auf **Einladungslink erstellen** und kopiere den Link direkt. Über **Sperren** schließt du die Freigabe. Sie endet auch beim Verlassen von **Verbindung** oder nach fünf Minuten. Ein bereits erstellter Link bleibt bis zur einmaligen Einlösung, bis zum Widerruf oder für höchstens 24 Stunden gültig. Über **Widerrufen** machst du einen unbenutzten Link ungültig. Ein bereits erstelltes Konto bleibt bestehen.

Für ein neues Konto brauchst du den vollständigen Link, einen eigenen Benutzernamen und ein Passwort mit 15 bis 256 Zeichen. Nach der Registrierung kannst du einen eigenen Passkey einrichten und das Passwort sperren. Es gibt keine öffentliche Registrierung.

Eingeladene Personen haben eigene Chats, Projekte, Projektdateien, Erinnerungen, Modelle und Einstellungen. Der [Modellzugang](#modellzugang-pro-einladung--v306) hängt von der Einladung ab. SSH, Plugins, interaktive Cloud-Browser-Sitzungen, Freigabe und Hintergrundaufträge sowie der KI-Agent bleiben beim Eigentümerkonto.

**Auf gemeinsam genutzten Geräten** sollte jede Person ein eigenes Browserprofil verwenden. Nemo trennt die Daten in der Oberfläche und beim Serverabgleich. Das Abmelden löscht lokale Daten wie Chatkopien jedoch nicht aus dem Browserprofil.

## Passwortmanager · v29.0

Öffne **Einstellungen → Tools → Passwortmanager**. Lege ein eigenes Masterpasswort mit mindestens zwölf Zeichen fest. Unter **Zugang hinzufügen** gibst du die genaue Website, etwa `https://konto.beispiel.de`, und den Nutzernamen ein. Du kannst dein Passwort eingeben oder eines erzeugen. Das Erzeugen ändert kein Passwort auf der Website. Mehrere Konten pro Website lassen sich durchsuchen, bearbeiten und löschen.

**Der Tresor liegt verschlüsselt in diesem Browserprofil.** Nemo synchronisiert ihn nicht. Bewahre das Masterpasswort sicher auf. Gehen das Masterpasswort oder die Browserdaten verloren, kann Nemo die Einträge nicht wiederherstellen.

1. Starte im Chat oder über **+** einen Cloud-Browser-Auftrag. Bei einem unterstützten Anmeldeformular wähle **Passwortmanager**. Nur Konten der genauen HTTPS-Website werden angeboten.
2. Prüfe Konto, Website, Zweck und Empfänger. Wähle **Einmal zulassen**, **Für diesen Chat** oder **Ablehnen**. Ein anderer Chat, eine Abzweigung oder ein anderes Modell braucht eine eigene Freigabe. Der KI-Agent fragt für jeden Anmeldeschritt neu.
3. Unter **Aktive Chatfreigaben** kannst du einzelne Freigaben widerrufen. **Sperren**, Neuladen und fünf Minuten ohne Bedienung des Tresors beenden alle Tresorfreigaben dieses Tabs. Beende eine bereits angemeldete Cloud-Browser-Sitzung bei Bedarf separat.

Nur der ausgewählte Zugang geht bei der Anmeldung über Cloudflare an die Website. Das Masterpasswort bleibt lokal. Nemo hält die Anmeldefelder vom Modell fern. Nach der Anmeldung erhält der angezeigte Modellanbieter sichtbare Seiteninhalte für den Auftrag. Verwende nur vertrauenswürdige Websites.

## KI-Agent · v29.1

**Speichern bei langsamer Verbindung · v30.37.** Während Nemo speichert oder ein Ziel einmalig sendet, bleiben die Felder im Dialog gesperrt. Schließen bleibt möglich. Bei einem Fehler kannst du im offenen Dialog weiterarbeiten.

Wenn ein älterer Tab die Einstellungen mehrfach direkt hintereinander speichert, entfernt Nemo ein veraltetes Passwortfeld gesammelt aus dem zuletzt gespeicherten Stand.

**Lange Texte einfügen · v30.36.** Wenn eingefügter Text den verfügbaren Platz überschreitet, bleibt die Eingabe unverändert. Nemo zeigt an, wie viele Zeichen du noch einfügen kannst. Das gilt auch für Arbeitsnotizen und Quellen bei Zielen.

**Stopp und Vorschläge bei parallelen Änderungen · v30.35.** Wenn ein zweiter Tab den Auftrag oder Vorschlag ersetzt, wirken die bisherigen Schaltflächen nur auf den zuvor angezeigten Stand.

**Unterbrochene Bereinigung des früheren Assistenten · v30.34.** Die Bereinigung betrifft nur die beiden früheren Einstellungen und Freigaben pro angemeldetem Konto und Browserprofil. Nach einem vorübergehenden Speicherfehler genügt die Rückkehr zum Tab, sobald der Browser den Zugriff wieder erlaubt.

**Freigaben bei wenig Bildschirmhöhe · v30.33.** Während einer Freigabe steht das Eingabefeld auf kleinen Bildschirmen unter der Entscheidung. Nach dem Bestätigen oder Ablehnen bleibt es wieder am unteren Rand.

**Vorlesen bei parallelen Agentenaufträgen · v30.32.** Das automatische Vorlesen ist an den laufenden Auftrag gebunden. Fehlt bei der Synchronisierung der eindeutige Anschluss an den bisherigen Verlauf, endet das Sprachgespräch. Manuelles Vorlesen bleibt möglich.

**Kartenmessungen im Agenten · v30.31.** Die Aktion in der Karte fügt die angezeigte Messung als Text in deinen Entwurf ein. Wenn dafür zu wenig Platz ist, bleibt die Karte offen und dein Entwurf vollständig erhalten.

**Google-Verbindungen im Agenten · v30.30.** Für „Ziele → Apps für den Hintergrund“ gilt jeweils nur der aktuelle Anmeldeversuch. Während Google antwortet, sind weitere Verbindungsaktionen gesperrt. Du kannst den Dialog weiterhin schließen.

**Suche im Agentenverlauf · v30.29.** Unter „Gedächtnis → Verlauf durchsuchen“ bleibt das Suchfeld auf hohen Bildschirmen beim Scrollen sichtbar. Die Trefferzahl wird separat vorgelesen. Schließen verwirft Suchtext und Treffer.

**Zeitvorschläge für Ziele · v30.28.** „Wöchentlich am Freitag“ wählt Freitag aus. Für „jeden Abend“ ohne Uhrzeit schlägt Nemo 18 Uhr vor. Du kannst die Uhrzeit vor dem Speichern ändern. Eine ungültige Uhrzeit wie „25:90“ lässt das Feld leer.

**Projektwechsel im KI-Agenten · v30.27.** Beim Wechsel bleibt dein Entwurf im jeweiligen Bereich. Eine verspätete Projektliste wechselt nicht von selbst zu „Persönlich“. Ist der Projektbereich tatsächlich nicht mehr verfügbar, meldet Nemo das.

**Ausgeschlossene Werkzeuge und Projektquellen · v30.17.** Mit „ohne Tools“ überspringt Nemo die Werkzeugwahl für diesen Auftrag. Die Antwort nutzt weiterhin den normalen Agentenkontext. „Ohne Projektdateien“ schließt das Werkzeug für Projektfakten und Dateiauszüge aus. „Ohne Projektchats“ schließt das Lesen der Projektchats aus. Für dauerhafte Sperren verwende **Freigaben**.

**Ungespeicherte Eingaben im Agenten · v30.16.** Schlägt eine Anfrage fehl, bleibt dein Entwurf im geöffneten Dialog. Bei einem Konflikt kannst du ihn kopieren und den Dialog mit dem aktuellen Stand erneut öffnen. Ungespeicherte Änderungen sind nur im geöffneten Tab verfügbar.

**Bestätigungen in mehreren Tabs · v30.15.** Wenn ein anderer Tab bereits die nächste Freigabe geöffnet hat, kann ein Klick auf eine veraltete Frage keine neue Freigabe erteilen. Beim Schreiben im Eingabefeld lehnt Escape keine Anfrage ab.

**Freigaben auf kleinen Bildschirmen · v30.14.** Im Dialog „Freigaben“ siehst du oben den Bereich und unten die Schaltflächen zum Speichern oder Abbrechen. Im scrollbaren Teil findest du die einzelnen Funktionen und „Einsatz beenden“.

**Projektchat beim Modellwechsel · v30.12.** Wenn du den Projektchat änderst, verschiebst oder löschst, stoppt der Agent auch vor einem weiteren Modellversuch innerhalb desselben Arbeitsschritts.

**Verbindungsabbrüche im KI-Agenten · v30.11.** Nach einem Verbindungsausfall prüft Nemo den gespeicherten Stand. Beim Wiederverbinden werden weder deine Eingabe noch deine Freigabe automatisch neu gesendet. Sobald die Verbindung wieder steht, verschwindet der Hinweis.

**Bereinigung des früheren Chat-Modus · v30.10.** Nemo entfernt beim Öffnen einer angemeldeten Seite die alten Einstellungen und Freigaben des früheren Assistenten im jeweiligen Browserprofil und Konto. Chats, Agentendaten, Dateien und andere Einstellungen bleiben erhalten.

Seit **v30.7** ist der KI-Agent der einzige eigenständige Modus für Aufträge. Den früheren Eintrag im Plus-Menü und den zugehörigen Einstellungsbereich gibt es nicht mehr. Die bisherigen Chats und die Freigaben des KI-Agenten bleiben erhalten. Die Werkzeuge des normalen Chats steuerst du weiter unter **Einstellungen → Tools**.

Öffne **KI-Agent** in der Seitenleiste oder [direkt in Nemo](https://nemo-chat.hackguy-101010.workers.dev/#agent). Wähle **Persönlich** oder ein Projekt. Jeder Bereich hat einen eigenen Verlauf, eigene Freigaben und ein eigenes Gedächtnis. Ein Klick auf **Zum Chat** bringt dich zu deinem bisherigen Chatentwurf zurück.

1. Schreibe nur dein Ziel, etwa „Vergleiche das Wetter in Dresden und Leipzig für morgen und zeige die Entfernung auf der Karte.“ Der Agent wählt Modell, Werkzeuge und Umfang von einem bis zu zwölf Arbeitsschritten.
2. Unter **Freigaben** regelst du je Bereich, was der Agent darf. Standardmäßig fragt er nach. Bei **Sperren** fällt die Funktion für diesen Bereich aus der Auswahl.
3. Serveraufträge laufen nach der Freigabe auch bei geschlossenem Tab weiter. Bei einer offenen Rückfrage wartet der Agent. Unter **Stopp** beendest du die weitere Arbeit. Pro Bereich läuft ein Auftrag gleichzeitig.
4. Über **Freigaben → Im Hintergrund prüfen** kannst du stündliche, sechsstündliche oder tägliche Prüfungen aktivieren. Voreinstellung ist **Aus**. Mit **Jetzt prüfen** testest du es einmal. Bei einer offenen Aufgabe bietet Nemo einen Entwurf an. Prüfe ihn vor dem Senden. Neue Ergebnisse und wartende Rückfragen erkennst du an **Neu** in der Seitenleiste.

### Code aus einem Projektchat verwenden · v30.3

1. Öffne den normalen Chat mit dem Code. Wechsle zum **KI-Agenten**. Nemo wählt automatisch das zugehörige Projekt. Über der Eingabe siehst du die Freigabe und den Chattitel. Beim Senden wartet Nemo bei ausstehenden Änderungen auf den Chatabgleich.
2. Schreibe zum Beispiel „Lies den HTML-Code aus dem geöffneten Projektchat und prüfe ihn auf Fehler.“ Der Agent fragt nach **Projektchats lesen**. Du kannst einmal erlauben oder unter **Freigaben** für diesen Agenten freigeben. Die bisherigen Rechte **Projektkontext**, **Chat-Erinnerungen** und **Dateien anderer Chats** bleiben unverändert.
3. Am Ergebnis erkennst du den Chattitel, die Zahl der gelesenen Beiträge, bis zu drei erkannte Dateinamen und gegebenenfalls den Hinweis **gekürzt**. Falls kein Chat dieses Projekts geöffnet ist, verwendet Nemo den zuletzt aktualisierten synchronisierten Chat im Projekt. Fehlt der ausgewählte Chat auf dem Server, prüfe den Abgleich über die Uhrzeit neben der Version.

**Zugriff prüfen · v30.4.** Frage im Projekt „Siehst du es jetzt?“ oder „Kannst du den Projektchat lesen?“. Der Cloudflare-Worker prüft die Freigabe und liest den Chat ohne Modellaufruf. Der Status nennt den tatsächlich gelesenen Chat und bis zu fünf erkannte Codedateien. Steht dort ein anderer Titel, öffne zuerst den Chat mit dem Code und wechsle von dort zum Agenten.

**Nachfragen · v30.5.** Sende anschließend „Und?“ oder frage gezielt „Welche Funktionen enthält der HTML-Code aus dem Projektchat?“. Bei „Und?“ liest Nemo den geöffneten Projektchat erneut. Ist keiner ausgewählt, verwendet die direkte Rückfrage den gerade geprüften Chat. Eine Einzelfreigabe muss dafür erneut bestätigt werden. Bei gleichnamigen Dateien nennt Nemo die Nachrichtennummer und markiert gekürzte Fassungen. Die höchste Nummer steht für die neueste Fassung im Auszug.

**Neueste HTML-Datei · v30.8.** Bei „Analysiere die neueste HTML-Datei und verbessere den vorhandenen Code“ wählt Nemo die jüngste passende Antwort im Projektchatauszug. CSS und JavaScript aus derselben Nachricht bleiben dabei. Die Quellenangabe nennt die Nachrichtennummer. Für einen Versionsvergleich kannst du ausdrücklich nach mehreren Fassungen fragen.

**Neuer Antwortversuch.** Wurde der freigegebene Projektchat bereits gelesen und die Modellanfrage unterbrochen, kann Nemo mit einem anderen Modell automatisch fortfahren. Das passiert höchstens zweimal pro Auftrag. Der Agent verwendet dafür den gespeicherten Auszug. Ändert sich der Quellchat, bricht Nemo ab, damit du den neuen Stand prüfen kannst.

**Beendeter Auftrag · v30.9.** Eine alte Zeitüberschreitung bleibt mit ihrem ursprünglichen Datum im Verlauf. Wenn der letzte Auftrag nur den Projektchat gelesen hat und bei der Antwort ins Zeitlimit lief, kannst du direkt am Eintrag **Erneut versuchen** wählen. Prüfe vorher den angezeigten Chattitel. Der neue Auftrag verwendet den aktuellen Stand dieses Chats. Eine Einzelfreigabe musst du neu erteilen. Gibt es mehrere Chats mit demselben Titel, öffne zuerst den richtigen Chat und wechsle von dort zum KI-Agenten. Dein Textentwurf bleibt erhalten.

Die Freigabe gilt unabhängig vom Schalter für Auszüge in normalen Projektchats. Sie erlaubt bis zu 24 sichtbare Textbeiträge mit zusammen höchstens 64.000 Zeichen pro Auftrag. Nenne am besten den Dateinamen aus dem Ordner. Nemo bevorzugt Beiträge, die den Dateinamen im Text enthalten, und bei Fragen zu HTML oder einem Spiel auch HTML-Seiten. Bei sehr langem Code bleiben Anfang und Ende mit einer markierten Lücke erhalten. Für KI-Antworten wird der Auszug über Cloudflare an NVIDIA übertragen. Anhänge, Werkzeugprotokolle und Denkprozesse gehören nicht dazu. Ergebnisse und Arbeitsnotizen können Inhalte daraus enthalten.

Für ein dauerhaftes Ziel kannst du **Projektchats lesen** als eigene Quelle hinzufügen. Jeder Lauf liest den zuletzt aktualisierten synchronisierten Projektchat. Die regelmäßige Prüfung auf Hilfsangebote erhält dadurch keinen Zugriff auf Chattexte.

### Werkzeuge ausprobieren und Fehler einordnen

Probiere im KI-Agenten „Plane einen Tagesausflug von Dresden nach Leipzig. Berücksichtige Wetter, Verkehr und Sehenswürdigkeiten und zeige mir die Entfernung auf der Karte.“ Bei der Einstellung **Nachfragen** siehst du die Freigaben für Wetter, Verkehr, Karte und Websuche nacheinander. Mit **Einmal freigeben** gibst du sie für diesen Auftrag frei. Erst nach allen erforderlichen Freigaben beginnt der Abruf. Bei zwei gefundenen Orten kannst du über **Karte öffnen** die Luftlinie ansehen. Die Fahrstrecke kann davon abweichen.

Der Status unterscheidet **Werkzeugwahl**, **Werkzeugabruf** und **Antwort**. Nach dem Abruf speichert Nemo die Ergebnisse für die Antwort zwischen. Meldet ein Modell HTTP 410, versucht Nemo im verbleibenden Zeitbudget ein anderes verfügbares Modell. Die Werkzeugaufrufe werden dabei nicht wiederholt. Fällt ein einzelner Dienst aus, zeigt Nemo einen Hinweis zur betroffenen Quelle. Scheitert die abschließende KI-Antwort, können vorhandene Karten, Wetter- und Verkehrsangaben oder öffentliche Fundstellen trotzdem beim Status stehen. Solche Daten sind noch keine Zusammenfassung durch die KI.

Ab v29.1 funktioniert die Suche in älteren Beiträgen auch bei langen Aufträgen mit vielen Suchbegriffen. Du kannst einen zuvor abgebrochenen Auftrag im selben Projekt erneut senden. Dein Verlauf und deine Freigaben bleiben erhalten. Für einmalig freigegebene Werkzeuge fragt Nemo beim neuen Auftrag erneut nach.

Wenn der Modelldienst mitten in einer normalen Agentenantwort sein Längenlimit meldet, erscheint **Fortsetzung der Antwort**. Nemo kann die Ausgabe bis zu zweimal automatisch fortsetzen. Bereits abgerufene Werkzeugdaten werden dabei wiederverwendet. Du kannst die Bearbeitung jederzeit mit **Stopp** beenden. Prüfe bei erzeugtem Code, ob die Dateien vollständig und die Übergänge korrekt sind.

Bei einem Fehler helfen die angezeigte Phase, Modellname und gegebenenfalls HTTP-Status zur Eingrenzung. Keine Schlüssel oder privaten Inhalte weitergeben. Bei weiterhin angezeigter alter Versionsnummer die Seite neu laden. Alte Fehlermeldungen bleiben im Verlauf erhalten. Ein bereits beendeter Auftrag startet durch das Update nicht automatisch neu.

### Ein Ziel über Wochen verfolgen

Schreibe im Agenten zum Beispiel „Erstelle jeden Montag um 8 Uhr ein Briefing mit aktuellen Entwicklungen zu Zugreisen in Europa.“ Wähle **Als Ziel** oder öffne **Ziele → Neues Ziel**. Bei gängigen Zeitangaben öffnet auch **Senden** eine Vorschau. Erst **Ziel einrichten** speichert den Auftrag.

1. Wähle **Briefing erstellen**, prüfe Uhrzeit und Zeitzone. Für einen Probelauf aktiviere **Ersten Lauf jetzt starten**.
2. Unter **Quellen & Hilfe → + Hinzufügen** wähle **Websuche** und gib etwa „Zugreisen in Europa neue Verbindungen“ ein. Jeder Lauf verwendet genau diesen Suchbegriff. Ohne neue Quelle arbeitet Nemo mit dem vorhandenen Bereichskontext. Für eine Projektdatei wähle im Projekt ausdrücklich den Projektzugriff.
3. Entscheide über die Freigabe. **Einmal freigeben** reicht für einen Lauf. Beim nächsten Termin wartet das Ziel gegebenenfalls auf **Ziele → Freigabe prüfen**. **Für Agenten freigeben** und **Für immer freigeben** gelten für die Funktion im ganzen Agentenbereich. Sie umfassen auch andere Aufträge dort.
4. Unter **Ziele** findest du den nächsten Termin und den Arbeitsstand. Du kannst pausieren, antworten, sofort starten oder das Ziel entfernen. Frühere Beiträge bleiben im Verlauf, bis du den Bereich zurücksetzt. **Einsatz beenden** pausiert die Ziele des Bereichs. Eine Abmeldung beendet sie nicht.
5. Für Hinweise bei geschlossenem Tab aktiviere **Ziele → Mitteilungen auf diesem Gerät**. Der Hinweis unterscheidet Rückfragen und Ergebnisse und enthält keinen Nachrichtentext. Die Zustellung hängt vom Gerät und Browser ab. Ergebnisse kannst du im Agenten lesen, vorlesen lassen, als Markdown speichern und auf unterstützten Geräten teilen.

| Aufgabe | Verhalten |
| --- | --- |
| Am Ziel weiterarbeiten | Bis zu drei Schritte pro Lauf. Der Agent speichert den Fortschritt und hält bei einer Rückfrage oder bei erreichtem Ziel an. |
| Änderungen beobachten | Eine Quelle ist erforderlich. Der erste Lauf liefert den Ausgangsstand. Danach vergleicht der Agent die Daten und meldet relevante Änderungen, etwa bei Preisen oder Fristen. |
| Briefing erstellen | Jeder Termin liefert einen Bericht, auch ohne Änderungen. |

Pro Bereich sind zwölf Ziele mit je bis zu vier unterschiedlichen Quellen möglich. Die Rhythmen reichen von stündlich und alle sechs Stunden bis zu täglich, Montag bis Freitag und wöchentlich. Der Cloudflare-Worker übernimmt die Läufe auch bei ausgeschaltetem Gerät. Pro Bereich arbeitet er einen Auftrag zur Zeit ab. Bei Last, fehlenden Freigaben oder Dienstlimits kann sich ein Lauf verschieben oder anhalten. Prüfe wichtige Fristen und Modellurteile selbst. Auch Prüfungen ohne Meldung können externe Anfragen auslösen und Kontingent verbrauchen.

### Konten, Kalender und Sprache

- Unter **Ziele → Apps für den Hintergrund** findest du die verfügbaren Lesezugriffe für Google Kalender, Gmail, Drive, Slack und Teams. Dafür ist eine [gesonderte Einrichtung](INTEGRATIONEN.md#ki-agent-ab-v280) nötig. Der interaktive Cloud-Browser mit Live-Übernahme und lokale Dateiauswahl benötigen weiterhin den geöffneten Agenten. Im Hintergrund lassen sich ausgewählte öffentliche Seiten lesen.
- Mit **Ziele → Termin verschieben …** kannst du einen eigenen Google-Einzeltermin auswählen. Prüfe Titel, Konto, Zeiten, Zeitzone und Gäste. Erst **Einmal verschieben und Gäste informieren** sendet die Änderung an Google. Der Agent kann sie nicht selbst auslösen.
- **Vorlesen** im KI-Agenten liest auch lange Antworten in kurzen Abschnitten mit einer lokalen deutschen Stimme. **Vorlesen stoppen** beendet die Wiedergabe. Bei neuen Freigaben siehst du die angefragte Funktion und das Ziel zuerst.
- Über **Sprechen** kannst du diktieren und den Text vor dem Senden prüfen. Bei **Gespräch starten** sendet Nemo das Gesprochene nach der Erkennung automatisch als Text über Cloudflare an NVIDIA. In diesem Modus ruft es keine Werkzeuge auf. Das Gespräch endet nach spätestens zehn Antworten oder beim Verlassen des Agenten. Zum Unterbrechen **Gespräch beenden** antippen. Beim Zuhören versteht Nemo auch „Stopp“. Du brauchst einen Browser mit Spracherkennung und für das Gespräch eine lokale deutsche Vorlesestimme. Die Spracherkennung kann Audio an den Browseranbieter übertragen.

### Wie wählt der Agent das Modell? · v27.1

Die Auswahl läuft automatisch im eigenständigen **KI-Agenten**. Schreibe zum Ausprobieren „Erstelle einen Plan, implementiere die Beispielrechnung in Python und formuliere eine kurze Anleitung.“ Der Agent kann mehrere Teile in einem Schritt erledigen oder vorzeitig abschließen.

Vor dem ersten Schritt wertet der Worker den Auftrag und die gewählten Werkzeuge aus. Anschließend kann das laufende Modell die Arbeitsart für den nächsten Schritt vorschlagen. Fehlt diese Angabe, wertet der Worker den nächsten Arbeitsschritt aus. Die Zuordnung ist eine Voreinstellung, keine gemessene Rangliste.

| Arbeitsart | Bevorzugtes Modell |
| --- | --- |
| Planung und Synthese | Nemotron 3 Ultra |
| Code und Fehlersuche | Kimi K3.1 Pro |
| Recherche, Vergleiche und Berechnungen | Qwen4 35B |
| Schreiben und Übersetzen | Mistral Large 4 |
| Kurze Antworten und Zusammenfassungen | MiniMax M3.1 Flash |
| Kontrolle und Hintergrundprüfungen | GLM-5.3 Flash |

Der laufende Auftrag zeigt das vorgesehene Modell. Im Verlauf steht beim Ergebnis, welches Modell es geliefert hat und aus welchem Grund. Bei Überlastung, fehlender Verfügbarkeit oder unbrauchbaren Antworten kann ein Ersatzmodell denselben Schritt versuchen. Nach automatischen Werkzeugabrufen kann bei Bedarf auch ein drittes Modell die Antwort übernehmen. Dafür fragt Nemo die einmal freigegebenen Quellen nicht erneut ab. Die Auswahl beschränkt sich auf die sechs integrierten Textmodelle über Cloudflare und NVIDIA. Eigene API-Endpunkte und das Bildmodell bleiben ausgeschlossen. Die Modellwahl im normalen Chat bleibt unverändert.

### Was bleibt über lange Zeit erhalten?

Unter **Gedächtnis** legst du feste Vorgaben fest, die nur du änderst. Zusätzlich kann der Agent Ziele, Entscheidungen, Fristen und offene Fragen in einer laufenden Arbeitsnotiz zusammenfassen. Prüfe und korrigiere diese regelmäßig. Über **Verlauf durchsuchen** findest du alte Nachrichten auch dann, wenn sie gerade außerhalb des Modellkontexts liegen.

Der Verlauf liegt in Cloudflare D1 und lässt sich seitenweise nachladen. Das Modell erhält die festen Vorgaben, die letzten zehn Beiträge in Auszügen und bei aktiviertem Gedächtnis die Arbeitsnotiz sowie bis zu vier ältere passende Fundstellen. Die Auswahl kann Lücken haben. Speicher, Modellkontext und Dienstkontingente bleiben begrenzt. Die Option **Arbeitsnotiz und ältere Nachrichten nutzen** kannst du ausschalten. **Freigaben → Bereich zurücksetzen** löscht Verlauf, Gedächtnis, laufende Aufträge und Freigaben dieses Bereichs. Beim Löschen eines Projekts wird sein Agentenbereich ebenfalls entfernt.

### Was darf der KI-Agent?

Alle zusätzlichen Zugriffe stehen zunächst auf **Nachfragen**. Du kannst sie einzeln sperren. Freigaben des KI-Agenten gelten auf deinen angemeldeten Geräten nur im ausgewählten Bereich. Normale Chats und Zeitpläne behalten ihre eigenen Zugriffsrechte.

| Auswahl | Gültigkeit im KI-Agenten |
| --- | --- |
| Einmal freigeben | Für den angezeigten Auftrag einschließlich seiner Schritte. Das Werkzeug wird einmal eingeplant. |
| Für Agenten freigeben | Für diese Funktion bis **Einsatz beenden** oder Widerruf, auch bei geschlossenem Tab. |
| Für immer freigeben | Für diese Funktion bis zum Widerruf oder Zurücksetzen des Bereichs. |
| Ablehnen | Der wartende Auftrag endet. Bei einer laufenden Prüfung pausiert auch das Intervall. |

Nemo speichert den Agentenverlauf bei Cloudflare und sendet den nötigen Kontext je Schritt an das ausgewählte Modell in der NVIDIA-Cloud. Die Websuche sendet den vom Agenten gewählten Suchbegriff an Tavily. Der Browser liest öffentliche Seiten von Wikipedia, MDN, Microsoft Learn, Geizhals oder Idealo. Im Projekt erhält das Modell nach Freigabe Fakten und Textauszüge aus bis zu sechs Dateien. Eine lokale Textdatei wählst du selbst und prüfst bis zu 8.000 Zeichen vor dem Senden. Es gibt keinen unbeaufsichtigten Zugriff auf deinen PC. Gib keine Geheimnisse ein. Bereits übermittelte Daten lassen sich durch Widerruf nicht zurückholen. Antworten und Notizen können Angaben aus Quellen enthalten.

### Welche Werkzeuge kann ich für einzelne Aufträge freigeben?

Der Agent plant anhand deines neuen Auftrags bis zu fünf verschiedene Werkzeuge. Für die Auswahl erhält NVIDIA über Cloudflare den Auftrag. Der Agent liest Quellen erst nach Klärung aller Freigaben. Ergebnisse stehen auch den folgenden Schritten zur Verfügung. Am ersten Ergebnis stehen die gewählten Werkzeuge.

| Nutzung | Funktionen |
| --- | --- |
| Auf dem Server | Projektkontext, Projektchats lesen, Websuche, Links lesen, Wikipedia, Preisvergleich, Karte und Entfernung, Wetter, Verkehr, Microsoft Learn, Cloudflare Docs, DeepWiki, Bildgenerierung über Workers AI und bis zu drei Subagenten |
| Mit geöffnetem Agenten | Kartenansicht, interaktiver Cloud-Browser, GitHub, Gmail, Kalender, Drive, SSH-Leseabfragen, Python, lokale Textdateien, gespeicherte Chat-Erinnerungen und Dateien aus anderen Chats |

Probiere „Fasse meine Workshop-Mail aus Gmail zusammen“. Erst nach deiner Auswahl geht die Nachricht an den Agenten. Bei GitHub kann er zu einem Repository-Link eine Übersicht lesen. Für einzelne Dateien öffnet er den Auswahldialog. E-Mails versenden, GitHub-Änderungen veröffentlichen und SSH-Schreibaktionen gehören nicht zu den automatischen Funktionen.

Für Python bestätigst du den konkreten Code vor der Ausführung. Diagramme und Dateien kannst du direkt im Browser ansehen oder herunterladen. Die Textausgabe geht an den Agenten. Chat-Erinnerungen und das Dateigedächtnis brauchen zusätzlich den jeweiligen Schalter unter **Einstellungen → Tools**. Nenne bei Dateien den genauen Namen. Die **Kartenansicht** kann die letzte Karte des Bereichs erneut öffnen, etwa mit „Aktiviere auf der letzten Karte den Messmodus“.

Bleib bei interaktiven Schritten im Agenten. Hat ein anderer Tab den Schritt schon begonnen, wird er dort fortgesetzt. Wurde dieser Tab geschlossen, kannst du den Auftrag stoppen und erneut senden. So lässt sich eine Aktion nicht versehentlich doppelt starten.

## Aussehen · v25.6

Unter **Einstellungen → Aussehen** kannst du **Hell**, **Dunkel** oder **System** wählen. Standardmäßig folgt Nemo dem Farbschema deines Geräts. Du siehst die Änderung sofort. **Speichern** merkt sich die Auswahl in diesem Browser, **Abbrechen** stellt die bisherige Ansicht wieder her.

## Wartelimit · v25.5

In niedrigen Fenstern lassen sich die Tabs seitlich bewegen. In mehrzeiligen Ansichten funktionieren auch die Pfeiltasten nach oben und unten. Änderungen an mehreren Wartelimits bleiben bis zum Speichern oder Abbrechen erhalten.

Unter **Einstellungen → Modell & Antworten → Wartelimit** legst du die Wartezeit für alle Modelle fest. Im zweiten Feld kannst du für das ausgewählte Modell eine andere Zeit angeben. Lass es leer, um das allgemeine Limit zu verwenden.

## Hinweise und Bestätigungen · v25.4

Nemo zeigt Hinweise wie das Cloudflare-Browserlimit im gleichen Design wie die Einstellungen an. Mit **OK** oder **Escape** schließt du die Meldung. Scheitert **Neu generieren**, bleibt die bisherige Antwort erhalten.

Bei Rückfragen ist **Abbrechen** vorausgewählt. Die zweite Schaltfläche nennt die Aktion, etwa **Text senden** oder **Commit speichern**. Löschaktionen sind rot markiert. Berechtigungen für Mikrofon und Passkeys sowie die Dateiauswahl zeigt weiterhin dein Gerät an.

## Anmeldung

Während die Sitzung erneuert wird, kannst du einzelne Anfragen abbrechen. Andere Anfragen laufen weiter. Bei Verbindungsproblemen unterscheiden die Hinweise zwischen einem Offline-Gerät, einem unerreichbaren Dienst und einer fehlenden Bestätigung des Abgleichs.

Nemo verdeckt eingeblendete Passwörter und SSH-Codes nach 30 Sekunden und beim Wechsel in einen anderen Tab. Nach einem Anmeldefehler ist das Eingabefeld wieder verdeckt. Sperrt sich der Passwortmanager, schließt sich auch eine offene Löschbestätigung.

Seit v22.0 öffnet sich die Anmeldung vor Chat und Aufgaben. Melde dich auf der HTTPS-Adresse deiner Installation mit dem bisherigen App-Passwort an. Alte Tabs einmal neu laden. Die neue Seite entfernt das frühere Passwort aus den lokalen Einstellungen dieses Browsers. Für jedes weitere Gerät die Seite ebenfalls neu öffnen.

Unter **Einstellungen → Verbindung → Passkey hinzufügen** kannst du innerhalb von fünf Minuten nach einer Anmeldung einen Passkey einrichten. Bestätige die Einrichtung auf deinem Gerät. Zum Ausprobieren **Abmelden → Mit Passkey anmelden** wählen. Ob das Passwort als Ersatz verfügbar bleibt, bestimmst du unter [Konten und Passkeys](#konten-und-passkeys--v300). [Sitzungen, Daten und Schlüssel](ROADMAP.md#anmeldung-und-passkeys--v220)

## Langzeitgedächtnis und Dateien · v27.1

Unter **Einstellungen → Tools** lassen sich zwei Funktionen getrennt einschalten. Beide sind auf jedem Gerät zunächst aus. Nach **Speichern** öffnet **Plus → Gedächtnis & Dateien** die Verwaltung.

- **Langzeitgedächtnis** einschalten. Schreibe „Merke dir: Ich bevorzuge kurze Antworten.“ oder klicke unter einer Nachricht auf **Merken**. Prüfe den Text, wähle alle privaten Chats oder ein Projekt und bestätige mit **Erinnerung speichern**. Über die Verwaltung kannst du Einträge suchen, bearbeiten und löschen.
- **Erinnerungen vorschlagen** ist bei aktivem Langzeitgedächtnis voreingestellt. Schreibe zum Beispiel „Ich arbeite mit Linux. Wie installiere ich Git?“ Unter der Antwort kannst du den ersten Satz über **Vorschlag prüfen** bearbeiten und bestätigen oder über **Verwerfen** ausblenden. Die Erkennung läuft anhand typischer Formulierungen im Browser. Du kannst sie separat abschalten.
- **Plus → Gedächtnis & Dateien → Aus Chats** durchsucht bei aktivem Langzeitgedächtnis deine bisherigen Nachrichten lokal nach möglichen Erinnerungen. Wähle einen Bereich und suche nach Text oder Chatname. Bei mehrfachen Treffern kannst du **Weitere Quellen** aufklappen. Prüfe den Vorschlag und wähle, wo er gelten soll.
- **Ältere Chats im normalen Chat einbeziehen** unter **Einstellungen → Tools** ist zunächst aus. Bei aktivierten Vorschlägen kannst du damit Hinweise aus passenden früheren Chats im selben Bereich einblenden. Der eigenständige KI-Agent hat ein separates Gedächtnis.
- **Dateien aus allen Chats** einschalten. Suche nach Dateiname oder Chat, öffne die Vorschau oder hänge eine Datei erneut an. „Was steht in Notizen.txt?“ nutzt bei einem eindeutigen Namen den verfügbaren Textauszug. „Welche Dateien aus anderen Chats kennst du?“ fragt die Dateinamen ab. **Lokal behalten** speichert eine eigene Kopie in diesem Browser, auch wenn du den ursprünglichen Chat löschst.

Erinnerungen liegen in Cloudflare D1. Das ausgewählte Modell erhält bei aktivierter Funktion gespeicherte Notizen und angeforderte Dateiinformationen über Cloudflare. Originaldateien und lokale Kopien stehen nur im jeweiligen Browser zur Verfügung. Beim Ausschalten bleiben die Daten erhalten. Bereits versandte Nachrichten und Antworten bleiben beim Löschen einer Erinnerung unverändert. [Details und Grenzen](ROADMAP.md#langzeitgedächtnis-und-dateien--v250)

## Synchronisierung

Offene Tabs im selben Browserprofil übernehmen gespeicherte Änderungen an den Schaltern für Tools, Plugins, SSH, Cloud-Browser und Gedächtnis. Die Modellauswahl im bereits geöffneten Chat bleibt erhalten. Das Speichern einer Nachricht überschreibt keine Einstellungen aus einem anderen Tab.

Bei einem Schreibfehler versucht Nemo, eine Textkopie im Browser abzulegen. Beim Neustart nutzt Nemo die neuere Fassung und berücksichtigt ausstehende Löschungen. Dateien werden anhand ihrer Kennung zugeordnet. Der nächste Abgleich setzt am letzten lokal gespeicherten Stand an.

Das Symbol neben der Versionsnummer zeigt den letzten Abgleich. Bei einer Warnung kannst du darauf tippen, um den Abgleich zu wiederholen und Details zu sehen. Bei großen Chats entfernt Nemo zunächst eingebettete Bilder aus der Übertragung. Übersteigt der Verlauf danach noch 1.900.000 UTF-8-Bytes, bleibt diese Änderung lokal. Andere Chats werden weiter abgeglichen.

## Chats teilen

Öffne in der Chatliste **⋯ → Chat teilen**. Prüfe Titel, Texte und Anhänge, bevor du den Link erstellst. Jeder mit dem Link kann den gemeinsamen Verlauf lesen. Mit **Mitarbeiten** können Gäste auch schreiben und Nemo fragen.

Neben **Kopieren** siehst du die tatsächlichen Rechte, die Kurzkennung und die Gültigkeit. Eine andere Auswahl gilt erst für den nächsten Link. Unter **Aktive Links** kannst du einzelne Links anhand der Kurzkennung widerrufen. Bereits heruntergeladene Kopien bleiben bei den Empfängern.

## Weitere Chatmodelle

Im Modellmenü oben im Chat gibt es seit v23.11 auch **Mistral Large 4**, **Qwen4 35B**, **MiniMax M3.1 Flash** und **GLM-5.3 Flash** über den bestehenden NVIDIA-Zugang. Die Auswahl gilt für die nächste Nachricht auf diesem Gerät. Bei Bildanhängen verwenden diese vier Einträge das NVIDIA-Bildmodell.

Unter **Eigene API-Modelle …** eine Vorlage für OpenAI, Mistral, Google, DeepSeek oder OpenRouter wählen oder einen eigenen kompatiblen Dienst eintragen. Prüfe Modell-ID und Empfänger. Die Eingabeprüfung vor der Freigabe des Schlüsselfelds prüft das Adressformat. Ob der Betreiber vertrauenswürdig ist, musst du selbst beurteilen. Gib den API-Schlüssel nur im Schlüsselfeld ein und wähle **Speichern & nutzen**. Bei OpenRouter die gewünschte Modell-ID ergänzen. Der Anbieter kann Anfragen berechnen. Zum Ausprobieren empfiehlt sich ein neuer Chat ohne vertraulichen Verlauf.

Nemo erwartet eine öffentliche HTTPS-Adresse für OpenAI-kompatible Chat Completions. Ein abschließendes `/v1` ergänzt Nemo um `/chat/completions`. Verwende keine Zugangsdaten in der Adresse. Nemo folgt keinen Weiterleitungen. Der Worker verschlüsselt Schlüssel mit AES-GCM und bindet sie an Eintrag und URL. In D1 liegt der verschlüsselte Wert. Nach Änderungen von `APP_PASSWORD` oder `JWT_SECRET` den Schlüssel pro Eintrag neu eingeben. Die Browserauswahl und Hintergrundaufträge referenzieren die jeweilige Version des Eintrags. Nach Änderungen auf einem anderen Gerät die Seite neu laden und das Modell erneut wählen.

## Cloud-Browser · v25.3

Schreibe im Chat „Öffne im Cloud-Browser https://de.wikipedia.org/ und suche nach Dresden“ oder „Lade auf Instagram mein Video hoch“. Du kannst eine Datei anhängen oder sie später direkt im Browser auswählen. Während Nemo arbeitet, zeigt der Chat nach jedem Schritt die aktuelle Seitenansicht. Über **Plus → Cloud-Browser** kannst du weiterhin ohne Chat starten.

- **Cloudflare-Limits.** Bei einer kurzen Startsperre wartet Nemo bis zu 25 Sekunden und versucht es automatisch einmal erneut. **Schließen** bricht das Warten ab. Ist die tägliche Browserzeit laut Cloudflare verbraucht, zeigt Nemo den nächsten Tageswechsel in deiner Ortszeit. Ein Modellwechsel ändert dieses Limit nicht.
- **Kimi K3.1 Pro.** Fehlt ein vollständiger, gültiger Browserschritt, fragt Nemo Kimi einmal erneut. Bereits ausgeführte Klicks und Eingaben bleiben dabei erhalten. Bei einem dauerhaften Fehler kannst du im selben Tab fortsetzen oder selbst übernehmen.
- **Automatisch aktualisieren und scrollen.** Ändert sich die Seite vor einem Klick, liest Nemo die Ansicht neu und entscheidet anhand der aktuellen Links und Felder weiter. Liegt das Ziel weiter unten, kann Nemo mehrfach scrollen. Im Protokoll unter **Schritte** siehst du die einzelnen Aktionen.
- **Anmeldung und Upload** haben getrennte Freigaben. Prüfe die Zieladresse. Verwende den Passwortmanager oder die separaten Anmeldefelder im Browser. Ein Passwort gehört weder in die Chatnachricht noch in eine URL. Die Sitzung läuft bei Cloudflare. Die Website erhält die freigegebenen Eingaben und Dateien.
- Für Anmeldungen entfällt **Immer zulassen**. Frühere globale Anmelderegeln sind inaktiv. Manuell eingegebene und für einen Chat gemerkte Anmeldungen liegen separat auf diesem Gerät. Sie lassen sich unter **Einstellungen → Tools → Browser-Freigaben verwalten** widerrufen. Andere Zwecke wie Uploads haben weiterhin eigene Regeln.
- **Cloud-Browser verwenden** ist unter **Einstellungen → Tools** standardmäßig aktiv. Eine früher gespeicherte Abschaltung bleibt erhalten. Die manuelle Bedienung über Plus ist unabhängig davon möglich.
- **Pause**, **Live übernehmen** und **Beenden** geben dir die Kontrolle. Bei Passkeys, zusätzlichen Sicherheitsabfragen oder nicht unterstützten Formularen kann eine Übernahme nötig sein. Halte den privaten Live-Link geheim. Schließe den Live-Tab danach und wähle **Aktualisieren** und **Fortsetzen**.

Pro Auftrag kann Nemo eine Datei bis 64 MiB übertragen. Die Website entscheidet über die Annahme. Der Browser nutzt das Cloudflare-Kontingent. [Ablauf, Datenempfänger und Grenzen](ROADMAP.md#cloud-browser-im-chat--v241)

## Ausprobieren

- Über **Plus → Bild erzeugen** ein Motiv beschreiben und senden. FLUX.1 Schnell läuft bei Cloudflare Workers AI. Bei aktivierten automatischen Tool-Aufrufen kann Nemo das Werkzeug auch selbst wählen.
- Eine normale Textnachricht senden und auf **Auf dem Server gespeichert** warten. Dann kannst du den Tab schließen oder den Rechner schlafen legen. Öffne denselben Chat im selben Browser wieder, um die Antwort abzurufen. **Stopp** beendet den Auftrag. Der [Ablauf und die Grenzen](ROADMAP.md#textantworten-bei-geschlossenem-tab--v238) stehen in der Roadmap.
- Für einen Test **Einstellungen → Tools → Automatische Tool-Aufrufe** einschalten. Im normalen Chat etwa „Rufe das Wetter für Dresden ab und vergleiche es mit Leipzig“ senden. Nach der Speicherbestätigung darf der Tab zu. [Unterstützte Werkzeuge und Grenzen](ROADMAP.md#werkzeugaufrufe-und-teilantworten-im-hintergrund--v239)
- Bei Modellüberlastung wiederholt Nemo die Anfrage automatisch. Wenn du bereits Text siehst und die Ausgabe abbricht, wähle **Antwort fortsetzen**. Bei einem leeren Warteschlangenfehler hilft **Neu generieren**.
- Für eigenständige Recherchen mit Zeitplaner-Eintrag gibt es weiterhin **Plus → Im Hintergrund bearbeiten**. Für manuell gewählte Werkzeuge wie **Plus → Bild erzeugen**, Anhänge und Python den Tab geöffnet lassen.
- Unter **Einstellungen → Tools** lassen sich **Automatische Tool-Aufrufe**, **Plugins verwenden** und **SSH-Rechner verwenden** unabhängig voneinander schalten. Mit **Speichern** bestätigen. **SSH-Rechner einrichten** öffnet dieselben Optionen wie **Plus → Verbindungen → SSH-Rechner**. Änderungen der Kopplung und Freigaben gelten direkt im SSH-Dialog.
- **Plugins verwenden** ist zunächst ausgeschaltet. Nach dem Einschalten z. B. „Welche Termine habe ich morgen?“ fragen. Wenn Nemo Google Kalender wählt, die gewünschten Termine für die laufende Antwort freigeben. Die manuelle Auswahl unter **Plus → Plugins** bleibt jederzeit möglich. [Plugins und SSH](ROADMAP.md#plugins-und-ssh--v2312)

- Öffne **Geplante Aufgaben** und bearbeite eine Aufgabe. Aktiviere unter der Subagenten-Option **Zugriff auf Projekt oder Chats erlauben**. Wähle ein Projekt oder **Alle Chats** und speichere den Zeitplan. Bei neuen Aufgaben ist der Zugriff aus. [Quellen und Datenschutz](ROADMAP.md#projekt--und-chatzugriff-pro-aufgabe--v2310)

- Unter **Plus → Wetter & Verkehr** z. B. **Beides**, `Dresden` und `Leipzig` wählen. **Abrufen** zeigt die Vorhersage und Meldungen zu deutschen Autobahnen. **Briefing planen** öffnet den Zeitplan zur Prüfung.
- Unter **Einstellungen → Stimmen** auf die aktuelle Stimme tippen, nach Name, Sprache oder Anbieter suchen und eine Hörprobe abspielen. Mit **Übernehmen → Speichern** die Auswahl für Chats und Berichte auf diesem Gerät sichern.
- Unter einer Antwort oder im Bericht **Vorlesen** wählen. Das Fenster erklärt, wo der Text verarbeitet wird. Wer **Beim nächsten Mal nicht mehr anzeigen** ankreuzt und das Vorlesen bestätigt, kann den Hinweis unter **Einstellungen → Stimmen** wieder einschalten. [Hinweis und Stimmenauswahl](ROADMAP.md#vorlesehinweis--v234)
- Die Modellauswahl zeigt den Empfänger und markiert unbekannte Anbieter. Unter **Einstellungen → Modell & Antworten → Welche Daten gehen an welche Cloud?** stehen die Details. Für einen direkten Wetter- oder Verkehrsabruf gibt es unter **Wer erhält welche Daten?** eine eigene Liste der Dienste.

- Für KI-Änderungen in einem Testrepository die [persönliche GitHub-Anmeldung einrichten](INTEGRATIONEN.md#bei-github-anmelden). Über **Plus → GitHub** das Repository auswählen, Rechte speichern und bis zu sechs Dateien mit **Für Commit vormerken** zu einem gemeinsamen Auftrag hinzufügen. Prüfe alle Vorschläge vor der Bestätigung.

- Unter **Plus → GitHub → Nemo Chat öffnen** den aktuellen Commit ansehen, `README.md` auswählen und die Textkopie in den Chatentwurf übernehmen. [Anleitung und private Repositories](INTEGRATIONEN.md#github).
- Unter **Plus → Kartensuche** zum Beispiel `Semperoper Dresden → Frauenkirche Dresden` eingeben, beide Orte öffnen und **Messen → Weg messen** wählen. Für fünf Teilstrecken vier Zwischenpunkte antippen.
- Unter **Plus → Gmail → Beispiel ausprobieren** nach „Workshop“ suchen, die E-Mail öffnen und **Antwort als Entwurf** wählen. Nach der Prüfung endet das Beispiel ohne Speicherung. Mit einem verbundenen Postfach kannst du den Entwurf in Gmail speichern. [Gmail einrichten](INTEGRATIONEN.md#gmail).
- Unter **Plus → Google Kalender → Beispiel ausprobieren** Termine auswählen und in den Entwurf übernehmen. Für den [eigenen Hauptkalender](INTEGRATIONEN.md#google-kalender) ist eine Google-Anmeldung erforderlich.
- Unter **Plus → Google Drive** eine Datei über das Gerät auswählen. Die [Einrichtung des direkten Google-Zugriffs](INTEGRATIONEN.md) ist optional.
- Unter **Geplante Aufgaben** stehen Zeitpläne und die Ergebnisse von Hintergrundaufträgen.

Die Version steht unten in der Seitenleiste. Unter Windows lässt sich die App über das Installieren-Symbol von Edge oder Chrome installieren. Auf Android bietet das Chrome-Menü **App installieren** an.

## Entwicklung und Veröffentlichung

Für neue Veröffentlichungen gilt die [Versionierung X.Y](ROADMAP.md#versionierung). Bei einem Update für Nutzer die Versionsanzeige in `chat.html` und `login.html` sowie die Clientversion in `docs-mcp.js` gemeinsam aktualisieren.

Die Oberfläche liegt in `chat.html`. Der Worker in `worker.js` nutzt Hono und bindet die Seiten aus `web.js` und die geschützte API aus `api.js` ein. [Framework-Vergleich und Anleitung für neue Routen](BACKEND.md) Die Aufgabenansicht, Werkzeuge und Vorschauen haben eigene Dateien. Beim Build erstellt `office/build.mjs` die statischen Assets. Verwende für Änderungen das vollständige Repository.

1. Abhängigkeiten mit `npm install` und Chromium mit `npx playwright install chromium` installieren.
2. Mit `npm test` die [lokalen Tests](tests/README.md) einschließlich Wrangler-Build ausführen. Für lokale Entwicklung mit `npm run dev` die Werte aus `.dev.vars.example` in einer lokalen `.dev.vars` setzen.
3. Die bestehende Cloudflare-Installation veröffentlicht Änderungen an `main` automatisch. Nach dem Build die Seite neu laden, die Version und die geänderten Funktionen prüfen.

Eine eigene Installation benötigt die Bindungen aus `wrangler.jsonc`, darunter eine D1-Datenbank als `DB`, Browser Rendering als `BROWSER` und Workers AI als `AI` für Bilder. Für normale Textantworten richtet Wrangler das SQLite-Durable-Object `ChatReply` mit der Bindung `CHAT_REPLIES` ein. Die Migration in `wrangler.jsonc` bei späteren Veröffentlichungen beibehalten. Die Bilderzeugung nutzt das [Workers-AI-Kontingent](https://developers.cloudflare.com/workers-ai/platform/pricing/) des Cloudflare-Kontos. `NVIDIA_API_KEY` und `APP_PASSWORD` in Cloudflare hinterlegen. Verwende ein langes, zufälliges App-Passwort und speichere es als Worker-Secret. Der Worker legt die Anmeldetabellen und den zufälligen Schlüsselanteil in D1 automatisch an. Ein zusätzliches Worker-Secret `JWT_SECRET` ist optional. Nach der Anmeldung lässt sich die Verbindung unter **Einstellungen → Verbindung → Testen** prüfen.
