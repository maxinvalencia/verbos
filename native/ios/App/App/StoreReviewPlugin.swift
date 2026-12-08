import Foundation
import Capacitor
import StoreKit

/// Системное окно оценки App Store (js/native/review.js решает, когда просить).
/// iOS сама решает, показывать ли окно: не больше трёх раз за 365 дней, и не тем, кто уже оценил эту версию.
/// В сборках из Xcode окно показывается всегда (оценка не отправляется), в TestFlight — никогда.
@objc(StoreReviewPlugin)
public class StoreReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreReviewPlugin"
    public let jsName = "StoreReview"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
    ]

    /// Ответ: { requested } — просьба передана системе (показано ли окно, узнать нельзя)
    @objc func request(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else {
                call.resolve(["requested": false])
                return
            }
            AppStore.requestReview(in: scene)
            call.resolve(["requested": true])
        }
    }
}
