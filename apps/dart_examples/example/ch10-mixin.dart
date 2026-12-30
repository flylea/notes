abstract class MessageFormatter {
  String formatMessage(String message) => message;
}

mixin PrefixMixin on MessageFormatter {
  @override
  String formatMessage(String message) => '[通知] $message';
}

mixin BracketMixin on MessageFormatter {
  @override
  String formatMessage(String message) => '【${super.formatMessage(message)}】';
}

class PrefixOnly extends MessageFormatter with PrefixMixin {}

class Stacked extends MessageFormatter with PrefixMixin, BracketMixin {}

class PrefixLast extends MessageFormatter with BracketMixin, PrefixMixin {}

void main() {
  print(PrefixOnly().formatMessage('完成'));
  print(Stacked().formatMessage('完成'));
  print(PrefixLast().formatMessage('完成'));
}
