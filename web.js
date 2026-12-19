import desktopClient from './agent-desktop.client.js';
import { quickText } from './agent-fast.js';
import controlClient from './agent-control.client.js';
import { codingPath } from './agent-coding.js';
import codingPage from './coding.html';
import codingClient from './coding.client.js';
import agentPage from './agent.html';
import goalControls from './agent-goals.client.js';
import agentClient from './agent.client.js';
import memoryClient from './memory.client.js';
import customModels from './custom-models.client.js';
import sharedTools from './office/shared-tools.client.js';
import chatReply from './chat-reply.client.js';
import { germanVoices, speechLimit } from './speech.js';
import { accountSession } from './auth.js';
import loginPage from './login.html';
import sessionClient from './session.client.js';
import passkeyBrowser from './node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js';
import { cleanProductText, productProblem } from './browser-reader.js';
import browserResearch from './browser-research.client.js';
import serviceWorker from './sw.client.js';
import markdownBrowser from './node_modules/markdown-it/dist/browser/markdown-it.umd.min.js';
import mathPlugin from './node_modules/markdown-it-texmath/texmath.js';
import githubClient from './github.client.js';
import gmailClient from './gmail.client.js';
import calendarClient from './calendar.client.js';
import cloudView from './cloud-view.html';
import cloudAccess from './cloud-access.client.js';
import vaultView from './vault.html';
import vaultClient from './vault.client.js';
import cloudClient from './cloud-browser.client.js';
import pluginClient from './plugin.client.js';
import driveClient from './drive.client.js';
import sshResourceClient from './ssh-resource.client.js';
import projectMedia from './project-media.client.js';
import chatAgents from './chat-agents.client.js';
import shareOwner from './share-owner.client.js';
import sharedClient from './shared-view.client.js';
import sharedView from './shared-view.html';
import outlookClient from './outlook.client.js';
import speechClient from './speech.client.js';
import outlookView from './outlook-view.html';
import visionClient from './vision.client.js';
import chatPage from './chat.html';
import plannerPage from './aufgaben.html';
import plannerMarkup from './planner-view.html';
import plannerClient from './planner.client.js';

