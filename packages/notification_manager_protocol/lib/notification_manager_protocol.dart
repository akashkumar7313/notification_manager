/// Shared NotificationManager protocol v1.0: payload parsing, validation, FCM mapping,
/// event names and inbox models.
///
/// The TypeScript implementation in `js/` and the native Kotlin/Swift parsers
/// mirror these rules and are verified against the same `fixtures/`.
library;

export 'src/constants.dart';
export 'src/events.dart';
export 'src/fcm.dart';
export 'src/inbox_item.dart';
export 'src/navigation.dart';
export 'src/parser.dart';
export 'src/payload.dart';
export 'src/validation.dart';
