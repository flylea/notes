int safeLength(String? value) => value?.length ?? 0;

String displayName(String? name) {
  final trimmed = name?.trim();
  if (trimmed == null || trimmed.isEmpty) return '匿名用户';
  return trimmed;
}

int? firstOrNull(Iterable<int> values) {
  final iterator = values.iterator;
  return iterator.moveNext() ? iterator.current : null;
}

int forceLength(String? value) => value!.length;

void printLength(String? value) {
  if (value != null) {
    print(value.length);
  }
}

void main() {
  String? city;

  print(safeLength(null));
  print(safeLength('Dart'));
  print(displayName('  小明  '));
  print(displayName('   '));
  print(firstOrNull([7, 8]));
  print(firstOrNull(<int>[]));

  print(city ?? '未填写');
  city ??= '厦门';
  print(city);

  printLength('hello');

  print(forceLength('Dart'));

  late String token;
  token = 'ready';
  print(token);
}
