abstract interface class Notifier {
  void send(String message);
}

abstract interface class Auditable {
  int get sentCount;
}

abstract class MessageFormatter {
  String formatMessage(String message);
}

mixin PrefixMixin on MessageFormatter {
  @override
  String formatMessage(String message) => '[通知] $message';
}

mixin BracketMixin on MessageFormatter {
  @override
  String formatMessage(String message) => '【${super.formatMessage(message)}】';
}

class ConsoleNotifier extends MessageFormatter
    with PrefixMixin
    implements Notifier, Auditable {
  final List<String> sent = [];

  @override
  void send(String message) => sent.add(formatMessage(message));

  @override
  int get sentCount => sent.length;
}

class StackedNotifier extends MessageFormatter
    with PrefixMixin, BracketMixin
    implements Notifier {
  final List<String> sent = [];

  @override
  void send(String message) => sent.add(formatMessage(message));
}

class Animal {
  const Animal(this.name);

  final String name;

  String speak() => '$name 发出声音';
}

class Dog extends Animal {
  const Dog(super.name);

  @override
  String speak() => '$name：汪汪';
}

void main() {
  final Dog dog = Dog('阿黄');
  Animal animal = dog;
  print(animal.speak());

  final console = ConsoleNotifier()..send('完成');
  print(console.sent.single);
  print(console.sentCount);

  final Notifier notifier = console;
  notifier.send('再次完成');
  print(console.sent.last);

  final stacked = StackedNotifier()..send('完成');
  print(stacked.sent.single);

  final Object value = stacked;
  print(value is Notifier);
}
