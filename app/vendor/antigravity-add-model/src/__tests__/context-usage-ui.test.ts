import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import ts from 'typescript';

const preload = ts.transpileModule(readFileSync(resolve('src/contextUsagePreload.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const idA = 'aaaaaaaa-1111-2222-3333-444444444444';
const idB = 'bbbbbbbb-1111-2222-3333-444444444444';
const composer = '<div data-testid="agent-input-box"><textarea></textarea><button data-testid="model-selector-trigger">Exact model</button></div>';
const windows: JSDOM[] = [];
const settle = () => new Promise<void>((done) => setImmediate(done));
afterEach(() => {
  for (const dom of windows.splice(0)) {
    dom.window.dispatchEvent(new dom.window.Event('pagehide'));
    dom.window.close();
  }
});
async function fixture(html = composer, route = `/c/${idA}`, options: { languages?: string[]; language?: unknown; documentLang?: string } = {}) {
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
    url: `https://app.example${route}`, runScripts: 'outside-only', pretendToBeVisual: true,
  });
  windows.push(dom);
  Object.defineProperty(dom.window.navigator, 'languages', { value: options.languages ?? ['zh-TW'], configurable: true });
  dom.window.document.documentElement.lang = options.documentLang || '';
  let language: unknown = options.language ?? 'auto';
  await new Promise<void>((done) => dom.window.addEventListener('DOMContentLoaded', () => done(), { once: true }));
  const requests: { payload: any; resolve: (value: any) => void }[] = [];
  const invoke = vi.fn((channel: string, payload?: unknown) => {
    if (channel === 'lmugpt:get-language') return Promise.resolve(language);
    if (channel === 'storage:get-custom-models') return Promise.resolve([]);
    if (channel === 'storage:get-chat-context-usage') return new Promise((resolve) => requests.push({ payload, resolve }));
    throw new Error(`Unexpected IPC ${channel}`);
  });
  Object.assign(dom.getInternalVMContext(), {
    exports: {}, require: (name: string) => {
      if (name !== 'electron') throw new Error(`Sandbox dependency ${name}`);
      return { ipcRenderer: { invoke } };
    },
  });
  runInContext(preload, dom.getInternalVMContext());
  dom.window.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  await settle();
  return { dom, requests, invoke, setLanguage: (value: unknown) => { language = value; }, ring: () => dom.window.document.querySelector<HTMLButtonElement>('[data-agy-context-ring]')! };
}
describe('reactive context ring', () => {
  it.each([
    { languages: ['en-GB', 'zh-TW'], language: 'auto', documentLang: 'zh-TW', expected: 'Model help' },
    { languages: ['fr-FR', 'zh-Hant-CN', 'en'], language: 'auto', expected: '模型說明' },
    { languages: ['zh-Hans-TW', 'en'], language: 'auto', expected: '模型说明' },
    { languages: ['zh_HK'], language: 'auto', expected: '模型說明' },
    { languages: ['zh-SG'], language: 'auto', expected: '模型说明' },
    { languages: ['zh'], language: 'auto', expected: '模型说明' },
    { languages: ['fr-FR'], language: 'auto', documentLang: 'zh-TW', expected: 'Model help' },
    { languages: [], language: 'auto', documentLang: 'zh-TW', expected: '模型說明' },
    { languages: ['en-US'], language: 'zh-CN', expected: '模型说明' },
    { languages: ['en-US'], language: { token: 'private' }, expected: 'Model help' },
  ])('localizes native help for $languages / $language', async ({ expected, ...options }) => {
    const f = await fixture(composer.replace('Exact model', 'GPT-6.2-Sol · ChatGPT subscription'), undefined, options);
    f.ring().click();
    const dialog = f.dom.window.document.querySelector('[data-lmugpt-model-help]')!;
    expect(dialog.getAttribute('aria-label')).toContain(expected);
    expect(dialog.textContent).not.toContain('private');
  });

  it('updates an open popup on preference changes without replacing it or losing keyboard focus', async () => {
    const f = await fixture(composer.replace('Exact model', 'GPT-6.1 Terra · ChatGPT 订阅'));
    f.ring().click();
    const dialog = f.dom.window.document.querySelector('[data-lmugpt-model-help]')!;
    const close = dialog.querySelector('button');
    expect(f.dom.window.document.activeElement).toBe(close);
    f.setLanguage('en');
    f.dom.window.dispatchEvent(new f.dom.window.Event('focus'));
    await settle();
    expect(f.dom.window.document.querySelector('[data-lmugpt-model-help]')).toBe(dialog);
    expect(dialog.textContent).toContain('visual understanding');
    expect(dialog.textContent).toContain('not your remaining ChatGPT allowance');
    expect(dialog.getAttribute('lang')).toBe('en');
    expect(f.ring().title).toContain('Click for model guidance');
    expect(f.dom.window.document.activeElement).toBe(close);
    expect(close?.getAttribute('aria-label')).toBe('Close model help');
  });

  it('recognizes stable model IDs and updates the auto locale on languagechange', async () => {
    const f = await fixture(composer.replace('Exact model', 'models/chatgpt-plan-gpt-6-luna'));
    f.ring().click();
    Object.defineProperty(f.dom.window.navigator, 'languages', { value: ['zh-CN'], configurable: true });
    f.dom.window.dispatchEvent(new f.dom.window.Event('languagechange'));
    await settle();
    const dialog = f.dom.window.document.querySelector('[data-lmugpt-model-help]')!;
    expect(dialog.textContent).toContain('适合较简单任务');
    expect(f.ring().title).toContain('点击查看');
  });

  it('keeps the LMUGPT help inside a resized viewport and allows internal scrolling', async () => {
    const f = await fixture(composer.replace('Exact model', 'GPT-6.2-Sol · ChatGPT 訂閱'));
    Object.defineProperty(f.dom.window, 'innerWidth', { value: 800, configurable: true });
    Object.defineProperty(f.dom.window, 'innerHeight', { value: 694, configurable: true });
    const geometry = vi.spyOn(f.dom.window.HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
      if (this.hasAttribute('data-agy-context-ring')) return { left: 680, right: 704, top: 650, bottom: 674, width: 24, height: 24 } as DOMRect;
      if (this.hasAttribute('data-lmugpt-model-help')) return { left: 0, right: 380, top: 0, bottom: 620, width: Math.min(380, parseFloat(this.style.maxWidth)), height: Math.min(620, parseFloat(this.style.maxHeight)) } as DOMRect;
      return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 } as DOMRect;
    });
    f.ring().click();
    const dialog = f.dom.window.document.querySelector<HTMLElement>('[data-lmugpt-model-help]')!;
    expect(parseFloat(dialog.style.top) + parseFloat(dialog.style.maxHeight)).toBeLessThanOrEqual(682);
    expect(dialog.style.overflow).toBe('auto');
    Object.defineProperty(f.dom.window, 'innerWidth', { value: 320, configurable: true });
    Object.defineProperty(f.dom.window, 'innerHeight', { value: 320, configurable: true });
    f.dom.window.dispatchEvent(new f.dom.window.Event('resize'));
    expect(dialog.style.top).toBe('12px');
    expect(dialog.style.left).toBe('12px');
    expect(dialog.style.maxHeight).toBe('296px');
    expect(dialog.style.maxWidth).toBe('296px');
    expect(dialog.querySelector('button')?.getAttribute('aria-label')).toBe('關閉模型說明');
    geometry.mockRestore();
  });

  it('opens LMUGPT model guidance while preserving the context estimate', async () => {
    const f = await fixture(composer.replace('Exact model', 'GPT-6.2-Sol · ChatGPT 訂閱'));
    f.requests[0].resolve({ conversationId: idA, source: 'estimated', currentTokens: 1234, maxTokens: 500000, limitSource: 'configured' });
    await settle();
    expect(f.ring().title).toContain('快速的日常程式開發');
    expect(f.ring().title).toContain('可見對話約 1,234 tokens');
    expect(f.ring().getAttribute('aria-haspopup')).toBe('dialog');
    f.ring().click();
    const dialog = f.dom.window.document.querySelector('[data-lmugpt-model-help]')!;
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.textContent).toContain('預期結果');
    expect(dialog.textContent).toContain('不保證答案更好');
    expect(dialog.textContent).toContain('不是 ChatGPT 訂閱剩餘額度');
    expect(dialog.textContent).toContain('可見對話約 1,234 tokens');
    expect(f.ring().getAttribute('aria-expanded')).toBe('true');
    f.dom.window.document.dispatchEvent(new f.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(f.dom.window.document.querySelector('[data-lmugpt-model-help]')).toBeNull();
    expect(f.dom.window.document.activeElement).toBe(f.ring());
    expect(f.ring().getAttribute('aria-expanded')).toBe('false');
  });

  it('updates the help estimate and closes stale help when the native model changes', async () => {
    const f = await fixture(composer.replace('Exact model', 'GPT-6.1 Terra · ChatGPT 訂閱'));
    f.ring().click();
    expect(f.dom.window.document.querySelector('[data-lmugpt-model-help]')?.textContent).toContain('視覺理解');
    f.requests[0].resolve({ conversationId: idA, source: 'estimated', currentTokens: 200, maxTokens: 500000, limitSource: 'configured' });
    await settle();
    expect(f.dom.window.document.querySelector('[data-lmugpt-model-help]')?.textContent).toContain('可見對話約 200 tokens');
    f.dom.window.document.querySelector('[data-testid="model-selector-trigger"]')!.textContent = 'Other model';
    f.dom.window.dispatchEvent(new f.dom.window.Event('focus'));
    expect(f.dom.window.document.querySelector('[data-lmugpt-model-help]')).toBeNull();
    expect(f.ring().hasAttribute('aria-haspopup')).toBe(false);
  });

  it('keeps non-subscription GPT models untouched and escapes model text in the popover', async () => {
    const regular = await fixture(composer.replace('Exact model', 'GPT-6.2-Sol'));
    regular.ring().click();
    expect(regular.dom.window.document.querySelector('[data-lmugpt-model-help]')).toBeNull();
    const f = await fixture();
    f.dom.window.document.querySelector('[data-testid="model-selector-trigger"]')!.textContent = '<img src=x onerror=alert(1)> · ChatGPT 訂閱';
    f.dom.window.dispatchEvent(new f.dom.window.Event('focus'));
    f.ring().click();
    const dialog = f.dom.window.document.querySelector('[data-lmugpt-model-help]')!;
    expect(dialog.querySelector('img')).toBeNull();
    expect(dialog.textContent).toContain('<img src=x');
    f.dom.window.document.body.dispatchEvent(new f.dom.window.MouseEvent('mousedown', { bubbles: true }));
    expect(f.dom.window.document.querySelector('[data-lmugpt-model-help]')).toBeNull();
  });

  it('mounts after native renderer hydration and identifies estimates honestly', async () => {
    const f = await fixture('');
    expect(f.ring()).toBeNull();
    f.dom.window.document.body.innerHTML = composer;
    await vi.waitFor(() => expect(f.requests).toHaveLength(1));
    f.requests[0].resolve({ conversationId: idA, source: 'estimated', currentTokens: 1234, maxTokens: 85000, limitSource: 'configured' });
    await settle();
    expect(f.ring().title).toContain('Visible transcript estimate: ~1,234 tokens');
    expect(f.ring().title).toContain('85,000 context limit (configured)');
    expect(f.ring().title).toContain('actual usage can be higher');
    expect(f.ring().textContent).toBe('~');
  });

  it('discards an old chat response and immediately requests the queued new chat', async () => {
    const f = await fixture();
    expect(f.requests).toHaveLength(1);
    f.dom.window.history.pushState({}, '', `/c/${idB}`);
    f.dom.window.dispatchEvent(new f.dom.window.PopStateEvent('popstate'));
    expect(f.requests).toHaveLength(1);
    f.requests[0].resolve({ conversationId: idA, source: 'estimated', currentTokens: 110000 });
    await settle();
    expect(f.requests).toHaveLength(2);
    expect(f.requests[1].payload.conversationId).toBe(idB);
    expect(f.ring().title).not.toContain('110,000');
    f.requests[1].resolve({ conversationId: idB, source: 'estimated', currentTokens: 200 });
    await settle();
    expect(f.ring().title).toContain('~200 tokens');
  });

  it('rejects an old model limit when switching models during a request', async () => {
    const f = await fixture();
    f.dom.window.document.querySelector('[data-testid="model-selector-trigger"]')!.textContent = 'Different model';
    f.dom.window.dispatchEvent(new f.dom.window.Event('focus'));
    f.requests[0].resolve({ conversationId: idA, source: 'estimated', currentTokens: 500, maxTokens: 999999 });
    await settle();
    expect(f.requests[1].payload.modelName).toBe('Different model');
    expect(f.ring().title).not.toContain('999,999');
    f.requests[1].resolve({ conversationId: idA, source: 'estimated', currentTokens: 500, maxTokens: 42000, limitSource: 'configured' });
    await settle();
    expect(f.ring().title).toContain('42,000');
  });

  it('never treats arbitrary React UUIDs or last-used storage as the open conversation', async () => {
    const f = await fixture(composer, '/');
    const box = f.dom.window.document.querySelector('[data-testid="agent-input-box"]') as any;
    box.__reactFiberFixture = { memoizedProps: { toolId: idA, item: { id: idB } } };
    f.dom.window.localStorage.setItem(`antigravity-multi-conversation-layout-v3-${idA}`, idA);
    f.dom.window.dispatchEvent(new f.dom.window.Event('focus'));
    await settle();
    expect(f.requests).toHaveLength(1);
    expect(f.requests[0].payload.conversationId).toBeUndefined();
    expect(f.ring().title).toContain('could not be identified');
    f.requests[0].resolve({ conversationId: '', source: 'unavailable' });
    await settle();
    // The focus refresh was queued behind the initial request.
    f.requests.at(-1)!.resolve({ conversationId: '', source: 'unavailable' });
    await settle();
    f.ring().click();
    expect(f.requests.at(-1)!.payload).toMatchObject({ modelName: 'Exact model', discoverLimit: true });
    expect(f.requests.every((request) => request.payload.conversationId === undefined)).toBe(true);
  });

  it('uses named native composer conversation properties in multiple panes', async () => {
    const f = await fixture(composer + composer, '/');
    const boxes = [...f.dom.window.document.querySelectorAll('[data-testid="agent-input-box"]')] as any[];
    boxes[0].__reactFiberFixture = { memoizedProps: { conversationId: idA } };
    boxes[1].__reactFiberFixture = { memoizedProps: { cascadeId: idB } };
    f.dom.window.dispatchEvent(new f.dom.window.Event('focus'));
    f.requests[0].resolve({ conversationId: '', source: 'unavailable' });
    f.requests[1].resolve({ conversationId: '', source: 'unavailable' });
    await settle();
    expect(f.requests.slice(2).map((request) => request.payload.conversationId)).toEqual([idA, idB]);
    f.dom.window.dispatchEvent(new f.dom.window.Event('pagehide'));
    expect(f.dom.window.document.querySelector('[data-agy-context-ring]')).toBeNull();
  });

  it('locates the actual 2.23 Lexical composer and its sibling model toolbar after hydration', async () => {
    const f = await fixture('');
    f.dom.window.document.body.innerHTML = '<main><section><div class="relative w-full">' +
      '<div role="combobox" contenteditable="true" aria-label="Message input" data-lexical-editor="true"></div></div>' +
      '<div class="toolbar"><button data-testid="model-selector-trigger" aria-label="Select model, current: Exact model">' +
      '<span>Exact model</span></button></div></section></main>';
    await vi.waitFor(() => expect(f.requests).toHaveLength(1));
    expect(f.requests[0].payload).toMatchObject({ conversationId: idA, modelName: 'Exact model' });
    expect(f.ring().previousElementSibling?.getAttribute('data-testid')).toBe('model-selector-trigger');
    expect(f.ring().style.flex).toBe('0 0 auto');
  });

  it('creates one inline ring when native 2.23 marks both the editor and model toolbar no-focus-agent-input', async () => {
    const native = '<main><div class="no-focus-agent-input"><div data-testid="agent-input-box">' +
      '<div class="relative w-full"><div role="combobox" contenteditable="true" aria-label="Message input" data-lexical-editor="true"></div></div>' +
      '<div class="min-w-0 no-focus-agent-input"><div class="min-w-0">' +
      '<button data-testid="model-selector-trigger" aria-label="Select model, current: Exact model" class="flex"><span>Exact model</span></button>' +
      '</div></div></div></div></main>';
    const f = await fixture(native);
    expect(f.requests).toHaveLength(1);
    expect(f.requests[0].payload.conversationId).toBe(idA);
    expect(f.dom.window.document.querySelectorAll('[data-agy-context-ring]')).toHaveLength(1);
    expect(f.ring().parentElement?.hasAttribute('data-agy-context-toolbar')).toBe(true);
    expect(f.dom.window.getComputedStyle(f.ring().parentElement!).display).toBe('inline-flex');
    expect(f.dom.window.getComputedStyle(f.ring().parentElement!).alignItems).toBe('center');
    const input = f.dom.window.document.querySelector('[role="combobox"]') as any;
    input.__reactFiberFixture = { memoizedProps: { conversationId: idB } };
    f.dom.window.dispatchEvent(new f.dom.window.Event('focus'));
    f.requests[0].resolve({ conversationId: idA, source: 'estimated', currentTokens: 100 });
    await settle();
    expect(f.requests.at(-1)!.payload.conversationId).toBe(idB);
    expect(f.dom.window.document.querySelectorAll('[data-agy-context-ring]')).toHaveLength(1);
  });

  it('does not resurrect an old ring after a composer hides and remounts while IPC is pending', async () => {
    const f = await fixture();
    const box = f.dom.window.document.querySelector<HTMLElement>('[data-testid="agent-input-box"]')!;
    box.hidden = true;
    f.dom.window.dispatchEvent(new f.dom.window.Event('focus'));
    expect(f.ring()).toBeNull();
    box.hidden = false;
    f.dom.window.dispatchEvent(new f.dom.window.Event('focus'));
    expect(f.requests).toHaveLength(2);
    f.requests[1].resolve({ conversationId: idA, source: 'estimated', currentTokens: 200 });
    await settle();
    f.requests[0].resolve({ conversationId: idA, source: 'estimated', currentTokens: 90000 });
    await settle();
    expect(f.dom.window.document.querySelectorAll('[data-agy-context-ring]')).toHaveLength(1);
    expect(f.ring().title).toContain('~200 tokens');
    expect(f.ring().title).not.toContain('90,000');
  });
});

it('reports current conversation only to the LMUGPT iframe and clears ambiguous panes', async () => {
 const f=await fixture(composer+'<iframe src="plugin://lmugpt--panel-12345/"></iframe><iframe src="plugin://other--panel-23456/"></iframe>');
 const w=f.dom.window;const frames=w.document.querySelectorAll('iframe');const reply=vi.spyOn(frames[0].contentWindow!, 'postMessage');const other=vi.spyOn(frames[1].contentWindow!, 'postMessage');
 const probe=(source:any)=>w.dispatchEvent(new w.MessageEvent('message',{source,data:{type:'lmugpt:request-context'}}));
 probe(frames[1].contentWindow);expect(other).not.toHaveBeenCalled();probe(frames[0].contentWindow);expect(reply).toHaveBeenLastCalledWith({type:'lmugpt:context',conversationId:idA},'*');
 w.history.replaceState({},'',`/c/${idB}`);probe(frames[0].contentWindow);expect(reply).toHaveBeenLastCalledWith({type:'lmugpt:context',conversationId:idB},'*');
 w.document.body.insertAdjacentHTML('beforeend',composer);probe(frames[0].contentWindow);expect(reply).toHaveBeenLastCalledWith({type:'lmugpt:context',conversationId:null},'*');
});
