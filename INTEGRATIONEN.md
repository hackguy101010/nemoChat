# Geplante Verbindungen für Nemo Chat

Die Anmeldungen erfolgen in Nemo selbst. Wer in einer anderen Anwendung Google oder GitHub verbunden hat, gibt Nemo dadurch keinen Zugriff. Alle vier Anbindungen sind hier als Plan beschrieben. Die bisherige SSH-Anbindung bleibt unverändert.

## 1. Google Drive

Als erster Schritt soll **Plus → Google Drive** eine ausgewählte Datei an den Entwurf anhängen. Die Auswahl erfolgt über den [Google Picker](https://developers.google.com/workspace/drive/picker/guides/web-picker-sample). Der Browser holt bei Bedarf über [Google Identity Services](https://developers.google.com/identity/oauth2/web/guides/use-token-model) einen kurzlebigen Zugriffstoken. Für die Webanwendung werden eine OAuth-Client-ID, die Google-Cloud-Projektnummer und ein auf die Website und Picker API beschränkter API-Schlüssel benötigt. Drive API und Picker API im gleichen Projekt aktivieren und die genaue Webadresse als JavaScript-Ursprung eintragen.

Die Berechtigung [drive.file](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) beschränkt den Zugriff auf für die App freigegebene oder mit ihr erstellte Dateien. Sie erlaubt auch Änderungen. Die erste Version soll ausschließlich ausgewählte Inhalte lesen. Der Entwurf bleibt bis zum Senden bearbeitbar. Bei Abbruch, abgelaufener Anmeldung, zu großer Datei oder fehlender Freigabe müssen bestehende Anhänge und der Text erhalten bleiben.

## 2. Google Kalender

Zuerst über die [Calendar API](https://developers.google.com/workspace/calendar/api/auth) eigene Termine für einen angegebenen Zeitraum anzeigen. Dazu reicht `calendar.events.owned.readonly`. Für fremde geteilte Kalender wäre `calendar.events.readonly` weiter gefasst. Zum Erstellen und Bearbeiten eigener Termine erst bei Bedarf `calendar.events.owned` anfordern. Vor Änderungen Datum, Ortszeit, Zeitzone, Wiederholung und Gäste anzeigen und bestätigen lassen.

Testfälle umfassen ganztägige Termine, Sommerzeitwechsel, Terminserien und einen Abbruch vor dem Speichern. Die autonome Terminüberwachung wäre ein eigener Schritt mit serverseitiger Anmeldung.

## 3. Gmail

Suche und Leseansicht über die [Gmail API](https://developers.google.com/workspace/gmail/api/auth/scopes) erfordern `gmail.readonly`. Ein Antwortentwurf kann zunächst im Chat bleiben. Das Speichern eines Entwurfs im Postfach benötigt `gmail.compose`, das auch Versand erlaubt. Für reinen Versand steht `gmail.send` zur Verfügung. Lese- und Entwurfsberechtigungen zählen zu den eingeschränkten Berechtigungen. Vor Freigabe für weitere Nutzer die Prüfanforderungen von Google klären.

Empfänger, Betreff, Inhalt und Anhänge vor dem Versand anzeigen. Eine gelesene E-Mail darf selbst keinen Versand auslösen. Mit einem Testpostfach Abbruch, Antwort an mehrere Empfänger und doppeltes Klicken prüfen.

## 4. GitHub-Projekte bearbeiten

Eine auf ausgewählte Repositories beschränkte [GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app) liefert dem Cloudflare Worker kurzlebige Installationstoken. Der private Schlüssel bleibt als Worker-Secret auf dem Server. Zunächst mit Leserechten den Dateibaum und den Ausgangscommit anzeigen. Später über die [Git-Datenbank](https://docs.github.com/en/rest/git/refs) mit `Contents: write` mehrere Dateien als gemeinsamen Commit speichern. Für [Pull Requests](https://docs.github.com/en/rest/pulls/pulls) kommt `Pull requests: write` hinzu.

Vor dem Speichern Ziel-Branch und Änderungen zeigen, auf konkurrierende Änderungen prüfen und die Tests ausführen. Die Testausführung für fremden Projektcode braucht eine getrennte Umgebung, zum Beispiel die bestehende CI des ausgewählten Projekts. Für nemoChat löst ein Commit auf `main` die Veröffentlichung bei Cloudflare aus. Fehlerfälle zuerst in einem Testrepository prüfen, darunter geänderte Branch-Spitze, geschützter Branch und fehlende Rechte.
