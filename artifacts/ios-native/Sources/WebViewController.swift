import UIKit
import WebKit
import UserNotifications
import AVFoundation

private let kWebsite = URL(string: "https://flexamarket.com")!

/// Weak proxy to break the retain cycle WKUserContentController creates
/// when holding a WKScriptMessageHandler strongly.
final class ScriptMessageProxy: NSObject, WKScriptMessageHandler {
    weak var delegate: WKScriptMessageHandler?
    init(_ delegate: WKScriptMessageHandler) { self.delegate = delegate }
    func userContentController(_ c: WKUserContentController, didReceive msg: WKScriptMessage) {
        delegate?.userContentController(c, didReceive: msg)
    }
}

final class WebViewController: UIViewController {

    private var webView: WKWebView!
    private let spinner = UIActivityIndicatorView(style: .large)
    private var offlineView: OfflineView?
    /// Prevents repeat permission requests within one app session.
    private var pushHandled = false

    override func viewDidLoad() {
        super.viewDidLoad()
        configureAudioSession()
        setupWebView()
        setupSpinner()
        loadSite()

        NotificationCenter.default.addObserver(
            self, selector: #selector(handleApnsToken(_:)),
            name: .apnsTokenReceived, object: nil)
        NotificationCenter.default.addObserver(
            self, selector: #selector(handleOpenURL(_:)),
            name: .openURL, object: nil)
    }

