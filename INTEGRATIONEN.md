# Integrationen in Nemo Chat einrichten

## Automatische Auswahl im Chat

Unter **Einstellungen → Tools → Plugins verwenden** einschalten und speichern. Die manuelle Auswahl über **Plus → Plugins** funktioniert auch mit ausgeschaltetem Schalter. Für Google gelten weiterhin die unten beschriebenen Anmeldungen und Freigaben.

- Wenn Nemo ein Plugin auswählt, kannst du eine Nachricht, Termine oder Dateien für die laufende Antwort freigeben. Bei Drive wird Text aus einer Textdatei oder einem lesbaren PDF verwendet. Die Auswahl schließen, um den Schritt zu überspringen.
- Bei einem Link zur GitHub-Projektstartseite kann Nemo mit den vorhandenen Rechten direkt die Übersicht lesen. Dazu gehören der letzte Commit und bis zu 150 Einträge im Stammverzeichnis. Für Dateiinhalte öffnet sich die Auswahl.
- Plugin-Ergebnisse werden auf 48.000 Zeichen begrenzt und für die Antwort über den Cloudflare Worker an NVIDIA oder den gewählten eigenen API-Endpunkt übertragen. Der automatische Zugriff verschickt keine Nachrichten und schreibt keine Änderungen ins Repository. Die Antwort kann Teile der Daten enthalten und wird wie andere Chatantworten gespeichert.
- Der **SSH-Rechner** hat einen eigenen Schalter. Die automatische Abfrage kann Systemdaten und den Zeitpunkt des letzten Berichts oder freigegebene Versions- und Zeitzonenausgaben über denselben Weg an das Modell senden. Kopplungscodes und Zugangsschlüssel gehören nicht zum Modellkontext.

## Eine Datei anhängen

Öffne **Plus → Google Drive → Über das Gerät auswählen**. Wenn Drive in der Dateiauswahl deines Handys oder PCs auftaucht, kannst du sofort eine dort gespeicherte Datei wählen. Für diesen Weg genügt der bestehende Gerätezugriff.

Für die Google-Auswahl direkt im Browser richtest du einmalig die folgenden Werte ein. Die Verbindung von Google Drive mit ChatGPT ist davon unabhängig.

## Direktzugriff für den eigenen Cloudflare Worker

