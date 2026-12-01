# Let me use GPT (LMUGPT)

Do you also want to be able to use GPT anytime?
Use your account-authorized GPT models in the standalone Antigravity desktop app, with ChatGPT subscription authorization, model guidance, and per-model reasoning controls.

**Windows x64 · tested with Antigravity 2.37.0 · experimental independent integration.**

## Download and install

Download the [Windows x64 installer](https://github.com/DerpAKA696void/LMUGPT/releases/download/v0.5.0/LMUGPT-Setup-0.5.0.exe) from [GitHub Releases](https://github.com/DerpAKA696void/LMUGPT/releases/latest). Source archives and SHA256 checksums are available on the same release page. The Customizations Marketplace listing is not yet approved. Save your Antigravity work before running the installer. Node.js is included. The installer checks compatibility and backs up the model integration. The executable is currently unsigned.

Open **top-right menu → Plugins → LMUGPT**. Authorize your own ChatGPT account in the OpenAI login page, refresh models, and synchronize them into Antigravity. Choose a model labelled ChatGPT 訂閱 in the conversation model picker.

The repository root is an Antigravity plugin. A plugin-only installation requires Node.js on PATH; it displays an onboarding panel until the Windows runtime is installed. The Windows installer bundles Node.js and performs the separate native-model integration after checking compatibility. Marketplace review is a separate process; this repository does not claim official listing or endorsement.

## 模型與思考強度

選取模型後會顯示帳號清單提供的定位、以及本插件整理的使用情境建議。這些建議不是模型效能排名。

思考強度會送入 Responses API 的 reasoning.effort；從帳號清單取得可用級別，並套用到下一次該模型請求。較高強度可能增加推理時間與用量，不保證答案更好。日常任務先從低或中等開始；多重約束與難題再逐步提高。

快速選項會請求 priority 服務，但服務可能回退 default。UI 顯示服務實際回報；測試中曾發生回退，不能保證加速。

## Privacy and compatibility

OAuth uses the public OpenAI SIWC flow and Responses endpoint. Each user signs in separately. Credentials are encrypted with Windows DPAPI for the current Windows account. No account token, API key, conversation, or personal model catalog is included in this repository or releases.

The service listens on 127.0.0.1:57334, checks Host and Origin, and requires a local secret for control and inference APIs. State remains under %LOCALAPPDATA%/AntigravityGptBridge for upgrade compatibility. Model prompts are sent to OpenAI for inference. This does not pool or transfer subscriptions between users.

Antigravity updates may require reinstalling the integration. Supported models and allowance depend on the signed-in account. Full multi-step tool workflows and every model have not been exhaustively verified.

## Development

App source: app/. Plugin entry: sidecars/panel/. Run `npm test --prefix app`. For a local Windows bridge run `node app/server.mjs`; installation is required for native model integration. Build instructions are in BUILD.md.

22 bridge, panel and language tests pass; 34 native context-help and language IPC tests pass. The previous integration smoke test in Antigravity returned BRIDGE_NATIVE_OK using GPT-6.2-Sol with medium effort. A 0.4 panel test returned BRIDGE_OK and the service explicitly reported medium effort, matching the requested setting. This verifies request routing and service acknowledgment, not a comparative quality or speed benchmark.

## Credits

Native model integration is based on [vahapogut/antigravity-add-model](https://github.com/vahapogut/antigravity-add-model), commit 0c5a9620f4bb04c2a9febcfdca881a632014659e, with LMUGPT model-help changes. Its Apache-2.0 license is preserved under app/vendor. Node.js and package licenses accompany installer bundles. LMUGPT original code is MIT licensed.

References: [OpenAI SIWC](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference), [Antigravity plugins](https://antigravity.google/docs/plugins), [Marketplace submission](https://antigravity.google/docs/build-plugins/).

## Panel 0.4

The compact panel separates model settings from request diagnostics. Unsaved changes remain per-model while switching within the page; they are not kept after reload. Question-mark help supports click and keyboard use. The native composer question mark shows a model-specific guide for subscription models while preserving context estimates.

The 0.4 web panel was checked at desktop and 390-pixel viewport widths without horizontal overflow. Model switching preserved unsaved drafts, restoring settings worked, and question-mark help opened with Enter and closed with Escape.

## Languages 0.5

The panel and native model-help popup support English, Traditional Chinese, and Simplified Chinese. Automatic mode follows the browser/system language preferences and falls back to English when none is supported. Script tags take precedence over regions: zh-Hant uses Traditional Chinese, zh-Hans uses Simplified Chinese; Taiwan, Hong Kong, and Macao use Traditional, while mainland China, Singapore, and plain zh use Simplified.

The panel's language selector saves your choice on this Windows account. The native help popup picks up the same choice; changing languages preserves model drafts and does not alter inference settings. New model-picker labels use the chosen language the next time you synchronize models. Unknown model descriptions are retained from the account catalog. Installer headings follow Windows display language; technical installation logs remain in their original language.

## Plugin validation

Antigravity CLI strict plugin validation passed for version 0.5.0: one sidecar, no validation errors or warnings. This checks plugin structure, not Marketplace approval or native model integration compatibility.
