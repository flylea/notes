List<String> commandFor(String action) => switch (action) {
  'analyze' => ['dart', 'analyze'],
  'format' => ['dart', 'format', '.'],
  'test' => ['dart', 'test'],
  'migrate' => ['dart', 'migrate', '--dry-run'],
  _ => throw ArgumentError.value(action, 'action', '未知命令'),
};

void main() {
  for (final action in ['analyze', 'format', 'test', 'migrate']) {
    print(commandFor(action).join(' '));
  }
}
