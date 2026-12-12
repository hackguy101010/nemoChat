# Google Drive, Kalender und Gmail in Nemo Chat einrichten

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

Bei Problemen prüfe zuerst das App-Passwort, deine Testnutzer-Adresse, den genauen Ursprung und die Pop-up-Freigabe für Nemo. Solange mindestens eine der drei Variablen fehlt, zeigt Nemo nur die Geräteauswahl an.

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

## Weitere geplante Integrationen

### Gmail erweitern

Suche und Leseansicht über die [Gmail API](https://developers.google.com/workspace/gmail/api/auth/scopes) erfordern `gmail.readonly`. Ein Antwortentwurf kann zunächst im Chat bleiben. Das Speichern eines Entwurfs im Postfach benötigt `gmail.compose`, das auch Versand erlaubt. Für reinen Versand steht `gmail.send` zur Verfügung. Lese- und Entwurfsberechtigungen zählen zu den eingeschränkten Berechtigungen. Vor Freigabe für weitere Nutzer die Prüfanforderungen von Google klären.

Empfänger, Betreff, Inhalt und Anhänge vor dem Versand anzeigen. Eine gelesene E-Mail darf selbst keinen Versand auslösen. Mit einem Testpostfach Abbruch, Antwort an mehrere Empfänger und doppeltes Klicken prüfen.

### GitHub-Projekte bearbeiten

Eine auf ausgewählte Repositories beschränkte [GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app) liefert dem Cloudflare Worker kurzlebige Installationstoken. Der private Schlüssel bleibt als Worker-Secret auf dem Server. Zunächst mit Leserechten den Dateibaum und den Ausgangscommit anzeigen. Später über die [Git-Datenbank](https://docs.github.com/en/rest/git/refs) mit `Contents: write` mehrere Dateien als gemeinsamen Commit speichern. Für [Pull Requests](https://docs.github.com/en/rest/pulls/pulls) kommt `Pull requests: write` hinzu.

Vor dem Speichern Ziel-Branch und Änderungen zeigen, auf konkurrierende Änderungen prüfen und die Tests ausführen. Die Testausführung für fremden Projektcode braucht eine getrennte Umgebung, zum Beispiel die bestehende CI des ausgewählten Projekts. Für nemoChat löst ein Commit auf `main` die Veröffentlichung bei Cloudflare aus. Fehlerfälle zuerst in einem Testrepository prüfen, darunter geänderte Branch-Spitze, geschützter Branch und fehlende Rechte.
