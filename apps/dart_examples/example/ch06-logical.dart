String accessLabel({required bool loggedIn, required bool isAdmin}) {
  if (loggedIn && isAdmin) return '管理员';
  if (loggedIn) return '普通用户';
  return '访客';
}

void main() {
  print(accessLabel(loggedIn: true, isAdmin: false));
  print(accessLabel(loggedIn: true, isAdmin: true));

  const age = 20;
  print(age >= 18 && age < 60 ? '成人' : '其他');
  print(!false);
}
