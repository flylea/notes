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
