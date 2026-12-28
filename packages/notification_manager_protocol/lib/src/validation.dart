/// A single validation problem (error or warning) with a stable code and a
/// dotted path into the payload (`data.order_id`, `actions[1].title`, ...).
class NotificationManagerIssue {
  const NotificationManagerIssue({
    required this.code,
    required this.path,
    required this.message,
  });

  final String code;
  final String path;
  final String message;

  Map<String, Object?> toMap() => {
    'code': code,
    'path': path,
    'message': message,
  };

  @override
  String toString() => 'NotificationManagerIssue($code @ $path: $message)';

  @override
  bool operator ==(Object other) =>
      other is NotificationManagerIssue &&
      other.code == code &&
      other.path == path &&
      other.message == message;

  @override
  int get hashCode => Object.hash(code, path, message);
}

/// Options controlling URL and deep-link safety checks.
class NotificationManagerProtocolOptions {
  const NotificationManagerProtocolOptions({
    this.allowInsecureUrls = false,
    this.allowedLinkSchemes = const <String>[],
  });

  /// Allows `http://` for images, deep links and audio. Defaults to `false`:
  /// only HTTPS is accepted unless the developer explicitly opts in.
  final bool allowInsecureUrls;

  /// Extra URI schemes accepted for `navigation.deep_link` (for example
  /// `myapp`). `https` is always accepted; `javascript`, `data`, `file`,
  /// `vbscript`, `blob` and `about` are always rejected.
  final List<String> allowedLinkSchemes;
}
