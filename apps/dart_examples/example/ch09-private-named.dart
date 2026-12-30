class NicknameAccount {
  NicknameAccount({required this._name});

  String _name;

  String get name => _name;

  set name(String value) {
    final trimmed = value.trim();
    if (trimmed.isEmpty) {
      throw ArgumentError('昵称不能为空');
    }
    _name = trimmed;
  }
}

void main() {
  final account = NicknameAccount(name: '小明');
  account.name = '小红';
  print(account.name);

  try {
    account.name = '  ';
  } on ArgumentError catch (error) {
    print('修改失败: ${error.message}');
  }
}
