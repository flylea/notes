class Box<T> {
  const Box(this.value);

  final T value;

  Box<U> map<U>(U Function(T value) transform) => Box(transform(value));
}

void main() {
  const numbers = Box<int>(3);
  final label = numbers.map((value) => '数值：$value');

  print(numbers.value);
  print(label.value);
  final Object dynamicLabel = label;
  print(dynamicLabel is Box<String>);
}
