import Foundation
import Capacitor
import CryptoKit

/// Хранилище «ключ — значение» iCloud для синхронизации прогресса (js/native/icloud.js).
/// Данные лежат в iCloud пользователя под его Apple ID; iOS сама доставляет их на другие устройства.
/// Ключи файлов — с приставкой "f/". На всё приложение iCloud даёт 1 МБ: запись сверх лимита
/// отклоняется с кодом "quota" (JS сжимает прогресс и держит в облаке журнал только за последние месяцы).
@objc(CloudKVPlugin)
public class CloudKVPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CloudKVPlugin"
    public let jsName = "CloudKV"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
    ]

    private let store = NSUbiquitousKeyValueStore.default
    private let prefix = "f/"
    private let quota = 1_000_000
    private let margin = 24_000

    override public func load() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(changedExternally(_:)),
            name: NSUbiquitousKeyValueStore.didChangeExternallyNotification,
            object: store
        )
        store.synchronize()
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    /// Пришли данные с другого устройства (или первое скачивание из iCloud): JS запускает синхронизацию
    @objc private func changedExternally(_ note: Notification) {
        let reason = note.userInfo?[NSUbiquitousKeyValueStoreChangeReasonKey] as? Int ?? -1
        notifyListeners("change", data: ["reason": reason])
    }

    private static func rev(_ text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).prefix(10).map { String(format: "%02x", $0) }.joined()
    }

    /// available: на устройстве выполнен вход в iCloud и iCloud для приложения не выключен
    @objc func status(_ call: CAPPluginCall) {
        call.resolve(["available": FileManager.default.ubiquityIdentityToken != nil])
    }

    @objc func list(_ call: CAPPluginCall) {
        var files = JSObject()
        for (key, value) in store.dictionaryRepresentation where key.hasPrefix(prefix) {
            guard let text = value as? String else { continue }
            files[String(key.dropFirst(prefix.count))] = ["rev": Self.rev(text), "size": text.utf8.count] as JSObject
        }
        call.resolve(["files": files])
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty else {
            call.reject("name is required")
            return
        }
        if let text = store.string(forKey: prefix + name) {
            call.resolve(["text": text])
        } else {
            call.resolve(["text": NSNull()])
        }
    }

    /// files: { имя: текст | null } — null удаляет файл. Ответ: { files: { имя: { rev, size } } }
    @objc func write(_ call: CAPPluginCall) {
        guard let files = call.options["files"] as? [String: Any] else {
            call.reject("files is required")
            return
        }
        // Объём после записи: iCloud молча не примет больше лимита, поэтому проверяем заранее
        var sizes: [String: Int] = [:]
        for (key, value) in store.dictionaryRepresentation {
            sizes[key] = key.utf8.count + ((value as? String)?.utf8.count ?? 64)
        }
        for (name, value) in files {
            let key = prefix + name
            if let text = value as? String { sizes[key] = key.utf8.count + text.utf8.count } else { sizes[key] = nil }
        }
        if sizes.values.reduce(0, +) > quota - margin {
            call.reject("iCloud key-value storage is full", "quota")
            return
        }
        var out = JSObject()
        for (name, value) in files {
            let key = prefix + name
            if let text = value as? String {
                store.set(text, forKey: key)
                out[name] = ["rev": Self.rev(text), "size": text.utf8.count] as JSObject
            } else {
                store.removeObject(forKey: key)
            }
        }
        store.synchronize()
        call.resolve(["files": out])
    }
}
