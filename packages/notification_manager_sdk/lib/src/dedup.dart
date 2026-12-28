/// Small time-windowed key ledger used to deduplicate events such as repeated
/// notification clicks and duplicate foreground deliveries.
class NotificationManagerDeduplicator {
  NotificationManagerDeduplicator({
    required this.window,
    this.maxEntries = 500,
    DateTime Function()? clock,
  }) : assert(!window.isNegative, 'window must not be negative'),
       assert(maxEntries > 0, 'maxEntries must be positive'),
       _clock = clock ?? DateTime.now;

  final Duration window;
  final int maxEntries;
  final DateTime Function() _clock;

  // Insertion-ordered: earliest entries are evicted first when full.
  final Map<String, DateTime> _seen = <String, DateTime>{};

  /// Whether [key] was marked less than [window] ago.
  bool isDuplicate(String key) {
    final markedAt = _seen[key];
    if (markedAt == null) return false;
    if (_expired(markedAt)) {
      _seen.remove(key);
      return false;
    }
    return true;
  }

  /// Returns `true` when [key] was not seen within [window] (and marks it);
  /// `false` when it is a duplicate.
  bool checkAndMark(String key) {
    if (isDuplicate(key)) return false;
    _seen[key] = _clock();
    _trim();
    return true;
  }

  bool _expired(DateTime markedAt) => _clock().difference(markedAt) >= window;

  void _trim() {
    if (_seen.length <= maxEntries) return;
    _seen.removeWhere((String _, DateTime markedAt) => _expired(markedAt));
    while (_seen.length > maxEntries) {
      _seen.remove(_seen.keys.first);
    }
  }

  int get length => _seen.length;

  void clear() => _seen.clear();
}