    /// Playback category so boosted / promo videos can autoplay with sound in
    /// the WKWebView without requesting microphone permission.
    private func configureAudioSession() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .moviePlayback, options: [.mixWithOthers])
            try session.setActive(true, options: [])
        } catch {
            // Non-fatal — HTML muted autoplay still works if activation fails.
            print("[Audio] AVAudioSession setup failed: \(error)")
        }
    }

    deinit {
        retryWorkItem?.cancel()
        NotificationCenter.default.removeObserver(self)
        webView?.configuration.userContentController
            .removeScriptMessageHandler(forName: "requestPushPermission")
        webView?.configuration.userContentController
            .removeScriptMessageHandler(forName: "flexaUpload")
        webView?.configuration.userContentController
            .removeScriptMessageHandler(forName: "flexaIAP")
    }

    @objc private func handleApnsToken(_ n: Notification) {
        if let token = n.object as? String { injectPushToken(token) }
    }

    @objc private func handleOpenURL(_ n: Notification) {
        if let url = n.userInfo?["url"] as? URL {
            webView?.load(URLRequest(url: url))
        }
    }

    // MARK: – WebView setup

    private func setupWebView() {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        // Empty set = media (including audio) may autoplay without a tap.
        // Required for unmuted boosted-video autoplay inside WKWebView.
        config.mediaTypesRequiringUserActionForPlayback = []

        let ucc = config.userContentController

        // Inject before any page script:
        //  1. __iosWebView flag → website disables its own web-push path
        //  2. Unregister any cached service workers to avoid APNs conflicts
        let bootstrap = WKUserScript(source: """
            Object.defineProperty(window, '__flexaPlatform', { value: 'ios', writable: false, configurable: false });
            Object.defineProperty(window, '__iosWebView', { value: true, writable: false, configurable: false });
            window.__iosPushBridgeSafe = true; // build 83+: bridge no longer crashes
            try {
                if (location.protocol === 'https:' &&
                    (location.hostname === 'flexamarket.com' ||
                     location.hostname.endsWith('.flexamarket.com'))) {
                    window.__flexaBackgroundUploadsV1 = true;
                }
            } catch (_) {}
            if ('serviceWorker' in navigator) {
                navigator.serviceWorker.getRegistrations().then(function(rs) {
                    rs.forEach(function(r) { r.unregister(); });
                });
            }
        """, injectionTime: .atDocumentStart, forMainFrameOnly: false)
        ucc.addUserScript(bootstrap)

        // Register the reversed-bridge handler.
        // ScriptMessageProxy breaks the retain cycle WKUserContentController creates.
        // The website calls window.webkit.messageHandlers.requestPushPermission.postMessage({})
        // once the user is logged in — this is the ONLY path that requests push permission.
        ucc.add(ScriptMessageProxy(self), name: "requestPushPermission")
        ucc.add(ScriptMessageProxy(self), name: "flexaUpload")
        ucc.add(ScriptMessageProxy(self), name: "flexaIAP")

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .always
        webView.customUserAgent =
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) " +
            "AppleWebKit/605.1.15 (KHTML, like Gecko) " +
             "FlexaMarket/1.0 FlexaMarketiOS/1.0 Mobile/15E148 Safari/604.1"

        view.addSubview(webView)
        view.backgroundColor = UIColor(red: 0.06, green: 0.09, blue: 0.16, alpha: 1)
    }

    private func setupSpinner() {
        spinner.color = .white
        spinner.hidesWhenStopped = true
        spinner.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(spinner)
        NSLayoutConstraint.activate([
            spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
        spinner.startAnimating()
    }

    // MARK: – Navigation

    private func loadSite() {
        offlineView?.removeFromSuperview()
        offlineView = nil
        webView.load(URLRequest(url: kWebsite))
    }

    // MARK: – Push (reversed bridge)

    /// Called by the website JS via webkit.messageHandlers.requestPushPermission.postMessage({})
    /// This is the ONLY place requestAuthorization is called — never call it directly from Swift.
    /// Builds 73-77 all crashed when Swift called requestAuthorization directly; routing through
    /// the WebKit message bridge avoids the iOS 26 conflict with cached service workers.
    private func handlePushPermissionBridge() {
          guard !pushHandled else { return }
          pushHandled = true

          // Build 88+: restored UNUserNotificationCenter.requestAuthorization.
          // Builds 73-82 crashed on iOS 26 betas calling UNUserNotificationCenter
          // from this bridge context. The safe pattern — getNotificationSettings
          // first, then requestAuthorization from its callback on DispatchQueue.main
          // — avoids the threading issue and works on iOS 26 final+.
          //
          //   .notDetermined  → show the iOS permission dialog (first-time install)
          //   .authorized     → already granted, register for remote notifications
          //   .denied         → user declined; they must go to Settings manually
          Beacon.send("bridge-received")
          let center = UNUserNotificationCenter.current()
          center.getNotificationSettings { settings in
              DispatchQueue.main.async {
                  switch settings.authorizationStatus {
                  case .authorized, .provisional, .ephemeral:
                      Beacon.send("push-already-authorized")
                      UIApplication.shared.registerForRemoteNotifications()
                  case .notDetermined:
                      center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
                          DispatchQueue.main.async {
                              if let err = error {
                                  Beacon.send("push-auth-error", String(err.localizedDescription.prefix(120)))
                              }
                              Beacon.send(granted ? "push-auth-granted" : "push-auth-denied")
                              if granted {
                                  UIApplication.shared.registerForRemoteNotifications()
                              }
                          }
                      }
                  case .denied:
                      Beacon.send("push-auth-denied-previously")
                  @unknown default:
                      Beacon.send("push-auth-unknown")
                      UIApplication.shared.registerForRemoteNotifications()
                  }
              }
          }
      }

    // MARK: – Token injection

    func injectPushToken(_ token: String) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.injectPushToken(token) }
            return
        }
        // CRASH FIX (build 84/85 crashed ~5s after open): JSONSerialization
        // raises an Obj-C NSException (not a Swift error) for a top-level
        // string fragment — `try?` cannot catch it, so the app died the
        // moment the APNs token arrived. The token is plain hex, so validate
        // it and interpolate it directly instead.
        guard token.range(of: "^[0-9a-fA-F]+$", options: .regularExpression) != nil else {
            Beacon.send("inject-token-invalid", String(token.prefix(20)))
            return
        }
        Beacon.send("inject-token-start")
        webView?.evaluateJavaScript("""
        (function(){
          window.__apnsToken = '\(token)';
          if (typeof window.__onApnsToken === 'function')
            window.__onApnsToken('\(token)');
        })();
        """, completionHandler: { _, err in
            Beacon.send(err == nil ? "inject-token-done" : "inject-token-jserror", err.map { String(describing: $0).prefix(150).description } ?? "")
        })
    }

    // MARK: – Offline

    /// Auto-retry loading a few times before ever showing the offline page.
    private var retryCount = 0
    private let maxAutoRetries = 3
    private var retryWorkItem: DispatchWorkItem?

    private func handleLoadFailure(_ error: Error) {
        let nsError = error as NSError
        // Redirects and superseded requests are not connection failures.
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled { return }
        guard retryWorkItem == nil else { return }
        if retryCount < maxAutoRetries {
            retryCount += 1
            let delay = Double(retryCount) * 2.0
            spinner.startAnimating()
            let work = DispatchWorkItem { [weak self] in
                self?.retryWorkItem = nil
                self?.loadSite()
            }
            retryWorkItem = work
            DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
        } else {
            spinner.stopAnimating()
            showOffline()
        }
    }

    private func showOffline() {
        guard offlineView == nil else { return }
        let ov = OfflineView { [weak self] in
            self?.retryCount = 0
            self?.loadSite()
        }
        ov.frame = view.bounds
        ov.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(ov)
        offlineView = ov
    }
}

