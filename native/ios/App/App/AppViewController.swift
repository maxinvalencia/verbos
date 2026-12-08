import UIKit
import Capacitor

/// Экран приложения: тот же CAPBridgeViewController, плюс свои нативные модули (не из npm-пакетов).
class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(CloudKVPlugin())
        bridge?.registerPluginInstance(StoreReviewPlugin())
    }
}
