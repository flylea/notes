class Counter {
  Counter(this.label) {
    total++;
  }

  static int total = 0;
  final String label;
}

void main() {
  final first = Counter('A');
  final second = Counter('B');
  print('${Counter.total} ${first.label} ${second.label}');
}
