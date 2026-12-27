int safeLength(String? value) => value?.length ?? 0;

String describeName(String? name) {
  final trimmed = name?.trim();
  if (trimmed == null || trimmed.isEmpty) return '匿名用户';
  return trimmed;
}

int? firstOrNullInt(Iterable<int> values) {
  final iterator = values.iterator;
  return iterator.moveNext() ? iterator.current : null;
}

class Account {
  Account({required this.nickname});

  final String nickname;
}
