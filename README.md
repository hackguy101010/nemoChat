# Nemo Chat

Nemo Chat läuft als Web-App auf Cloudflare Workers. Die [Roadmap](ROADMAP.md) enthält den aktuellen Stand, die Bedienung der einzelnen Funktionen und die nächsten Entwicklungsschritte. Die [Liste der offenen Praxistests](OFFENE_ARBEITEN.md) hält fest, was noch zu testen und weiterzuentwickeln ist.

## Anmeldung

Seit v22.0 öffnet sich die Anmeldung vor Chat und Aufgaben. Melde dich auf der HTTPS-Adresse deiner Installation mit dem bisherigen App-Passwort an. Alte Tabs einmal neu laden. Die neue Seite entfernt das frühere Passwort aus den lokalen Einstellungen dieses Browsers. Für jedes weitere Gerät die Seite ebenfalls neu öffnen.

Unter **Einstellungen → Verbindung & Limits → Passkey hinzufügen** kannst du innerhalb von fünf Minuten nach einer Anmeldung einen Passkey einrichten. Bestätige die Einrichtung auf deinem Gerät. Zum Ausprobieren **Abmelden → Mit Passkey anmelden** wählen. Das App-Passwort bleibt als Ersatz verfügbar. [Sitzungen, Daten und Schlüssel](ROADMAP.md#anmeldung-und-passkeys--v220)

## Ausprobieren

- Unter **Plus → Wetter & Verkehr** z. B. **Beides**, `Dresden` und `Leipzig` wählen. **Abrufen** zeigt die Vorhersage und Meldungen zu deutschen Autobahnen. **Briefing planen** öffnet den Zeitplan zur Prüfung.
- Unter einer Antwort oder im Bericht **Stimmen** öffnen. Nach Name, Sprache oder Anbieter suchen oder mit **KI**, **Lokal** und **Cloud** filtern. **Hörprobe** liest einen Beispielsatz vor. **Vorlesen** startet den gewählten Text und merkt sich die Stimme auf diesem Gerät. Im Player öffnet der Stimmname dieselbe Auswahl. [Stimmen finden und wechseln](ROADMAP.md#stimmenauswahl--v233)
- Für die Sprachausgabe auf dem Gerät **Lokal** wählen. Bei KI-Stimmen erhält NVIDIA den Text über Cloudflare. Ein Tipp auf die Zeile über den beiden Knöpfen zeigt Details zur ausgewählten Stimme. [Stimmen und Datenwege](ROADMAP.md#lokal-oder-cloud--v232)
- Die Modellauswahl zeigt bei jeder Modell-ID den Cloud-Anbieter. Unter **Einstellungen → Modell & Antworten → Welche Daten gehen an welche Cloud?** stehen die Details. Für einen direkten Wetter- oder Verkehrsabruf gibt es unter **Wer erhält welche Daten?** eine eigene Liste der Dienste.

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

Eine eigene Installation benötigt die Bindungen aus `wrangler.jsonc`, darunter eine D1-Datenbank als `DB` und Browser Rendering als `BROWSER`. `NVIDIA_API_KEY` und `APP_PASSWORD` in Cloudflare hinterlegen. Verwende ein langes, zufälliges App-Passwort und speichere es als Worker-Secret. Der Worker legt die Anmeldetabellen und den zufälligen Schlüsselanteil in D1 automatisch an. Ein zusätzliches Worker-Secret `JWT_SECRET` ist optional. Nach der Anmeldung lässt sich die Verbindung unter **Einstellungen → Verbindung & Limits → Testen** prüfen.
