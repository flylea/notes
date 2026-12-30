String? findName(int id) => id == 1 ? '小明' : null;

void main() {
  final name = findName(1);
  print(name!.length);

  try {
    print(findName(2)!.length);
  } on TypeError catch (error) {
    print(error);
  }
}
