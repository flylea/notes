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

  bool isAtLeast(SdkVersion other) =>
      major * 10000 + minor * 100 + patch >=
      other.major * 10000 + other.minor * 100 + other.patch;

  @override
  String toString() => '$major.$minor.$patch';
}

void main() {
  final current = SdkVersion.parse('3.14.1');
  const required = SdkVersion(3, 14, 0);

  print('当前版本：$current');
  print('满足 >= $required：${current.isAtLeast(required)}');
}
