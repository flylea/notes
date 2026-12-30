String pickGreeting(bool morning) {
  final String greeting;
  if (morning) {
    greeting = '早上好';
  } else {
    greeting = '下午好';
  }
  return greeting;
}

void main() {
  print(pickGreeting(true));
  print(pickGreeting(false));
}
