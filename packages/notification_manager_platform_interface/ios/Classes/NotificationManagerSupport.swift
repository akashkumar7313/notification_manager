import Foundation
import UIKit
import UserNotifications

/// Shared keys and persistence helpers used by the iOS engine.
enum NotificationManagerShared {
    static let localKey = "notification_manager_local"
    static let payloadKey = "notification_manager_payload"
    static let payloadJSONKey = "notification_manager_payload_json"
    static let idKey = "notification_manager_id"
    static let scheduledAtKey = "notification_manager_scheduled_at_ms"
    static let localKeyInPayload = "notification_manager_is_local"

    static let defaultsDedupKey = "notification_manager_ios_dedup"
    static let defaultsInitialKey = "notification_manager_ios_initial_tap"
    static let defaultsBadgeKey = "notification_manager_ios_badge_count"
    static let defaultsPendingKey = "notification_manager_ios_pending"

    static func requestIdentifier(for id: String) -> String {
        return "notification_manager_\(id)"
    }

    static func payload(from content: UNNotificationContent) -> [String: Any]? {
        let userInfo = content.userInfo
        if let dict = userInfo[payloadKey] as? [String: Any] {
            return dict
        }
        if let anyDict = userInfo[payloadKey] as? [AnyHashable: Any] {
            return stringKeyed(anyDict)
        }
        if let json = userInfo[payloadJSONKey] as? String,
           let data = json.data(using: .utf8),
           let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            return object
        }
        return nil
    }

    static func isLocal(content: UNNotificationContent) -> Bool {
        if let local = content.userInfo[localKey] as? Bool {
            return local
        }
        if let local = content.userInfo[localKey] as? NSNumber {
            return local.boolValue
        }
        return false
    }

    static func isLocalContent(_ content: UNNotificationContent) -> Bool {
        return isLocal(content: content)
    }

    static func userDefaultsInt64(_ key: String, default defaultValue: Int64) -> Int64 {
        if let value = UserDefaults.standard.object(forKey: key) as? NSNumber {
            return value.int64Value
        }
        return defaultValue
    }

    static func userDefaultsBool(_ key: String, default defaultValue: Bool) -> Bool {
        if let value = UserDefaults.standard.object(forKey: key) as? NSNumber {
            return value.boolValue
        }
        return defaultValue
    }

    static func optionalInt64(_ value: Any?) -> Int64? {
        if let number = value as? NSNumber { return number.int64Value }
        if let value = value as? Int { return Int64(value) }
        if let value = value as? Int64 { return value }
        return nil
    }

    static func optionalBool(_ value: Any?) -> Bool? {
        if let number = value as? NSNumber { return number.boolValue }
        if let value = value as? Bool { return value }
        return nil
    }

    static func stringKeyed(_ dict: [AnyHashable: Any]) -> [String: Any] {
        var result: [String: Any] = [:]
        for (key, value) in dict {
            if let key = key as? String {
                result[key] = value
            }
        }
        return result
    }

    /// Recursively turns Flutter map values into property-list-safe values,
    /// dropping NSNull entries (UNNotificationContent rejects them).
    static func plistSafe(_ value: Any?) -> Any? {
        switch value {
        case is NSNull:
            return nil
        case let string as String:
            return string
        case let bool as Bool:
            return NSNumber(value: bool)
        case let number as NSNumber:
            return number
        case let intValue as Int:
            return NSNumber(value: intValue)
        case let doubleValue as Double:
            return NSNumber(value: doubleValue)
        case let dict as [String: Any]:
            var result: [String: Any] = [:]
            for (key, item) in dict {
                if key == "notification_manager_is_local" { continue }
                if let safe = plistSafe(item) {
                    result[key] = safe
                }
            }
            return result
        case let dict as [AnyHashable: Any]:
            return plistSafe(stringKeyed(dict))
        case let array as [Any]:
            return array.compactMap { plistSafe($0) }
        default:
            return String(describing: value)
        }
    }

    static func saveInitialTap(payload: [String: Any], actionId: String?, notificationId: String? = nil) {
        var entry: [String: Any] = [
            "payload": payload,
            "from_local": true,
        ]
        if let actionId = actionId, !actionId.isEmpty {
            entry["action_id"] = actionId
        }
        let identifier = notificationId ?? (payload["id"] as? String) ?? ""
        if !identifier.isEmpty {
            entry["notification_id"] = identifier
        }
        UserDefaults.standard.set(entry, forKey: defaultsInitialKey)
    }

    static func consumeInitialTap() -> [String: Any]? {
        guard let entry = UserDefaults.standard.dictionary(forKey: defaultsInitialKey) else {
            return nil
        }
        UserDefaults.standard.removeObject(forKey: defaultsInitialKey)
        guard var payload = entry["payload"] as? [String: Any] else { return nil }
        // Payloads round-tripped through UserDefaults may have NSNumber values;
        // the Flutter codec handles those. Ensure the default key exists.
        if payload["id"] == nil {
            if let identifier = payload["notification_id"] as? String {
                payload["id"] = identifier
            }
        }
        var result: [String: Any] = [
            "payload": payload,
            "from_local": true,
            "cold_start": true,
        ]
        if let identifier = entry["notification_id"] as? String, !identifier.isEmpty {
            result["notification_id"] = identifier
        } else if let identifier = payload["id"] as? String, !identifier.isEmpty {
            result["notification_id"] = identifier
        }
        if let actionId = entry["action_id"] as? String, !actionId.isEmpty {
            result["action_id"] = actionId
        }
        return result
    }

    static func nowMs() -> Int64 {
        return Int64(Date().timeIntervalSince1970 * 1000.0)
    }
}

