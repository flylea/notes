abstract class MessageFormatter {
  const MessageFormatter();

  String formatMessage(String message);

  String formatUpper(String message) => formatMessage(message).toUpperCase();
}

class PrefixFormatter extends MessageFormatter {
  const PrefixFormatter(this.prefix);

  final String prefix;

  @override
  String formatMessage(String message) => '$prefix $message';
}

void main() {
  final MessageFormatter formatter = PrefixFormatter('note:');
  print(formatter.formatMessage('done'));
  print(formatter.formatUpper('done'));
  print(formatter is PrefixFormatter);
}
