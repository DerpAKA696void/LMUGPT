import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';import {spawnSync} from 'node:child_process';
const root=process.cwd(),source=path.join(root,'app'),stage=path.join(root,'build/payload');
fs.mkdirSync(stage,{recursive:true});
for(const f of ['auth.mjs','auth-flow.mjs','credentials.mjs','platform.mjs','server.mjs','protocol.mjs','diagnostics.mjs','advanced-test.mjs','settings.mjs','locales.mjs','launch.mjs','Install.ps1','package.json','ui','plugin','installer'])fs.cpSync(path.join(source,f),path.join(stage,f),{recursive:true});
const compiler=path.join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
const compiled=spawnSync(compiler,['/nologo','/target:winexe','/platform:x64','/main:UninstallForm','/out:'+path.join(stage,'LMUGPT-Uninstall.exe'),'/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/reference:System.IO.Compression.dll',...['Uninstall.ps1','Uninstall.Core.psm1'].map(f=>'/resource:'+path.join(source,'installer',f)+','+f),path.join(source,'installer/Setup.cs'),path.join(source,'installer/Uninstall.cs')],{stdio:'inherit'});
if(compiled.error||compiled.status!==0)throw compiled.error||Error('Uninstaller compilation failed');
const vend='vendor/antigravity-add-model',vsrc=path.join(source,vend),vdest=path.join(stage,vend);
fs.mkdirSync(vdest,{recursive:true});
for(const f of ['dist','scripts','package.json','LICENSE','README.md'])fs.cpSync(path.join(vsrc,f),path.join(vdest,f),{recursive:true});
function packageDir(name,from){const require=createRequire(path.join(from,'package.json'));let candidate;try{candidate=require.resolve(name+'/package.json');}catch{candidate=require.resolve(name);}let dir=path.dirname(candidate);while(!fs.existsSync(path.join(dir,'package.json'))||JSON.parse(fs.readFileSync(path.join(dir,'package.json'))).name!==name){const next=path.dirname(dir);if(next===dir)throw Error('Cannot resolve '+name);dir=next;}return dir;}
let packages=0;const copied=new Map();
function copyDep(name,from,to){const dir=packageDir(name,from),p=JSON.parse(fs.readFileSync(path.join(dir,'package.json')));if(copied.has(name)){if(copied.get(name)!==p.version)throw Error('Conflicting dependency versions: '+name);return;}const dest=path.join(vdest,'node_modules',name);copied.set(name,p.version);fs.cpSync(dir,dest,{recursive:true,filter:p=>!path.relative(dir,p).split(path.sep).includes('node_modules')});packages++;for(const dependency of Object.keys(p.dependencies||{}))copyDep(dependency,dir,vdest);}
copyDep('@electron/asar',path.join(source,'vendor/antigravity-add-model'),vdest);
copyDep('typescript',path.join(source,'vendor/antigravity-add-model'),vdest);
fs.mkdirSync(path.join(stage,'runtime'),{recursive:true});fs.copyFileSync(process.execPath,path.join(stage,'runtime/node.exe'));
fs.copyFileSync(path.join(root,'third-party/Node-LICENSE'),path.join(stage,'runtime/LICENSE'));
fs.writeFileSync(path.join(stage,'THIRD-PARTY-NOTICES.txt'),'LMUGPT includes Node.js v24.21.0 (runtime/LICENSE), antigravity-add-model by vahapogut (Apache-2.0, vendor/antigravity-add-model/LICENSE), and its runtime dependencies with licenses in their respective package directories.\nAntigravity and ChatGPT are trademarks of their respective owners. This is an independent integration.\n');
console.log(JSON.stringify({stage,dependencyPackages:packages}));

fs.copyFileSync(path.join(source,'plugin/README.md'),path.join(stage,'README.txt'));fs.copyFileSync(path.join(root,'LICENSE'),path.join(stage,'LICENSE'));
