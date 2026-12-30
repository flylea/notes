extension type Meters(double value) implements double {
  Meters operator +(Meters other) => Meters(value + other.value);

  Meters operator *(double factor) => Meters(value * factor);
}

void main() {
  final first = Meters(1.5);
  final second = Meters(2.0);
  final total = first + second;

  print(total.value);
  print((total * 2).value);
  print(total.abs().runtimeType);
  print(total.runtimeType);
}
