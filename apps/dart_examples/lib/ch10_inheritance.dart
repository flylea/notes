abstract interface class Notifier {
  void send(String message);
}

mixin PrefixMixin {
  String prefix = '[通知]';

  String formatMessage(String message) => '$prefix $message';
}

mixin TimestampMixin {
  String formatMessage(String message) =>
      '${DateTime.now().millisecondsSinceEpoch}: $message';
}

class ConsoleNotifier with PrefixMixin implements Notifier {
  final List<String> sent = [];

  @override
  void send(String message) => sent.add(formatMessage(message));
}

class StackedNotifier with PrefixMixin, TimestampMixin implements Notifier {
  final List<String> sent = [];

  @override
  void send(String message) => sent.add(formatMessage(message));
}
