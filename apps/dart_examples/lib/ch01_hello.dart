class User {
  const User({required this.name, required this.age});

  final String name;
  final int age;
}

String greetUser(User user) => '你好，${user.name}';

List<String> runtimeTargets() => const [
  'JIT',
  'AOT',
  'JavaScript',
  'WebAssembly',
];

String inspectRuntimeType(Object value) => switch (value) {
  int() => 'int',
  double() => 'double',
  String() => 'String',
  _ => 'other',
};
