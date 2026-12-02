import fs from 'node:fs';import path from 'node:path';import {execFileSync} from 'node:child_process';import {createRequire} from 'node:module';import {createHash} from 'node:crypto';
if(process.platform!=='darwin')throw new Error('Build on macOS.');
const root=process.cwd(),source=path.join(root,'app'),version=JSON.parse(fs.readFileSync(path.join(source,'package.json'))).version;
const build=path.join(root,'build','mac-'+process.arch);if(fs.existsSync(build))throw new Error('Use a fresh build directory.');
const app=path.join(build,'Let me use GPT.app'),contents=path.join(app,'Contents'),payload=path.join(contents,'Resources/payload');
fs.mkdirSync(path.join(contents,'MacOS'),{recursive:true});fs.mkdirSync(payload,{recursive:true});
for(const file of ['auth.mjs','credentials.mjs','platform.mjs','server.mjs','protocol.mjs','diagnostics.mjs','advanced-test.mjs','settings.mjs','locales.mjs','launch.mjs','package.json','ui','plugin','installer/macos'])fs.cpSync(path.join(source,file),path.join(payload,file),{recursive:true});
const vendor='vendor/antigravity-add-model',vendSrc=path.join(source,vendor),vendDest=path.join(payload,vendor);fs.mkdirSync(vendDest,{recursive:true});
for(const file of ['dist','scripts','package.json','LICENSE','README.md'])fs.cpSync(path.join(vendSrc,file),path.join(vendDest,file),{recursive:true});
function packageDir(name,from){const req=createRequire(path.join(from,'package.json'));let current=path.dirname(req.resolve(name));while(JSON.parse(fs.readFileSync(path.join(current,'package.json'),'utf8')).name!==name){current=path.dirname(current);}return current;}
// Resolve package roots without assuming that package.json is exported.
function resolveDir(name,from){const req=createRequire(path.join(from,'package.json'));let candidate;try{candidate=req.resolve(name+'/package.json');}catch{candidate=req.resolve(name);}let dir=path.dirname(candidate);while(!fs.existsSync(path.join(dir,'package.json'))||JSON.parse(fs.readFileSync(path.join(dir,'package.json'))).name!==name){const parent=path.dirname(dir);if(parent===dir)throw new Error('Missing dependency '+name);dir=parent;}return dir;}
const copied=new Map();function copy(name,from){const dir=resolveDir(name,from),pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json')));if(copied.has(name)){if(copied.get(name)!==pkg.version)throw new Error('Dependency conflict');return;}copied.set(name,pkg.version);fs.cpSync(dir,path.join(vendDest,'node_modules',name),{recursive:true,filter:file=>!path.relative(dir,file).split(path.sep).includes('node_modules')});for(const dep of Object.keys(pkg.dependencies||{}))copy(dep,dir);}
copy('@electron/asar',vendSrc);copy('typescript',vendSrc);
const runtime=path.join(payload,'runtime');fs.mkdirSync(runtime);fs.copyFileSync(process.execPath,path.join(runtime,'node'));fs.chmodSync(path.join(runtime,'node'),0o755);fs.copyFileSync(path.join(root,'third-party/Node-LICENSE'),path.join(runtime,'LICENSE'));
const target=process.arch==='arm64'?'arm64-apple-macosx14.0':'x86_64-apple-macosx14.0';
execFileSync('/usr/bin/xcrun',['swiftc','-O','-target',target,path.join(source,'installer/macos/Keychain.swift'),'-o',path.join(runtime,'lmugpt-keychain')],{stdio:'inherit'});
execFileSync('/usr/bin/xcrun',['swiftc','-O','-target',target,path.join(source,'installer/macos/Manager.swift'),'-o',path.join(contents,'MacOS/LMUGPT')],{stdio:'inherit'});
const plist={CFBundleIdentifier:'io.github.DerpAKA696void.LMUGPT.manager',CFBundleName:'Let me use GPT',CFBundleDisplayName:'Let me use GPT',CFBundleExecutable:'LMUGPT',CFBundlePackageType:'APPL',CFBundleVersion:'701',CFBundleShortVersionString:'0.7.0',LSMinimumSystemVersion:'14.0',NSHighResolutionCapable:true};
fs.writeFileSync(path.join(contents,'Info.plist'),JSON.stringify(plist));execFileSync('/usr/bin/plutil',['-convert','xml1',path.join(contents,'Info.plist')]);
fs.writeFileSync(path.join(payload,'mac-build.json'),JSON.stringify({version,arch:process.arch,node:process.version}));
fs.copyFileSync(path.join(root,'LICENSE'),path.join(payload,'LICENSE'));fs.copyFileSync(path.join(root,'MACOS.md'),path.join(payload,'README-macOS.md'));
fs.writeFileSync(path.join(payload,'THIRD-PARTY-NOTICES.txt'),'Includes Node.js (runtime/LICENSE), antigravity-add-model (Apache-2.0, vendor/antigravity-add-model/LICENSE) and deployment dependencies with their included licenses. Independent integration; Antigravity and ChatGPT belong to their respective owners.\n');
function scan(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isDirectory())scan(file);else if(['host.json','oauth.dpapi','runtime.json','installation.json','preferences.json','catalog.json','request-history.json'].includes(item.name)||/\.(dpapi|log)$/.test(item.name))throw new Error('Private state in package: '+item.name);}}
scan(payload);
for(const file of [path.join(runtime,'lmugpt-keychain'),app])execFileSync('/usr/bin/codesign',['--force','--sign','-','--timestamp=none',file],{stdio:'inherit'});
execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',app],{stdio:'inherit'});
const zip=path.join(build,`LMUGPT-macOS-${process.arch}-${version}.zip`);execFileSync('/usr/bin/ditto',['-c','-k','--sequesterRsrc','--keepParent',app,zip]);fs.writeFileSync(zip+'.sha256',createHash('sha256').update(fs.readFileSync(zip)).digest('hex')+'  '+path.basename(zip)+'\n');
console.log('MAC_BUILD_OK: '+zip);
