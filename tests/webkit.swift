// webkit URL SCRIPT.js SECONDS: runs a script in this Mac's own WebKit (the engine of Safari and of iPhones) and prints what it logs with say(). say('END') ends it.
import Cocoa
import WebKit
let a = CommandLine.arguments
final class D: NSObject, WKNavigationDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { let s = "\(m.body)"; print(s); fflush(stdout); if s.hasPrefix("END") { exit(0) } }
    func webView(_ v: WKWebView, didFinish n: WKNavigation!) { v.callAsyncJavaScript(try! String(contentsOfFile: a[2], encoding: .utf8), arguments: [:], in: nil, in: .page) { if case .failure(let e) = $0 { print("FAIL", (e as NSError).userInfo); exit(1) } } }
    func webView(_ v: WKWebView, decidePolicyFor n: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) { decisionHandler(n.shouldPerformDownload ? .download : .allow) }
    func webView(_ v: WKWebView, navigationAction: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename n: String, completionHandler: @escaping (URL?) -> Void) { print("download \(n) \(r.expectedContentLength)"); fflush(stdout); completionHandler(nil) }
}
let d = D(), c = WKWebViewConfiguration()
c.websiteDataStore = .nonPersistent()
c.userContentController.add(d, name: "log")
c.userContentController.addUserScript(WKUserScript(source: "window.say=(...x)=>webkit.messageHandlers.log.postMessage(x.map(String).join(' '))", injectionTime: .atDocumentStart, forMainFrameOnly: true))
let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 500, height: 400), styleMask: [.titled], backing: .buffered, defer: false), v = WKWebView(frame: .zero, configuration: c)
w.contentView = v
v.navigationDelegate = d
NSApplication.shared.setActivationPolicy(.accessory)
w.orderBack(nil)
v.load(URLRequest(url: URL(string: a[1])!))
DispatchQueue.main.asyncAfter(deadline: .now() + Double(a[3])!) { print("FAIL no answer in \(a[3]) s"); exit(1) }
NSApplication.shared.run()
