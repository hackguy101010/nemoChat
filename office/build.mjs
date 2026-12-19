import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const result = await build({
  entryPoints: [fileURLToPath(new URL('./frame.js', import.meta.url))],
  bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2022',
  minify: true, legalComments: 'inline', define: { 'process.env.NODE_ENV': '"production"' }
});
// The standalone distribution includes its renderer, React, and the document worker.
const engine = await readFile(fileURLToPath(import.meta.resolve('@p10node/office-engine/embed.js')), 'utf8');
const script = (engine + '\n;\n' + result.outputFiles[0].text).replace(/<\/script/gi, '<\\/script').replace(/\r\n?/g, '\n');
const digest = createHash('sha256').update(script).digest('base64');
const template = await readFile(new URL('./frame.html', import.meta.url), 'utf8');
const page = template.replace('__SCRIPT_HASH__', 'sha256-' + digest).replace('/* OFFICE_BUNDLE */', () => script);
const dir = new URL('./public/office-preview/', import.meta.url);
await mkdir(dir, { recursive: true });
await writeFile(new URL('index.html', dir), page);

const pdfSource = new URL('./', import.meta.resolve('pdfjs-dist/package.json'));
const pdfDest = new URL('./public/pdfjs/4.10.38/', import.meta.url);
await mkdir(pdfDest, { recursive: true });
await Promise.all([
  copyFile(new URL('legacy/build/pdf.min.mjs', pdfSource), new URL('pdf.js', pdfDest)),
  copyFile(new URL('legacy/build/pdf.worker.min.mjs', pdfSource), new URL('pdf.worker.js', pdfDest)),
  copyFile(new URL('LICENSE', pdfSource), new URL('LICENSE', pdfDest)),
  ...['cmaps/', 'standard_fonts/'].map(name => cp(new URL(name, pdfSource), new URL(name, pdfDest), { recursive: true }))
]);

const leafletRoot = new URL('./', import.meta.resolve('leaflet/package.json'));
const mapDir = new URL('./public/place-map/', import.meta.url);
await mkdir(mapDir, { recursive: true });
await Promise.all([
  copyFile(new URL('../place-map.html', import.meta.url), new URL('index.html', mapDir)),
  copyFile(new URL('dist/leaflet.js', leafletRoot), new URL('leaflet.js', mapDir)),
  copyFile(new URL('dist/leaflet.css', leafletRoot), new URL('leaflet.css', mapDir)),
  copyFile(new URL('LICENSE', leafletRoot), new URL('LICENSE', mapDir))
]);

const helper = await readFile(new URL('../nemo-ssh-status.py', import.meta.url), 'utf8');
const files = {};
for(const name of ['ssh_bridge.py','broker.py','check.py','Dockerfile','display.py','session.sh']){
  files[name] = await readFile(new URL('../cloud-computer/'+name, import.meta.url), 'utf8');
}
if(!helper.includes('DESKTOP_FILES = None'))throw Error('Missing SSH desktop bundle marker');
await writeFile(new URL('./public/nemo-ssh-status.py', import.meta.url),
  helper.replace('DESKTOP_FILES = None', ()=>'DESKTOP_FILES = '+JSON.stringify(files)));

// Embed the same tool implementation in the chat page and the Worker.
await build({
  entryPoints:[fileURLToPath(new URL('../shared-tools.js',import.meta.url))],
  outfile:fileURLToPath(new URL('./shared-tools.client.js',import.meta.url)),
  bundle:true,format:'iife',globalName:'NemoTools',platform:'browser',target:'es2022',minify:true
});
