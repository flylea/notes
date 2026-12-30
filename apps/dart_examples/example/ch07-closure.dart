Function makeCounter([int start = 0]) {
  var count = start;
  return () => ++count;
}

void main() {
  final counter = makeCounter(3);
  print(counter());
  print(counter());

  final other = makeCounter();
  print(other());
  print(counter());
}