/// Loads and caches remote images under explicit size and scheme limits.
enum NotificationManagerImageLoader {
    static let defaultMaxBytes = 10 * 1024 * 1024
    static let timeout: TimeInterval = 12

    private static let cacheDirectory: URL = {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSTemporaryDirectory())
        let dir = base.appendingPathComponent("notification-manager-images", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()

    static func isSafeRemoteURL(_ value: String, allowInsecure: Bool) -> Bool {
        guard let url = URL(string: value), let scheme = url.scheme?.lowercased() else {
            return false
        }
        if scheme == "https" { return url.host?.isEmpty == false }
        if scheme == "http" { return allowInsecure && url.host?.isEmpty == false }
        return false
    }

    static func fileName(for urlString: String) -> String {
        var hash: UInt64 = 1469598103934665603
        for byte in urlString.utf8 {
            hash ^= UInt64(byte)
            hash = hash &* 1099511628211
        }
        return String(format: "%016llx", hash)
    }

    /// Downloads the image to a temporary file. Completion is called on an
    /// arbitrary queue and receives nil on any failure.
    static func download(
        _ urlString: String,
        allowInsecure: Bool,
        maxBytes: Int = defaultMaxBytes,
        timeout: TimeInterval = NotificationManagerImageLoader.timeout,
        completion: @escaping (URL?) -> Void
    ) {
        guard isSafeRemoteURL(urlString, allowInsecure: allowInsecure),
              let url = URL(string: urlString) else {
            return completion(nil)
        }

        let ext = url.pathExtension.isEmpty ? "jpg" : String(url.pathExtension.prefix(8))
        let destination = cacheDirectory
            .appendingPathComponent("\(fileName(for: urlString)).\(ext)")

        if let attrs = try? FileManager.default.attributesOfItem(atPath: destination.path),
           let size = attrs[.size] as? NSNumber, size.intValue > 0,
           size.intValue <= maxBytes {
            return completion(destination)
        }

        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = timeout
        config.timeoutIntervalForResource = timeout
        let session = URLSession(configuration: config)
        var request = URLRequest(url: url)
        request.setValue("image/*", forHTTPHeaderField: "Accept")

        let task = session.dataTask(with: request) { data, response, error in
            defer { session.finishTasksAndInvalidate() }
            guard error == nil, let data = data else { return completion(nil) }
            if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
                return completion(nil)
            }
            if data.count > maxBytes {
                return completion(nil)
            }
            do {
                try data.write(to: destination, options: .atomic)
                completion(destination)
            } catch {
                completion(nil)
            }
        }
        task.resume()
    }
}
