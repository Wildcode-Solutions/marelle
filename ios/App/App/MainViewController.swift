import UIKit
import Capacitor
import WidgetKit

class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MarelleWidgetPlugin())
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
