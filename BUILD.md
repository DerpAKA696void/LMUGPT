# Build LMUGPT on Windows

Use Node.js 24.21.0 and Windows .NET Framework 4.8. From the repository root:

1. Run `npm ci --ignore-scripts --prefix app/vendor/antigravity-add-model`.
2. Run `npm test --prefix app`.
3. Rebuild the native integration with `npm run build --prefix app/vendor/antigravity-add-model`. To check native help, change to `app/vendor/antigravity-add-model`, run `npx vitest run src/__tests__/context-usage-ui.test.ts`, then return to the repository root.
4. Run `powershell.exe -NoProfile -File app/installer/Uninstall.Tests.ps1` for isolated removal and path-safety tests. Then run `node scripts/build-payload.mjs`. This compiles the self-contained Windows uninstaller, copies the current Node executable and the included Node 24.21.0 license, plus only required deployment dependencies. Use that Node version or update the included license together with the runtime. Use a fresh `build/payload` directory when preparing another release.
5. Zip the CONTENTS of `build/payload` into `build/payload.zip`, without an enclosing directory.
6. Compile `app/installer/Setup.cs` with `Framework64/v4.0.30319/csc.exe`, `/target:winexe /platform:x64`, references `System.Windows.Forms.dll`, `System.Drawing.dll`, `System.IO.Compression.dll`, and resource `build/payload.zip,payload.zip`. Choose output `LMUGPT-Setup-0.6.10.exe`. Publish `build/payload/LMUGPT-Uninstall.exe` separately as `LMUGPT-Uninstall-0.6.10.exe` for existing installations.
7. Run the EXE with `--check-only` for extraction/compatibility verification. Run it normally to install; it closes Antigravity gracefully and reopens it.

Do not include local state, logs, runtime.json, catalogs or credentials in releases. The source intentionally contains none of these.

`LMUGPT-Uninstall.exe --check-only` validates the real installation without removing files or changing settings. Do not test actual removal against your active installation: the fixture suite uses disposable directories. Installer registration is per-user under `HKCU/Software/Microsoft/Windows/CurrentVersion/Uninstall/LMUGPT` and points at `%LOCALAPPDATA%/Programs/AntigravityGptBridge/Uninstall.exe`.

Validation for 0.4.0: 18 bridge protocol/settings/guidance/metrics tests and 12 native context-help tests passed. The panel keeps per-model unsaved drafts within the page, displays actual service-reported metrics, and provides keyboard-accessible help. See README.md for the reload limitation and current publication status.

The installer headings use Windows display language. To check locale mapping and dictionary coverage without installing, compile app/installer/Setup.cs together with app/installer/LocaleTests.cs using the same assembly references and /target:exe /main:LocaleTests, then run the generated test executable.

For installer process regression tests, compile `app/installer/Setup.cs` and `app/installer/ProcessTests.cs` with the same assembly references, `/target:exe /platform:x64 /main:ProcessTests`. Pass absolute Windows source paths to csc. The suite reproduces the old Restricted-policy failure and checks the new launcher, UTF-8 on both output streams, quoted/Unicode paths, module imports, switches and exit codes. It does not change persistent execution policies or install/uninstall the product. Version 0.6.2 setup and uninstall use the same tested launcher.
