class Age {
  const Age(this.value) : assert(value >= 0);

  final int value;
}

void main() {
  print(const Age(18).value);
}
