import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync,spawn} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {credentialStore} from '../../credentials.mjs';
const payload=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const exists=file=>fs.existsSync(file);
function write(file,value){fs.writeFileSync(file+'.tmp',JSON.stringify(value,null,2),{mode:0o600});fs.renameSync(file+'.tmp',file);}
export function context(home=os.homedir()){
  const support=path.join(home,'Library','Application Support'),apps=path.join(home,'Applications');
  return {home,support,apps,state:path.join(support,'AntigravityGptBridge'),runtime:path.join(support,'LMUGPT'),clone:path.join(apps,'Antigravity LMUGPT.app'),manager:path.join(apps,'Let me use GPT.app'),plugins:path.join(home,'.gemini/config/plugins'),plugin:path.join(home,'.gemini/config/plugins/lmugpt'),models:path.join(home,'.gemini/antigravity/custom_models.json'),profile:path.join(support,'Antigravity LMUGPT')};
}
export function safe(parent,target,tree=false){
  parent=path.resolve(parent);target=path.resolve(target);
  if(target===parent||!target.startsWith(parent+path.sep))throw new Error('Path outside the owned directory.');
  let part=target;
  while(part!==parent){try{if(fs.lstatSync(part).isSymbolicLink())throw new Error('Linked installation path refused.');}catch(e){if(e.code!=='ENOENT')throw e;}part=path.dirname(part);}
  if(exists(parent)&&fs.lstatSync(parent).isSymbolicLink())throw new Error('Linked parent directory refused.');
  if(tree&&exists(target)){
    const walk=dir=>{for(const item of fs.readdirSync(dir,{withFileTypes:true})){
      const file=path.join(dir,item.name);
      if(item.isSymbolicLink()){
        const resolved=fs.realpathSync(file);
        if(!resolved.startsWith(fs.realpathSync(target)+path.sep))throw new Error('Link escapes owned tree.');
      }else if(item.isDirectory())walk(file);
    }};
    if(fs.statSync(target).isDirectory())walk(target);
  }
  return target;
}
export function modelPlan(file){
  if(!exists(file))return null;
  const config=json(file);
  if(!Array.isArray(config.models)||config.models.some(m=>!m||typeof m.name!=='string'))throw new Error('Invalid custom model configuration.');
  return {...config,models:config.models.filter(m=>!m.name.startsWith('models/chatgpt-plan-'))};
}
function bundleId(app){return JSON.parse(execFileSync('/usr/bin/plutil',['-convert','json','-o','-',path.join(app,'Contents/Info.plist')],{encoding:'utf8'})).CFBundleIdentifier;}
export function removalPlan(c,readId=bundleId){
  safe(c.support,c.runtime,true);safe(c.support,c.state,true);safe(c.apps,c.clone,true);safe(c.apps,c.manager,true);safe(c.plugins,c.plugin,true);safe(path.dirname(c.models),c.models);
  const record=json(path.join(c.state,'installation.json'));
  safe(c.runtime,record.app,true);
  if(record.platform!=='darwin'||record.clone!==c.clone||record.manager!==c.manager||!exists(path.join(c.runtime,'.lmugpt-runtime'))||json(path.join(record.app,'package.json')).name!=='antigravity-gpt-subscription-bridge')throw new Error('Installation ownership could not be verified.');
  if(exists(c.clone)&&readId(c.clone)!==record.bundleId)throw new Error('Clone ownership changed.');
  if(exists(c.manager)&&readId(c.manager)!=='io.github.DerpAKA696void.LMUGPT.manager')throw new Error('Manager ownership changed.');
  if(exists(c.plugin)&&json(path.join(c.plugin,'plugin.json')).name!=='lmugpt')throw new Error('Plugin ownership changed.');
  return {c,record,models:modelPlan(c.models),readId};
}
export function removeFiles(plan,purge=false){
  const {c,models}=removalPlan(plan.c,plan.readId);
  if(purge)safe(c.support,c.profile,true);
  if(models){safe(path.dirname(c.models),c.models+'.tmp');write(c.models,models);}
  for(const [parent,target] of [[c.plugins,c.plugin],[c.apps,c.clone],[c.apps,c.manager],[c.support,c.runtime]])if(exists(target))fs.rmSync(safe(parent,target,true),{recursive:true});
  if(purge){if(exists(c.profile))fs.rmSync(safe(c.support,c.profile,true),{recursive:true});fs.rmSync(safe(c.support,c.state,true),{recursive:true});}
  else {fs.rmSync(path.join(c.state,'installation.json'));fs.writeFileSync(path.join(c.state,'uninstalled.txt'),'LMUGPT removed. Authorization, preferences, diagnostics and clone profile retained.');}
}
function processes(){return execFileSync('/bin/ps',['-axo','pid=,command='],{encoding:'utf8'}).split('\n').map(s=>s.trim().match(/^(\d+)\s+(.+)$/)).filter(Boolean).map(m=>({pid:Number(m[1]),command:m[2]}));}
function requireClosed(c){if(processes().some(p=>p.command.includes(c.clone+'/Contents/MacOS/')))throw new Error('Save your work and quit Antigravity LMUGPT before continuing.');}
async function health(){try{return await(await fetch('http://127.0.0.1:57334/health',{signal:AbortSignal.timeout(2000)})).json();}catch{return null;}}
async function stopBridge(c){
  const h=await health();if(!h)return;
  if(h.service!=='antigravity-gpt-subscription-bridge'||h.activeRequests>0)throw new Error('The bridge port is occupied or GPT requests are running.');
  const proc=processes().find(p=>p.pid===h.pid);
  if(!proc||!proc.command.startsWith(c.runtime+path.sep)||!proc.command.includes('/server.mjs'))throw new Error('A bridge outside this installation is running. Close it before continuing.');
  process.kill(proc.pid,'SIGTERM');
  for(let i=0;i<30;i++){if(!await health())return;await new Promise(r=>setTimeout(r,200));}
  throw new Error('Bridge did not exit. No files were removed.');
}
function officialApp(c){for(const app of ['/Applications/Antigravity.app',path.join(c.apps,'Antigravity.app')])if(exists(path.join(app,'Contents/Resources/app.asar')))return app;throw new Error('Install the standalone Antigravity desktop app in Applications and open it once. The VS Code-based IDE is not supported.');}
export async function main(args){
  if(process.platform!=='darwin')throw new Error('This installer is for macOS only.');
  const command=args[0];if(!['check','install','uninstall','uninstall-purge'].includes(command))throw new Error('Expected check, install or uninstall.');
  const c=context();
  if(command.startsWith('uninstall')){
    const plan=removalPlan(c);requireClosed(c);
    const purge=command==='uninstall-purge';
    if(purge)safe(c.support,c.profile,true);
    await stopBridge(c);
    if(purge&&exists(path.join(c.state,'host.json')))credentialStore(c.state,json(path.join(c.state,'host.json')).id,{helper:path.join(plan.record.app,'runtime/lmugpt-keychain')}).remove();
    removeFiles(plan,purge);console.log(purge?'UNINSTALL_OK: local credentials, settings, diagnostics and clone profile removed.':'UNINSTALL_OK: local authorization, settings, diagnostics and clone profile retained.');return;
  }
  const source=officialApp(c),resources=path.join(source,'Contents/Resources');
  const {deploy}=await import('../../vendor/antigravity-add-model/scripts/deploy.mjs');
  const check=await deploy({resources,check:true});
  const bundled=json(path.join(payload,'mac-build.json'));
  if(bundled.arch!==process.arch)throw new Error('Download the installer for this Mac architecture.');
  if(!exists(path.join(c.home,'.gemini/config/node_modules/sidecar_sdk')))throw new Error('Open the official Antigravity app once to initialize its plugin SDK.');
  console.log('Compatible standalone Antigravity '+check.version+'; '+process.arch);
  if(command==='check'){console.log('CHECK_OK: no installation changes.');return;}
  requireClosed(c);
  for(const [parent,target] of [[c.support,c.runtime],[c.support,c.state],[c.apps,c.clone],[c.apps,c.manager],[c.plugins,c.plugin]])safe(parent,target,true);
  if(exists(c.runtime)&&!exists(path.join(c.runtime,'.lmugpt-runtime')))throw new Error('Runtime directory is not owned by LMUGPT.');
  if(exists(c.clone)||exists(c.manager))removalPlan(c);
  if(exists(c.profile)&&!exists(path.join(c.state,'installation.json')))throw new Error('A clone profile already exists without an LMUGPT installation record. Preserve it before installing.');
  if(exists(c.plugin)&&json(path.join(c.plugin,'plugin.json')).name!=='lmugpt')throw new Error('Existing plugin is not LMUGPT.');
  modelPlan(c.models);await stopBridge(c);
  const managerIndex=args.indexOf('--manager'),managerSource=managerIndex>=0?args[managerIndex+1]:null;
  if(!managerSource||bundleId(managerSource)!=='io.github.DerpAKA696void.LMUGPT.manager')throw new Error('Run the complete LMUGPT Manager app.');
  fs.mkdirSync(c.runtime,{recursive:true,mode:0o700});fs.writeFileSync(path.join(c.runtime,'.lmugpt-runtime'),'LMUGPT');fs.mkdirSync(c.state,{recursive:true,mode:0o700});
  const version=json(path.join(payload,'package.json')).version,app=safe(c.runtime,path.join(c.runtime,version+'-'+Date.now()));
  fs.cpSync(payload,app,{recursive:true});
  console.log('Creating and signing a separate Antigravity LMUGPT copy. The official app is preserved.');
  const {cloneMacApp}=await import('../../vendor/antigravity-add-model/scripts/macos-clone.mjs');
  const cloned=await cloneMacApp({source,target:c.clone});
  write(path.join(c.state,'installation.json'),{platform:'darwin',version,app,clone:c.clone,manager:c.manager,bundleId:cloned.bundleId,installedAt:new Date().toISOString()});
  fs.mkdirSync(c.plugins,{recursive:true});
  const staged=safe(c.plugins,path.join(c.plugins,'lmugpt.stage-'+Date.now()));fs.cpSync(path.join(app,'plugin'),staged,{recursive:true});
  const node=path.join(app,'runtime/node');
  const manifestFile=path.join(staged,'sidecars/panel/sidecar.json'),manifest=json(manifestFile);manifest.command=node;write(manifestFile,manifest);write(path.join(staged,'sidecars/panel/runtime.json'),{node,app});
  const backup=safe(c.state,path.join(c.state,'plugin-backup-'+Date.now()));
  if(exists(c.plugin))fs.renameSync(c.plugin,backup);
  try{fs.renameSync(staged,c.plugin);}catch(e){if(exists(backup))fs.renameSync(backup,c.plugin);throw e;}
  // Keep a manager for later removal. Never replace the currently executing bundle.
  if(fs.realpathSync(managerSource)!==(exists(c.manager)?fs.realpathSync(c.manager):c.manager)){
    if(exists(c.manager))fs.renameSync(c.manager,safe(c.state,path.join(c.state,'manager-backup-'+Date.now()+'.app')));
    fs.cpSync(managerSource,c.manager,{recursive:true});
  }
  const log=fs.openSync(path.join(c.state,'service.log'),'a',0o600);
  try{const child=spawn(node,[path.join(app,'server.mjs')],{cwd:app,detached:true,stdio:['ignore',log,log],env:{...process.env,NODE_OPTIONS:''}});child.unref();}finally{fs.closeSync(log);}
  let ready=false;for(let i=0;i<40;i++){const h=await health();if(h?.version===version){ready=true;break;}await new Promise(r=>setTimeout(r,250));}
  if(!ready)throw new Error('Installed but the bridge did not become ready. See service.log in the LMUGPT data folder.');
  execFileSync('/usr/bin/open',[c.clone]);execFileSync('/usr/bin/open',['http://127.0.0.1:57334/']);
  console.log('INSTALL_OK: use Antigravity LMUGPT > Plugins > LMUGPT. Sign in with your own ChatGPT account.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main(process.argv.slice(2)).catch(e=>{console.error('ERROR: '+e.message);process.exitCode=1;});
