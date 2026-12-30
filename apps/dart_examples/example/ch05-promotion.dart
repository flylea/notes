int lengthOrZero(String? value) {
  if (value == null) return 0;
  return value.length;
}

void printLength(String? value) {
  if (value != null) {
    print(value.length);
  }
}

void main() {
  print(lengthOrZero(null));
  print(lengthOrZero('Dart'));
  printLength('hello');
  printLength(null);
}
