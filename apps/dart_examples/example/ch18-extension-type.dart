extension type UserId(String value) {
  UserId.checked(this.value) {
    if (!RegExp(r'^u_\d+$').hasMatch(value)) {
      throw FormatException('非法用户 ID：$value');
    }
  }
}

String fetchUser(UserId id) => '用户 ${id.value.substring(2)}';

void main() {
  final id = UserId.checked('u_42');
  print(fetchUser(id));
  print(id.value.runtimeType);

  try {
    UserId.checked('42');
  } on FormatException catch (error) {
    print(error.message);
  }
}
