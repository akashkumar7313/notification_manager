import UserNotifications

/// Notification Service Extension entry point for NotificationManager.
///
/// This is a **template** to be copied into a separate Xcode target
/// (`NotificationManagerNotificationService`) with its own bundle ID. The app's main
/// target must not include this file.
///
/// Purpose: handle `mutable-content = 1` FCM/APNs notifications so a remote
/// image can be downloaded and attached before the system displays the
/// notification. NotificationManager local notifications do not use this extension — they
/// attach images directly in `NotificationManagerPlugin.attachImageIfNeeded`.
///
/// To activate:
/// 1. Create a new Notification Service Extension target in Xcode.
/// 2. Add this file to the extension target (not the app target).
/// 3. Set the extension's bundle ID to `$(PRODUCT_BUNDLE_IDENTIFIER).notification-manager-service`.
/// 4. Add the extension to the app target under "Embedded Binaries".
/// 5. In the app's `Info.plist`, set `NSAppTransportSecurity` exceptions if
///    insecure image URLs are allowed (not recommended).
/// 6. In FCM payloads, set `apns.payload.aps.mutable-content = 1` and include
///    `notification_manager_payload` with an `image` URL; the extension will download and
///    attach it.
class NotificationManagerNotificationService: UNNotificationServiceExtension {

    var contentHandler: ((UNNotificationContent) -> Void)?
    var bestAttemptContent: UNMutableNotificationContent?
    var downloadTask: URLSessionDataTask?

    override func didReceive(
        _ request: UNNotificationRequest,
        withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
    ) {
        self.contentHandler = contentHandler
        self.bestAttemptContent = (request.content.mutableCopy() as? UNMutableNotificationContent)

        guard let content = bestAttemptContent else {
            contentHandler(request.content)
            return
        }

        // Only handle NotificationManager-marked payloads. Remote FCM notifications carry
        // the normalized payload under `notification_manager_payload` (JSON string) and a
        // marker `notification_manager_local` absent (remote != local).
        guard let userInfo = content.userInfo as? [String: Any],
              let payloadJSON = userInfo["notification_manager_payload"] as? String,
              let payloadData = payloadJSON.data(using: .utf8),
              let payload = try? JSONSerialization.jsonObject(with: payloadData) as? [String: Any],
              let imageUrl = payload["image"] as? String, !imageUrl.isEmpty else {
            contentHandler(content)
            return
        }

        guard let url = URL(string: imageUrl), url.scheme == "https" else {
            contentHandler(content)
            return
        }

        downloadTask = URLSession.shared.dataTask(with: url) { [weak self] data, response, error in
            defer { self?.downloadTask = nil }
            guard let self = self,
                  let content = self.bestAttemptContent,
                  error == nil,
                  let data = data,
                  data.count <= 5_000_000, // 5 MB cap for extension memory
                  let http = response as? HTTPURLResponse,
                  (200...299).contains(http.statusCode) else {
                self?.contentHandler?(content)
                return
            }

            let ext = url.pathExtension.isEmpty ? "jpg" : String(url.pathExtension.prefix(8))
            let tempURL = FileManager.default.temporaryDirectory
                .appendingPathComponent("notification-manager-nse-\(UUID().uuidString).\(ext)")
            do {
                try data.write(to: tempURL, options: .atomic)
                let attachment = try UNNotificationAttachment(
                    identifier: "notification_manager_image",
                    url: tempURL,
                    options: nil
                )
                content.attachments = [attachment]
            } catch {
                // Attachment failure is non-fatal: show without image.
            }
            self.contentHandler?(content)
        }
        downloadTask?.resume()
    }

    override func serviceExtensionTimeWillExpire() {
        // Called just before the extension will be terminated by the system.
        // Deliver whatever we have (possibly without the image) rather than
        // dropping the notification entirely.
        if let content = bestAttemptContent {
            contentHandler?(content)
        } else if let contentHandler = contentHandler {
            contentHandler(UNNotificationContent())
        }
    }
}
