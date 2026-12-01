/** Addon-owned channels only; vendor desktop APIs are left intact. */
import { app, ipcMain, shell } from 'electron';
import * as path from 'node:path';
import * as fs from 'node:fs';
import * as cryptoStore from './cryptoStore';
import { createModelManager } from './modelManagement';
import { createModelActions } from './modelActions';

/** LMUGPT: expose only the language enum, never the preferences file or credentials. */
export function readLmugptLanguage(): 'auto' | 'en' | 'zh-TW' | 'zh-CN' {
  if (!process.env.LOCALAPPDATA) return 'auto';
  try {
    const value = JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA, 'AntigravityGptBridge', 'preferences.json'), 'utf8')).language;
    return ['auto', 'en', 'zh-TW', 'zh-CN'].includes(value) ? value : 'auto';
  } catch { return 'auto'; }
}

export function registerCustomModelHandlers(): void {
  const manager = createModelManager(path.join(app.getPath('home'), '.gemini', 'antigravity'), cryptoStore, (url) =>
    shell.openExternal(url),
  );
  const handle = (channel: string, action: (...args: unknown[]) => unknown) => {
    ipcMain.handle(channel, async (_event, ...args) => {
      try {
        return await action(...args);
      } catch (error) {
        if (channel === 'storage:get-custom-models' || channel === 'storage:export-custom-models') throw error;
        const status = (error as { status?: number }).status;
        return { success: false, error: (error as Error).message, ...(status ? { status } : {}) };
      }
    });
  };
  for (const [channel, action] of Object.entries(createModelActions(manager))) handle(channel, action);
  handle('lmugpt:get-language', () => readLmugptLanguage());
}
