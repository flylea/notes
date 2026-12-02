import 'package:greet_cli/greet_cli.dart';

void main(List<String> args) {
  print(greet(args.isEmpty ? '世界' : args.first));
}
