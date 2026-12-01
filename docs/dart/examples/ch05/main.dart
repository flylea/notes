class User {
  User({required this.name});

  final String name;
}

User? findUser(String id) {
  if (id == 'u_001') return User(name: '小明');
  return null;
}

void main() {
  String? name;
  print(name ?? '匿名');

  name = '小明';
  print(name.length);

  final user = findUser('u_001');
  if (user != null) {
    print('找到：${user.name}');
  }
}
