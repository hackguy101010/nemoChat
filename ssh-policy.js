export const onlineMs = 45000;
const levels = ['read', 'run', 'admin'];
export const permits = (mode, required) => levels.includes(required) && levels.indexOf(mode) >= levels.indexOf(required);
export const customName = name => typeof name === 'string' && /^local_[a-z][a-z0-9_]{0,31}$/.test(name);

// Only the helper determines the local allowlist. Neither the chat nor the model supplies argv.
const actions = [
  ['python_version', 'Python 3 · Version'],
  ['git_version', 'Git · Version'],
  ['node_version', 'Node.js · Version'],
  ['ffmpeg_version', 'FFmpeg · Version'],
  ['pandoc_version', 'Pandoc · Version'],
  ['timezone', 'Zeitzone anzeigen'],
  ['python_math', 'Python 3 · Rechnen', 'run', 'Zahlenausdruck, z. B. sqrt(81)+2**5'],
  ['pandoc_plain', 'Pandoc · Markdown in Text umwandeln', 'run', 'Markdown'],
  ['install_package', 'Paket mit APT installieren', 'admin', 'Ein Paketname, z. B. git oder pandoc'],
  ['set_timezone', 'Systemzeitzone ändern', 'admin', 'Zeitzone, z. B. Europe/Berlin'],
  ['set_hostname', 'Rechnernamen ändern', 'admin', 'Ein einfacher Hostname ohne Punkte']
];

export function sshCatalog(row) {
  const {session, revision, mode, ceiling} = row;
  const builtins = actions.filter(([, , level]) => !row.windows || level !== 'admin')
    .map(([name,label,level='read',input='']) => ({name,label,level,input}));
  const programs = [...builtins, ...JSON.parse(row.programs)].filter(p => permits(mode,p.level) && permits(ceiling,p.level));
  return {session, revision, mode, ceiling, programs, windows: !!row.windows};
}

export function validInput(action, input) {
  if (typeof input !== 'string') return false;
  switch (action) {
    case 'python_math': return input.length <= 240 && !!input.trim();
    case 'pandoc_plain': return input.length <= 3000 && !!input.trim();
    case 'install_package': return /^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$/.test(input);
    case 'set_timezone': return input.length <= 80 && /^(?:UTC|[A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2})$/.test(input);
    case 'set_hostname': return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(input);
    default: return !input;
  }
}
