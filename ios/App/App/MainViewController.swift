import AuthenticationServices
import UIKit
import Capacitor
import WidgetKit

class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MarelleWidgetPlugin())
        bridge?.registerPluginInstance(MarelleAuthPlugin())
    }
}

/// Transmet la série au widget, par le trousseau partagé avec lui.
@objc(MarelleWidgetPlugin)
class MarelleWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "MarelleWidgetPlugin"
    let jsName = "MarelleWidget"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
    ]

    @objc func update(_ call: CAPPluginCall) {
        guard let streak = call.getInt("streak"),
              let lastActivityOn = call.getString("lastActivityOn"),
              SharedStreak(streak: streak, lastActivityOn: lastActivityOn).save() else {
            call.reject("Widget indisponible.")
            return
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        SharedStreak.clear()
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}

/// Ouvre la connexion Google ou Apple dans la fenêtre d’iOS, qui se referme d’elle-même dès que le
/// serveur renvoie vers l’application.
@objc(MarelleAuthPlugin)
class MarelleAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    let identifier = "MarelleAuthPlugin"
    let jsName = "MarelleAuth"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
    ]

    private var session: ASWebAuthenticationSession?

    @objc func open(_ call: CAPPluginCall) {
        guard let value = call.getString("url"), let url = URL(string: value),
              url.scheme == "https" || url.scheme == "http" else {
            call.reject("Adresse de connexion invalide.")
            return
        }
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "fr.marelle.app") { callback, error in
                if let callback {
                    call.resolve(["url": callback.absoluteString])
                } else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                    call.resolve()
                } else {
                    call.reject("La connexion a échoué.")
                }
            }
            session.presentationContextProvider = self
            self.session = session
            if !session.start() {
                call.reject("Impossible d’ouvrir la connexion.")
            }
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}
