# Build LMUGPT on Windows

Use Node.js 24.21.0 and Windows .NET Framework 4.8. From the repository root:

1. Run npm ci --ignore-scripts --prefix app/vendor/antigravity-add-model.
2. Run node --test app/test.mjs.
3. Run node scripts/build-payload.mjs. This copies the current Node executable and the included Node 24.21.0 license, plus only required deployment dependencies. Use that Node version or update the included license together with the runtime.
4. Zip the CONTENTS of build/payload into build/payload.zip, without an enclosing directory.
5. Compile app/installer/Setup.cs with Framework64/v4.0.30319/csc.exe, /target:winexe /platform:x64, references System.Windows.Forms.dll, System.Drawing.dll, System.IO.Compression.dll, and resource build/payload.zip,payload.zip. Choose output LMUGPT-Setup-0.3.0.exe.
6. Run the EXE with --check-only for extraction/compatibility verification. Run it normally to install; it closes Antigravity gracefully and reopens it.

Do not include local state, logs, runtime.json, catalogs or credentials in releases. The source intentionally contains none of these.
