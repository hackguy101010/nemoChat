export { ChatReply } from './chat-reply.js';
import { Hono } from 'hono';
import { routePath } from 'hono/route';
import { registerPages } from './web.js';
import { api } from './api.js';
import { authApi, cleanAuth } from './auth.js';
import { finishGitHub } from './github-account.js';
import { chatShares } from './shares.js';
import { helperSshCommands } from './ssh-commands.js';
import { receiveSshReport } from './ssh-resource.js';
import { runAgents } from './agent.js';
import { runScheduledTasks } from './task-runner.js';
import { sendTaskNotifications, sendAgentNotifications } from './task-push.js';

// Match the original URL pathname exactly, including escaped characters.
const app=new Hono({getPath:req=>new URL(req.url).pathname});
registerPages(app);

// Only these endpoints have their own authentication flow. Do not mount
// additional owner routes here. Add them to the protected group in api.js.
app.all('/api/shared',c=>chatShares(c.req.raw,c.env,false));
app.all('/api/ssh-agent',c=>helperSshCommands(c.req.raw,c.env.DB,c.env));
app.all('/api/ssh-report',c=>receiveSshReport(c.req.raw,c.env.DB));
// Hono maps HEAD to GET. Only an actual GET may exchange an OAuth code.
app.get('/api/github/callback',(c,next)=>c.req.method==='GET'?finishGitHub(c.req.raw,c.env):next());
app.all('/api/auth/*',(c,next)=>c.req.path.startsWith('/api/auth/')
  ?authApi(c.req.raw,c.env,c.req.path.slice('/api/auth/'.length)):next());
app.route('/api',api);

app.notFound(c=>c.req.path.startsWith('/api/')
  ?Response.json({error:'Nicht gefunden.'},{status:404,headers:{'cache-control':'no-store'}})
  :c.text('Nicht gefunden.',404));

app.onError((error,c)=>{
  // Log the route pattern only. URLs, cookies, user messages and bindings can contain secrets.
  console.error('Nemo Worker',c.req.method,routePath(c),error.name);
  const headers={'cache-control':'no-store'};
  return c.req.path.startsWith('/api/')
    ?Response.json({error:'Interner Serverfehler. Bitte versuche es erneut.'},{status:500,headers})
    :c.text('Nemo ist vorübergehend nicht verfügbar.',500,headers);
});

export default {
  fetch:app.fetch,
  async scheduled(controller, env) {
    const tick=controller.scheduledTime;
    const outcomes=await Promise.allSettled([runAgents(env,tick),sendAgentNotifications(env.DB),(async()=>{
      await runScheduledTasks(env,tick);
      await sendTaskNotifications(env.DB);
      if(new Date(tick).getUTCMinutes()===0)await cleanAuth(env);
    })()]);
    for(const outcome of outcomes)if(outcome.status==='rejected')throw outcome.reason;
  }
};