// MARK: – WKScriptMessageHandler (reversed push bridge)

extension WebViewController: WKScriptMessageHandler {
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        if message.name == "requestPushPermission" {
            guard isTrustedFlexaFrame(message) else { return }
            handlePushPermissionBridge()
        } else if message.name == "flexaUpload" {
            guard isTrustedFlexaFrame(message),
                  let payload = message.body as? [String: Any],
                  let requestId = payload["requestId"] as? String else { return }
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                let result: [String: Any]
                do {
                    result = ["requestId": requestId, "ok": true,
                              "data": try BackgroundUploadManager.shared.handle(payload)]
                } catch {
                    result = ["requestId": requestId, "ok": false,
                              "error": error.localizedDescription]
                }
                DispatchQueue.main.async { self?.sendUploadResult(result) }
            }
        } else if message.name == "flexaIAP" {
            guard isTrustedFlexaFrame(message),
                  let payload = message.body as? [String: Any],
                  let type = payload["type"] as? String else { return }
            handleIAPMessage(type: type, payload: payload)
        }
    }

    private func handleIAPMessage(type: String, payload: [String: Any]) {
        let manager = RevenueCatIAPManager.shared
        switch type {
        case "IAP_IDENTIFY":
            guard let value = payload["userId"] as? NSNumber else { return }
            manager.identify(userId: value.intValue) { [weak self] result in
                if case .failure(let error) = result {
                    self?.sendIAPEvent("IAP_ERROR", ["message": error.localizedDescription])
                } else {
                    self?.sendIAPEvent("IAP_IDENTIFIED", ["ok": true, "userId": value.intValue])
                }
            }
        case "IAP_LOGOUT":
            manager.logout { [weak self] in
                self?.sendIAPEvent("IAP_LOGGED_OUT", ["ok": true])
            }
        case "IAP_GET_PRODUCTS":
            manager.products { [weak self] result in
                switch result {
                case .success(let products): self?.sendIAPEvent("IAP_PRODUCTS", ["products": products])
                case .failure(let error): self?.sendIAPEvent("IAP_ERROR", ["message": error.localizedDescription])
                }
            }
        case "IAP_PURCHASE":
            guard let plan = payload["plan"] as? String, plan == "standard" || plan == "premium" else { return }
            guard let expectedUserId = payload["userId"] as? NSNumber else { return }
            manager.purchase(plan: plan, expectedUserId: expectedUserId.intValue) { [weak self] result in
                switch result {
                case .success(let purchased):
                    self?.sendIAPEvent("IAP_PURCHASE_RESULT", ["ok": purchased, "cancelled": !purchased, "plan": plan])
                    if purchased { self?.sendIAPProducts() }
                case .failure(let error):
                    self?.sendIAPEvent("IAP_PURCHASE_RESULT", ["ok": false, "plan": plan, "message": error.localizedDescription])
                }
            }
        case "IAP_RESTORE":
            guard let expectedUserId = payload["userId"] as? NSNumber else { return }
            manager.restore(expectedUserId: expectedUserId.intValue) { [weak self] result in
                switch result {
                case .success:
                    self?.sendIAPEvent("IAP_RESTORE_RESULT", ["ok": true])
                    self?.sendIAPProducts()
                case .failure(let error):
                    self?.sendIAPEvent("IAP_RESTORE_RESULT", ["ok": false, "message": error.localizedDescription])
                }
            }
        case "IAP_MANAGE":
            manager.openManageSubscriptions()
        default:
            break
        }
    }

    private func sendIAPProducts() {
        RevenueCatIAPManager.shared.products { [weak self] result in
            if case .success(let products) = result {
                self?.sendIAPEvent("IAP_PRODUCTS", ["products": products])
            }
        }
    }

    private func sendIAPEvent(_ name: String, _ detail: [String: Any]) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.sendIAPEvent(name, detail) }
            return
        }
        guard let url = webView?.url, isTrustedFlexaURL(url),
              JSONSerialization.isValidJSONObject(detail),
              let data = try? JSONSerialization.data(withJSONObject: detail),
              let json = String(data: data, encoding: .utf8) else { return }
        webView?.evaluateJavaScript(
            "window.dispatchEvent(new CustomEvent(\(String(reflecting: name)),{detail:\(json)}));",
            completionHandler: nil
        )
    }

    private func isTrustedFlexaFrame(_ message: WKScriptMessage) -> Bool {
        let origin = message.frameInfo.securityOrigin
        return message.frameInfo.isMainFrame
            && origin.protocol == "https"
            && (origin.host == "flexamarket.com" || origin.host.hasSuffix(".flexamarket.com"))
    }

    private func sendUploadResult(_ result: [String: Any]) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.sendUploadResult(result) }
            return
        }
        guard let url = webView?.url, isTrustedFlexaURL(url),
              JSONSerialization.isValidJSONObject(result),
              let data = try? JSONSerialization.data(withJSONObject: result),
              let json = String(data: data, encoding: .utf8) else { return }
        webView?.evaluateJavaScript(
            "window.dispatchEvent(new CustomEvent('flexa-upload-result',{detail:\(json)}));",
            completionHandler: nil
        )
    }

    private func isTrustedFlexaURL(_ url: URL) -> Bool {
        url.scheme == "https"
            && (url.host == "flexamarket.com" || (url.host?.hasSuffix(".flexamarket.com") ?? false))
    }
}