// Only public, immutable file contents belong to this table.
const FILES = {"/manifest.webmanifest":{"t":"application/manifest+json; charset=utf-8","b":"{\"name\":\"Nemo Chat\",\"short_name\":\"Nemo\",\"start_url\":\"/\",\"display\":\"standalone\",\"background_color\":\"#0E1217\",\"theme_color\":\"#0B6E78\",\"lang\":\"de\",\"icons\":[{\"src\":\"/icon-192.png\",\"sizes\":\"192x192\",\"type\":\"image/png\",\"purpose\":\"any\"},{\"src\":\"/icon-512.png\",\"sizes\":\"512x512\",\"type\":\"image/png\",\"purpose\":\"any maskable\"}]}\n"},"/icon-192.png":{"t":"image/png","x":"iVBORw0KGgoAAAANSUhEUgAAAMAAAADACAIAAADdvvtQAAACcElEQVR42u3dwY0CMRBEUd8nV86bvTcCJGSNYKr6tX4ErndCCNb1+pOOW55AAAkgASSAJIAEkAASQBJAAkgACSAJIAEkgASQBJAAEkACSABJAAkgASSAJIAEkAASQBJAAkgACSAJIAEkgASQAJIAurH95rwMQJ9a+fwA4uaeA4gbkgD6nZuZkhY6GAH0UDoTGC16GALo6XSKGS16GAIohk4fo0UPQ6MB7fADiJ7RhhY9DE0EtOsOIHomGlr0MDQI0B5wAAEEED0MlQHaww4ggACih6ECQHvwAQQQQPQwBBBAEwHR83xDAAFUCoibCEMAAQQQQADRE2oIIIAAAgggekINAQQQQAABBBBAAAFED0MAAQSQAwgggAACCCCAAHIAAQQQQAABBBBAAAEEEEAAAQQQQL7OQQ9AAAEEEEAAAQQQQAAxFKQHIIAAAggggABiaKIegADyI5v0AAQQQAABxBA9AAEEEEMxei5/OEcPQAABxFCmHoAAGgPo8r/xADFUpicPUL2huDnyABUbStwCIIDmAao0FDpEKqAyQ7krBAOqMRQ9QTagAkPp7x8PKJdRx8uXAIozVPPsPYCCDDW9OUDoAEQPQN2AKukAhA5ADwZUTwcgbgB6DKBpbnwSDQ1AtwJCASB0APo6IAIAOgRke4DOARkeIHoA+jogewN0DsjYAB0CMjNA54BsDNAhIOsCRA9AvwBkV4AOAVkUoHNA5gToEJAhAToHZEWA6AFIAEkACSABJIAkgASQABJAEkACSAAJIAkgASSABJAAkgASQAJIAEkACSABJIAkgASQABJAEkACSAAJIAHkFQSQAFJi/+ITwAbd/wgeAAAAAElFTkSuQmCC"},"/icon-512.png":{"t":"image/png","x":"iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAIAAAB7GkOtAAAJRklEQVR42u3WwW2AMBQFQd/plbO7hyIQyGbnaQqITPI34zgnAEHDEwAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAIgFcAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAEACvACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAA8MD18rwwAgCJcy8JCAC4+HqAAICLrwcIALj7SoAAgKMvBggAuPtKgACA0y8DCAC4+0qAAODumxIgADj9JgMIAE6/yQACgNNvMoAA4PSbDCAAOP0mAwgATr/JAAKA0y8DIAC4/hoAAoDTLwMgADj9MgACgOuvASAAOP0yAAKA668BCAA4/TKAAIDrrwEIAK6/aQACgNNvMoAA4PqbBiAAuP6mAQgArr9pAAKA628agADg9JsMIAC4/qYBCACuv2kAAoDrbxqAAOD6mwYgALj+pgEIAK6/aQACgOtvGoAA4PqbBiAAuP6mAQgArr9pAAKA628agAC4/mYagAAIgJkAIACuv5kGCACuv5kGCACuv5kGCACuv5kGCAACYCYAAoDrbxqAAOD6mwYgALj+pgEIAAJgAoAA4PqbBiAAuP6mAQgAAmACgADg+psGIAC4/qYBCAACYAKAAOD6mwYgALj+pgEIAAJgAoAAuP5mGoAACICZACAArr+ZBiAArr+ZBiAAAmAmAAiA62+mAQiAAJgJgADg+ptpgAAgAGYCIAC4/mYaIAAIgJkACACuv5kGCAACYCYAAoAAmAmAAOD6m2mAACAAJgAIAK6/aQACgACYACAACIAJAAKA628agAAIgJkAIACuv5kGIAACYCYACIAAmAkAAuD6m2kAAiAAZgKAAAiAmQAgAK6/mQYgAAJgJgAIgACYCYAAIABmAiAAuP5mGiAACICZAAgAAmAmAAKAAJgJgADg+ptpgAAgAGYCIAAIgJkACAACYCYAAoDrb6YBAoAAmPmrFwAEwAQAARAAMwFAAATATAAQAAEwEwAEwPU30wAEQADMBAABEAAzAUAABMBMABAAATATAARAAMwEAAEQADMBQAAEwEwAEADX30wDBAABMBMAAUAAzARAABAAMwEQAATATAAEAAEwEwABQADMBEAAEAAzARAABMBMAAQAATATAAFAAMwEQAAQADMXQAAEwEwAEAABMBMABEAAzAQAARAAMwFAAATATAAQAAEwEwAEQADMBAABEAAzAUAABMBMABAAATATAARAAMwEAAHQADPXXwAQADMBEAAEwEwABAABMBMAAUAAzARAABAAMwEQAATATAAEAAEwEwABQAPMXH8BQADMBEAAEAAzARAABMAEwB++ACAAJgAIgACYCQACoAFmrj8CIABmAoAACICZACAAAmAmAAiABpi5/giAAJgJAAIgAGYCgAAIgJkAIAAaYOb6IwACYCYAAuAJBMBMAAQAATATAAFAA8xcfwFAAMwEQAAQADMBEAA0wMz1FwAEwEwABAABMBMAAUADzFx/AUAATAAQADTAXH8EAAEwAUAAEAATAAQADTDXHwFAAEwAEAANMHP9EQABMBMABEAAzAQAAdAAM9cfARAAMwFAADTAzPVHAATATAAQAA0wc/0RAAEwEwABQAPMXH8BQADMBEAA0AAz118A0AAz118AEAAzARAANMDM9RcABMAEAAFAA8z1RwDQAHP9EQAEwAQAAUADzPVHABAAEwAEAA0w1x8BQAPM9UcA0ABz/REABMAEAAFAA8z1RwDQAHP9EQCcJxMABEADzFx/BEADzFx/BEADzFx/BEADzFx/AfAKGmDm+gsAAmAmAAKABpi5/gKABpjrjwCgAeb6IwBogLn+CAAaYK4/AoAGmOuPAKAB5vojAGiAuf4IABpgrj8CgAaY648AoAHm+iMAaIC5/ggAGmCuPwKADJjTjwCgAeb6IwBogLn+CAAaYK4/AoAMmNOPAKAB5vojAGiA6w8CgOvv9IMAIACuPwIAAuD0IwAgAK4/AoAAmNOPACAA5vQjALj+5vojAAiAOf0IAAJgTj8CgACY048AIADm9CMACIA5/QgArr85/QgAAmBOPwKAALj7IAAIgNMPAoAAuPsgAAiAuw8CgOvv6IMAIADuPggAAuDogwAgAC4+CAA/D8CXP7xfDwQAAdj+X29nHQSA4vUHBIAtA+AzgQBQDIBvBAJAMQA+EAgAuQD4NCAAFAPgu4AAkLv+PgoIAMUA+CIgABQD4HOAAJALgA8BAkAxAL4CCAC5AHh/EABcf0AACATAy4MAUAyAZwcBoBgAbw4CQC4AXhsEgGIAPDUIALnr751BACgGwCODAFAMgBcGASAXAG8LAkAxAB4WBIBcADwpCACuPyAABALgMUEAKAbAS4IAUAyAZwQBIBcADwgCQDEAXg8EgNz193QgABQD4N1AACgGwKOBAJALgOcCAaAYAG8FAkAuAF4JBADXHxAAAgHwPiAAFAPgcUAAKAbAy4AAkAuANwEBoBgADwICQO76ew0QAIoB8BQgABQD4B1AAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABABAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABACAFd1tv5BGano96wAAAABJRU5ErkJggg=="}};
FILES['/assets/task-planner.js'] = {t:'text/javascript; charset=utf-8', b:'const plannerMarkup = '+JSON.stringify(plannerMarkup)+';\n'+plannerClient};
FILES['/assets/task-markdown.js'] = {t:'text/javascript; charset=utf-8', b:markdownBrowser + '\n;\n' + mathPlugin};
FILES['/assets/nemo-coding.js'] = {t:'text/javascript; charset=utf-8',b:codingClient.replace('/* CODING PATH */ null',()=>codingPath.toString())};
FILES['/assets/nemo-agent.js'] = {t:'text/javascript; charset=utf-8',b:agentClient.replace('/* QUICK TEXT */ null',()=>quickText.toString()).replace('/* GOAL CONTROLS */',()=>goalControls+'\n'+controlClient+'\n'+desktopClient)};
FILES['/assets/nemo-session.js'] = {t:'text/javascript; charset=utf-8',b:sessionClient};
FILES['/assets/passkey.js'] = {t:'text/javascript; charset=utf-8',b:passkeyBrowser};
FILES['/sw.js'] = {t:'text/javascript; charset=utf-8', b:serviceWorker};
FILES['/assets/shared-chat.js'] = {t:'text/javascript; charset=utf-8',b:sharedClient+'\nstartGuest();'};

