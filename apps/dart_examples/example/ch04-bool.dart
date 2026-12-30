void main() {
  final loggedIn = true;
  final hasPermission = false;

  print(loggedIn && hasPermission);
  print(!loggedIn);

  if (loggedIn) {
    print('已经登录');
  }
}
