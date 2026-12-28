// Verifies the browser terminal's parser, virtual filesystem, commands, completion, limits, and runtime snapshots.
// Safety cases ensure shell syntax is never executed, sudo remains simulated, and activity observability stays read-only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTerminalState, runCommand, completeInput, HOME } from '../components/workbench/terminalEngine.mjs';

test('paths resolve relative, home, root and previous directories',()=>{
  let state=createTerminalState(0);
  state=runCommand('cd projects',state).state;
  assert.equal(state.cwd,HOME+'/projects');
  assert.match(runCommand('cat upliance.txt',state).output,/ADK/);
  state=runCommand('cd -',state).state;assert.equal(state.cwd,HOME);
  state=runCommand('cd ../../../../..',state).state;assert.equal(state.cwd,'/');
  state=runCommand('cd',state).state;assert.equal(state.cwd,HOME);
  assert.equal(runCommand('cd missing',state).state.cwd,HOME);
});
test('quoted arguments work and shell operators are not executed',()=>{
  const state=createTerminalState();
  assert.equal(runCommand('echo "hello world" \'a|b\' ""',state).output,'hello world a|b ');
  assert.match(runCommand('echo "unfinished',state).output,/unclosed quote/);
  assert.match(runCommand('cat about.txt | wc',state).output,/not supported/);
  assert.match(runCommand('whoami; rm about.txt',state).output,/not supported/);
  assert.match(runCommand('constructor',state).output,/command not found/);
});
test('virtual filesystem mutations are isolated to the session',()=>{
  const initial=createTerminalState();let state=runCommand('mkdir scratch',initial).state;
  state=runCommand('touch scratch/test.txt',state).state;
  assert.equal(state.fs[HOME+'/scratch/test.txt'],'');
  assert.equal(initial.fs[HOME+'/scratch'],undefined);
  assert.match(runCommand('tree scratch',state).output,/test.txt/);
  state=runCommand('rm scratch/test.txt',state).state;
  assert.equal(Object.hasOwn(state.fs,HOME+'/scratch/test.txt'),false);
  assert.match(runCommand('rm scratch',state).output,/Is a directory/);
  assert.match(runCommand('rm -rf',state).output,/recursive removal/);
  assert.equal(Object.hasOwn(createTerminalState().fs,HOME+'/scratch'),false);
});
test('ls hidden files, reading, filtering and counting',()=>{
  const state=createTerminalState();
  assert.doesNotMatch(runCommand('ls',state).output,/\.profile/);
  assert.match(runCommand('ls -la',state).output,/\.profile/);
  assert.equal(runCommand('head -n 1 about.txt',state).output,'Vikram Singh');
  assert.equal(runCommand('tail -n 0 about.txt',state).output,'');
  assert.match(runCommand('grep -in engineer about.txt',state).output,/2:AI Product Engineer/);
  assert.equal(runCommand('wc -l about.txt',state).output,'3 about.txt');
  assert.match(runCommand('head -n -1 about.txt',state).output,/0–1000/);
  assert.match(runCommand('cat projects',state).output,/Is a directory/);
});
test('ping clearly identifies simulated output and bounds count',()=>{
  const state=createTerminalState();const output=runCommand('ping -c 2 example.com',state).output;
  assert.match(output,/SIMULATED, no network request/);
  assert.equal((output.match(/icmp_seq=/g)||[]).length,2);
  assert.match(runCommand('ping -c 999 example.com',state).output,/1–10/);
  assert.match(runCommand('ping https://example.com',state).output,/hostname or IP/);
});
test('completion works for commands and relative paths',()=>{
  const state=createTerminalState();
  assert.equal(completeInput('who',state).input,'whoami ');
  assert.equal(completeInput('cd pro',state).input,'cd projects/');
  assert.equal(completeInput('cat projects/u',state).input,'cat projects/upliance.txt ');
  assert(completeInput('c',state).matches.includes('cat'));
});
test('history, clear, exit, uptime and limits',()=>{
  let state=createTerminalState(0);
  state=runCommand('whoami',state).state;
  const history=runCommand('history',state);assert.match(history.output,/whoami/);assert.match(history.output,/history/);
  assert.equal(runCommand('clear',state).action,'clear');assert.equal(runCommand('exit',state).action,'exit');
  assert.match(runCommand('uptime',state,120000).output,/2 minutes/);
  assert.match(runCommand('help',state).output,/ping/);
  assert.match(runCommand('man ping',state).output,/simulated/);
  for(let i=0;i<110;i++)state=runCommand('whoami',state).state;
  assert.equal(state.history.length,100);
});

test('sudo stays virtual and scoped to one command',()=>{
  const state=createTerminalState();
  const root=runCommand('sudo whoami',state);
  assert.equal(root.output,'root');
  assert.equal(runCommand('whoami',root.state).output,'vikram');
  assert.match(runCommand('sudo id',state).output,/uid=0.*simulated/);
  assert.match(runCommand('sudo -u nobody whoami',state).output,/supported simulated users/);
  assert.match(runCommand('sudo rm -rf /',state).output,/recursive removal are not supported/);
  assert.equal(completeInput('sudo top',state).input,'sudo top ');
});

test('process snapshots reflect open windows without invented resource metrics',()=>{
  const state=createTerminalState();
  const runtime={windows:[{title:'Terminal',minimized:false},{title:'My Work',minimized:true}]};
  const result=runCommand('sudo top',state,Date.now(),runtime);
  assert.match(result.output,/minimized\s+My Work/);
  assert.match(result.output,/CPU \/ RAM metrics unavailable/);
  assert.match(runCommand('ps aux',state,Date.now(),runtime).output,/Terminal/);
  assert.match(runCommand('free -h',state).output,/unavailable/);
  assert.match(runCommand('df -h',state).output,/KiB/);
});

test('help highlights exploration instead of listing every shell utility',()=>{
  const help=runCommand('help',createTerminalState()).output;
  assert.match(help,/tree/);
  assert.match(help,/cat adminview/);
  for(const command of ['exit','free','grep','head','id','pwd'])assert.doesNotMatch(help,new RegExp('\\b'+command+'\\b'));
});

test('adminview is discoverable, read-only and refreshed from the current session',()=>{
  const state=createTerminalState();
  assert.match(runCommand('tree',state).output,/adminview/);
  assert.equal(completeInput('cat adm',state).input,'cat adminview ');
  assert.match(runCommand('cat adminview',state).output,/No activity recorded yet/);
  const activity=[{at:'2026-11-06T10:00:00Z',action:'app_open',target:'Terminal',path:'/workbench'}];
  const first=runCommand('cat adminview',state,0,{activity});
  assert.match(first.output,/app_open  Terminal/);
  activity.push({at:'2026-11-06T10:01:00Z',action:'room_state',target:'photo:true',path:'/workbench'});
  const inProjects=runCommand('cd projects',first.state,0,{activity}).state;
  assert.match(runCommand('cat ~/adminview',inProjects,0,{activity}).output,/photo:true/);
  assert.match(runCommand('rm adminview',state).output,/Read-only/);
  assert.match(runCommand('touch adminview',state).output,/Read-only/);
  assert.match(runCommand('sudo cat adminview',state).output,/No activity recorded yet/);
  assert.match(runCommand('adminview',state,0,{activity}).output,/app_open  Terminal/);
  assert.match(runCommand('~/adminview',inProjects,0,{activity}).output,/photo:true/);
  assert.doesNotMatch(runCommand('cat adminview',createTerminalState()).output,/app_open/);
});
