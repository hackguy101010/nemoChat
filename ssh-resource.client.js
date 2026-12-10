{
  const dialog = $('#ssh-dialog');
  const message = $('#ssh-message');
  const codeInput = $('#ssh-code');
  let state = null;
  let issued = null;
  let pending = false;
  let commandCode = null;

  function reportText() {
    if (!state?.report) return '';
    const { os, release, arch, cpus } = state.report;
    return [
      'SSH-Systembericht · empfangen am ' + new Date(state.received).toLocaleString('de-DE'),
      'Betriebssystem: ' + (os === 'Darwin' ? 'macOS (Darwin)' : os),
      'System-/Kernelversion: ' + release,
      'Architektur: ' + arch,
      'Logische CPUs: ' + (cpus ?? 'unbekannt')
    ].join('\n');
  }
  function display(feedback) {
    const report = reportText();
    $('#ssh-values').textContent = report;
    $('#ssh-values').hidden = !report;
    $('#ssh-attach').hidden = !report;
    $('#ssh-attach').disabled = pending || busy;
    $('#ssh-create').hidden = !state || !!state.pairing;
    $('#ssh-create').disabled = pending;
    $('#ssh-revoke').hidden = !state?.pairing;
    $('#ssh-revoke').disabled = pending;
    $('#ssh-commands-panel').hidden = !state?.pairing;
    $('#ssh-enable-commands').hidden = !!state?.access;
    $('#ssh-disable-commands').hidden = !state?.access;
    $('#ssh-enable-commands').disabled = $('#ssh-disable-commands').disabled = pending;
    $('#ssh-use-commands').hidden = !state?.access;
    $('#ssh-use-commands').disabled = pending || busy;
    $('#ssh-helper-state').textContent = state?.access
      ? (state.online ? 'Befehlshelfer online' : 'Befehlszugang aktiv · Helfer wartet auf Verbindung') : '';
    const programNames = state?.access && state.catalog?.programs.map(p=>p.name.slice(6));
    $('#ssh-program-list').textContent = programNames?.length ? 'Verfügbare eigene Programme: ' + programNames.join(', ') : '';
    $('#ssh-job-code-area').hidden = !(commandCode && commandCode.id === state?.access);
    $('#ssh-job-code').value = $('#ssh-job-code-area').hidden ? '' : commandCode.value;
    $('#ssh-refresh').disabled = pending;
    const showCode = !!issued && state?.pairing === issued.pairing;
    codeInput.value = showCode ? issued.code : '';
    $('#ssh-code-area').hidden = !showCode;
    message.textContent = feedback || (report ? 'Zuletzt empfangener Bericht' :
      state?.pairing ? 'Kopplung erstellt. Sobald der Helfer seinen ersten Bericht gesendet hat, wähle „Aktualisieren“.' :
      'Für diese Nemo-Installation ist ein SSH-Rechner möglich. Erstelle eine Kopplung, um den ersten Bericht zu empfangen.');
  }
  async function request(method, pairing) {
    if (pending) return;
    pending = true;
    display('Lädt …');
    try {
      const suffix = pairing ? '?pairing=' + encodeURIComponent(pairing) : '';
      const response = await fetch('/api/ssh-resource' + suffix, {
        method, headers: { authorization: 'Bearer ' + cfg.pw }, signal: AbortSignal.timeout(15000)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Anfrage fehlgeschlagen (HTTP ' + response.status + ').');
      if (method === 'POST') {
        issued = { pairing: result.pairing, code: location.origin + '#' + result.token };
        state = { pairing: result.pairing };
        codeInput.type = 'password';
        $('#ssh-instructions').open = true;
      } else if (method === 'DELETE') {
        state = { pairing: null };
        issued = null;
      } else {
        state = result;
        if (state.pairing !== issued?.pairing) issued = null;
        if (!state.pairing) $('#ssh-instructions').open = true;
      }
    } catch (error) {
      state = null;
      pending = false;
      display(error.message + ' Über „Aktualisieren“ erneut abrufen.');
      return;
    }
    pending = false;
    display();
  }
  $('#ssh-tool').onclick = () => {
    showTools(false);
    dialog.showModal();
    if (!pending) state = null;
    void request('GET');
  };
  async function changeCommands(method) {
    if (pending || !state?.pairing) return;
    if (method === 'DELETE' && !confirm('Befehlszugang widerrufen und seine gespeicherten Aufträge löschen?')) return;
    pending = true;
    display('Befehlszugang wird aktualisiert …');
    try {
      const params = new URLSearchParams({pairing: state.pairing});
      if (state.access) params.set('access', state.access);
      const data = await sshApi('/api/ssh-access?' + params, {method, signal: AbortSignal.timeout(15000)});
      state.access = data.access || null;
      state.online = false;
      commandCode = data.token ? {id: data.access, value: location.origin + '#' + data.token} : null;
      $('#ssh-job-instructions').open = !!commandCode;
      pending = false;
      display();
    } catch (error) {
      pending = false;
      display(error.message);
    }
  }
  for (const button of dialog.querySelectorAll('[data-ssh-example]')) {
    button.onclick = () => {
      const windows = button.dataset.sshExample === 'windows';
      const entry = {name:'zeitzone', beschreibung:'Zeitzone des Rechners anzeigen',
        programm: windows ? 'C:\\Windows\\System32\\tzutil.exe' : '/bin/date',
        argumente: windows ? ['/g'] : ['+%Z (%z)']};
      const url = URL.createObjectURL(new Blob([JSON.stringify([entry], null, 2)+'\n'], {type:'application/json'}));
      const link = document.createElement('a');
      link.href = url; link.download = 'nemo-programme.json'; link.click();
      setTimeout(()=>URL.revokeObjectURL(url), 1000);
    };
  }
  $('#ssh-enable-commands').onclick = () => changeCommands('POST');
  $('#ssh-disable-commands').onclick = () => changeCommands('DELETE');
  $('#ssh-use-commands').onclick = () => {
    dialog.close();
    selectTool('ssh');
    $('#t').focus();
  };
  $('#ssh-copy-job-code').onclick = async () => {
    const field = $('#ssh-job-code');
    try {
      await navigator.clipboard.writeText(field.value);
      message.textContent = 'Befehlscode kopiert. Füge ihn im Terminal des Befehlshelfers ein.';
    } catch {
      field.type = 'text'; field.focus(); field.select();
      message.textContent = 'Der Befehlscode ist zum Kopieren markiert.';
    }
  };
  $('#ssh-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { codeInput.type = 'password'; codeInput.value = ''; $('#ssh-job-code').type = 'password'; $('#ssh-job-code').value = ''; });
  $('#ssh-refresh').onclick = () => request('GET');
  $('#ssh-create').onclick = () => request('POST');
  $('#ssh-revoke').onclick = () => {
    if (state?.pairing && confirm('Kopplung aufheben und den letzten Systembericht aus Nemo löschen?')) {
      void request('DELETE', state.pairing);
    }
  };
  $('#ssh-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(codeInput.value);
      message.textContent = 'Kopplungscode kopiert. Füge ihn im Terminal an der Abfrage des SSH-Helfers ein.';
    } catch {
      codeInput.type = 'text';
      codeInput.focus();
      codeInput.select();
      message.textContent = 'Der Kopplungscode ist markiert. Kopiere ihn über dein Gerät.';
    }
  };
  $('#ssh-attach').onclick = async () => {
    const report = reportText();
    if (busy || pending || !report) return;
    dialog.close();
    selectTool('chat');
    await attachFiles([new File([report], 'ssh-status.txt', { type: 'text/plain' })]);
    $('#t').focus();
  };
}

const SSH_ACTIONS = {
  python_math: 'Python 3 · Rechnen',
  python_version: 'Python 3 · Version',
  git_version: 'Git · Version',
  node_version: 'Node.js · Version',
  ffmpeg_version: 'FFmpeg · Version',
  pandoc_plain: 'Pandoc · Markdown in Text umwandeln'
};
const T_SSH = { type: 'function', function: {
  name: 'ssh_program',
  description: 'Führt auf dem gekoppelten SSH-Rechner eine der aufgeführten Aktionen aus und liefert stdout, stderr und Exitcode. python_math wertet einen numerischen Python-Ausdruck mit +, -, *, /, //, %, **, Klammern, sqrt, sin, cos, tan, log, log10, exp, abs, pi und e aus. pandoc_plain verarbeitet Markdown. Für Versionsabfragen bleibt input leer.',
  parameters: { type: 'object', properties: {
    action: { type: 'string', enum: Object.keys(SSH_ACTIONS) },
    input: { type: 'string', description: 'Formel (max. 240 Zeichen), Markdown (max. 3000 Zeichen) oder leer.' }
  }, required: ['action'] }
}};

function sshActions(catalog) {
  return {...SSH_ACTIONS, ...Object.fromEntries((catalog?.programs || []).map(p=>[p.name, p.label || p.name.slice(6)]))};
}

function sshTool(catalog) {
  if (!catalog?.programs.length) return T_SSH;
  const tool = structuredClone(T_SSH);
  tool.function.parameters.properties.action.enum = Object.keys(sshActions(catalog));
  tool.function.description += ' Aufrufe mit local_ haben feste Argumente und ein leeres input. Der Nutzer bestätigt diese im Helfer. Konfigurierte Programmnamen und Beschreibungen: ' + JSON.stringify(catalog.programs);
  return tool;
}

function targetsSsh(message) {
  return message?.mode === 'ssh' || ((!message?.mode || message.mode === 'chat') &&
    /\b(?:(?:per|über|mit|via)\s+ssh\b|(?:auf|on)\s+(?:meinem|dem gekoppelten|my)\s+(?:pc|rechner|computer)\b)/i.test(message?.content || ''));
}

async function sshApi(path, options) {
  const response = await fetch(path, { ...options, headers: { authorization: 'Bearer ' + cfg.pw, 'content-type': 'application/json' } });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'SSH-Auftragsdienst meldet HTTP ' + response.status);
  return result;
}

function sshJobHtml(step) {
  const code = step.result?.exitCode;
  const detail = code == null ? step.status : 'Exitcode ' + code;
  const output = step.result ? [
    step.result.stdout && 'stdout\n' + step.result.stdout,
    step.result.stderr && 'stderr\n' + step.result.stderr
  ].filter(Boolean).join('\n\n') : '';
  return '<details class="think"><summary>SSH · ' + esc(step.label || SSH_ACTIONS[step.action] || step.action) + ' · ' + esc(detail || '') +
    '</summary>' + (step.input ? '<pre class="browser-excerpt">'+esc(step.input)+'</pre>' : '') +
    (output ? '<pre class="browser-excerpt">'+esc(output)+'</pre>' : '') +
    (step.err ? '<div class="err">'+esc(step.err)+'</div>' : '') + '</details>';
}

async function runSshAction(args, answer, update, signal, catalog) {
  const action = args.action, input = args.input ?? '';
  const actions = sshActions(catalog);
  const local = typeof action === 'string' && action.startsWith('local_');
  if (!Object.hasOwn(actions, action) || typeof input !== 'string' || (local && input !== '')) return 'Diese SSH-Aktion wird nicht unterstützt.';
  const id = crypto.randomUUID();
  const step = {kind:'ssh', id, action, label:actions[action], input, status:'Wartet auf den Helfer'};
  (answer.steps ||= []).push(step);
  const scope = AbortSignal.any([signal, AbortSignal.timeout(local ? 105000 : 80000)]);
  const path = '/api/ssh-job?id=' + id;
  try {
    ph(answer, 'Sendet SSH-Auftrag …', actions[action]); update();
    await sshApi('/api/ssh-job', {method:'POST', body:JSON.stringify({id, action, input, ...(local ? {session:catalog.session} : {})}), signal:scope});
    for (;;) {
      scope.throwIfAborted();
      const job = await sshApi(path, {signal:scope});
      if (job.state === 'done' && job.result) {
        step.result = job.result;
        step.status = 'Beendet';
        return JSON.stringify({ action, ...job.result });
      }
      if (!['queued','awaiting','running'].includes(job.state)) throw new Error(job.state === 'cancelled' ? 'SSH-Auftrag abgebrochen.' : 'Der Helfer hat nicht rechtzeitig geantwortet.');
      step.status = {queued:'Wartet auf den Helfer', awaiting:'Bitte im lokalen Helfer bestätigen', running:'Programm läuft'}[job.state];
      ph(answer, step.status + ' …', actions[action]); update();
      await new Promise(resolve => setTimeout(resolve, 1200));
    }
  } catch (error) {
    step.status = signal.aborted ? 'Abgebrochen' : 'Fehlgeschlagen';
    step.err = scope.aborted ? (signal.aborted ? 'Warten abgebrochen.' : 'Zeitlimit für die Rückmeldung erreicht.') : error.message;
    void sshApi(path, {method:'DELETE', signal:AbortSignal.timeout(4000)}).catch(()=>{});
    if (signal.aborted) signal.throwIfAborted();
    return 'SSH meldet einen Fehler: ' + step.err;
  } finally { update(); }
}
