import { authApi, signedIn, unauthorized, cleanAuth } from './auth.js';
import loginPage from './login.html';
import sessionClient from './session.client.js';
import passkeyBrowser from './node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js';
import { readBrowserPage, searchBrowserWikipedia, compareProductPage, cleanProductText, productProblem } from './browser-reader.js';
import browserResearch from './browser-research.client.js';
import { searchPlaces } from './maps.js';
import { searchLearn, searchCloudflareDocs, searchDeepWiki, validRepository } from './docs-mcp.js';
import { MODEL, postChat, postSearch, searchResults } from './providers.js';
import { runScheduledTasks } from './task-runner.js';
import serviceWorker from './sw.client.js';
import { handleTaskPush, sendTaskNotifications } from './task-push.js';
import markdownBrowser from './node_modules/markdown-it/dist/browser/markdown-it.umd.min.js';
import mathPlugin from './node_modules/markdown-it-texmath/texmath.js';
import { finishGitHub, manageAccount } from './github-account.js';
import { readGitHub } from './github-reader.js';
import githubClient from './github.client.js';
import gmailClient from './gmail.client.js';
import calendarClient from './calendar.client.js';
import driveClient from './drive.client.js';
import sshResourceClient from './ssh-resource.client.js';
import { chatSshCommands, helperSshCommands } from './ssh-commands.js';
import { manageSshResource, receiveSshReport } from './ssh-resource.js';
import { handleProjects } from './projects.js';
import projectMedia from './project-media.client.js';
import chatAgents from './chat-agents.client.js';
import { handleProjectFiles } from './project-files.js';
import { chatShares } from './shares.js';
import shareOwner from './share-owner.client.js';
import sharedClient from './shared-view.client.js';
import sharedView from './shared-view.html';
import visionClient from './vision.client.js';
import chatPage from './chat.html';
import plannerPage from './aufgaben.html';
import plannerMarkup from './planner-view.html';
import plannerClient from './planner.client.js';
import { handleTaskPlans } from './task-plans.js';
const FILES = {"/manifest.webmanifest":{"t":"application/manifest+json; charset=utf-8","b":"{\"name\":\"Nemo Chat\",\"short_name\":\"Nemo\",\"start_url\":\"/\",\"display\":\"standalone\",\"background_color\":\"#0E1217\",\"theme_color\":\"#0B6E78\",\"lang\":\"de\",\"icons\":[{\"src\":\"/icon-192.png\",\"sizes\":\"192x192\",\"type\":\"image/png\",\"purpose\":\"any\"},{\"src\":\"/icon-512.png\",\"sizes\":\"512x512\",\"type\":\"image/png\",\"purpose\":\"any maskable\"}]}\n"},"/icon-192.png":{"t":"image/png","x":"iVBORw0KGgoAAAANSUhEUgAAAMAAAADACAIAAADdvvtQAAACcElEQVR42u3dwY0CMRBEUd8nV86bvTcCJGSNYKr6tX4ErndCCNb1+pOOW55AAAkgASSAJIAEkAASQBJAAkgACSAJIAEkgASQBJAAEkACSABJAAkgASSAJIAEkAASQBJAAkgACSAJIAEkgASQAJIAurH95rwMQJ9a+fwA4uaeA4gbkgD6nZuZkhY6GAH0UDoTGC16GALo6XSKGS16GAIohk4fo0UPQ6MB7fADiJ7RhhY9DE0EtOsOIHomGlr0MDQI0B5wAAEEED0MlQHaww4ggACih6ECQHvwAQQQQPQwBBBAEwHR83xDAAFUCoibCEMAAQQQQADRE2oIIIAAAgggekINAQQQQAABBBBAAAFED0MAAQSQAwgggAACCCCAAHIAAQQQQAABBBBAAAEEEEAAAQQQQL7OQQ9AAAEEEEAAAQQQQAAxFKQHIIAAAggggABiaKIegADyI5v0AAQQQAABxBA9AAEEEEMxei5/OEcPQAABxFCmHoAAGgPo8r/xADFUpicPUL2huDnyABUbStwCIIDmAao0FDpEKqAyQ7krBAOqMRQ9QTagAkPp7x8PKJdRx8uXAIozVPPsPYCCDDW9OUDoAEQPQN2AKukAhA5ADwZUTwcgbgB6DKBpbnwSDQ1AtwJCASB0APo6IAIAOgRke4DOARkeIHoA+jogewN0DsjYAB0CMjNA54BsDNAhIOsCRA9AvwBkV4AOAVkUoHNA5gToEJAhAToHZEWA6AFIAEkACSABJIAkgASQABJAEkACSAAJIAkgASSABJAAkgASQAJIAEkACSABJIAkgASQABJAEkACSAAJIAHkFQSQAFJi/+ITwAbd/wgeAAAAAElFTkSuQmCC"},"/icon-512.png":{"t":"image/png","x":"iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAIAAAB7GkOtAAAJRklEQVR42u3WwW2AMBQFQd/plbO7hyIQyGbnaQqITPI34zgnAEHDEwAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAIgFcAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAEACvACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAA8MD18rwwAgCJcy8JCAC4+HqAAICLrwcIALj7SoAAgKMvBggAuPtKgACA0y8DCAC4+0qAAODumxIgADj9JgMIAE6/yQACgNNvMoAA4PSbDCAAOP0mAwgATr/JAAKA0y8DIAC4/hoAAoDTLwMgADj9MgACgOuvASAAOP0yAAKA668BCAA4/TKAAIDrrwEIAK6/aQACgNNvMoAA4PqbBiAAuP6mAQgArr9pAAKA628agADg9JsMIAC4/qYBCACuv2kAAoDrbxqAAOD6mwYgALj+pgEIAK6/aQACgOtvGoAA4PqbBiAAuP6mAQgArr9pAAKA628agAC4/mYagAAIgJkAIACuv5kGCACuv5kGCACuv5kGCACuv5kGCAACYCYAAoDrbxqAAOD6mwYgALj+pgEIAAJgAoAA4PqbBiAAuP6mAQgAAmACgADg+psGIAC4/qYBCAACYAKAAOD6mwYgALj+pgEIAAJgAoAAuP5mGoAACICZACAArr+ZBiAArr+ZBiAAAmAmAAiA62+mAQiAAJgJgADg+ptpgAAgAGYCIAC4/mYaIAAIgJkACACuv5kGCAACYCYAAoAAmAmAAOD6m2mAACAAJgAIAK6/aQACgACYACAACIAJAAKA628agAAIgJkAIACuv5kGIAACYCYACIAAmAkAAuD6m2kAAiAAZgKAAAiAmQAgAK6/mQYgAAJgJgAIgACYCYAAIABmAiAAuP5mGiAACICZAAgAAmAmAAKAAJgJgADg+ptpgAAgAGYCIAAIgJkACAACYCYAAoDrb6YBAoAAmPmrFwAEwAQAARAAMwFAAATATAAQAAEwEwAEwPU30wAEQADMBAABEAAzAUAABMBMABAAATATAARAAMwEAAEQADMBQAAEwEwAEADX30wDBAABMBMAAUAAzARAABAAMwEQAATATAAEAAEwEwABQADMBEAAEAAzARAABMBMAAQAATATAAFAAMwEQAAQADMXQAAEwEwAEAABMBMABEAAzAQAARAAMwFAAATATAAQAAEwEwAEQADMBAABEAAzAUAABMBMABAAATATAARAAMwEAAHQADPXXwAQADMBEAAEwEwABAABMBMAAUAAzARAABAAMwEQAATATAAEAAEwEwABQAPMXH8BQADMBEAAEAAzARAABMAEwB++ACAAJgAIgACYCQACoAFmrj8CIABmAoAACICZACAAAmAmAAiABpi5/giAAJgJAAIgAGYCgAAIgJkAIAAaYOb6IwACYCYAAuAJBMBMAAQAATATAAFAA8xcfwFAAMwEQAAQADMBEAA0wMz1FwAEwEwABAABMBMAAUADzFx/AUAATAAQADTAXH8EAAEwAUAAEAATAAQADTDXHwFAAEwAEAANMHP9EQABMBMABEAAzAQAAdAAM9cfARAAMwFAADTAzPVHAATATAAQAA0wc/0RAAEwEwABQAPMXH8BQADMBEAA0AAz118A0AAz118AEAAzARAANMDM9RcABMAEAAFAA8z1RwDQAHP9EQAEwAQAAUADzPVHABAAEwAEAA0w1x8BQAPM9UcA0ABz/REABMAEAAFAA8z1RwDQAHP9EQCcJxMABEADzFx/BEADzFx/BEADzFx/BEADzFx/AfAKGmDm+gsAAmAmAAKABpi5/gKABpjrjwCgAeb6IwBogLn+CAAaYK4/AoAGmOuPAKAB5vojAGiAuf4IABpgrj8CgAaY648AoAHm+iMAaIC5/ggAGmCuPwKADJjTjwCgAeb6IwBogLn+CAAaYK4/AoAMmNOPAKAB5vojAGiA6w8CgOvv9IMAIACuPwIAAuD0IwAgAK4/AoAAmNOPACAA5vQjALj+5vojAAiAOf0IAAJgTj8CgACY048AIADm9CMACIA5/QgArr85/QgAAmBOPwKAALj7IAAIgNMPAoAAuPsgAAiAuw8CgOvv6IMAIADuPggAAuDogwAgAC4+CAA/D8CXP7xfDwQAAdj+X29nHQSA4vUHBIAtA+AzgQBQDIBvBAJAMQA+EAgAuQD4NCAAFAPgu4AAkLv+PgoIAMUA+CIgABQD4HOAAJALgA8BAkAxAL4CCAC5AHh/EABcf0AACATAy4MAUAyAZwcBoBgAbw4CQC4AXhsEgGIAPDUIALnr751BACgGwCODAFAMgBcGASAXAG8LAkAxAB4WBIBcADwpCACuPyAABALgMUEAKAbAS4IAUAyAZwQBIBcADwgCQDEAXg8EgNz193QgABQD4N1AACgGwKOBAJALgOcCAaAYAG8FAkAuAF4JBADXHxAAAgHwPiAAFAPgcUAAKAbAy4AAkAuANwEBoBgADwICQO76ew0QAIoB8BQgABQD4B1AAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABABAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABACAFd1tv5BGano96wAAAABJRU5ErkJggg=="}};
FILES['/'] = {t:"text/html; charset=utf-8", b:chatPage.replace('/* VISION */',()=>visionClient).replace('<!-- SHARED VIEW -->',()=>sharedView).replace('/* CHAT SHARING */',()=>sharedClient+'\n'+shareOwner).replace('/* GITHUB */',()=>githubClient).replace('/* GMAIL */',()=>gmailClient).replace('/* GOOGLE CALENDAR */',()=>calendarClient).replace('/* GOOGLE DRIVE */',()=>driveClient).replace('/* PROJECT MEDIA */',()=>projectMedia).replace('/* CHAT AGENTS */',()=>chatAgents).replace('/* SSH RESOURCE */',()=>sshResourceClient).replace('/* BROWSER RESEARCH */',()=> 'const cleanProductText = ' + cleanProductText.toString() + ';\nconst productProblem = ' + productProblem.toString() + ';\n' + browserResearch)};
FILES['/assets/task-planner.js'] = {t:'text/javascript; charset=utf-8', b:'const plannerMarkup = '+JSON.stringify(plannerMarkup)+';\n'+plannerClient};
FILES['/assets/task-markdown.js'] = {t:'text/javascript; charset=utf-8', b:markdownBrowser + '\n;\n' + mathPlugin};
FILES['/assets/nemo-session.js'] = {t:'text/javascript; charset=utf-8',b:sessionClient};
FILES['/assets/passkey.js'] = {t:'text/javascript; charset=utf-8',b:passkeyBrowser};
FILES['/sw.js'] = {t:'text/javascript; charset=utf-8', b:serviceWorker};
FILES['/assets/shared-chat.js'] = {t:'text/javascript; charset=utf-8',b:sharedClient+'\nstartGuest();'};
function guestPage() {
  const page=`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <meta name="referrer" content="no-referrer"><title>Geteilter Chat · Nemo</title>
    <script defer src="/assets/task-markdown.js"></script><script defer src="/assets/shared-chat.js"></script>
    </head><body style="margin:0">${sharedView}</body></html>`;
  return new Response(page,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store',
    'referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow, noarchive','x-content-type-options':'nosniff',
    'cross-origin-opener-policy':'same-origin','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
}
function asset(p) {
  const f = FILES[p === '/index.html' ? '/' : p];
  if (!f) return new Response('Nicht gefunden.', { status: 404 });
  const body = f.x ? Uint8Array.from(atob(f.x), c => c.charCodeAt(0)) : f.b;
  return new Response(body, { headers: { 'content-type': f.t, 'cache-control': (p === '/sw.js' || p === '/assets/nemo-session.js' || p === '/assets/task-planner.js' || p === '/' || p === '/index.html') ? 'no-cache' : 'public, max-age=300' } });
}
const D = v => (typeof v === 'string' ? v : JSON.stringify(v));
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function privatePage(req,env,content){
  const active=await signedIn(req,env);
  const headers={'content-type':'text/html; charset=utf-8','cache-control':'private, no-store',
    'x-content-type-options':'nosniff','referrer-policy':'no-referrer',
    'content-security-policy':"frame-ancestors 'self'; base-uri 'none'"};
  if(!active)headers['content-security-policy']="default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
  return new Response(active?content:loginPage,{headers});
}

const lookupRoutes = new Map([
  ['/api/deepwiki', { search: searchDeepWiki, label: 'DeepWiki', needsRepository: true }],
  ['/api/learn', { search: searchLearn, label: 'Microsoft Learn' }],
  ['/api/cloudflare-docs', { search: searchCloudflareDocs, label: 'Cloudflare Docs' }],
  ['/api/places', { search: searchPlaces, label: 'Kartensuche' }]
]);

export default {
  async scheduled(controller, env) {
    await runScheduledTasks(env, controller.scheduledTime);
    await sendTaskNotifications(env.DB);
    if(new Date(controller.scheduledTime).getUTCMinutes()===0)await cleanAuth(env);
  },
  async fetch(req, env) {
    const {pathname,origin}=new URL(req.url);
    if(pathname==='/'||pathname==='/index.html')return privatePage(req,env,FILES['/'].b);
    if(pathname==='/aufgaben'||pathname==='/aufgaben/')return privatePage(req,env,plannerPage);
    if (pathname === '/geteilt' || pathname === '/geteilt/') return guestPage();
    if (!pathname.startsWith('/api/')) return asset(pathname);
    if (pathname === '/api/shared') return chatShares(req,env,false);
    if (pathname === '/api/ssh-agent') return helperSshCommands(req, env.DB);
    if (pathname === '/api/ssh-report') return receiveSshReport(req, env.DB);
    if (pathname === '/api/github/callback' && req.method === 'GET') return finishGitHub(req,env);
    if(pathname.startsWith('/api/auth/'))return authApi(req,env,pathname.slice('/api/auth/'.length));
    if((req.headers.has('origin')&&req.headers.get('origin')!==origin)||req.headers.get('sec-fetch-site')==='cross-site')
      return J({error:'Unzulässige Anfrage.'},403);
    if(!await signedIn(req,env))return unauthorized();
    if (pathname === '/api/shares') return chatShares(req,env,true);
    if (pathname === '/api/github' || pathname === '/api/github/account') {
      if (req.method !== 'POST' || (req.headers.has('origin') && req.headers.get('origin')!==new URL(req.url).origin))
        return J({error:'Ungültige Anfrage.'},403);
      return pathname === '/api/github' ? readGitHub(req,env) : manageAccount(req,env);
    }
    if ((pathname === '/api/calendar-config' || pathname === '/api/gmail-config') && req.method === 'GET') {
      const clientId=env.GOOGLE_CLIENT_ID;
      if (!clientId) return J({enabled:false});
      if (!/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId))
        return J({error:'Bitte prüfe die Google-Client-ID in Cloudflare.'},400);
      return J({enabled:true,clientId});
    }
    if (pathname === '/api/drive-config' && req.method === 'GET') {
      // Only public browser configuration belongs here. OAuth tokens never go through the Worker.
      const { GOOGLE_CLIENT_ID:clientId, GOOGLE_PROJECT_NUMBER:appId, GOOGLE_PICKER_API_KEY:apiKey }=env;
      if (!clientId || !appId || !apiKey) return J({enabled:false});
      if (!/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId) ||
          !/^\d+$/.test(appId) || !/^AIza[\w-]{30,60}$/.test(apiKey))
        return J({error:'Bitte prüfe die Google-Einstellungen in Cloudflare.'},400);
      return J({enabled:true,clientId,appId:String(appId),apiKey});
    }
    if (pathname === '/api/browser-product' && req.method === 'POST') return compareProductPage(req, env);
    if (pathname === '/api/browser-wikipedia' && req.method === 'POST') return searchBrowserWikipedia(req, env.BROWSER);
    if (pathname === '/api/browser-page' && req.method === 'POST') return readBrowserPage(req, env.BROWSER);
    if (pathname === '/api/project-files') return handleProjectFiles(req,env);
    if (pathname === '/api/ssh-job' || pathname === '/api/ssh-access') return chatSshCommands(req, env.DB);
    if (pathname === '/api/ssh-resource') return manageSshResource(req, env.DB);
    if (pathname === '/api/projects') return handleProjects(req,env);
    if (pathname === '/api/task-push') return handleTaskPush(req,env);
    if (pathname === '/api/task-plans') return handleTaskPlans(req, env);
    if (pathname === '/api/ping') return J({ ok: true, nvidiaKey: !!env.NVIDIA_API_KEY, tavilyKey: !!env.TAVILY_API_KEY, sync: !!env.DB, model: MODEL });
    const lookup = lookupRoutes.get(pathname);
    if (lookup && req.method === 'POST') {
      let body;
      try { body = await req.json(); } catch { return J({ error: 'Ungültige Suchanfrage.' }, 400); }
      const query = typeof body?.query === 'string' ? body.query.trim() : '';
      if (lookup.needsRepository && (!validRepository(body?.repo) || typeof body.query !== 'string')) {
        return J({ error: 'Gib ein Repository als Besitzer/Name und optional eine Frage an.' }, 400);
      }
      if ((!query && !lookup.needsRepository) || query.length > 400) return J({ error: 'Gib eine Suchfrage mit höchstens 400 Zeichen ein.' }, 400);
      try {
        return J({ results: await lookup.search(query, req.signal, body?.repo) });
      } catch (error) {
        return J({ error: lookup.label + ' konnte die Suche nicht abschließen. ' + String(error.message || error).slice(0, 220) }, 502);
      }
    }
    if (pathname === '/api/chat' && req.method === 'POST') {
      if (!env.NVIDIA_API_KEY) return J({ error: 'NVIDIA_API_KEY ist in Cloudflare nicht gesetzt.' }, 500);
      let body;
      try { body = await req.json(); } catch { return J({ error: 'Ungültige Anfrage.' }, 400); }
      body.model ||= MODEL;
      let up;
      try {
        up = await postChat(env, body, req.signal);
      } catch (e) { return J({ error: 'NVIDIA nicht erreichbar: ' + e.message }, 502); }
      const headers = new Headers({ 'content-type': up.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' });
      const retryAfter = up.headers.get('retry-after');
      if (retryAfter !== null) headers.set('retry-after', retryAfter);
      return new Response(up.body, { status: up.status, headers });
    }
    if (pathname === '/api/search' && req.method === 'POST') {
      if (!env.TAVILY_API_KEY) return J({ error: 'TAVILY_API_KEY ist in Cloudflare nicht gesetzt.' }, 500);
      let q;
      try { q = String((await req.json()).query || '').slice(0, 400); } catch { return J({ error: 'Ungültige Anfrage.' }, 400); }
      if (!q.trim()) return J({ error: 'Leere Suche.' }, 400);
      let r;
      try {
        r = await postSearch(env, q, req.signal);
      } catch (e) { return J({ error: 'Suchdienst nicht erreichbar: ' + e.message }, 502); }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return J({ error: 'Suche fehlgeschlagen (' + r.status + '): ' + D(j.detail?.error ?? j.error ?? '').slice(0, 200) }, 502);
      return J({ results: searchResults(j) });
    }
    if (pathname === '/api/image' && req.method === 'POST') {
      if (!env.NVIDIA_API_KEY) return J({ error: 'NVIDIA_API_KEY ist in Cloudflare nicht gesetzt.' }, 500);
      let p;
      try { p = String((await req.json()).prompt || '').slice(0, 2000); } catch { return J({ error: 'Ungültige Anfrage.' }, 400); }
      if (!p.trim()) return J({ error: 'Leere Bildbeschreibung.' }, 400);
      const h = { authorization: 'Bearer ' + env.NVIDIA_API_KEY, accept: 'application/json' };
      let r;
      try {
        r = await fetch('https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell', { method: 'POST', signal: req.signal, headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify({ prompt: p, width: 1024, height: 1024, steps: 4 }) });
        for (let i = 0; r.status === 202 && r.headers.get('nvcf-reqid') && i < 25; i++) {
          await new Promise(ok => setTimeout(ok, 1500));
          r = await fetch('https://api.nvcf.nvidia.com/v2/nvcf/pexec/status/' + r.headers.get('nvcf-reqid'), { headers: h });
        }
      } catch (e) { return J({ error: 'NVIDIA nicht erreichbar: ' + e.message }, 502); }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return J({ error: 'Bilderzeugung fehlgeschlagen (' + r.status + '): ' + D(j.detail ?? j.error?.message ?? j.message ?? j.title ?? '').slice(0, 300) }, 502);
      const a = j.artifacts?.[0];
      if (!a?.base64) return J({ error: 'Keine Bilddaten erhalten.' }, 502);
      if (a.finishReason && a.finishReason !== 'SUCCESS') return J({ error: 'Bild wurde blockiert (' + a.finishReason + ').' }, 422);
      return J({ image: 'data:' + (a.base64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg') + ';base64,' + a.base64 });
    }
    if (pathname === '/api/sync' && req.method === 'POST') {
      if (!env.DB) return J({ error: 'D1-Datenbank (Binding DB) ist nicht eingerichtet.' }, 500);
      let b;
      try { b = await req.json(); } catch { return J({ error: 'Ungültige Anfrage.' }, 400); }
      const since = +b.since || 0, now = Date.now();
      try {
        await env.DB.prepare('CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, ts INTEGER, upd INTEGER, del INTEGER DEFAULT 0, data TEXT)').run();
        await env.DB.prepare('CREATE INDEX IF NOT EXISTS chats_upd ON chats (upd)').run();
        const rows = (Array.isArray(b.chats) ? b.chats : []).slice(0, 60);
        if (rows.length) await env.DB.batch(rows.map(c => env.DB.prepare('INSERT INTO chats (id, ts, upd, del, data) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(id) DO UPDATE SET ts = excluded.ts, upd = excluded.upd, del = excluded.del, data = excluded.data WHERE excluded.ts >= chats.ts').bind(String(c.id).slice(0, 40), Math.floor(+c.ts || 0), now, c.del ? 1 : 0, c.del ? '' : String(c.data || '').slice(0, 1900000))));
        const { results } = await env.DB.prepare('SELECT id, ts, upd, del, data FROM chats WHERE upd > ?1 ORDER BY upd LIMIT 30').bind(since).all();
        return J({ now, more: results.length === 30, cursor: results.length ? results[results.length - 1].upd : since, chats: results });
      } catch (e) { return J({ error: 'Sync-Datenbank-Fehler: ' + e.message }, 500); }
    }
    return J({ error: 'Nicht gefunden.' }, 404);
  }
};
