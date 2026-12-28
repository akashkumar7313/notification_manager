import 'constants.dart';

/// Navigation target carried by a notification or one of its actions.
///
/// Either [route] (an app route name resolved by a navigation adapter) or
/// [deepLink] (a validated URI) may be present. [params] are always strings.
class NotifyNavigation {
  const NotifyNavigation({
    this.route,
    this.params = const <String, String>{},
    this.deepLink,
  });

  final String? route;
  final Map<String, String> params;
  final String? deepLink;

  bool get isEmpty => route == null && deepLink == null;

  Map<String, Object?> toMap() {
    final map = <String, Object?>{};
    if (route != null) map['route'] = route;
    map['params'] = Map<String, Object?>.of(params);
    if (deepLink != null) map['deep_link'] = deepLink;
    return map;
  }

  factory NotifyNavigation.fromMap(Map<String, Object?> map) {
    return NotifyNavigation(
      route: map['route'] as String?,
      params: map['params'] is Map
          ? Map<String, String>.from(map['params'] as Map)
          : const <String, String>{},
      deepLink: map['deep_link'] as String?,
    );
  }
}

/// An action button attached to a notification (maximum of three).
class NotifyAction {
  const NotifyAction({
    required this.id,
    required this.title,
    this.destructive = false,
    this.navigation,
  });

  final String id;
  final String title;
  final bool destructive;

  /// Optional navigation override applied when this action is selected.
  final NotifyNavigation? navigation;

  Map<String, Object?> toMap() {
    final map = <String, Object?>{
      'id': id,
      'title': title,
      'destructive': destructive,
    };
    if (navigation != null) map['navigation'] = navigation!.toMap();
    return map;
  }

  factory NotifyAction.fromMap(Map<String, Object?> map) {
    final nav = map['navigation'];
    return NotifyAction(
      id: map['id'] as String,
      title: map['title'] as String,
      destructive: map['destructive'] as bool? ?? false,
      navigation: nav is Map
          ? NotifyNavigation.fromMap(Map<String, Object?>.from(nav))
          : null,
    );
  }
}

/// Validates the navigation-related parts of a deep link. Shared by the
/// protocol parser and the SDK navigation engine.
class NotifyLinkPolicy {
  NotifyLinkPolicy._();

  static const Set<String> alwaysRejectedSchemes = {
    'javascript',
    'data',
    'file',
    'vbscript',
    'blob',
    'about',
  };

  /// Returns the lower-cased scheme of [value], or `null` if it has none or is
  /// syntactically unusable.
  static String? schemeOf(String value) {
    final index = value.indexOf(':');
    if (index <= 0) return null;
    final scheme = value.substring(0, index).toLowerCase();
    if (!NotificationManagerPatterns.urlScheme.hasMatch(scheme)) return null;
    return scheme;
  }

  /// Whether [value] is an acceptable deep link under [options].
  static bool isAllowedDeepLink(
    String value, {
    required bool allowInsecureUrls,
    required Iterable<String> allowedLinkSchemes,
  }) {
    if (value.isEmpty ||
        value.length > NotificationManagerPayloadLimits.maxUrlLength) {
      return false;
    }
    if (value.contains(RegExp(r'[\s\u0000-\u001f]'))) return false;
    final scheme = schemeOf(value);
    if (scheme == null) return false;
    if (alwaysRejectedSchemes.contains(scheme)) return false;
    if (scheme == 'https') return true;
    if (scheme == 'http') return allowInsecureUrls;
    final allowed = allowedLinkSchemes.map((s) => s.toLowerCase()).toSet();
    return allowed.contains(scheme);
  }

  /// Whether [value] is an acceptable image URL under [options].
  static bool isAllowedImageUrl(
    String value, {
    required bool allowInsecureUrls,
  }) {
    if (value.isEmpty ||
        value.length > NotificationManagerPayloadLimits.maxUrlLength) {
      return false;
    }
    if (value.contains(RegExp(r'[\s\u0000-\u001f]'))) return false;
    final uri = Uri.tryParse(value);
    if (uri == null) return false;
    final scheme = uri.scheme.toLowerCase();
    final okScheme =
        scheme == 'https' || (scheme == 'http' && allowInsecureUrls);
    if (!okScheme) return false;
    if (uri.host.isEmpty) return false;
    if (uri.userInfo.isNotEmpty) return false;
    return true;
  }

  /// Whether a route name is safe to hand to a navigation adapter.
  static bool isSafeRoute(String route) {
    if (route.isEmpty ||
        route.length > NotificationManagerPayloadLimits.maxRouteLength) {
      return false;
    }
    if (route.contains('//') || route.contains('..')) return false;
    return NotificationManagerPatterns.route.hasMatch(route);
  }
}
