export const onlineMs = 45000;
const levels = ['read', 'run', 'admin'];
export const permits = (mode, required) => levels.includes(required) && levels.indexOf(mode) >= levels.indexOf(required);
export const customName = name => typeof name === 'string' && /^local_[a-z][a-z0-9_]{0,31}$/.test(name);

// Store the optional grant atomically with the existing session levels. The wire
// protocol only accepts read/run/admin and an independent, strictly boolean flag.
const withRemoval = 'admin+remove';
export const storedLevel = (level, removal, desktop) =>
  (level === 'admin' && removal === true ? withRemoval : level) + (desktop === true ? '+desktop' : '');
export function sshAccess(row) {
  const maximum = row.ceiling.replace(/\+desktop$/, '');
  const current = row.mode.replace(/\+desktop$/, '');
  const ceiling = maximum === withRemoval ? 'admin' : maximum;
  const mode = current === withRemoval ? 'admin' : current;
  const canRemove = !row.windows && maximum === withRemoval;
  const canDesktop = !row.windows && maximum !== row.ceiling && permits(ceiling,mode);
  return {ceiling,mode,canRemove,allowRemoval:canRemove && current === withRemoval,
    ...(canDesktop?{canDesktop,allowDesktop:current !== row.mode}:{})};
}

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
  ['remove_package', 'Ein Debian-Paket deinstallieren', 'admin', 'Genau ein ausdrücklich genanntes Paket, z. B. git'],
  ['set_timezone', 'Systemzeitzone ändern', 'admin', 'Zeitzone, z. B. Europe/Berlin'],
  ['set_hostname', 'Rechnernamen ändern', 'admin', 'Ein einfacher Hostname ohne Punkte']
];

export function sshCatalog(row) {
  const {session, revision} = row;
  const access = sshAccess(row);
  const {mode, ceiling} = access;
  const builtins = actions.filter(([name, , level]) => (!row.windows || level !== 'admin') &&
    (name !== 'remove_package' || access.allowRemoval))
    .map(([name,label,level='read',input='']) => ({name,label,level,input}));
  const programs = [...builtins, ...JSON.parse(row.programs)].filter(p => permits(mode,p.level) && permits(ceiling,p.level));
  return {session, revision, ...access, programs, windows: !!row.windows};
}

export function validInput(action, input) {
  if (typeof input !== 'string') return false;
  switch (action) {
    case 'python_math': return input.length <= 240 && !!input.trim();
    case 'pandoc_plain': return input.length <= 3000 && !!input.trim();
    case 'remove_package':
    case 'install_package': return /^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$/.test(input);
    case 'set_timezone': return input.length <= 80 && /^(?:UTC|[A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2})$/.test(input);
    case 'set_hostname': return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(input);
    default: return !input;
  }
}
