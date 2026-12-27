import 'dart:io';

import 'package:code_assets/code_assets.dart';
import 'package:hooks/hooks.dart';

void main(List<String> args) async {
  await build(args, (input, output) async {
    if (!input.config.buildCodeAssets) return;

    final targetOS = input.config.code.targetOS;
    final extension = switch (targetOS) {
      OS.macOS => 'dylib',
      OS.linux => 'so',
      _ => null,
    };
    if (extension == null) {
      throw UnsupportedError('本示例只验证 macOS 和 Linux：${targetOS.name}');
    }

    final source = input.packageRoot.resolve('src/add.c').toFilePath();
    final library = input.outputDirectory.resolve('libadd.$extension');
    final linkerFlag = targetOS == OS.macOS ? '-dynamiclib' : '-shared';
    final result = await Process.run('clang', [
      linkerFlag,
      '-fPIC',
      '-o',
      library.toFilePath(),
      source,
    ]);
    if (result.exitCode != 0) {
      throw StateError('C 编译失败：${result.stderr}');
    }

    output.dependencies.add(input.packageRoot.resolve('src/add.c'));
    output.assets.code.add(
      CodeAsset(
        package: input.packageName,
        name: 'src/add.dart',
        file: library,
        linkMode: DynamicLoadingBundled(),
      ),
    );
  });
}
