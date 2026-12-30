void main() {
  const first = #demo;
  const second = #helloWorld;
  const third = #demo;

  print(first);
  print(second);
  print(first == third);

  final metadata = {#author: '示例', #version: '1.0.0'};
  print(metadata[#author]);
}
