import 'dart:math' as math;
import 'dart:math' show sqrt;

import 'package:dart_examples/ch03_project.dart';

void main() {
  print('max=${math.max(3, 7)}, sqrt=${sqrt(81)}');
  print(isValidPackageName('flush_task'));
  print(publicApiFiles(['lib/a.dart', 'lib/src/b.dart']));
}
