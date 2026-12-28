import UIKit
import UserNotifications
import ObjectiveC.runtime

/// Installs a swizzled `UNUserNotificationCenter.setDelegate:` so NotificationManager can
/// intercept local notifications while transparently forwarding every remote
/// notification callback to the app's real delegate (usually FlutterFire's
/// `FLTFirebaseMessagingPlugin` / `AppDelegate`).
final class NotificationManagerNotificationCenterProxy: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationManagerNotificationCenterProxy()

    private static var installed = false
    private let lock = NSLock()
    private weak var wrapped: UNUserNotificationCenterDelegate?

    private override init() {
        super.init()
    }

    static func install() {
        guard !installed else { return }
        installed = true

        let center = UNUserNotificationCenter.current()
        if let existing = center.delegate, existing !== shared {
            shared.updateWrapped(existing)
        }

        let cls: AnyClass = UNUserNotificationCenter.self
        let originalSelector = NSSelectorFromString("setDelegate:")
        let swizzledSelector = #selector(UNUserNotificationCenter.notification_manager_setDelegate(_:))
        guard let originalMethod = class_getInstanceMethod(cls, originalSelector),
              let swizzledMethod = class_getInstanceMethod(cls, swizzledSelector) else {
            return
        }
        method_exchangeImplementations(originalMethod, swizzledMethod)

        // Goes through the swizzled setter: keeps `wrapped` intact and installs
        // the proxy as the center's real delegate.
        center.delegate = shared
    }

    fileprivate func updateWrapped(_ delegate: UNUserNotificationCenterDelegate?) {
        lock.lock()
        wrapped = delegate
        lock.unlock()
    }

    private func currentWrapped() -> UNUserNotificationCenterDelegate? {
        lock.lock()
        let value = wrapped
        lock.unlock()
        return value
    }

    // MARK: - UNUserNotificationCenterDelegate

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        if NotificationManagerShared.isLocal(content: notification.request.content) {
            // Local NotificationManager notifications displayed while the app is in the
            // foreground must remain visible to the user.
            if #available(iOS 14.0, *) {
                completionHandler([.banner, .list, .sound])
            } else {
                completionHandler([.alert, .sound])
            }
            return
        }

        let selector = #selector(
            UNUserNotificationCenterDelegate.userNotificationCenter(
                _:willPresent:withCompletionHandler:
            )
        )
        if let wrapped = currentWrapped(), wrapped.responds(to: selector) {
            wrapped.userNotificationCenter?(
                center,
                willPresent: notification,
                withCompletionHandler: completionHandler
            )
        } else {
            // No delegate: match the default foreground behaviour while still
            // allowing the OS to present the notification.
            completionHandler([])
        }
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let content = response.notification.request.content
        guard NotificationManagerShared.isLocal(content: content) else {
            let selector = #selector(
                UNUserNotificationCenterDelegate.userNotificationCenter(
                    _:didReceive:withCompletionHandler:
                )
            )
            if let wrapped = currentWrapped(), wrapped.responds(to: selector) {
                wrapped.userNotificationCenter?(
                    center,
                    didReceive: response,
                    withCompletionHandler: completionHandler
                )
            } else {
                completionHandler()
            }
            return
        }

        handleLocalResponse(center: center, response: response)
        completionHandler()
    }

    private func handleLocalResponse(
        center: UNUserNotificationCenter,
        response: UNNotificationResponse
    ) {
        let content = response.notification.request.content
        guard let payload = NotificationManagerShared.payload(from: content) else {
            return
        }
        let identifier = (payload["id"] as? String)
            ?? content.userInfo[NotificationManagerShared.idKey] as? String
            ?? response.notification.request.identifier
        let actionIdentifier = response.actionIdentifier

        if actionIdentifier == UNNotificationDismissActionIdentifier {
            if NotificationManagerEventEmitter.shared.hasSink {
                NotificationManagerEventEmitter.shared.emit([
                    "type": "notification_dismissed",
                    "notification_id": identifier,
                    "from_local": true,
                ])
            }
            return
        }

        var actionId: String?
        if actionIdentifier != UNNotificationDefaultActionIdentifier,
           actionIdentifier != UNNotificationDismissActionIdentifier {
            actionId = actionIdentifier
        }

        let emitter = NotificationManagerEventEmitter.shared
        let hasSink = emitter.hasSink
        if !hasSink {
            // Cold start or plugin not attached yet: persist so
            // getInitialNotification() returns it once configure() runs.
            // Do not also buffer an event here: Dart consumes the initial
            // notification through getInitialNotification() and buffering
            // would deliver the same tap twice.
            NotificationManagerShared.saveInitialTap(
                payload: payload,
                actionId: actionId,
                notificationId: identifier
            )
        } else {
            var event: [String: Any] = [
                "type": "notification_tap",
                "payload": payload,
                "notification_id": identifier,
                "from_local": true,
                "cold_start": false,
            ]
            if let actionId = actionId {
                event["action_id"] = actionId
            }
            emitter.emit(event)
        }

        center.removeDeliveredNotifications(withIdentifiers: [
            response.notification.request.identifier,
        ])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        openSettingsFor notification: UNNotification?
    ) {
        guard let wrapped = currentWrapped() else { return }
        let selector = #selector(
            UNUserNotificationCenterDelegate.userNotificationCenter(_:openSettingsFor:)
        )
        if wrapped.responds(to: selector) {
            wrapped.userNotificationCenter?(center, openSettingsFor: notification)
        }
    }
}

extension UNUserNotificationCenter {
    /// Swizzled replacement. Before exchange this selector resolves to the
    /// original `setDelegate:` implementation (see `install()`).
    @objc func notification_manager_setDelegate(_ delegate: UNUserNotificationCenterDelegate?) {
        let proxy = NotificationManagerNotificationCenterProxy.shared
        if delegate !== proxy {
            proxy.updateWrapped(delegate)
        }
        // Calls the original setDelegate: implementation with the proxy.
        self.notification_manager_setDelegate(proxy)
    }
}
