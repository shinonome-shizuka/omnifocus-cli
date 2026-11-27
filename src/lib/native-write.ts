import { spawn } from 'node:child_process';
import { helpers, writeScript, monitorWriteScript } from './native-write-scripts.js';
import { OmniFocus } from './omnifocus.js';

export function workflowScript(args: any): string {
  const { id, event, before, reason, monitor } = args;
  if (typeof id !== 'string' || !['start', 'notify', 'done', 'needs_human', 'checked'].includes(event) || !before || typeof before.note !== 'string' || !Array.isArray(before.tags)) throw new Error('Invalid workflow request');
  if (['done','needs_human'].includes(event) && (!['decision','material','review'].includes(args.humanAction?.kind) || typeof args.humanAction.request !== 'string' || !args.humanAction.request.trim() || (event === 'done' && args.humanAction.kind !== 'review'))) throw new Error('HITL requires a concrete humanAction; use notify for completion only');
  if (monitor) return monitorWriteScript(id, event, before, reason);
  if (event === 'checked') throw new Error('checked is only valid for monitors');
  return `JSON.stringify((()=>{
    const a=${JSON.stringify({id,event,before,reason:reason||''})};
    const t=flattenedTasks.find(x=>x.id.primaryKey===a.id);if(!t)throw Error('Action not found');
    const v=view(t),names=v.tags.map(norm),expected=a.before.tags;
    if(v.isProject||v.completed||v.dropped||!v.available||!names.includes('AFK')||names.includes('HITL'))throw Error('Action no longer executable');
    const scheduled=a.before.scheduled;
    if(scheduled && (v.planned!==scheduled.planned || !(Date.parse(v.planned)<=Date.now()) ||
       t.containingProject?.task?.id.primaryKey!==scheduled.project || names.includes('等待') || names.includes('进行中')))
      throw Error('Scheduled Action changed before native claim');
    if(v.note!==a.before.note||JSON.stringify([...v.tags].sort())!==JSON.stringify([...expected].sort()))throw Error('Action changed before native write');
    if(a.event!=='start'&&!names.includes('进行中'))throw Error('Ownership state changed');
    const find=n=>{const found=flattenedTags.filter(x=>norm(x.name)===n);if(found.length!==1)throw Error('Missing or ambiguous workflow tag: '+n);return found[0];};
    if(a.event==='start')t.addTag(find('进行中'));
    else {const p=find('进行中');if(a.event!=='notify')t.addTag(find('HITL'));t.removeTag(p);const text=(a.event==='notify'?'完成通知：':a.event==='done'?'交付：':'需要你处理：')+a.reason;if(!(t.note||'').endsWith(text))t.note=(t.note?t.note+'\\n\\n':'')+text;}
    return {ok:true,id:a.id,event:a.event,tags:view(t).tags,completed:false,backend:'local'};
  })());`;
}

/** This endpoint accepts named operations, never arbitrary automation code. */
export async function runNativeWrite(): Promise<void> {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 1024 * 1024) throw new Error('Request too large');
  }
  const request = JSON.parse(input);
  if (!request || typeof request.operation !== 'string' || !request.args || typeof request.args !== 'object' || Array.isArray(request.args)) {
    throw new Error('Invalid native write request');
  }
  if (request.operation === 'of_update_project') {
    const {id, ...fields} = request.args;
    if(typeof id !== 'string') throw new Error('Project ID required');
    const result = await new OmniFocus().updateProject(id, fields);
    process.stdout.write(await executeNativeScript('JSON.stringify('+JSON.stringify({ok:true,project:result,backend:'local'})+')')+'\n');
    return;
  }
  const script = helpers + '\n' + (request.operation === 'of_workflow_write' ? workflowScript(request.args) : writeScript(request.operation, request.args));
  const commit = !(request.operation === 'of_delete_task' && request.args.dryRun === true);
  process.stdout.write(await executeNativeScript(script, commit) + '\n');
}

export function nativeDatabaseScript(script:string,commit=true):string {
  return `(()=>{${commit?"if(typeof save!=='function')throw Error('OmniFocus Database.save is unavailable');":''}const result=eval(${JSON.stringify(script)});${commit?'save();':''}return result;})()`;
}

async function executeNativeScript(script:string,commit=true):Promise<string> {
  // OmniFocus Database.save(), not Cocoa/AppleScript document.save(). Commit the
  // database transaction before acknowledging it; synchronization is separate.
  const body = nativeDatabaseScript(script,commit);
  const jxa = `const app=Application('OmniFocus');app.includeStandardAdditions=true;app.evaluateJavascript(${JSON.stringify(body)});`;
  const output = await new Promise<string>((resolve, reject) => {
    const child = spawn('/usr/bin/osascript', ['-l', 'JavaScript'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), 30000);
    child.stdout.setEncoding('utf8').on('data', data => { stdout += data; });
    child.stderr.setEncoding('utf8').on('data', data => { stderr += data; });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error(`Native operation failed: ${stderr.trim() || 'process terminated'}`));
      else resolve(stdout.trim());
    });
    child.stdin.on('error',()=>{});
    child.stdin.end(jxa);
  });
  // Validate before returning anything to the caller; stdout is the protocol.
  return JSON.stringify(JSON.parse(output));
}
