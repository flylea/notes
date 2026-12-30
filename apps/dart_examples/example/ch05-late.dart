late String token;
late String uninitialized;

void main() {
  token = 'ready';
  print(token);

  try {
    print(uninitialized);
  } catch (error) {
    print(error.runtimeType);
    print(error);
  }
}
