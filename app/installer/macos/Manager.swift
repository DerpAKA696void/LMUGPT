import AppKit
import Foundation

func tr(_ tw: String, _ cn: String, _ en: String) -> String {
    let tag = Locale.preferredLanguages.first?.lowercased() ?? "en"
    if !tag.hasPrefix("zh") { return en }
    if tag.contains("hans") { return cn }
    if tag.contains("hant") { return tw }
    return tag.contains("-tw") || tag.contains("-hk") || tag.contains("-mo") ? tw : cn
}
final class Manager: NSObject, NSApplicationDelegate, NSWindowDelegate {
    var window: NSWindow!
    let output = NSTextView()
    let install = NSButton(title: tr("安裝 / 更新", "安装 / 更新", "Install / Update"), target: nil, action: nil)
    let uninstall = NSButton(title: tr("解除安裝", "卸载", "Uninstall"), target: nil, action: nil)
    var running = false
    var bytes = Data()
    func applicationDidFinishLaunching(_ notification: Notification) {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 740, height: 500), styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
        window.title = "Let me use GPT · macOS"
        window.appearance = NSAppearance(named: .darkAqua)
        window.delegate = self
        let view = window.contentView!
        view.wantsLayer = true
        view.layer?.backgroundColor = NSColor(calibratedRed: 0.063, green: 0.067, blue: 0.082, alpha: 1).cgColor
        let title = NSTextField(labelWithString: "Let me use GPT")
        title.font = .boldSystemFont(ofSize: 28); title.frame = NSRect(x: 28, y: 432, width: 680, height: 40); view.addSubview(title)
        title.textColor = .white
        let hint = NSTextField(wrappingLabelWithString: tr("建立獨立的 Antigravity LMUGPT 副本。安裝後從副本開啟 Plugins → LMUGPT。請先儲存工作並關閉既有副本。", "创建独立的 Antigravity LMUGPT 副本。安装后从副本打开 Plugins → LMUGPT。请先保存工作并关闭已有副本。", "Creates a separate Antigravity LMUGPT copy. Open Plugins → LMUGPT in that copy. Save your work and quit an existing copy first."))
        hint.frame = NSRect(x: 28, y: 360, width: 680, height: 60); view.addSubview(hint)
        hint.textColor = NSColor(calibratedWhite: 0.8, alpha: 1)
        let scroll = NSScrollView(frame: NSRect(x: 28, y: 88, width: 684, height: 255))
        scroll.hasVerticalScroller = true; scroll.borderType = .bezelBorder
        output.isEditable = false; output.isRichText = false; output.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
        output.backgroundColor = NSColor(calibratedRed: 0.10, green: 0.11, blue: 0.14, alpha: 1)
        output.textColor = NSColor(calibratedWhite: 0.93, alpha: 1)
        output.isVerticallyResizable = true; output.isHorizontallyResizable = false
        output.frame = NSRect(origin: .zero, size: scroll.contentSize)
        output.minSize = scroll.contentSize
        output.maxSize = NSSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
        output.autoresizingMask = [.width]
        output.textContainer?.containerSize = NSSize(width: scroll.contentSize.width, height: CGFloat.greatestFiniteMagnitude)
        output.textContainer?.widthTracksTextView = true
        scroll.documentView = output; view.addSubview(scroll)
        output.string = tr("macOS 預覽版：使用 Keychain 保存授權。應用程式採本機簽章，尚未經 Apple 公證。", "macOS 预览版：使用 Keychain 保存授权。应用程序采用本机签名，尚未经过 Apple 公证。", "macOS preview: authorization uses Keychain. Applications are ad-hoc signed and are not Apple-notarized.")
        install.frame = NSRect(x: 504, y: 28, width: 208, height: 36); install.bezelStyle = .rounded; install.target = self; install.action = #selector(doInstall)
        uninstall.frame = NSRect(x: 28, y: 28, width: 190, height: 36); uninstall.bezelStyle = .rounded; uninstall.target = self; uninstall.action = #selector(doUninstall)
        view.addSubview(install); view.addSubview(uninstall)
        window.center(); window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
        // CI renders only this app's content; it never installs, signs in or captures the desktop.
        if let index = CommandLine.arguments.firstIndex(of: "--ui-smoke"), CommandLine.arguments.count > index + 1 {
            let destination = CommandLine.arguments[index + 1]
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) {
                guard let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { exit(1) }
                view.cacheDisplay(in: view.bounds, to: bitmap)
                guard let png = bitmap.representation(using: .png, properties: [:]) else { exit(1) }
                do { try png.write(to: URL(fileURLWithPath: destination)); exit(0) } catch { exit(1) }
            }
        }
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool { return !running }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { return true }
    @objc func doInstall() { run("install") }
    @objc func doUninstall() {
        let alert = NSAlert()
        alert.messageText = tr("解除安裝 LMUGPT？", "卸载 LMUGPT？", "Uninstall LMUGPT?")
        alert.informativeText = tr("移除副本、面板與 LMUGPT 模型。預設保留登入、設定、診斷及副本的工作資料；官方 Antigravity 與其他插件會保留。", "移除副本、面板和 LMUGPT 模型。默认保留登录、设置、诊断及副本工作数据；官方 Antigravity 和其他插件会保留。", "Removes the clone, panel and LMUGPT models. Sign-in, settings, diagnostics and clone profile are retained by default. The official app and other plugins are preserved.")
        alert.addButton(withTitle: tr("取消", "取消", "Cancel")); alert.addButton(withTitle: tr("解除安裝", "卸载", "Uninstall"))
        alert.showsSuppressionButton = true
        alert.suppressionButton?.title = tr("一併永久刪除登入、設定、紀錄及副本工作資料", "一并永久删除登录、设置、记录及副本工作数据", "Permanently delete sign-in, settings, history and clone profile too")
        if alert.runModal() == .alertSecondButtonReturn { run(alert.suppressionButton?.state == .on ? "uninstall-purge" : "uninstall") }
    }
    func run(_ command: String) {
        if running { return }
        guard let resources = Bundle.main.resourceURL else { return }
        let payload = resources.appendingPathComponent("payload")
        let process = Process(), pipe = Pipe()
        process.executableURL = payload.appendingPathComponent("runtime/node")
        process.arguments = [payload.appendingPathComponent("installer/macos/manage.mjs").path, command, "--manager", Bundle.main.bundleURL.path]
        process.currentDirectoryURL = payload
        var env = ProcessInfo.processInfo.environment; env.removeValue(forKey: "NODE_OPTIONS"); process.environment = env
        process.standardOutput = pipe; process.standardError = pipe
        bytes = Data(); output.string = ""; running = true; install.isEnabled = false; uninstall.isEnabled = false
        pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if data.isEmpty { return }
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.bytes.append(data); self.output.string = String(decoding: self.bytes, as: UTF8.self)
                self.output.scrollToEndOfDocument(nil)
            }
        }
        process.terminationHandler = { [weak self] p in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                pipe.fileHandleForReading.readabilityHandler = nil
                guard let self = self else { return }
                self.running = false; self.install.isEnabled = true; self.uninstall.isEnabled = true
                self.output.string += "\n" + (p.terminationStatus == 0 ? tr("完成", "完成", "Done") : tr("未完成，請查看上方原因。", "未完成，请查看上方原因。", "Not completed. See the error above."))
            }
        }
        do { try process.run() } catch {
            pipe.fileHandleForReading.readabilityHandler = nil
            output.string = error.localizedDescription; running = false; install.isEnabled = true; uninstall.isEnabled = true
        }
    }
}
let app = NSApplication.shared
let delegate = Manager()
app.delegate = delegate; app.setActivationPolicy(.regular); app.run()
