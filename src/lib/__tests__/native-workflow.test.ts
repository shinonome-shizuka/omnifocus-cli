import {expect,it} from 'vitest';
import vm from 'node:vm';
import {workflowScript,nativeDatabaseScript} from '../native-write.js';

it('native writes commit through the Database API and propagate failure',()=>{
 let saves=0;const ctx={save:()=>{saves++;},document:{save:()=>{throw Error('Must not save the document');}}};
 expect(vm.runInNewContext(nativeDatabaseScript('JSON.stringify({ok:true})'),ctx)).toBe('{"ok":true}');expect(saves).toBe(1);
 expect(()=>vm.runInNewContext(nativeDatabaseScript('JSON.stringify({ok:true})'),{save:()=>{throw Error('Commit failed');}})).toThrow(/Commit failed/);
 expect(()=>vm.runInNewContext(nativeDatabaseScript('throw Error("Operation failed")'),ctx)).toThrow(/Operation failed/);expect(saves).toBe(1);
 let mutated=false;
 expect(()=>vm.runInNewContext(nativeDatabaseScript('mutate()'),{mutate:()=>{mutated=true;}})).toThrow(/unavailable/);
 expect(mutated).toBe(false);
 expect(vm.runInNewContext(nativeDatabaseScript('JSON.stringify({dryRun:true})',false),ctx)).toBe('{"dryRun":true}');
 expect(saves).toBe(1);
});

it('native workflow preserves other tags and refuses concurrent human edits',()=>{
 const afk={name:'AFK'},progress={name:'进行中'},hitl={name:'HITL'},waiting={name:'等待'};
 const t={id:{primaryKey:'a'},note:'human note',tags:[afk,waiting],addTag(tag:any){if(!this.tags.includes(tag))this.tags.push(tag);},removeTag(tag:any){this.tags=this.tags.filter(x=>x!==tag);}};
 const view=()=>({note:t.note,tags:t.tags.map(x=>x.name),available:true,completed:false,dropped:false,isProject:false});
 const ctx={flattenedTasks:[t],flattenedTags:[afk,progress,hitl,waiting],norm:(s:string)=>s,view};
 const before=view();vm.runInNewContext(workflowScript({id:'a',event:'start',before}),ctx);
 expect(t.tags).toContain(progress);expect(t.note).toBe('human note');
 vm.runInNewContext(workflowScript({id:'a',event:'start',before:view()}),ctx);
 expect(t.tags.filter(x=>x===progress)).toHaveLength(1);
 const beforeDone=view();t.note='human edited';
 expect(()=>vm.runInNewContext(workflowScript({id:'a',event:'done',humanAction:{kind:'review',request:'验收测试结果'},before:beforeDone,reason:'result'}),ctx)).toThrow(/changed/);
 vm.runInNewContext(workflowScript({id:'a',event:'done',humanAction:{kind:'review',request:'验收测试结果'},before:view(),reason:'result'}),ctx);
 expect(t.tags).toEqual([afk,waiting,hitl]);expect(t.note).toBe('human edited\n\n交付：result');
});

it('native workflow rejects completed or unavailable actions before writing',()=>{
 for(const state of [{completed:true,available:true},{completed:false,available:false}]){
  const ctx={flattenedTasks:[{id:{primaryKey:'a'}}],view:()=>({...state,tags:['AFK'],note:''}),norm:(s:string)=>s};
  expect(()=>vm.runInNewContext(workflowScript({id:'a',event:'start',before:{note:'',tags:['AFK']}}),ctx)).toThrow(/executable/);
 }
});

it('rechecks the planned date and project inside the native start operation', () => {
  const planned = new Date(1000).toISOString();
  const afk = {name:'AFK'}, progress = {name:'进行中'};
  const parent = {task:{id:{primaryKey:'project'}}};
  const task = {id:{primaryKey:'a'}, containingProject:parent, addTag:() => { added++; }};
  let added = 0;
  const live = {planned, note:'', tags:['AFK'], available:true, isProject:false};
  const context = {flattenedTasks:[task],flattenedTags:[afk,progress],view:()=>live,norm:(s:string)=>s};
  const script = workflowScript({id:'a',event:'start',before:{...live,scheduled:{project:'project',planned}}});
  live.planned = new Date(2000).toISOString();
  expect(()=>vm.runInNewContext(script,context)).toThrow(/Scheduled Action changed/);
  live.planned = planned;
  parent.task.id.primaryKey = 'other';
  expect(()=>vm.runInNewContext(script,context)).toThrow(/Scheduled Action changed/);
  expect(added).toBe(0);
  parent.task.id.primaryKey = 'project';
  vm.runInNewContext(script,context);
  expect(added).toBe(1);
});

it('monitor start accepts reordered tags but rejects membership or note edits', () => {
  const live = {note: 'original', tags: ['Endless', '生活', 'AFK', '等待'], available: true};
  let writes = 0;
  const task = {id: {primaryKey: 'a'}, addTag: () => { writes++; }};
  const context = {
    flattenedTasks: [task], flattenedTags: [{name: '进行中'}],
    Task: {Status: {Completed: 'completed', Dropped: 'dropped'}},
    view: () => live, norm: (s: string) => s,
  };
  const start = (tags: string[], note = 'original') => vm.runInNewContext(
    workflowScript({id: 'a', event: 'start', monitor: true, before: {tags, note}}), {...context});
  expect(() => start(['AFK', '等待', '生活'])).toThrow(/changed/);
  expect(() => start(live.tags, 'edited')).toThrow(/changed/);
  expect(writes).toBe(0);
  start(['生活', 'Endless', 'AFK', '等待']);
  expect(writes).toBe(1);
});

it('notify releases progress and writes a receipt without requiring or adding HITL',()=>{
 const afk={name:'AFK'},progress={name:'进行中'},waiting={name:'等待'};
 const t={id:{primaryKey:'a'},note:'source',tags:[afk,progress,waiting],addTag(){throw Error('No tag should be added');},removeTag(tag:any){this.tags=this.tags.filter(x=>x!==tag);}};
 const view=()=>({note:t.note,tags:t.tags.map(x=>x.name),available:true});
 const ctx={flattenedTasks:[t],flattenedTags:[afk,progress,waiting],norm:(s:string)=>s,view};
 vm.runInNewContext(workflowScript({id:'a',event:'notify',before:view(),reason:'Verified'}),ctx);
 expect(t.tags).toEqual([afk,waiting]);expect(t.note).toBe('source\n\n完成通知：Verified');
});
it('native handoff rejects completion-only and invalid human requests before automation',()=>{
 for(const event of ['done','needs_human'])expect(()=>workflowScript({id:'a',event,before:{note:'',tags:['AFK','进行中']},reason:'complete'})).toThrow(/humanAction/);
});
