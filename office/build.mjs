import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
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
