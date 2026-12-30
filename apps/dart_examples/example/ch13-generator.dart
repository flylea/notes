Stream<int> countdown(int start) async* {
  for (var value = start; value > 0; value--) {
    yield value;
  }
}

Future<void> main() async {
  print(await countdown(3).toList());
}