// MARK: – WKNavigationDelegate

extension WebViewController: WKNavigationDelegate {

    func webView(_ webView: WKWebView,
                 didStartProvisionalNavigation _: WKNavigation!) {
        retryWorkItem?.cancel()
        retryWorkItem = nil
        offlineView?.removeFromSuperview()
        offlineView = nil
        spinner.startAnimating()
    }

    func webView(_ webView: WKWebView, didFinish _: WKNavigation!) {
        retryWorkItem?.cancel()
        retryWorkItem = nil
        retryCount = 0
        offlineView?.removeFromSuperview()
        offlineView = nil
        spinner.stopAnimating()
        // Inject APNs token if we already have one (handles app re-open after token was received)
        if let token = NotificationDelegate.shared.apnsToken {
            injectPushToken(token)
        }
        // NOTE: Do NOT call handlePushPermissionBridge() here.
        // The website calls window.webkit.messageHandlers.requestPushPermission.postMessage({})
        // after the user logs in — that triggers the bridge above automatically.
        guard let host = webView.url?.host,
              host == "stripe.com" || host.hasSuffix(".stripe.com") else { return }
        let top = view.safeAreaInsets.top
        guard top > 0 else { return }
        let sat = Int(top)
        let js = "(function(){if(document.getElementById('__flexa_sat'))return;var b=document.createElement('div');b.id='__flexa_sat';b.style.cssText='position:fixed;top:0;left:0;right:0;height:" + sat.description + "px;background:#fff;z-index:2147483647;pointer-events:none;';(document.body||document.documentElement).appendChild(b);document.documentElement.style.paddingTop='" + sat.description + "px';})();"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    func webView(_ webView: WKWebView,
                 didFailProvisionalNavigation _: WKNavigation!, withError error: Error) {
        handleLoadFailure(error)
    }

    func webView(_ webView: WKWebView,
                 didFail _: WKNavigation!, withError error: Error) {
        handleLoadFailure(error)
    }

    func webView(_ webView: WKWebView,
                 decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.allow); return }
        let host = url.host ?? ""
        let isInApp = host == "flexamarket.com"
            || host.hasSuffix(".flexamarket.com")
            || host == "stripe.com" || host.hasSuffix(".stripe.com")
            || url.scheme == "about" || url.scheme == "blob"

        if isInApp { decisionHandler(.allow); return }

        let frame = action.targetFrame
        let isMainOrNewWindow = frame == nil || frame!.isMainFrame

