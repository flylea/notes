int stringLength(Object? value) {
  if (value is String) return value.length;
  return 0;
}

String upper(Object? value) {
  if (value is! String) return '不是字符串';
  return value.toUpperCase();
}

int? nullableLength(String? value) {
  if (value != null) return value.length;
  return null;
}

class Profile {
  Profile(this.nickname);
  String? nickname;
}

int nicknameLength(Profile profile) {
  final nickname = profile.nickname;
  if (nickname == null) return 0;
  return nickname.length;
}

void main() {
  print(stringLength('Dart'));
  print(stringLength(42));
  print(upper('dart'));
  print(upper(null));
  print(nullableLength('Flutter'));
  print(nullableLength(null));
  print(nicknameLength(Profile('小明')));
  print(nicknameLength(Profile(null)));
}
