import { de } from '@p10node/office-engine/locales/de';

const host = document.getElementById('document');
const status = document.getElementById('status');

// The sandbox has an opaque origin. A dedicated port ties the file to this instance.
if (window.parent !== window) {
  const { port1, port2 } = new MessageChannel();
  let view;
  port1.onmessage = ({ data }) => {
    if (view || !(data?.file instanceof Blob) || typeof data.name !== 'string') return;
    try {
      view = window.OfficeEngine.mount(host, {
        src: data.file, name: data.name,
        theme: 'auto', locale: 'de-DE', strings: de, zoom: 'fit',
        style: { width: '100%', height: '100%' },
        thumbnails: innerWidth >= 600,
        allowEdit: false, allowSave: false, allowDownload: false, allowOpen: false,
        fileMenu: false, comments: false,
        onLoad() { status.hidden = true; },
        onError() { status.hidden = false; status.textContent = 'Die Datei konnte nicht vollständig angezeigt werden. Das Original kannst du in Nemo herunterladen.'; }
      });
    } catch {
      status.textContent = 'Die Office-Vorschau konnte nicht gestartet werden.';
    }
  };
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented) port1.postMessage('close');
  });
  window.addEventListener('pagehide', () => { view?.destroy(); port1.close(); }, { once: true });
  window.parent.postMessage('nemo-office-ready', new URL(location.href).origin, [port2]);
} else {
  status.textContent = 'Öffne eine Office-Datei über die Vorschau im Chat.';
}