1. Öffne in der [Google Cloud Console](https://console.cloud.google.com/) ein eigenes Projekt für Nemo. Notiere die **numerische Projektnummer**. Aktiviere im gleichen Projekt die [Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) und die [Google Picker API](https://console.cloud.google.com/apis/library/picker.googleapis.com).
2. Richte auf der [Google Auth Platform](https://developers.google.com/workspace/guides/configure-oauth-consent) den Zustimmungsbildschirm ein. Bei privater Nutzung im externen Testmodus füge dein Google-Konto unter **Zielgruppe** als Testnutzer hinzu. Unter **Datenzugriff** wähle den Bereich `https://www.googleapis.com/auth/drive.file`.
3. Erstelle einen [OAuth-Client für eine Webanwendung](https://developers.google.com/workspace/guides/create-credentials). Trage unter **Autorisierte JavaScript-Quellen** den Ursprung ein, den du für Nemo verwendest, hier `https://nemo-chat.hackguy-101010.workers.dev`. Kopiere die Client-ID. Nemo benötigt kein Client-Secret.
4. Erstelle einen separaten [Browser-API-Schlüssel für den Picker](https://developers.google.com/workspace/drive/picker/guides/web-picker-sample). Beschränke ihn unter **Websites** auf `https://nemo-chat.hackguy-101010.workers.dev/*` und unter **API-Einschränkungen** auf die Google Picker API. Passe die Adresse bei einer eigenen Domain an.
5. Öffne in [Cloudflare](https://developers.cloudflare.com/workers/configuration/environment-variables/) **Workers & Pages → nemo-chat → Settings → Variables and Secrets**. Ergänze die drei Werte aus demselben Google-Projekt und veröffentliche die Einstellungen mit **Deploy**. Die App liefert diese Browser-Konfiguration nach Anmeldung mit dem Nemo-Passwort an den Browser. Verwende ausschließlich den eingeschränkten Browser-Schlüssel und keine privaten Schlüssel. Trage die Werte weder in GitHub noch in eine Chatnachricht ein.

| Cloudflare-Variable | Wert |
|---|---|
| `GOOGLE_CLIENT_ID` | OAuth-Client-ID mit der Endung `.apps.googleusercontent.com` |
| `GOOGLE_PROJECT_NUMBER` | Numerische Projektnummer |
| `GOOGLE_PICKER_API_KEY` | Auf die Website und die Picker API beschränkter Browser-Schlüssel |

## Die Verbindung ausprobieren

Lade Nemo neu. Schreibe „Fasse das Dokument zusammen“ in einen neuen Entwurf. Öffne **Plus → Google Drive → Mit Google anmelden und Datei wählen**. Wähle dein Konto und ein kleines Testdokument ohne vertrauliche Daten. Der Dateiname erscheint als Anhang. Klicke für eine Textvorschau darauf. Mit **×** entfernst du den Anhang. Erst **Senden** fügt ihn der Unterhaltung hinzu. Danach gelten dieselben Regeln für Synchronisation und Modellzugriff wie bei anderen Chat-Anhängen.

Bei Problemen prüfe zuerst die Nemo-Anmeldung, deine Testnutzer-Adresse, den genauen Ursprung und die Pop-up-Freigabe für Nemo. Solange mindestens eine der drei Variablen fehlt, zeigt Nemo nur die Geräteauswahl an.

## Was wird übertragen?

Der [Google Picker](https://developers.google.com/workspace/drive/picker/guides/overview) und die [Google-Anmeldung](https://developers.google.com/identity/oauth2/web/guides/use-token-model) laden erst beim Öffnen des eingerichteten Drive-Dialogs. Der Browser verwendet für die Auswahl einen kurzlebigen Zugriffstoken. Nemo speichert ihn nicht im Chat oder beim Worker. Die Berechtigung [drive.file](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) kann für die App freigegebene Dateien auch ändern. Die Importfunktion nutzt ausschließlich Lesezugriffe. Der Anhang ist eine Kopie. Spätere Änderungen in Drive aktualisieren ihn nicht.

Pro direktem Import sind bis zu 8 MiB möglich. Google-Dokumente und Präsentationen werden als Text, Tabellen mit ihrem ersten Blatt als CSV und Zeichnungen als PDF [exportiert](https://developers.google.com/workspace/drive/api/guides/ref-export-formats). Andere herunterladbare Dateien übernimmt Nemo im ursprünglichen Format. Bei Tabellen mit mehreren Blättern kannst du stattdessen eine lokal exportierte Datei anhängen.

## Google Kalender

**Ohne Konto ausprobieren** – Öffne **Plus → Google Kalender → Beispiel ausprobieren**. Die drei fiktiven Termine liegen am ersten gewählten Tag. Markiere einen davon und übernimm ihn in einen begonnenen Entwurf. Prüfe, dass nur der gewählte Eintrag mit dem Hinweis „Beispieltermine“ unter deinem Text erscheint. Schließen verwirft die Auswahl.

### Eigenen Hauptkalender verbinden

1. Aktiviere im Google-Projekt die [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com). Die Web-Client-ID aus der Drive-Einrichtung lässt sich wiederverwenden. Für den Kalender allein brauchst du weder die Picker API noch einen Picker-Schlüssel.
2. Füge bei der Google Auth Platform unter **Datenzugriff** den [Lesebereich](https://developers.google.com/workspace/calendar/api/auth) `https://www.googleapis.com/auth/calendar.events.owned.readonly` hinzu. Im externen Testmodus das verwendete Google-Konto als Testnutzer eintragen.
3. Verwende einen OAuth-Client vom Typ **Webanwendung** mit `https://nemo-chat.hackguy-101010.workers.dev` als autorisierter JavaScript-Quelle. Hinterlege die öffentliche Client-ID als `GOOGLE_CLIENT_ID` im Worker, sofern sie dort noch fehlt. Bei einem eigenen Host die Quelle anpassen. Kein Client-Secret eintragen.
4. Öffne in Nemo **Plus → Google Kalender**. Wähle bis zu 31 Tage einschließlich Enddatum und klicke **Mit Google anmelden und laden**. Erlaube das Anmeldefenster und wähle dein Konto. Beim ersten Test einen unkritischen Termin verwenden.

Nemo fragt über [Events.list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list) ausschließlich den Hauptkalender ab. Die Berechtigung gilt für eigene Kalender. Anfang und Ende des Zeitraums richten sich nach dem Gerät. Terminserien erscheinen als einzelne Vorkommen. Ganztägige Termine behalten ihr Kalenderdatum. Nach vier Ergebnisseiten weist Nemo auf eine unvollständige Liste hin, falls weitere Termine existieren.

Der Browser fragt bei Google Titel, Zeiten, Status und Serienzugehörigkeit ab. Der Zugriffstoken geht direkt an Google und wird von Nemo nicht gespeichert. Nur markierte Titel und Zeitangaben einschließlich Serienhinweis werden in den Entwurf kopiert. Prüfe den Text vor dem Senden, insbesondere bei fremden Einladungen. Dann gelten die üblichen Regeln für Chatverlauf, Synchronisierung und Modellzugriff. Der Kalender bleibt unverändert.

### Spätere Kalenderfunktionen

Für das Erstellen und Bearbeiten eigener Termine erst bei Bedarf `calendar.events.owned` anfordern. Vor Änderungen Datum, Ortszeit, Zeitzone, Wiederholung und Gäste anzeigen und bestätigen lassen. Die autonome Terminüberwachung wäre ein eigener Schritt mit serverseitiger Anmeldung.

## Gmail

**Ohne Konto testen** – Unter **Plus → Gmail → Beispiel ausprobieren** nach „Workshop“ suchen. Öffne den Treffer und wähle **Antwort im Chat vorbereiten**. Das Zitat erscheint mit einer Bitte um einen Antwortentwurf unter deinem bisherigen Text. Erst **Senden** übermittelt den Entwurf an Nemo und die KI. Es wird keine E-Mail verschickt und kein Entwurf in Gmail gespeichert.

### Postfach einrichten

1. Im Google-Projekt die [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) aktivieren.
2. Unter **Google Auth Platform → Datenzugriff** den eingeschränkten [Lesebereich](https://developers.google.com/workspace/gmail/api/auth/scopes) `https://www.googleapis.com/auth/gmail.readonly` hinzufügen. Im externen Testmodus das verwendete Konto als Testnutzer eintragen. Vor einer öffentlichen Freigabe die Prüfanforderungen für eingeschränkte Berechtigungen klären.
3. Den Web-Client aus der [Kalendereinrichtung](#eigenen-hauptkalender-verbinden) mit der passenden JavaScript-Quelle und der Worker-Variable `GOOGLE_CLIENT_ID` verwenden. Für Gmail allein genügen diese Client-ID, die Gmail API und die passende Freigabe. Kein Client-Secret eintragen.
4. Über **Plus → Gmail → Mit Google anmelden** ein Konto auswählen. Die Berechtigung ermöglicht Lesezugriff auf das Postfach. Der Browser fragt den [Posteingang oder Suchtreffer](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list) in Gruppen von sechs ab, beispielsweise mit `is:unread` oder `from:team@example.org`. Ein leeres Suchfeld führt zurück zum Posteingang.

Zunächst werden Betreff, Absender und Datum geladen. Beim Öffnen lädt der Browser die [Nachricht](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/get) von Google. Nemo zeigt den ersten lesbaren Textteil, ersatzweise aus HTML gewonnenen Text oder einen gekennzeichneten Kurzauszug. Die Vorschau umfasst bis zu 12.000 Zeichen. Bilder und Anhänge werden nicht angezeigt. Schließen verwirft die lokale Sitzung. Die Freigabe bei Google bleibt bestehen.

Der Zugriffstoken wird nur für Anfragen an Google verwendet. Prüfe den übernommenen Inhalt, insbesondere Absender, private Daten und zitierte Nachrichten, vor dem Absenden im Chat. Beim Senden gelten die üblichen Regeln für Synchronisierung und Modellzugriff. Für eine Nachricht im normalen Chat mit unveränderter Gmail-Zitatkennzeichnung sind automatische Werkzeuge und Subagenten in dieser Antwortrunde ausgeschaltet.

### Antwort als Entwurf

1. Öffne eine Nachricht und wähle **Antwort als Entwurf**. Das funktioniert auch mit **Beispiel ausprobieren**. Das Beispiel lässt sich ohne Anmeldung abschließen und speichert nichts.
2. Prüfe die Zieladresse. Nemo schlägt die Antwortadresse aus `Reply-To` oder die Absenderadresse vor. Bei unklarer Adresse musst du sie selbst eintragen. Der Betreff bleibt fest. Es gibt genau einen Empfänger und keine Anhänge.
3. Schreibe deine Antwort selbst oder wähle **KI-Vorschlag**. Nur diese Schaltfläche im Editor übermittelt Betreff, angezeigten Nachrichtentext, Wünsche und eigenen Entwurf über den Worker an das Modell. Der Vorschlag bleibt separat, bis du **Antwort ersetzen** wählst. Der bisherige Chatentwurf bleibt erhalten.
4. Über **Entwurf prüfen** siehst du den tatsächlichen Antworttext und bei einem echten Konto die [Postfachadresse](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users/getProfile). Mit **Bearbeiten** kannst du Änderungen vornehmen.
5. Für echtes Speichern unter **Google Auth Platform → Datenzugriff** zusätzlich `https://www.googleapis.com/auth/gmail.compose` aufnehmen. Erst **Als Entwurf in Gmail speichern** fordert die [zusätzliche Berechtigung](https://developers.google.com/workspace/gmail/api/auth/scopes) an. Sie umfasst auch den Versand. Nemo verwendet nur die [Erstellung von Entwürfen](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.drafts/create) und prüft das Postfach erneut. Bei einem anderen Konto bricht Nemo ab.
6. Öffne in Gmail **Entwürfe**. Bei gleicher Zieladresse und geeigneten Nachrichtenkennungen übergibt Nemo die [Antwortdaten für die Unterhaltung](https://developers.google.com/workspace/gmail/api/guides/threads). Andernfalls entsteht ein separater Entwurf. Bei fehlender Speicherbestätigung zuerst in Gmail nachsehen. Nemo wiederholt den Schreibvorgang nicht automatisch.

## GitHub

### Öffentliche Repositories

Öffne **Plus → GitHub → Nemo Chat öffnen** oder gib eine Projektadresse wie `https://github.com/hackguy101010/nemoChat` ein. Für öffentliche Projekte genügt die Nemo-Anmeldung. Zum Lesen nutzt der Worker die GitHub-API. Wenn GitHub die Anfragen begrenzt, versuche es später erneut oder richte die GitHub App für dieses Projekt ein.

- Lass **Branch oder Commit** leer für den Standardbranch. Alternativ gib z. B. `main`, einen Branch wie `feature/ui` oder eine Commit-ID ein.
- Der Link neben dem Branch öffnet den Ausgangscommit. Die [Ordner](https://docs.github.com/en/rest/git/trees#get-a-tree) und [Dateien](https://docs.github.com/en/rest/git/blobs#get-a-blob) werden über ihre Objekt-IDs aus diesem Stand geladen.
- Wähle eine Datei aus der Liste und prüfe den Inhalt. Mit **Für Chat auswählen** merkst du sie für den Entwurf vor. Wechsle über den Ordnerpfad zurück nach oben. Mit **×** entfernst du eine Auswahl.
- **In Chatentwurf übernehmen** kopiert bis zu sechs ausgewählte Dateien als Textanhänge. Dein vorhandener Entwurf bleibt erhalten. Der normale Chat erhält nach dem Senden den Pfad, den vollständigen Ausgangscommit und den beigefügten Text. Für diese Antwortrunde bleiben automatische Werkzeuge und Subagenten aus. Prüfe vor dem Senden, ob die Dateien Zugangsdaten oder andere vertrauliche Informationen enthalten. Die üblichen Chat- und Synchronisierungsregeln gelten auch für diese Kopien.
- Die Vorschau liest UTF-8-Text bis 512 KiB pro Datei. Für den Chat wird eine Datei bei 150.000 Zeichen mit einem Hinweis gekürzt. Symbolische Links und Submodule werden nicht geöffnet. Die Vorschau verändert das Repository nicht.

### Bei GitHub anmelden

Die Anmeldung öffnet GitHub in einem neuen Tab. Gib deine E-Mail-Adresse, dein Passwort und gegebenenfalls den zweiten Faktor nur auf github.com ein. Bei einer bestehenden GitHub-Sitzung kann die Kontoauswahl oder Freigabe direkt erscheinen. Das Nemo-Passwort bleibt der Zugang zur eigenen Nemo-Installation.

**Einmalig für den Betreiber**

1. Öffne [GitHub Apps](https://github.com/settings/apps). Bearbeite die vorhandene App oder wähle **New GitHub App**. Eine persönliche Installation kann auf dein Konto beschränkt bleiben. Verwende als Homepage `https://nemo-chat.hackguy-101010.workers.dev/`.
2. Trage bei **Callback URL** exakt `https://nemo-chat.hackguy-101010.workers.dev/api/github/callback` ein. Bei eigener Domain den Ursprung entsprechend anpassen. Ein Webhook ist für diese Funktion entbehrlich. Lasse die Ablaufzeit für Benutzer-Token aktiviert.
3. Unter **Repository permissions → Contents** genügt zum Lesen **Read-only**. Für Dateiänderungen wähle **Read and write**. GitHub bündelt die Schreibrechte. Nemo trennt sie anschließend je Repository. Die App braucht keine Berechtigung für Workflows. Genehmige geänderte App-Rechte auch bei der bestehenden Installation.
4. Über **Install App → Install → Only select repositories** zunächst nur ein unkritisches Testrepository mit vorhandenem Branch auswählen. Die [GitHub-Anleitung](https://docs.github.com/en/apps/using-github-apps/installing-your-own-github-app) beschreibt die Installation.
5. Kopiere in den App-Einstellungen die **Client ID** und erzeuge mit **Generate a new client secret** ein Client-Secret. Unter **Cloudflare → Workers & Pages → nemo-chat → Settings → Variables and Secrets** die Client-ID als `GITHUB_CLIENT_ID` und das Client-Secret als **Secret** `GITHUB_CLIENT_SECRET` speichern und veröffentlichen. Die vorhandene D1-Bindung `DB` wird verwendet. Für diese Anmeldung braucht Nemo keinen privaten PEM-Schlüssel. Zugangsdaten gehören weder in den Chat noch ins Repository.
6. Lade Nemo neu. Über **Plus → GitHub → Bei GitHub anmelden** die App autorisieren. Den neuen Tab schließen und bei Bedarf **Aktualisieren** drücken. Wenn der Anmeldeknopf fehlt, prüfe die beiden Variablen, die D1-Bindung und das Nemo-Passwort.

**Zugriff pro Repository**

1. **Repositories laden** zeigt die Repositories der für dieses Konto freigegebenen App-Installationen. Ein Eintrag allein erlaubt in Nemo noch keinen Zugriff.
2. Repository auswählen, **Lesen** aktivieren und bei Bedarf **Ändern**, **Erstellen** und **Löschen** einzeln hinzufügen. **Rechte speichern** drücken. Zum Entziehen Lesen abwählen und speichern. Alle Schreibfunktionen benötigen Leserechte. Die GitHub-Berechtigungen des Kontos, der App und die Branch-Regeln gelten weiterhin.
3. **Öffnen** lädt das Repository. Wähle zum Bearbeiten oder Löschen eine vorhandene Datei. Für eine neue Datei wähle **Datei erstellen** und gib den Pfad relativ zur Repository-Wurzel ein.
4. Formuliere für eine einzelne Datei den Auftrag und drücke **Vorschlag erstellen**. Für mehrere Dateien nutze zuerst **Für Commit vormerken**, wie unten beschrieben. Der ausgewählte Modelldienst erhält den Auftrag, die Dateipfade und bei vorhandenen Dateien deren vollständigen Text. Prüfe die Dateien vorher auf Geheimnisse. Die Vorschau zeigt Ergänzungen mit Plus und Entfernungen mit Minus. **Verwerfen** verwirft den Vorschlag.
5. Kontrolliere Repository, Branch, Ausgangscommit, Pfad und Änderungen. Erst der Speicherknopf und die anschließende Bestätigung schreiben einen Commit direkt auf den Branch. Dabei können automatische Deployments starten. Hat sich der Branch bewegt, öffne ihn neu und erstelle einen neuen Vorschlag. Bei unklarer Netzwerkmeldung zuerst den Commit-Verlauf auf GitHub prüfen.

**Mehrere Dateien in einem Commit**

1. Öffne auf einem Testbranch etwa `README.md`, wähle **Datei ändern** und klicke **Für Commit vormerken**.
2. Öffne eine zweite Datei oder wähle **Datei erstellen** und gib `docs/schnellstart.md` ein. Klicke erneut **Für Commit vormerken**. Die Liste bleibt beim Ordnerwechsel erhalten. Sobald die Liste Einträge enthält, werden ausschließlich diese Dateien bearbeitet. **Für Chat auswählen** stellt eine separate Auswahl für den Chatentwurf zusammen.
3. Gib einen gemeinsamen Auftrag ein, etwa „Erstelle eine Kurzanleitung in docs/schnellstart.md und verlinke sie in der README.“ Klicke **Vorschlag für 2 Dateien erstellen**.
4. Prüfe den Vergleich unter jedem Dateinamen. Du kannst einzelne Vergleiche einklappen. Zum Entfernen einer Datei aus dem Auftrag das **×** neben dem vorgemerkten Pfad wählen. Nach einer Änderung der Liste oder des Auftrags ist eine neue Vorschau erforderlich.
5. Die Bestätigung nennt alle Pfade und Aktionen einschließlich Löschungen. Ein Klick auf **Abbrechen** lässt die Vorschau stehen. Beim Bestätigen werden alle Änderungen gemeinsam gespeichert. Fehlt eine Freigabe, liefert die KI einen unvollständigen Vorschlag oder ist der Branch inzwischen weitergelaufen, entsteht kein Teil-Commit.

Bis zu sechs UTF-8-Textdateien desselben Branches sind pro Vorschlag möglich. Alle Eingaben zusammen und alle Ergebnisse zusammen dürfen jeweils höchstens 256 KiB umfassen. Die Vorschau gilt zehn Minuten. Für Bearbeitungen muss ein Branch geöffnet sein. GitHub-Workflows, symbolische Links und Submodule sind ausgenommen. Nemo führt den bearbeiteten Code nicht aus und startet vor dem Speichern keine Tests des fremden Projekts.

**Sitzung und Anfragelimits**

Der Worker verwendet den [GitHub-App-Anmeldefluss mit PKCE](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app). Das Zugriffstoken liegt verschlüsselt in D1. Der Browser erhält ein HttpOnly-Sitzungscookie. Nach spätestens acht Stunden ist eine erneute Anmeldung erforderlich. **Abmelden** beendet die Sitzung in Nemo und entfernt ihre Freigaben. Die App-Installation bei GitHub bleibt bestehen. Bereits in Chats gesendete Dateikopien bleiben Teil des Chatverlaufs. Das Nemo-Passwort schützt einen gemeinsamen Chatbestand. Getrennte GitHub-Sitzungen erzeugen keine getrennten Chatkonten.

Ohne Anmeldung gilt für öffentliche Abrufe das [GitHub-Limit der ausgehenden IP-Adresse](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). Angemeldete Abrufe werden dem GitHub-Konto zugerechnet. Auch dann können Limits greifen. Während der Dialog offen ist, verwendet Nemo bis zu 16 geladene Ordner und Dateien anhand ihrer unveränderlichen Git-IDs erneut. Bei einer Begrenzung berücksichtigt Nemo die von GitHub gemeldete Wartezeit. Fehlt sie, wartet Nemo eine Minute.

### Bisherige Einrichtung mit privatem Schlüssel

Die folgende ältere Variante gilt nur ohne `GITHUB_CLIENT_SECRET` und erlaubt ausschließlich Lesen. Sobald das Client-Secret gesetzt ist, ist der gemeinsame Installationszugriff deaktiviert. Für persönliche Freigaben verwende die Anmeldung oben.

Alle bei Nemo angemeldeten Personen können die freigegebenen Repositories lesen. Verwende private Repositories nur in einer entsprechend geschützten Nemo-Installation. Die Verbindung von GitHub mit ChatGPT ist davon unabhängig.

1. [Registriere eine GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app). Verwende die Nemo-Adresse als Homepage. Webhooks und eine Benutzeranmeldung sind für den Lesezugriff entbehrlich. Unter **Repository permissions** genügt **Contents → Read-only** mit den erforderlichen Metadaten.
2. [Installiere die App](https://docs.github.com/en/apps/using-github-apps/installing-your-own-github-app) mit **Only select repositories** zunächst für ein Testprojekt. Notiere die Client-ID der App und die numerische Installations-ID aus der Adresse der Installationsverwaltung.
3. Erzeuge in den App-Einstellungen einen [privaten Schlüssel](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps). Hinterlege ihn ausschließlich als Cloudflare-Secret. Schicke ihn weder an den Chat noch an GitHub.
4. Trage unter **Workers & Pages → nemo-chat → Settings → Variables and Secrets** die folgenden Werte ein und veröffentliche die Einstellungen.

| Name | Wert |
|---|---|
| `GITHUB_CLIENT_ID` | Client-ID der GitHub App |
| `GITHUB_INSTALLATION_ID` | Numerische ID der Installation |
| `GITHUB_PRIVATE_KEY` | Secret mit dem gesamten PEM-Schlüssel einschließlich Anfangs- und Endzeile |
| `GITHUB_REPOSITORIES` | Kommagetrennte Namen derselben Installation, z. B. `besitzer/testprojekt,besitzer/weiteres-projekt` |

Nur bei einem exakten Repository-Namen aus dieser Liste fordert der Worker einen [kurzlebigen Installationstoken](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app) für dieses einzelne Repository mit Lesezugriff an. Die Schlüssel und Token bleiben im Worker. Andere Repositories werden ohne GitHub-Anmeldung abgefragt.

## Weitere geplante Integrationen

### GitHub-Projekte erweitern

Die Weiterentwicklung ist zurückgestellt. Die gemeinsame Vorschau für mehrere Dateien gibt es seit v19.1. Offen sind ein eigener Branch für geprüfte Änderungen sowie [Pull Requests](https://docs.github.com/en/rest/pulls/pulls) mit eigener Freigabe. Die [offenen Praxistests](OFFENE_ARBEITEN.md#github) bleiben vorgemerkt. Vor dem Ausführen fremder Tests ist eine isolierte Umgebung erforderlich.
