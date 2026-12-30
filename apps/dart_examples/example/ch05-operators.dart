void main() {
  String? username;

  print(username ?? '访客');
  username ??= '新用户';
  print(username);
  print(lengthOf(null));
  print(lengthOf('Hello'));
}

int? lengthOf(String? value) => value?.length;