const chatHtml=chatPage
  .replace('/* OUTLOOK */',()=>outlookClient)
  .replace('/* SPEECH */',()=>speechClient.replace('/* VOICE_CONFIG */',JSON.stringify({voices:germanVoices,limit:speechLimit})))
  .replace('<!-- OUTLOOK -->',()=>outlookView)
  .replace('/* VISION */',()=>visionClient)
  .replace('<!-- SHARED VIEW -->',()=>sharedView)
  .replace('/* CHAT SHARING */',()=>sharedClient+'\n'+shareOwner)
  .replace('/* GITHUB */',()=>githubClient)
  .replace('/* GMAIL */',()=>gmailClient)
  .replace('/* GOOGLE CALENDAR */',()=>calendarClient)
  .replace('<!-- CLOUD VIEW -->',()=>vaultView+'\n'+cloudView)
  .replace('/* CLOUD BROWSER */',()=>cloudAccess+'\n'+cloudClient.replace('/* PASSWORD VAULT */',()=>vaultClient))
  .replace('/* PLUGINS */',()=>pluginClient)
  .replace('/* GOOGLE DRIVE */',()=>driveClient)
  .replace('/* PROJECT MEDIA */',()=>projectMedia)
  .replace('/* MEMORY */',()=>memoryClient)
  .replace('/* CUSTOM MODELS */',()=>customModels)
  .replace('/* CHAT REPLY */',()=>chatReply)
  .replace('/* CHAT AGENTS */',()=>chatAgents)
  .replace('/* SSH RESOURCE */',()=>sshResourceClient)
  .replace('/* BROWSER RESEARCH */',()=>browserResearch)
  .replace('/* SHARED TOOLS */',()=>`
    ${sharedTools}
    const {toolCollector,docPlugins,repositoryName,linkedRepository,validPlacePair,placeDistance,mapLength,pairDistanceLabel,placePairText,comparePlaces,searchChatWeb,requestImage,toolSearch,fetchOutlook,browserLinks,researchPages,browserEvidence,checkedBrowserPage,sharedMinimum,priceSource,browserTime,browserExcerpt,chatParts,runPublicTool}=NemoTools.createChatTools({
      nemoFetch:(...args)=>nemoFetch(...args),ph:(...args)=>ph(...args),loadCap,
      cleanProductText:${cleanProductText.toString()},productProblem:${productProblem.toString()},
      okImg:url=>okImg(url),enabled:()=>cfg.tools!==false
    });
  `);

