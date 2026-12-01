import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(resolve('src/customIpc.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

function fixture(contents: string, localAppData: string | undefined = 'test-local-appdata') {
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  const read = vi.fn(() => contents);
  const exports: any = {};
  runInNewContext(code, { exports, process: { env: { LOCALAPPDATA: localAppData } }, require(name: string) {
    if (name === 'node:fs') return { readFileSync: read };
    if (name === 'node:path') return path;
    if (name === 'electron') return { app: { getPath: () => 'home' }, ipcMain: { handle: (name: string, fn: any) => handlers.set(name, fn) }, shell: {} };
    if (name === './modelManagement') return { createModelManager: () => ({}) };
    if (name === './modelActions') return { createModelActions: () => ({}) };
    if (name === './cryptoStore') return {};
    throw new Error('Unexpected dependency: ' + name);
  } });
  exports.registerCustomModelHandlers();
  return { read, handler: handlers.get('lmugpt:get-language')! };
}

describe('LMUGPT read-only language IPC', () => {
  it.each(['auto', 'en', 'zh-TW', 'zh-CN'])('returns only the allowlisted language %s', async language => {
    const f = fixture(JSON.stringify({ language, secret: 'do-not-expose', models: { private: {} } }));
    expect(await f.handler({}, '../oauth.dpapi')).toBe(language);
    expect(f.read).toHaveBeenCalledWith(path.join('test-local-appdata', 'AntigravityGptBridge', 'preferences.json'), 'utf8');
  });
  it.each(['{bad JSON', '{}', 'null', '{"language":"../../oauth.dpapi"}', '{"language":{"secret":"no"}}'])('falls back on invalid or corrupt data', async contents => {
    expect(await fixture(contents).handler({})).toBe('auto');
  });
  it('does not read an arbitrary fallback directory when LOCALAPPDATA is absent', async () => {
    const f = fixture('{"language":"en"}', '');
    expect(await f.handler({})).toBe('auto');
    expect(f.read).not.toHaveBeenCalled();
  });
});
