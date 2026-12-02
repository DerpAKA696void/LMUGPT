import os from 'node:os';
import path from 'node:path';
export function statePath(platform=process.platform,env=process.env,home=os.homedir()) {
  if(platform==='win32')return path.join(env.LOCALAPPDATA||path.join(home,'AppData','Local'),'AntigravityGptBridge');
  if(platform==='darwin')return path.join(home,'Library','Application Support','AntigravityGptBridge');
  throw new Error('LMUGPT supports Windows and macOS.');
}
export function nodeName(platform=process.platform){return platform==='win32'?'node.exe':'node';}
