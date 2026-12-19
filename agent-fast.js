// Intentionally self-contained. The browser uses the same predicate to skip
// needless project sync. The Worker always decides again from the actual text.
// This shortcut can only remove tools, never authorize them.
export function quickText(input){
  if(typeof input!=='string'||input.length>180||/[\r\n]/.test(input))return false;
  const normalized=input.trim().toLowerCase().replace(/\s+/g,' ').replace(/[?!.,… ]+$/u,'');
  if(!normalized)return false;
  // Classify the complete question after an optional greeting. Keep the
  // original message intact for the model, journal and permission checks.
  const t=normalized.replace(/^(?:hallo|hey|hi|moin|servus|huhu|guten (?:tag|morgen|abend))(?: nemo)?(?:[!, ]+|$)/u,'');
  if(!t||/^(?:hallo|hi|hello|gute nacht|tschüss|danke(?: schön| sehr| dir)?|vielen dank|bitte schön|dankeschön|thanks|wie (?:geht es dir|geht['’]?s(?: dir)?|heißt du)|wer bist du|wie ist dein name|kannst du mir(?: kurz)? helfen|was kannst du(?: für mich tun)?|bist du (?:da|noch da)|how are you|who are you|👋|👍)$/u.test(t))return 'small';
  // A quoted phrase and a named language are complete instructions on their
  // own. Extra requests before or after the phrase still need normal planning.
  if(/^(?:bitte )?übersetze? (?:mir )?(?:"[^"]{1,110}"|„[^„“]{1,110}“|«[^«»]{1,110}») (?:ins|auf) (?:deutsch|englisch|französisch|spanisch|italienisch|portugiesisch|niederländisch|polnisch|türkisch)(?:e)?$/u.test(t))return 'brief';
  const arithmetic=t.replace(/\b(?:mal|plus|minus|geteilt durch)\b/g,'+');
  if(/^(?:(?:wie ?viel (?:ist|sind|ergibt)|was (?:ist|ergibt)|berechne|rechne|what is) )?[-+*/×÷:()0-9.,% ^]+$/u.test(arithmetic)&&/\d/.test(arithmetic)&&/[+*/×÷:^%-]/.test(arithmetic))return 'small';
  if(/(?:https?|www\.|@|[/\\]|[?!;:]|\.[a-z\d])/u.test(t))return false;
  if(/(?:aktuell|momentan|heut|jetzt|morgen|gestern|derzeit|neueste|letzte|neuigkeit|nachricht|stand |live|preis|kurs|wetter|regen|verkehr|zeit |uhr|adresse|entfernung|route|karte|ort |quelle|nachschlag|recherch|suche|google|internet|online|nachseh|prüf|check|öffne|zeig|finde|benutz|nutz|aufruf|zugriff|ausführ|update|version|build|release|kalender|termin|mail|github|repo|ordner|datei|dateien|laufwerk|drive|projekt|chat|verlauf|notiz|speicher|erinner|anhang|dokument|werkzeug|tool|ssh|python|browser|cloud|bild|logdatei|current|latest|search|weather|today|news|\b(?:ich|wir|mein\w*|dein\w*|unser\w*|mir gehör\w*|du|hier|dort|dafür|diese\w*|das da|er|sie|es|damit|dazu|daran|my|our)\b|\b20\d\d\b)/iu.test(t))return false;
  if(/^(?:bitte )?(?:was (?:ist|sind|bedeutet|heißt|versteht man unter)|wie (?:funktioniert|entsteht)|warum (?:ist|sind)|wer war|erklär(?:e)?(?: mir)?(?: kurz| einfach| in einem satz)?|definiere|what (?:is|are)|how does|explain) [\p{L}\p{N} ()+,'„“"-]{1,105}$/u.test(t))return 'brief';
  return false;
}
