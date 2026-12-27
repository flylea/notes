import 'dart:math' as math;
import 'dart:math' show sqrt;

bool isValidPackageName(String value) =>
    RegExp(r'^[a-z][a-z0-9_]*$').hasMatch(value);

String libraryPath(String chapter) => 'lib/ch$chapter.dart';

List<String> publicApiFiles(Iterable<String> paths) =>
    paths
        .where(
          (path) => path.startsWith('lib/') && !path.startsWith('lib/src/'),
        )
        .toList()
      ..sort();

void main() {
  print(isValidPackageName('dart_examples'));
  print(isValidPackageName('Bad-Name'));
  print(libraryPath('03'));
  print(publicApiFiles(['lib/src/a.dart', 'lib/a.dart', 'test/a_test.dart']));
  print('max=${math.max(3, 7)}, sqrt=${sqrt(81)}');
}