        if isMainOrNewWindow {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
            decisionHandler(.cancel)
        } else {
            decisionHandler(.allow)
        }
    }
}

// MARK: – WKUIDelegate

extension WebViewController: WKUIDelegate {
    func webView(_ webView: WKWebView,
                 createWebViewWith _: WKWebViewConfiguration,
                 for action: WKNavigationAction,
                 windowFeatures _: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { webView.load(URLRequest(url: url)) }
        return nil
    }
}

// MARK: – Offline view

private final class OfflineView: UIView {
    private let retry: () -> Void
    init(retry: @escaping () -> Void) {
        self.retry = retry; super.init(frame: .zero); setup()
    }
    required init?(coder: NSCoder) { fatalError() }

    private func setup() {
        backgroundColor = UIColor(red: 0.06, green: 0.09, blue: 0.16, alpha: 1)

        let copy: (title: String, detail: String, retry: String)
        switch String((Locale.preferredLanguages.first ?? "en").prefix(2)) {
        case "ht":
            copy = ("Pa gen koneksyon", "Tcheke koneksyon entènèt ou epi eseye ankò.", "Eseye ankò")
        case "fr":
            copy = ("Hors connexion", "Vérifiez votre connexion Internet et réessayez.", "Réessayer")
        case "es":
            copy = ("Sin conexión", "Revisa tu conexión a Internet e inténtalo de nuevo.", "Reintentar")
        default:
            copy = ("No connection", "Check your internet connection and try again.", "Try again")
        }

        let title = UILabel()
        title.text = copy.title
        title.font = .preferredFont(forTextStyle: .title2)
        title.textColor = .white

        let sub = UILabel()
        sub.text = copy.detail
        sub.font = .preferredFont(forTextStyle: .body)
        sub.textColor = UIColor.white.withAlphaComponent(0.8)
        for label in [title, sub] {
            label.textAlignment = .center
            label.numberOfLines = 0
            label.adjustsFontForContentSizeCategory = true
        }

        var cfg = UIButton.Configuration.filled()
        cfg.title = copy.retry
        cfg.contentInsets = NSDirectionalEdgeInsets(top: 14, leading: 24, bottom: 14, trailing: 24)
        cfg.cornerStyle = .fixed
        cfg.background.cornerRadius = 12
        cfg.baseBackgroundColor = UIColor(red: 0.76, green: 0.25, blue: 0.05, alpha: 1)
        cfg.baseForegroundColor = .white
        cfg.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer {
            var attributes = $0
            attributes.font = .preferredFont(forTextStyle: .headline)
            return attributes
        }
        let btn = UIButton(configuration: cfg)
        btn.titleLabel?.adjustsFontForContentSizeCategory = true
        btn.titleLabel?.numberOfLines = 0
        btn.addTarget(self, action: #selector(retryTapped), for: .touchUpInside)

        let scroll = UIScrollView()
        scroll.translatesAutoresizingMaskIntoConstraints = false
        addSubview(scroll)
        let stack = UIStackView(arrangedSubviews: [title, sub, btn])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        scroll.addSubview(stack)
        let frame = scroll.frameLayoutGuide
        let content = scroll.contentLayoutGuide
        let fit = content.heightAnchor.constraint(equalTo: frame.heightAnchor)
        fit.priority = .defaultLow
        NSLayoutConstraint.activate([
            scroll.topAnchor.constraint(equalTo: safeAreaLayoutGuide.topAnchor),
            scroll.bottomAnchor.constraint(equalTo: safeAreaLayoutGuide.bottomAnchor),
            scroll.leadingAnchor.constraint(equalTo: safeAreaLayoutGuide.leadingAnchor),
            scroll.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor),
            content.widthAnchor.constraint(equalTo: frame.widthAnchor),
            content.heightAnchor.constraint(greaterThanOrEqualTo: frame.heightAnchor),
            fit,
            stack.centerYAnchor.constraint(equalTo: content.centerYAnchor),
            stack.topAnchor.constraint(greaterThanOrEqualTo: content.topAnchor, constant: 20),
            stack.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -24),
            btn.heightAnchor.constraint(greaterThanOrEqualToConstant: 48),
        ])
    }
    @objc private func retryTapped() { retry() }
}
