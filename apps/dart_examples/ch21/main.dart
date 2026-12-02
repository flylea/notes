class ApiField {
  const ApiField(this.name);

  final String name;
}

class User {
  const User({@ApiField('user_name') required this.name});

  @ApiField('user_name')
  final String name;
}

void main() {
  const user = User(name: '小明');
  print(user.name);
}
