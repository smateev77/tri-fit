// Tri Fit for Mac: starts the local helper that ships inside the app and shows the page in its own window. Nothing leaves the Mac.
import Cocoa
import WebKit

let base = URL(string: "http://127.0.0.1:8765/")!

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    var window: NSWindow!, web: WKWebView!, helper: Process?

    func applicationDidFinishLaunching(_ n: Notification) {
        menu()
        let c = WKWebViewConfiguration()
        c.applicationNameForUserAgent = "TriFitMac"
        c.userContentController.add(self, name: "print")
        c.userContentController.addUserScript(WKUserScript(source: "window.print=()=>webkit.messageHandlers.print.postMessage(0)", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self
        web.uiDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 860), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Tri Fit"
        window.contentView = web
        window.minSize = NSSize(width: 400, height: 560)
        window.isReleasedWhenClosed = false
        window.center()
        window.setFrameAutosaveName("main")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        connect(60, first: true)
    }

    /// Use a helper that is already running on this Mac, else start the one in the app, then wait for its answer.
    func connect(_ tries: Int, first: Bool = false) {
        var r = URLRequest(url: base.appendingPathComponent("sapiens"), cachePolicy: .reloadIgnoringLocalCacheData)
        r.timeoutInterval = 2
        URLSession.shared.dataTask(with: r) { d, _, _ in
            let ours = d.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }?["ready"] != nil
            DispatchQueue.main.async {
                if ours { self.web.load(URLRequest(url: base)); return }
                if first { self.start() }
                if tries > 0 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { self.connect(tries - 1) }; return }
                let a = NSAlert()
                a.messageText = "Tri Fit could not start"
                a.informativeText = "Another program may be using port 8765, or Python is missing. Restart the Mac and try again."
                a.runModal()
                NSApp.terminate(nil)
            }
        }.resume()
    }

    func start() {
        if helper?.isRunning == true { return }
        let own = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/TriFit/env/bin/python")
        let p = Process()
        p.executableURL = FileManager.default.isExecutableFile(atPath: own.path) ? own : URL(fileURLWithPath: "/usr/bin/python3")
        p.arguments = [Bundle.main.resourceURL!.appendingPathComponent("site/mac/server.py").path, "8765", "--with-app"]
        p.environment = ProcessInfo.processInfo.environment.merging(["PYTHONDONTWRITEBYTECODE": "1"]) { $1 }
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        try? p.run()
        helper = p
    }

    func applicationWillTerminate(_ n: Notification) { helper?.interrupt() }        // the helper also stops by itself when the app is gone
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }

    // pages: only our own; web links open in the browser
    func webView(_ v: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = a.request.url else { return decisionHandler(.cancel) }
        if a.shouldPerformDownload { return decisionHandler(.download) }
        if (u.host == base.host && u.port == base.port && a.targetFrame != nil) || u.scheme == "about" || u.scheme == "blob" { return decisionHandler(.allow) }
        decisionHandler(.cancel)
        if u.scheme == "https" { NSWorkspace.shared.open(u) } else if u.host == base.host { v.load(URLRequest(url: u)) }
    }
    func webView(_ v: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
        if [NSURLErrorCannotConnectToHost, NSURLErrorNetworkConnectionLost].contains((e as NSError).code) { connect(40, first: true) }
    }
    func webViewWebContentProcessDidTerminate(_ v: WKWebView) { connect(40, first: true) }

    // files in
    func webView(_ v: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let o = NSOpenPanel()
        o.allowsMultipleSelection = p.allowsMultipleSelection
        o.beginSheetModal(for: window) { completionHandler($0 == .OK ? o.urls : nil) }
    }
    // files out
    func webView(_ v: WKWebView, navigationAction: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String, completionHandler: @escaping (URL?) -> Void) {
        let s = NSSavePanel()
        s.nameFieldStringValue = name
        s.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        s.beginSheetModal(for: window) {
            guard $0 == .OK, let u = s.url else { return completionHandler(nil) }
            try? FileManager.default.removeItem(at: u)                               // the panel has already asked about replacing
            completionHandler(u)
        }
    }
    // camera, asked by macOS the first time
    func webView(_ v: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(o.host == base.host && type == .camera ? .grant : .deny)
    }
    // the page asks before unsaved work is lost
    func webView(_ v: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = m; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        a.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { printPage() }
    @objc func printPage() {
        let info = NSPrintInfo.shared
        info.horizontalPagination = .fit
        let op = web.printOperation(with: info)
        op.view?.frame = web.bounds
        op.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    @objc func reload() { if web.url == nil { connect(40, first: true) } else { web.reload() } }

    func menu() {
        let bar = NSMenu()
        func add(_ title: String, _ items: [(String, Selector?, String)]) {
            let m = NSMenu(title: title), i = NSMenuItem()
            for (t, s, k) in items { m.addItem(t == "-" ? .separator() : NSMenuItem(title: t, action: s, keyEquivalent: k)) }
            i.submenu = m
            bar.addItem(i)
        }
        add("Tri Fit", [("About Tri Fit", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), ("-", nil, ""), ("Hide Tri Fit", #selector(NSApplication.hide(_:)), "h"), ("Quit Tri Fit", #selector(NSApplication.terminate(_:)), "q")])
        add("File", [("Print…", #selector(printPage), "p"), ("Close", #selector(NSWindow.performClose(_:)), "w")])
        add("Edit", [("Undo", Selector(("undo:")), "z"), ("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"), ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
        add("View", [("Reload", #selector(reload), "r"), ("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f")])
        add("Window", [("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m")])
        NSApp.mainMenu = bar
    }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
