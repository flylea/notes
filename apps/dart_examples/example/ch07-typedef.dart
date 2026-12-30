typedef IntOperation = int Function(int left, int right);
typedef Mapper<T, R> = R Function(T value);

int add(int left, int right) => left + right;
int multiply(int left, int right) => left * right;
String label(int value) => '结果：$value';

int reduceInts(List<int> values, int initial, IntOperation operation) {
  var total = initial;
  for (final value in values) {
    total = operation(total, value);
  }
  return total;
}

void main() {
  final IntOperation operation = multiply;
  final Mapper<int, String> mapper = label;

  print(operation(10, 5));
  print(reduceInts([1, 2, 3], 0, add));
  print(mapper(operation(3, 4)));
}
