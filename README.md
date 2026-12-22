# Let me use GPT (LMUGPT)

Do you also want to be able to use GPT anytime?
Use your account-authorized GPT models in the standalone Antigravity desktop app, with ChatGPT subscription authorization, model guidance, and per-model reasoning controls.

**Windows x64 · tested with Antigravity 2.37.0 · experimental independent integration.**

**macOS preview (0.7.0-beta.3):** [Apple Silicon / arm64](https://github.com/DerpAKA696void/LMUGPT/releases/download/v0.7.0-beta.3/LMUGPT-macOS-arm64-0.7.0-beta.3.zip) · [Intel / x64](https://github.com/DerpAKA696void/LMUGPT/releases/download/v0.7.0-beta.3/LMUGPT-macOS-x64-0.7.0-beta.3.zip) · [Instructions and validation limits](https://github.com/DerpAKA696void/LMUGPT/blob/v0.7.0-beta.3/MACOS.md). Requires macOS 14+. Creates a separate Antigravity LMUGPT copy and stores authorization in Keychain. Ad-hoc signed, not Apple-notarized; end-user Antigravity/ChatGPT sign-in still needs validation. Windows stable is 0.6.12.

## Windows 0.6.12

The GPT picker falls back to saved models if the Google catalog fails or exceeds four seconds. With an enabled LMUGPT route, temporary loadCodeAssist and listExperiments failures can return empty metadata. Google features may be limited until the next successful refresh. Generation and quota responses are unchanged.

Repeated large read_file results with identical arguments and text within one request now reference the earlier full result. Set LMUGPT_DEDUP_READS=0 before starting the bridge to disable this. Diagnostics report deduplicatedReads and savedReadBytes (raw text bytes, not billed tokens).

## Windows 0.6.11

The installer recognizes the optional HTTP port argument introduced in Antigravity Desktop 2.40.0 and retains the 2.39.0 startup layout. Installation was also tested on 2.40.1 and 2.41.3. After an Antigravity update, rerun the installer to reapply the integration.

## Swarm safeguards in Windows 0.6.10

After three consecutive batches of built-in Swarm guide reads following worker creation, LMUGPT adds a short reminder to reuse the guides. The diagnostic field `skillReadStreak` counts these batches.

After two consecutive empty replies for an identical request in the same conversation within a minute, LMUGPT pauses that request for 60 seconds (HTTP 422, `EMPTY_RETRY_PAUSED`). Change the message or wait a minute to retry. This check keeps a bounded set of request fingerprints in memory. Changing the request, model settings or conversation can bypass the pause. Restarting the bridge clears it.

## GPT-6.3-Astra

Refresh your account models and sync the native menu, then select GPT-6.3-Astra in the composer. Reasoning levels, including Persistent when available, come from the account catalog. This build also excludes unsupported binary tool attachments from the OpenAI context estimate. Extract PDF text or render selected pages for the model to read.

## Account eligibility

ChatGPT plan usage currently requires an **eligible ChatGPT Plus or Pro account**, according to [OpenAI’s SIWC requirements](https://developers.openai.com/siwc/quickstart). Installing LMUGPT does not add subscription allowance or override workspace restrictions. If the OpenAI consent page says the workspace/plan cannot grant the required permissions, shows Upgrade and disables Continue, check the selected account and workspace. Use your existing eligible subscription account; reinstalling LMUGPT does not change account eligibility. `AUTH_DECLINED / access_denied` means authorization was not granted and does not, by itself, distinguish cancellation from an account/workspace restriction.

**繁體中文：** 目前需要符合資格的 ChatGPT Plus／Pro 帳號。若官方授權頁顯示無法使用目前工作區與方案、只能升級且無法繼續，請核對登入帳號與工作區，或改用已有訂閱的帳號。插件不會提供額外訂閱額度，也不能開通受限制的權限。

## Download and install

Download the [Windows x64 installer](https://github.com/DerpAKA696void/LMUGPT/releases/download/v0.6.12/LMUGPT-Setup-0.6.12.exe) from [GitHub Releases](https://github.com/DerpAKA696void/LMUGPT/releases/latest). Source archives and SHA256 checksums are available on the same release page. The Customizations Marketplace listing is not yet approved. Save your Antigravity work before running the installer. Node.js is included. The installer checks compatibility and backs up the model integration. The executable is currently unsigned.

Open **top-right menu → Plugins → LMUGPT**. Authorize your own ChatGPT account in the OpenAI login page, refresh models, and synchronize them into Antigravity. Choose a model labelled ChatGPT 訂閱 in the conversation model picker.

The repository root is an Antigravity plugin. A plugin-only installation requires Node.js on PATH; it displays an onboarding panel until the Windows runtime is installed. The Windows installer bundles Node.js and performs the separate native-model integration after checking compatibility. Marketplace review is a separate process; this repository does not claim official listing or endorsement.

## Uninstall / 解除安裝 (0.6.1)

Save your work and fully exit Antigravity. Open **Windows Settings → Apps → Installed apps → Let me use GPT (LMUGPT) → Uninstall**. You can also run [LMUGPT-Uninstall-0.6.12.exe](https://github.com/DerpAKA696void/LMUGPT/releases/download/v0.6.12/LMUGPT-Uninstall-0.6.12.exe) directly, including for an existing installer-based 0.6.0 installation. Review the two options, then click Uninstall. The interface follows Windows display language (English, Traditional Chinese or Simplified Chinese).

The uninstaller removes LMUGPT's runtime, panel, Start menu shortcut and `models/chatgpt-plan-*` model entries. Local sign-in, settings and diagnostics are **retained by default** for reinstallation. Check the explicit data-deletion option to delete them permanently. This removes local credentials; it does not revoke account authorization on OpenAI's servers.

Native integration is restored only when requested, not shared with other model entries/plugins, and the upstream restore verifies the current files and backup. Shared native integration and its backup remain in place to protect other plugins. An incompatible restore stops with an error; you may retry with restoration unchecked to remove LMUGPT while retaining the integration. Unexpected paths, links/junctions and malformed model configurations stop removal. Plugin-only installs without the Windows installation record are not supported by this uninstaller.

**繁體中文：** 先儲存工作並完全退出 Antigravity，再到 **Windows 設定 → 應用程式 → 已安裝的應用程式 → Let me use GPT (LMUGPT) → 解除安裝**。預設保留本機登入、設定與診斷紀錄；勾選「同時刪除」才會永久移除。其他插件及其模型會保留，共用的原生模型整合也會保留。

## Windows installer fix (0.6.2)

If 0.6.1 fails with `PSSecurityException`, `UnauthorizedAccess` or `about_Execution_Policies` before installation begins, download the 0.6.2 setup EXE and run it again using your normal Windows account. No prior uninstall is needed for that early failure.

Setup and uninstall now use an explicit child-process execution policy for their bundled scripts, without changing CurrentUser or LocalMachine policy. Organization-enforced Group Policy still takes precedence. The launcher initializes UTF-8 before loading scripts, so early failures remain readable, and preserves failure exit codes. Windows PowerShell builds its own module search path to avoid inheriting incompatible PowerShell 7 paths. Do not disable your organization's policies to install this integration.

## Sign-in diagnostics (0.6.3)

Repeated sign-in attempts are tracked separately (maximum 8, 10-minute lifetime). An old or unknown callback cannot erase another pending attempt. Callbacks are consumed once. OAuth errors now include an allowlisted `authReason`, optional upstream HTTP status and recognized OAuth error code; tokens, authorization codes, state, PKCE values and upstream descriptions are never returned as diagnostics. Signature, issuer, audience, nonce, subject and expiry validation remain enforced.

If sign-in fails, start again from the panel and share only `authReason`, `upstreamStatus` and `oauthCode`, if present. Do not share the callback URL. `STATE_MISSING` means no matching attempt remains, `STATE_EXPIRED` means the 10-minute window elapsed, and `TOKEN_EXPIRED` asks you to check your computer's date/time. The original generic `AUTHORIZATION_FAILED` alone is insufficient to identify the cause.

## Invalid-grant recovery (0.6.4)

When authorization-code exchange returns HTTP 400 `invalid_grant`, the callback starts one fresh OpenAI authorization using the issued client ID retained from that attempt. The old code is discarded; state, nonce and PKCE are regenerated, and the selected-account binding and exact callback URI are preserved. This follows [OpenAI's registration/sign-in recovery guidance](https://developers.openai.com/siwc/token-sharing-open-source/sign-in#3-handle-the-callback-and-exchange-the-code).

Recovery is bounded to one automatic restart. A second rejection returns `TOKEN_RETRY_EXHAUSTED` without replacing existing credentials or creating another redirect loop. The client ID alone is never treated as a successful sign-in. All identity and scope checks still apply. Callback redirects use no-store and no-referrer headers.

## 模型與思考強度

選取模型後會顯示帳號清單提供的定位、以及本插件整理的使用情境建議。這些建議不是模型效能排名。

思考強度會送入 Responses API 的 reasoning.effort；從帳號清單取得可用級別，並套用到下一次該模型請求。較高強度可能增加推理時間與用量，不保證答案更好。日常任務先從低或中等開始；多重約束與難題再逐步提高。

快速選項會請求 priority 服務，但服務可能回退 default。UI 顯示服務實際回報；測試中曾發生回退，不能保證加速。

## Comparing models and Swarm workloads

Verify the desktop dispatch before comparing speed: save the LMUGPT preference, synchronize the native model menu, select the matching `ChatGPT subscription` model in the Antigravity composer, and send a short marker task. Match its time and model to the Bridge request history; when available, join the Bridge `parentId` with the native proxy diagnostic request ID. A model selected only inside the LMUGPT settings panel does not select the conversation model. A direct Bridge test or a simulated tool chain must not be reported as a desktop Swarm run.

For a bounded comparison, give each model a fresh copy of the same small project, identical acceptance checks and the same allowed tools. Start with **low effort and standard service tier** where the account catalog supports them; record the effective requested and service-reported settings, and label unsupported/mismatched settings instead of treating them as equivalent. Record completion time, first usable output, correctness, failures and measured input/output/cache/reasoning tokens. Repeat before drawing rankings; one run is only a sample. A lower token count is not a known percentage of subscription allowance, and cached/reasoning counts are subsets rather than extra tokens.

Use one agent as the baseline for small tasks. Compare Swarm separately with at most **two workers** on independent subtasks, explicit handoff results and a coordinator acceptance check. Save the visible agent messages and tool outcomes for that synthetic project, with timestamps, model and request IDs; exclude credentials, unrelated conversations and private project files. Collaboration overhead and repeated context can increase time or token use, so compare total requests and tokens as well as wall time. These practices make results reviewable; they do not promise general speed or allowance savings.

**繁體中文：** 先確認真正從 Antigravity 對話框派送到所選模型，再比較相同專案與驗收條件。可支援時以低思考強度、標準速度作為起點，記錄實際設定與用量。小任務先測單代理；Swarm 另測最多兩個工作代理，保留此測試專案的可見交流與工具結果。單次結果不能推論普遍快慢，也不能將 token 直接換算為訂閱額度節省比例。

## Privacy and compatibility

OAuth uses the public OpenAI SIWC flow and Responses endpoint. Each user signs in separately. Credentials are encrypted with Windows DPAPI for the current Windows account. No account token, API key, conversation, or personal model catalog is included in this repository or releases.

The service listens on 127.0.0.1:57334, checks Host and Origin, and requires a local secret for control and inference APIs. State remains under %LOCALAPPDATA%/AntigravityGptBridge for upgrade compatibility. Model prompts are sent to OpenAI for inference. This does not pool or transfer subscriptions between users.

Antigravity updates may require reinstalling the integration. Supported models and allowance depend on the signed-in account. Full multi-step tool workflows and every model have not been exhaustively verified.

## Development

App source: app/. Plugin entry: sidecars/panel/. Run `npm test --prefix app`. For a local Windows bridge run `node app/server.mjs`; installation is required for native model integration. Build instructions are in BUILD.md.

Version 0.6.5 passes 50 bridge, authorization, panel, language, usage and reliability regression tests. The earlier native context-help and language IPC suite passed 34 tests. The previous integration smoke test in Antigravity returned BRIDGE_NATIVE_OK using GPT-6.2-Sol with medium effort. A 0.4 panel test returned BRIDGE_OK and the service explicitly reported medium effort, matching the requested setting. These historical smoke checks verify request routing and service acknowledgment.

The [December 3 native desktop comparison](benchmarks/native-20261203/report.md) records Luna, Sol and Astra on the same small coding task, plus a real two-worker Swarm with visible exchanges. The measured runtime was Bridge 0.6.0 on Antigravity 2.37.0; it is baseline evidence, not a before/after speed claim for 0.6.5. One sample per model is not a general ranking.

## Usage and upstream failures 0.6.5

Terminal usage is retained when the upstream response completes, fails or is incomplete. Streaming and non-streaming compatibility responses preserve reported cache and reasoning counters without counting those subsets twice. Unknown counters remain unknown. Error bodies are limited to 16 KiB and 1.5 seconds; a stalled body cancellation cannot hold up error reporting. Recognized upstream codes and safe request IDs are retained without provider messages, prompts or credentials. Catalog and inference rejections preserve 401/403/429/503 outcomes. These changes add no automatic inference retries and do not establish faster model generation or a percentage reduction in subscription use.

## Credits

Native model integration is based on [vahapogut/antigravity-add-model](https://github.com/vahapogut/antigravity-add-model), commit 0c5a9620f4bb04c2a9febcfdca881a632014659e, with LMUGPT model-help changes. Its Apache-2.0 license is preserved under app/vendor. Node.js and package licenses accompany installer bundles. LMUGPT original code is MIT licensed.

References: [OpenAI SIWC](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference), [Antigravity plugins](https://antigravity.google/docs/plugins), [Marketplace submission](https://antigravity.google/docs/build-plugins/).

## Panel 0.4

The compact panel separates model settings from request diagnostics. Unsaved changes remain per-model while switching within the page; they are not kept after reload. Question-mark help supports click and keyboard use. The native composer question mark shows a model-specific guide for subscription models while preserving context estimates.

The 0.4 web panel was checked at desktop and 390-pixel viewport widths without horizontal overflow. Model switching preserved unsaved drafts, restoring settings worked, and question-mark help opened with Enter and closed with Escape.

## Languages 0.5

The panel and native model-help popup support English, Traditional Chinese, and Simplified Chinese. Automatic mode follows the browser/system language preferences and falls back to English when none is supported. Script tags take precedence over regions: zh-Hant uses Traditional Chinese, zh-Hans uses Simplified Chinese; Taiwan, Hong Kong, and Macao use Traditional, while mainland China, Singapore, and plain zh use Simplified.

The panel follows browser/system language automatically, with no language selector. Existing manual preferences migrate to automatic mode when the panel opens; changing languages preserves model drafts and does not alter inference settings. New model-picker labels use the chosen language the next time you synchronize models. Unknown model descriptions are retained from the account catalog. Installer headings follow Windows display language; technical installation logs remain in their original language.

## Plugin validation

Antigravity CLI strict plugin validation passed for version 0.6.0: one sidecar, no validation errors or warnings. This checks plugin structure, not Marketplace approval or native model integration compatibility.

## Reliability 0.6

Synchronization preserves timeout, idleTimeout, maxRetries, retryBudgetMs, circuitBreaker and fallback routes. The panel shows persisted effective routing values; the Bridge itself retains its independent 180-second total deadline.

Diagnostics retain the latest 200 completed attempts, each with a Bridge request ID and optional proxy/advanced-test parent ID. Export includes only diagnostic metadata, never prompts, generated text, tool arguments/results or credentials. Upstream HTTP status, Bridge wire HTTP status, outcome status, header latency, first parsed SSE event and first usable output latency are separate. A streamed failure can have HTTP 200 already sent; outcomeStatus records the failure classification rather than claiming the proxy returned that status. Arbitrary upstream error text is discarded; recognized reason codes are retained.

Empty responses, upstream failures, incomplete responses, timeout and downstream cancellation are distinct. SSE headers flush before awaiting upstream, with comment heartbeats every 10 seconds and an unchanged total deadline. A local HTTP test waited 35 seconds for content with a 30-second socket idle timeout; heartbeats kept it alive. This is a controlled transport test, not a live Swarm acceptance test.

Optional advanced tests run a fixed echo tool chain with streaming, tool results and a final marker, with single or two parallel chains. They use subscription allowance only after an explicit panel confirmation; the tool cannot run commands or read files. Synthetic single/double-chain tests pass. On December 2, 2026 (Asia/Taipei), live single and double-parallel tool chains passed using GPT-6.2-Sol with requested and service-reported xhigh effort (6 inference requests). Model synchronization preserved the existing GPT-6-Astra idleTimeout=60000. These are bounded Bridge integration tests, not exhaustive live Swarm acceptance.

## Usage preview

The panel defaults to the current Antigravity conversation and shows cumulative recorded input/output tokens and request counts across every model used in that conversation. A per-model table and the latest available requests explain the totals. All usage and unclassified historical records have separate views. The cumulative ledger is independent of the latest 200 diagnostic attempts; missing provider usage is counted separately. Cached input and reasoning output are subsets, not added twice. A preview for 1/5/10/20 future requests uses the observed min/max token range from the latest 20 successful samples with matching model, requested effort and requested tier, requiring at least 3 samples. This is a historical workload estimate, not a forecast guarantee, a billing amount, or remaining ChatGPT allowance. Longer context and tool loops can exceed the range. No price or quota conversion is invented.

The panel links to [ChatGPT usage settings](https://chatgpt.com/settings/usage), following [OpenAI usage UI guidance](https://developers.openai.com/siwc/ui-ux-guidelines). Usage in other apps is not included in the local history. No additional live inference is needed to calculate the preview.


### 0.6.6 — Project and conversation token accounting

The usage panel filters cumulative recorded input/output tokens by project and conversation for the selected model. Native Swarm child conversations aggregate under their root conversation. Project labels use the local workspace folder name; conversation labels come from local Antigravity metadata. These labels are not sent upstream or included in diagnostic exports.

Accounting persists separately from the latest 200 diagnostic records and survives restarts. On first launch, only surviving history can be imported; older requests cannot be reconstructed. Requests without an identifiable scope appear under Unclassified. Missing provider usage is counted as unknown, not zero. Cache input and reasoning output remain subsets, not additional tokens. These are local LMUGPT measurements, not account-wide usage, remaining subscription allowance, or a monetary bill. Forecasts use only recent matching scope/model/settings samples.


### 0.6.7 — Follow the current conversation

The embedded usage panel now defaults to **Follow current conversation**. It reads the sidecar context and receives fresh conversation IDs from the native window while the auxiliary panel stays open. New conversations show zero recorded usage; unavailable/ambiguous context is explicitly identified instead of falling back to all conversations. Manual project/conversation selection disables follow mode until enabled again. Background state refresh also redraws usage totals.


The same release isolates usage storage faults: invalid or incomplete ledgers are preserved, accounting shows unavailable, and settings, diagnostics and inference remain usable. Stored settings unsupported by a refreshed model catalog show a repair prompt; defaults are only saved after the user explicitly chooses and saves them.

Swarm requests with incomplete parent ancestry remain pending. Polling reconciles them when parent metadata arrives, persists the merge and deduplicates request IDs across restarts. Version 1 ledgers are migrated and known child/root splits repaired. Historical records without any conversation identity cannot be reconstructed. If a metadata row incorrectly declares no parent, the bridge cannot infer a future parent relationship. Forecast samples use rolling diagnostics and can omit older pending samples after reconciliation; cumulative ledger totals remain separate.


### 0.6.8 — Dedicated conversation dashboards

The embedded panel follows the active conversation by default. Each conversation has its own total input/output tokens, request count, per-model breakdown and recent requests. Changing the model used for future requests does not change those conversation totals. Resolved Swarm child requests count under the parent conversation; pending attribution remains explicit. When parent metadata arrives late, recent requests and preview samples refresh their attribution without rewriting diagnostic files.

The old UUID selectors are replaced with **Current conversation**, **All usage** and **Unclassified history** views. Conversation names refresh when Antigravity metadata becomes available or changes. Untitled conversations use readable fallback labels; prompt content is never used as a substitute title. All usage includes an archive of individual conversation dashboards. Older requests without a conversation identity are preserved separately and cannot be retroactively assigned.

Dashboard regression tests cover model switching, conversation isolation, parent/child aggregation, refreshed totals, untitled conversations, historical records, missing context, unavailable accounting and all three interface languages.
