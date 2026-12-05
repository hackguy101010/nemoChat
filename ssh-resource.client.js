{
  const dialog = $('#ssh-dialog');
  const message = $('#ssh-message');
  const codeInput = $('#ssh-code');
  let state = null;
  let issued = null;
  let pending = false;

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
  $('#ssh-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { codeInput.type = 'password'; codeInput.value = ''; });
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
