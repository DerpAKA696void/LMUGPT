"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/** Independent sandbox-safe preload; deployment appends this module beside the settings preload. */
// LMUGPT modification: subscription-model help popover; original context estimates remain available.
const electron_1 = require("electron");
window.addEventListener('DOMContentLoaded', () => {
    const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
    const composerSelector = '[data-testid="agent-input-box"], .no-focus-agent-input, ' +
        '[role="combobox"][contenteditable="true"][aria-label="Message input"]';
    const triggerSelector = '[data-testid="model-selector-trigger"], button[aria-label*="Select model" i], ' +
        'button[aria-label*="Choose model" i], button[aria-label*="Switch model" i]';
    const states = new Map();
    let help;
    let helpId = 0;
    const toolbarParents = new Set();
    const style = document.createElement('style');
    style.textContent = '[data-agy-context-toolbar]:has(> [data-agy-context-ring]){display:inline-flex!important;align-items:center;gap:2px;max-width:100%}' +
        '[data-agy-context-toolbar]>[data-testid="model-selector-trigger"]{min-width:0;flex:0 1 auto}';
    document.head.append(style);
    const limits = new Map();
    let stopped = false;
    let debounce;
    let customNames = [];
    let namesAt = 0;
    let namesPending = false;
    const visible = (element) => {
        for (let current = element; current; current = current.parentElement) {
            if (current.hidden || current.getAttribute('aria-hidden') === 'true')
                return false;
            const style = window.getComputedStyle(current);
            if (style.display === 'none' || style.visibility === 'hidden')
                return false;
        }
        return true;
    };
    const text = (element) => (element.textContent || '').replace(/[▾▲▼◂▸◀▶]/g, '').replace(/\s+/g, ' ').trim();
    const idFrom = (value) => typeof value === 'string' && uuid.test(value) ? value : undefined;
    let languagePreference = 'auto';
    let languagePending = false;
    let languageAt = 0;
    const translations = {
        modelHelp: ['Model help', '模型說明', '模型说明'], close: ['Close model help', '關閉模型說明', '关闭模型说明'],
        clickHelp: ['Click for model guidance, reasoning settings and context estimates.', '點擊查看模型用途、思考強度與上下文估算。', '点击查看模型用途、思考强度与上下文估算。'],
        source: ['Model positioning follows the account catalog. LMUGPT recommendations are editorial guidance, not performance rankings.', '模型定位依帳號清單整理；選用建議為 LMUGPT 編輯建議，不代表效能排名。', '模型定位按账号列表整理；选用建议为 LMUGPT 编辑建议，不代表性能排名。'],
        reasoningTitle: ['Reasoning and response speed', '思考強度與回應速度', '思考强度与响应速度'],
        reasoning: ['Adjust and save in top-right Plugins → LMUGPT. Changes apply to the next request for this model. More reasoning may increase time and usage without guaranteeing a better answer. Fast service can fall back to standard; check the actual tier in the panel.', '在右上角 Plugins → LMUGPT 調整並儲存；下一次該模型請求生效。較高思考強度可能增加時間與用量，不保證答案更好。快速服務也可能回退標準，請看面板的實際回報。', '在右上角 Plugins → LMUGPT 调整并保存；下一次该模型请求生效。较高思考强度可能增加时间与用量，不保证答案更好。快速服务也可能回退标准，请看面板的实际返回结果。'],
        contextTitle: ['Context and subscription usage', '上下文與訂閱用量', '上下文与订阅用量'],
        subscription: ['A context estimate is not your remaining ChatGPT allowance. Requests use your own authorized subscription; model availability and usage limits depend on your account.', '上下文估算不是 ChatGPT 訂閱剩餘額度。這裡使用你自己授權的訂閱；可用模型與用量限制以帳號為準。', '上下文估算不是 ChatGPT 订阅剩余额度。这里使用你自己授权的订阅；可用模型与用量限制以账号为准。'],
        count: ['Visible transcript: approximately {n} tokens', '可見對話約 {n} tokens', '可见对话约 {n} tokens'],
        unavailable: ['Visible transcript usage is unavailable', '目前無法估算可見對話用量', '目前无法估算可见对话用量'],
        limit: ['; context limit: {n} tokens ({source})', '；上下文上限 {n} tokens（{source}）', '；上下文上限 {n} tokens（{source}）'],
        noLimit: ['; context limit is not yet available', '；上下文上限尚未取得', '；上下文上限尚未取得'],
        configured: ['model configuration', '模型設定', '模型设置'], catalog: ['public catalog', '公開模型目錄', '公开模型目录'],
        estimate: ['. Estimates exclude hidden prompts, tool definitions and images; actual usage may be higher.', '。估算不含隱藏提示、工具定義與圖片，實際用量可能更高。', '。估算不含隐藏提示、工具定义与图片，实际用量可能更高。'],
        unknown: ['A GPT model authorized for your current ChatGPT account.', '使用目前 ChatGPT 帳號授權的 GPT 模型。', '使用当前 ChatGPT 账号授权的 GPT 模型。'],
        adviceUnknown: ['Start with a short, verifiable task; available capabilities depend on your account catalog.', '先用短小、可驗證的任務確認效果；可用能力以帳號模型清單為準。', '先用简短、可验证的任务确认效果；可用能力以账号模型列表为准。'],
        sol: ['A fast model for everyday coding and general work.', '快速的日常程式開發與一般工作模型。', '快速的日常编程与一般工作模型。'],
        astra: ['OpenAI describes this as its most capable and intuitive model.', 'OpenAI 定位為能力最強、使用最直覺的模型。', 'OpenAI 定位为能力最强、使用最直观的模型。'],
        terra: ['An efficient model for visual understanding and computer use.', '擅長視覺理解與電腦操作的高效率模型。', '擅长视觉理解与电脑操作的高效率模型。'],
        previousSol: ['A previous-generation model for coding and everyday work.', '前一代程式開發與一般工作模型。', '前一代编程与一般工作模型。'],
        previousAstra: ['A previous-generation model for complex coding and professional work.', '前一代複雜程式開發與專業工作模型。', '前一代复杂编程与专业工作模型。'],
        legacySol: ['An older model for coding and everyday work.', '較早版本的程式開發與一般工作模型。', '较早版本的编程与一般工作模型。'],
        luna: ['A fast model for simpler tasks.', '適合較簡單任務的快速模型。', '适合较简单任务的快速模型。'],
        legacyTerra: ['An older, balanced model for agentic coding.', '較早版本、兼顧能力與效率的代理程式開發模型。', '较早版本、兼顾能力与效率的智能体编程模型。'],
        legacyLuna: ['An older, fast model for simpler tasks.', '較早版本、適合簡單任務的快速模型。', '较早版本、适合简单任务的快速模型。'],
        adviceAstra: ['Suggested for architecture trade-offs, complex debugging and multiple constraints. Include tests and acceptance criteria.', '建議用於架構取捨、複雜除錯、多重約束；附上測試與驗收條件。', '建议用于架构取舍、复杂调试、多重约束；附上测试与验收条件。'],
        adviceVision: ['Suggested for screenshot analysis and interface planning. Provide clear images; computer actions still require Antigravity tools and permissions.', '建議用於截圖分析與介面操作規劃；提供清楚畫面，工具操作仍需 Antigravity 權限。', '建议用于截图分析与界面操作规划；提供清晰画面，工具操作仍需 Antigravity 权限。'],
        adviceLuna: ['Suggested for short questions, summaries and small code changes. Start with low reasoning effort.', '建議用於短問答、摘要與簡單改碼；可先從低思考強度開始。', '建议用于简短问答、摘要与简单改码；可先从低思考强度开始。'],
        adviceTerra: ['Suggested for multi-step coding. Provide a clear objective and repeatable acceptance checks.', '建議用於多步驟程式開發；提供明確目標與可重播的驗收方式。', '建议用于多步骤编程；提供明确目标与可重复的验收方式。'],
        adviceSol: ['Suggested for everyday coding, explanations and debugging. Include errors, examples and the expected result.', '建議用於日常開發、程式解說與一般除錯；提供錯誤訊息、範例和預期結果。', '建议用于日常开发、代码讲解与一般调试；提供错误信息、示例和预期结果。'],
    };
    function locale() {
        if (['en', 'zh-TW', 'zh-CN'].includes(languagePreference))
            return languagePreference;
        const languages = Array.from(navigator.languages || []).filter(Boolean);
        if (!languages.length)
            languages.push(document.documentElement.lang || 'en');
        for (const value of languages) {
            const language = value.toLowerCase().replace(/_/g, '-');
            if (/^zh(?:-|$)/.test(language)) {
                if (/^zh-hant(?:-|$)/.test(language))
                    return 'zh-TW';
                if (/^zh-hans(?:-|$)/.test(language))
                    return 'zh-CN';
                return /(?:^|-)(tw|hk|mo)(?:-|$)/.test(language) ? 'zh-TW' : 'zh-CN';
            }
            if (/^en(?:-|$)/.test(language))
                return 'en';
        }
        return 'en';
    }
    const t = (key) => translations[key][locale() === 'en' ? 0 : locale() === 'zh-TW' ? 1 : 2];
    async function refreshLanguage(force) {
        if (languagePending || (!force && Date.now() - languageAt < 3000))
            return;
        languagePending = true;
        languageAt = Date.now();
        try {
            const value = await electron_1.ipcRenderer.invoke('lmugpt:get-language');
            if (stopped)
                return;
            languagePreference = typeof value === 'string' && ['auto', 'en', 'zh-TW', 'zh-CN'].includes(value) ? value : 'auto';
        }
        catch {
            languagePreference = 'auto';
        }
        finally {
            languagePending = false;
            if (!stopped) {
                for (const state of states.values())
                    render(state);
                positionHelp();
            }
        }
    }
    function modelGuide(name) {
        if (!/ChatGPT\s*(?:訂閱|订阅|subscription)|models\/chatgpt-plan-/i.test(name))
            return undefined;
        const match = name.match(/gpt[- ](\d+(?:\.\d+)?)[- ](sol|astra|terra|luna)/i);
        if (!match)
            return { summary: t('unknown'), advice: t('adviceUnknown') };
        const slug = `gpt-${match[1]}-${match[2].toLowerCase()}`;
        const summaries = {
            'gpt-6.2-sol': 'sol', 'gpt-6.3-astra': 'astra', 'gpt-6.2-astra': 'previousAstra', 'gpt-6.1-terra': 'terra', 'gpt-6.1-sol': 'previousSol',
            'gpt-6-astra': 'previousAstra', 'gpt-6-sol': 'legacySol', 'gpt-6-luna': 'luna', 'gpt-5.6-sol': 'legacySol',
            'gpt-5.6-terra': 'legacyTerra', 'gpt-5.6-luna': 'legacyLuna',
        };
        const advice = match[2].toLowerCase() === 'astra' ? 'adviceAstra' : slug === 'gpt-6.1-terra' ? 'adviceVision'
            : match[2].toLowerCase() === 'luna' ? 'adviceLuna' : match[2].toLowerCase() === 'terra' ? 'adviceTerra' : 'adviceSol';
        return { summary: t(summaries[slug] || 'unknown'), advice: t(advice) };
    }
    function closeHelp(restoreFocus = false) {
        if (!help)
            return;
        const previous = help;
        help = undefined;
        previous.panel.remove();
        previous.state.ring.setAttribute('aria-expanded', 'false');
        previous.state.ring.removeAttribute('aria-controls');
        if (restoreFocus && previous.state.ring.isConnected)
            previous.state.ring.focus();
    }
    function helpContext(state) {
        const { usage } = state;
        const count = usage?.source === 'estimated' && typeof usage.currentTokens === 'number' && Number.isFinite(usage.currentTokens)
            ? t('count').replace('{n}', usage.currentTokens.toLocaleString(locale())) : t('unavailable');
        const limit = usage?.maxTokens ? t('limit').replace('{n}', usage.maxTokens.toLocaleString(locale())).replace('{source}', t(usage.limitSource === 'configured' ? 'configured' : 'catalog')) : t('noLimit');
        return count + limit + t('estimate');
    }
    function positionHelp() {
        if (!help)
            return;
        // Constrain to the visible viewport before measuring, including browser zoom/keyboard resize.
        const viewport = window.visualViewport;
        const width = Math.min(window.innerWidth, viewport?.width || window.innerWidth);
        const height = Math.min(window.innerHeight, viewport?.height || window.innerHeight);
        const left = (viewport?.offsetLeft || 0) + 12;
        const top = (viewport?.offsetTop || 0) + 12;
        help.panel.style.maxWidth = `${Math.max(0, width - 24)}px`;
        help.panel.style.maxHeight = `${Math.max(0, Math.min(520, height - 24))}px`;
        const rect = help.state.ring.getBoundingClientRect();
        const panelRect = help.panel.getBoundingClientRect();
        const desiredTop = rect.top - panelRect.height - 8 >= top ? rect.top - panelRect.height - 8 : rect.bottom + 8;
        help.panel.style.left = `${Math.max(left, Math.min(rect.right - panelRect.width, left + width - 24 - panelRect.width))}px`;
        help.panel.style.top = `${Math.max(top, Math.min(desiredTop, top + height - 24 - panelRect.height))}px`;
    }
    function showHelp(state) {
        if (help?.state === state) {
            closeHelp(true);
            return;
        }
        closeHelp();
        const guide = modelGuide(state.target.modelName);
        if (!guide)
            return;
        const panel = document.createElement('section');
        panel.dataset.lmugptModelHelp = '';
        panel.id = `lmugpt-model-help-${++helpId}`;
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', `${state.target.modelName} ${t('modelHelp')}`);
        panel.style.cssText = 'position:fixed;z-index:2147483000;box-sizing:border-box;width:380px;max-width:calc(100vw - 24px);max-height:min(520px,calc(100vh - 24px));overflow:auto;overscroll-behavior:contain;padding:16px;background:#171a22;color:#e9edf7;border:1px solid #3c465b;border-radius:16px;box-shadow:0 16px 60px #0009;font:14px/1.55 system-ui,sans-serif;text-align:left;';
        const header = document.createElement('div');
        header.style.cssText = 'position:sticky;top:0;z-index:1;background:#171a22;display:flex;align-items:start;gap:12px;justify-content:space-between;padding-bottom:8px';
        const title = document.createElement('strong');
        title.textContent = state.target.modelName;
        title.style.cssText = 'font-size:16px;color:#d6e0ff';
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '×';
        close.setAttribute('aria-label', t('close'));
        close.style.cssText = 'border:1px solid #46516a;border-radius:8px;background:#252b39;color:#e9edf7;font-size:20px;line-height:24px;width:30px;cursor:pointer;flex:none';
        close.addEventListener('click', () => closeHelp(true));
        header.append(title, close);
        panel.append(header);
        const paragraph = (content, muted = false) => { const p = document.createElement('p'); p.textContent = content; p.style.cssText = `margin:12px 0 0;color:${muted ? '#a5afc3' : '#e0e5ef'}`; panel.append(p); return p; };
        const summary = paragraph(guide.summary);
        const advice = paragraph(guide.advice);
        const source = paragraph(t('source'), true);
        const section = (label, content) => { const h = document.createElement('h3'); h.textContent = label; h.style.cssText = 'margin:18px 0 0;padding-top:14px;border-top:1px solid #303849;font-size:13px;color:#a9bbf4'; panel.append(h); return { heading: h, content: paragraph(content, true) }; };
        const reasoning = section(t('reasoningTitle'), t('reasoning'));
        const contextSection = section(t('contextTitle'), helpContext(state));
        const context = contextSection.content;
        const subscription = paragraph(t('subscription'), true);
        const update = () => {
            const currentGuide = modelGuide(state.target.modelName);
            if (!currentGuide)
                return;
            const setText = (node, value) => { if (node.textContent !== value)
                node.textContent = value; };
            panel.lang = locale();
            panel.setAttribute('aria-label', `${state.target.modelName} ${t('modelHelp')}`);
            close.setAttribute('aria-label', t('close'));
            setText(summary, currentGuide.summary);
            setText(advice, currentGuide.advice);
            setText(source, t('source'));
            setText(reasoning.heading, t('reasoningTitle'));
            setText(reasoning.content, t('reasoning'));
            setText(contextSection.heading, t('contextTitle'));
            setText(context, helpContext(state));
            setText(subscription, t('subscription'));
        };
        help = { state, panel, context, key: state.target.key, update };
        update();
        document.body.append(panel);
        state.ring.setAttribute('aria-expanded', 'true');
        state.ring.setAttribute('aria-controls', panel.id);
        positionHelp();
        close.focus();
    }
    const composers = () => {
        // Native 2.23 also puts .no-focus-agent-input on the model toolbar itself.
        // A composer must contain an editor; a styling class alone is not an editor.
        const editorSelector = 'textarea, [role="combobox"][contenteditable="true"]';
        const candidates = Array.from(document.querySelectorAll(composerSelector))
            .filter((candidate) => visible(candidate) && (candidate.matches(editorSelector) || candidate.querySelector(editorSelector)));
        return candidates
            .filter((candidate) => !candidates.some((other) => other !== candidate && candidate.contains(other)))
            .sort((a, b) => Number(b.matches(editorSelector)) - Number(a.matches(editorSelector)));
    };
    function conversationIdentity(element) {
        for (const attr of ['data-conversation-id', 'data-cascade-id']) {
            const id = idFrom(element.getAttribute(attr));
            if (id)
                return id;
        }
        // Only named conversation properties are identities. Never accept arbitrary React UUIDs,
        // message IDs, tool IDs, storage entries, or the most recently modified conversation.
        try {
            const key = Object.keys(element).find((name) => name.startsWith('__reactFiber') || name.startsWith('__reactInternalInstance'));
            let fiber = key ? element[key] : undefined;
            for (let depth = 0; fiber && depth < 80; depth++, fiber = fiber.return) {
                const props = fiber.memoizedProps;
                if (!props || typeof props !== 'object')
                    continue;
                for (const value of [
                    props.conversationId, props.cascadeId, props.activeConversationId, props.currentConversationId,
                    props.conversation?.id, props.cascade?.id,
                ]) {
                    const id = idFrom(value);
                    if (id)
                        return id;
                }
            }
        }
        catch {
            /* Unknown React layout: leave identity unavailable. */
        }
        return undefined;
    }
    function readTarget(composer) {
        if (!composer.isConnected || !visible(composer))
            return undefined;
        let scope = composer;
        let trigger = scope.querySelector(triggerSelector);
        // Standalone 2.23 uses a Lexical contenteditable. Its model toolbar is a sibling,
        // so stop at the closest container with one model control instead of searching the page.
        if (composer.matches('[data-lexical-editor], [contenteditable="true"]')) {
            for (let depth = 0; !trigger && depth < 6 && scope.parentElement && scope.parentElement !== document.body; depth++) {
                scope = scope.parentElement;
                const controls = Array.from(scope.querySelectorAll(triggerSelector)).filter(visible);
                if (controls.length > 1)
                    break;
                if (controls.length === 1)
                    trigger = controls[0];
            }
        }
        if (!trigger) {
            trigger = Array.from(scope.querySelectorAll('button, [role="button"]')).find((button) => {
                if (button.hasAttribute('data-agy-context-ring') || !visible(button))
                    return false;
                const name = text(button);
                if (!name || name.length > 120 || /attach|add context|mention|send|submit/i.test(button.getAttribute('aria-label') || ''))
                    return false;
                return customNames.includes(name.toLowerCase()) ||
                    (/\b(gemini|claude|sonnet|opus|haiku|gpt|deepseek|qwen|llama|mistral)\b/i.test(name) &&
                        !!button.querySelector('svg, .codicon-chevron-down'));
            });
        }
        if (!trigger || !visible(trigger))
            return undefined;
        const modelName = text(trigger);
        if (!modelName)
            return undefined;
        let conversationId = conversationIdentity(composer) || conversationIdentity(trigger);
        const panel = composer.closest('[data-testid="conversation-view"], [data-testid="cascade-view"], [data-conversation-id], [data-cascade-id]');
        if (!conversationId && panel)
            conversationId = conversationIdentity(panel);
        // A route identifies only the sole composer; multi-pane/subagent views need their own IDs.
        if (!conversationId && composers().length === 1) {
            const route = `${window.location.pathname} ${window.location.hash}`;
            conversationId = idFrom(route.match(/(?:\/c\/|\/conversation\/)([a-f0-9-]{36})(?:[/?#\s]|$)/i)?.[1]);
        }
        return { trigger, modelName, conversationId, key: `${conversationId || ''}\n${modelName}` };
    }
    // The auxiliary panel can remain mounted across conversation switches. Answer its
    // context probe from visible composers, never from the last completed request.
    const panelContext = (event) => {
        if (event.data?.type !== 'lmugpt:request-context')
            return;
        const frame = Array.from(document.querySelectorAll('iframe')).find(frame => {
            if (frame.contentWindow !== event.source)
                return false;
            try {
                const url = new URL(frame.src);
                return url.protocol === 'plugin:' && /(^|--)lmugpt(--|-\d+$)/.test(url.hostname);
            }
            catch {
                return false;
            }
        });
        if (!frame?.contentWindow)
            return;
        const candidates = composers().map(composer => ({ composer, target: readTarget(composer) })).filter(item => item.target);
        const focused = candidates.filter(item => item.composer.contains(document.activeElement));
        const choices = focused.length === 1 ? focused : candidates;
        const ids = new Set(choices.map(item => item.target?.conversationId));
        const conversationId = ids.size === 1 ? [...ids][0] || null : null;
        // Bound to the requesting, allowlisted iframe; payload contains only a UUID.
        frame.contentWindow.postMessage({ type: 'lmugpt:context', conversationId }, '*');
    };
    window.addEventListener('message', panelContext);
    function render(state) {
        const { usage, target, ring } = state;
        const limit = usage?.maxTokens;
        const estimated = usage?.source === 'estimated' && typeof usage.currentTokens === 'number' && Number.isFinite(usage.currentTokens);
        const count = estimated ? usage.currentTokens : 0;
        let description = estimated
            ? `Visible transcript estimate: ~${count.toLocaleString('en-US')} tokens`
            : 'Context usage unavailable';
        if (limit)
            description += ` / ${limit.toLocaleString('en-US')} context limit (${usage?.limitSource === 'configured' ? 'configured' : 'public catalog'})`;
        description += '. Hidden prompts, tool definitions and images are not included; actual usage can be higher.';
        if (!target.conversationId)
            description += ' The open conversation could not be identified.';
        if (!limit)
            description += ' Click to look up the model limit in the public catalog.';
        const guide = modelGuide(target.modelName);
        ring.dataset.contextDescription = description;
        if (help?.state === state) {
            if (help.key !== target.key || !guide)
                closeHelp();
            else
                help.update();
        }
        if (guide) {
            ring.setAttribute('aria-haspopup', 'dialog');
            if (!ring.hasAttribute('aria-expanded'))
                ring.setAttribute('aria-expanded', 'false');
            description = `${target.modelName}: ${guide.summary} ${t('clickHelp')}\n${helpContext(state)}`;
        }
        else {
            ring.removeAttribute('aria-haspopup');
            ring.removeAttribute('aria-expanded');
            ring.removeAttribute('aria-controls');
        }
        if (ring.title !== description) {
            ring.title = description;
            ring.setAttribute('aria-label', description);
        }
        // This is visibly marked as an estimate; no fabricated measured percentage or safe/unsafe color.
        const fraction = estimated && limit ? Math.max(0, Math.min(1, count / limit)) : 0;
        const svg = `<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" opacity=".25" stroke-width="2"/><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="44" stroke-dashoffset="${(44 * (1 - fraction)).toFixed(2)}"/><text x="10" y="14" text-anchor="middle" font-size="12" fill="currentColor">${estimated ? '~' : '?'}</text></svg>`;
        if (ring.innerHTML !== svg)
            ring.innerHTML = svg;
        const parent = target.trigger.parentElement;
        if (parent) {
            if (!parent.hasAttribute('data-agy-context-toolbar'))
                parent.setAttribute('data-agy-context-toolbar', '');
            toolbarParents.add(parent);
        }
        if (target.trigger.nextElementSibling !== ring)
            target.trigger.insertAdjacentElement('afterend', ring);
    }
    async function request(state, force = false) {
        if (stopped || states.get(state.composer) !== state)
            return;
        if (state.inFlight) {
            if (force)
                state.queued = true;
            return;
        }
        if (!force && Date.now() - state.lastRequest < 3000)
            return;
        const requested = state.target;
        const discoverLimit = state.discover;
        state.discover = false;
        state.inFlight = true;
        state.lastRequest = Date.now();
        try {
            const usage = await electron_1.ipcRenderer.invoke('storage:get-chat-context-usage', {
                conversationId: requested.conversationId,
                modelName: requested.modelName,
                discoverLimit,
            });
            const current = readTarget(state.composer);
            if (stopped || !current || states.get(state.composer) !== state)
                return;
            if (current.key !== requested.key) {
                state.target = current;
                state.usage = undefined;
                state.lastRequest = 0;
                state.queued = true;
                render(state);
                return;
            }
            if (usage.conversationId && usage.conversationId !== requested.conversationId)
                return;
            state.target = current;
            if (typeof usage.maxTokens === 'number' && Number.isSafeInteger(usage.maxTokens) && usage.maxTokens > 0) {
                if (usage.limitSource === 'public-catalog')
                    limits.set(requested.modelName, { maxTokens: usage.maxTokens, limitSource: usage.limitSource, expires: Date.now() + 300000 });
            }
            else {
                const cached = limits.get(requested.modelName);
                if (cached && Date.now() < cached.expires)
                    Object.assign(usage, { maxTokens: cached.maxTokens, limitSource: cached.limitSource });
            }
            state.usage = usage;
            render(state);
        }
        catch {
            const current = readTarget(state.composer);
            if (states.get(state.composer) === state && current && current.key === requested.key) {
                state.usage = undefined;
                render(state);
            }
        }
        finally {
            state.inFlight = false;
            if (state.queued && !stopped && states.get(state.composer) === state) {
                state.queued = false;
                void request(state, true);
            }
        }
    }
    function refresh(force = false) {
        if (stopped)
            return;
        void refreshLanguage(force);
        if (!namesPending && Date.now() - namesAt > 30000) {
            namesAt = Date.now();
            namesPending = true;
            void electron_1.ipcRenderer.invoke('storage:get-custom-models').then((models) => {
                customNames = Array.isArray(models) ? models.flatMap((model) => [model.displayName, model.name])
                    .filter((name) => typeof name === 'string').map((name) => name.toLowerCase()) : [];
                schedule();
            }).catch(() => { }).finally(() => { namesPending = false; });
        }
        // One trigger owns one ring, even if future native DOM changes provide
        // several plausible composer containers for the same model control.
        const targets = new Map();
        const triggers = new Set();
        for (const composer of composers()) {
            const target = readTarget(composer);
            if (target && !triggers.has(target.trigger)) {
                targets.set(composer, target);
                triggers.add(target.trigger);
            }
        }
        for (const [composer, state] of states) {
            if (!targets.has(composer)) {
                if (help?.state === state)
                    closeHelp();
                state.ring.remove();
                states.delete(composer);
            }
        }
        for (const [composer, target] of targets) {
            let state = states.get(composer);
            let changed = false;
            if (!state) {
                const ring = document.createElement('button');
                ring.type = 'button';
                ring.dataset.agyContextRing = '';
                ring.className = 'agy-context-usage';
                ring.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;flex:none;background:transparent;border:0;color:inherit;opacity:.75;padding:3px;cursor:help;';
                state = { composer, target, ring, inFlight: false, queued: false, discover: false, lastRequest: 0 };
                const ownState = state;
                ring.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (modelGuide(ownState.target.modelName))
                        showHelp(ownState);
                    ownState.discover = !ownState.usage?.maxTokens;
                    void request(ownState, true);
                });
                ring.addEventListener('mousedown', (event) => event.stopPropagation());
                states.set(composer, state);
                changed = true;
            }
            else if (state.target.key !== target.key) {
                state.usage = undefined;
                state.lastRequest = 0;
                changed = true;
            }
            state.target = target;
            render(state);
            void request(state, force || changed);
        }
    }
    function schedule() {
        if (stopped || debounce)
            return;
        debounce = setTimeout(() => { debounce = undefined; refresh(); }, 100);
    }
    const observer = new MutationObserver((records) => {
        if (records.some((record) => !(record.target instanceof Element && record.target.closest('[data-agy-context-ring], [data-lmugpt-model-help]'))))
            schedule();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ['class', 'hidden', 'aria-hidden', 'data-conversation-id', 'data-cascade-id'] });
    const focus = () => refresh(true);
    const route = () => refresh(true);
    window.addEventListener('focus', focus);
    window.addEventListener('popstate', route);
    window.addEventListener('hashchange', route);
    window.addEventListener('languagechange', focus);
    const dismissHelp = (event) => { if (help && event.target instanceof Node && !help.panel.contains(event.target) && !help.state.ring.contains(event.target))
        closeHelp(); };
    const helpKeyboard = (event) => { if (event.key === 'Escape' && help) {
        event.preventDefault();
        event.stopPropagation();
        closeHelp(true);
    } };
    document.addEventListener('mousedown', dismissHelp);
    document.addEventListener('keydown', helpKeyboard, true);
    window.addEventListener('resize', positionHelp);
    window.addEventListener('scroll', positionHelp, true);
    window.visualViewport?.addEventListener('resize', positionHelp);
    window.visualViewport?.addEventListener('scroll', positionHelp);
    // Polling also catches transcript appends with no renderer DOM change and missed SPA route events.
    const poll = setInterval(() => refresh(), 5000);
    window.addEventListener('pagehide', () => {
        stopped = true;
        window.removeEventListener('message', panelContext);
        observer.disconnect();
        if (debounce)
            clearTimeout(debounce);
        clearInterval(poll);
        window.removeEventListener('focus', focus);
        window.removeEventListener('popstate', route);
        window.removeEventListener('hashchange', route);
        window.removeEventListener('languagechange', focus);
        document.removeEventListener('mousedown', dismissHelp);
        document.removeEventListener('keydown', helpKeyboard, true);
        window.removeEventListener('resize', positionHelp);
        window.removeEventListener('scroll', positionHelp, true);
        window.visualViewport?.removeEventListener('resize', positionHelp);
        window.visualViewport?.removeEventListener('scroll', positionHelp);
        closeHelp();
        for (const state of states.values())
            state.ring.remove();
        states.clear();
        for (const parent of toolbarParents)
            parent.removeAttribute('data-agy-context-toolbar');
        toolbarParents.clear();
        style.remove();
    }, { once: true });
    refresh();
});
//# sourceMappingURL=contextUsagePreload.js.map