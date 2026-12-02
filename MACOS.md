# LMUGPT for macOS — preview

Apple Silicon (arm64) and Intel (x64) packages are built separately. Requires macOS 14 or newer and the **standalone Antigravity desktop app**, installed in `/Applications` or `~/Applications`. The VS Code-based IDE is not supported. Open the official app once to initialize its plugin SDK. Node.js is bundled; Xcode and Node installation are not required on the destination Mac.

Unzip the package and open **Let me use GPT.app**, then choose Install / Update. The manager creates **~/Applications/Antigravity LMUGPT.app**, a separate, locally signed copy with its own profile. Use that copy, then open **Plugins → LMUGPT** and authorize your own ChatGPT account. The official Google app is preserved. Allow enough disk space for another full app copy plus the bundled runtime. Re-run the manager after updating the official Antigravity app.

The manager and modified copy are ad-hoc signed, **not Apple-notarized or signed by Google**. Distribution is a preview and macOS Gatekeeper may prevent opening downloaded applications. No Gatekeeper settings or quarantine attributes are changed by LMUGPT. A frictionless public installer requires a Developer ID signing/notarization release process that is not configured here.

Authorization is stored in the current user's macOS Keychain. Secrets are sent to the helper through pipes, never command-line arguments or logs. A locked keychain or denied access is reported as an error. Sign in separately on each computer; Windows DPAPI credentials are not copied to Mac.

To remove LMUGPT, quit its Antigravity copy and open **~/Applications/Let me use GPT.app → Uninstall**. Local authorization, settings, diagnostics and the copy's profile/work data are retained by default. The explicit permanent-deletion checkbox also deletes those data and the LMUGPT Keychain item. Other plugins/models and the official Antigravity app are preserved. No subscription is cancelled by uninstalling.

Runtime: `~/Library/Application Support/LMUGPT`. State: `~/Library/Application Support/AntigravityGptBridge`. Copy profile: `~/Library/Application Support/Antigravity LMUGPT`.

Validation is reported in the release notes. Automated fixture tests, compilation, Keychain and local bridge smoke tests do not establish a successful live Antigravity/ChatGPT workflow on an end-user Mac. Account sign-in, actual GPT inference, native panel rendering and Gatekeeper acceptance still require end-user Mac validation.

繁體中文：提供 Apple 晶片及 Intel 兩種預覽套件。開啟管理程式後按「安裝 / 更新」，之後使用獨立的 **Antigravity LMUGPT** 副本。原版保留不動，授權存入 Keychain。尚未完成 Apple 公證，macOS 可能阻擋下載的應用程式；不會自動關閉安全檢查。解除安裝預設保留登入及工作資料，請謹慎使用永久刪除選項。