function guestPage() {
  const page=`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <meta name="referrer" content="no-referrer"><title>Geteilter Chat · Nemo</title>
    <script defer src="/assets/task-markdown.js"></script><script defer src="/assets/shared-chat.js"></script>
    </head><body style="margin:0">${sharedView}</body></html>`;
  return new Response(page,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store',
    'referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow, noarchive','x-content-type-options':'nosniff',
    'cross-origin-opener-policy':'same-origin','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
}

function asset(path){
  const file=FILES[path];
  const body=file.x?Uint8Array.from(atob(file.x),c=>c.charCodeAt(0)):file.b;
  const revalidate=['/assets/nemo-coding.js','/assets/nemo-agent.js','/sw.js','/assets/nemo-session.js','/assets/task-planner.js'].includes(path);
  return new Response(body,{headers:{
    'content-type':file.t,'cache-control':revalidate?'no-cache':'public, max-age=300'
  }});
}

async function privatePage(req,env,content){
  const active=content&&await accountSession(req,env);
  const headers={'content-type':'text/html; charset=utf-8','cache-control':'private, no-store',
    'x-content-type-options':'nosniff','referrer-policy':'no-referrer',
    'cross-origin-resource-policy':'same-origin',
    'permissions-policy':'camera=(), geolocation=(), payment=(), usb=(), serial=(), microphone=(self)',
    'content-security-policy':(content===chatHtml?"frame-ancestors 'none'":"frame-ancestors 'self'")+"; base-uri 'none'; object-src 'none'"};
  if(content===agentPage||content===codingPage)headers['content-security-policy']="default-src 'none'; img-src data:; frame-src 'self'; worker-src 'self'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
  if(!active)headers['content-security-policy']="default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
  if(active&&active.account!=='owner'&&content!==chatHtml)return Response.redirect(new URL('/',req.url).href,303);
  const access=active?.modelAccess?' data-model-access="'+active.modelAccess+'"':'';
  const html=active?content.replace('<html lang="de">','<html lang="de" data-account="'+active.account+'"'+access+'>'):loginPage;
  return new Response(html,{headers});
}

export function registerPages(app){
  app.get('/einladung',c=>privatePage(c.req.raw,c.env,null));
  app.on('ALL',['/','/index.html'],c=>privatePage(c.req.raw,c.env,chatHtml));
  app.on('ALL',['/coding','/coding/'],c=>privatePage(c.req.raw,c.env,codingPage));
  app.on('ALL',['/agent','/agent/'],c=>privatePage(c.req.raw,c.env,agentPage));
  app.on('ALL',['/aufgaben','/aufgaben/'],c=>privatePage(c.req.raw,c.env,plannerPage));
  app.on('ALL',['/geteilt','/geteilt/'],guestPage);
  for(const path of Object.keys(FILES))app.get(path,()=>asset(path));
}
