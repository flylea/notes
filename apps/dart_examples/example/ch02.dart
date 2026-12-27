import 'dart:io';

class SdkVersion {
  const SdkVersion(this.major, this.minor, this.patch);

  factory SdkVersion.parse(String raw) {
    final parts = raw.split('.');
    if (parts.length != 3) {
      throw FormatException('版本号需要三段：$raw');
    }
    return SdkVersion(
      int.parse(parts[0]),
      int.parse(parts[1]),
      int.parse(parts[2]),
    );
  }

  final int major;
  final int minor;
  final int patch;

  bool isAtLeast(SdkVersion other) {
    final own = major * 10000 + minor * 100 + patch;
    final target = other.major * 10000 + other.minor * 100 + other.patch;
    return own >= target;
  }

  @override
  String toString() => '$major.$minor.$patch';
}

List<String> commandFor(String action) => switch (action) {
  'analyze' => ['dart', 'analyze'],
  'format' => ['dart', 'format', '.'],
  'test' => ['dart', 'test'],
  'migrate' => ['dart', 'migrate', '--dry-run'],
  _ => throw ArgumentError.value(action, 'action', '未知命令'),
};

void main() {
  final current = SdkVersion.parse(Platform.version.split(' ').first);
  const required = SdkVersion(3, 14, 0);

  print('${Platform.operatingSystem} / $current');
  print('满足 >= $required：${current.isAtLeast(required)}');
  print(commandFor('analyze').join(' '));
  print(commandFor('format').join(' '));
  print(commandFor('migrate').join(' '));
}
