bool isValidPackageName(String value) =>
    RegExp(r'^[a-z][a-z0-9_]*$').hasMatch(value);

List<String> publicApiFiles(Iterable<String> paths) =>
    paths
        .where(
          (path) => path.startsWith('lib/') && !path.startsWith('lib/src/'),
        )
        .toList()
      ..sort();

void main() {
  final paths = ['lib/src/a.dart', 'lib/a.dart', 'test/a_test.dart'];

  print(isValidPackageName('dart_examples'));
  print(isValidPackageName('Bad-Name'));
  print(publicApiFiles(paths));
}
