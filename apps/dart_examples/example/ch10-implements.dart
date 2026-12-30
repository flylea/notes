abstract interface class Notifier {
  void send(String message);
}

abstract interface class Auditable {
  int get sentCount;
}

class ConsoleNotifier implements Notifier, Auditable {
  final List<String> sent = [];

  @override
  void send(String message) => sent.add(message);

  @override
  int get sentCount => sent.length;
}

void main() {
  final notifier = ConsoleNotifier()..send('完成');
  final Notifier asInterface = notifier;

  print(notifier.sentCount);
  print(notifier.sent.single);
  print(asInterface is Auditable);
}
