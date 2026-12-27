class Version {
  const Version(this.major, this.minor, this.patch);

  factory Version.parse(String raw) {
    final parts = raw.split('.');
    if (parts.length != 3) {
      throw FormatException('版本需要三段：$raw');
    }
    return Version(
      int.parse(parts[0]),
      int.parse(parts[1]),
      int.parse(parts[2]),
    );
  }

  final int major;
  final int minor;
  final int patch;

  bool isAtLeast(Version other) {
    final own = major * 10000 + minor * 100 + patch;
    final theirs = other.major * 10000 + other.minor * 100 + other.patch;
    return own >= theirs;
  }

  @override
  String toString() => '$major.$minor.$patch';
}

bool compatibleWithCaret(Version candidate, Version minimum) =>
    candidate.isAtLeast(minimum) && candidate.major == minimum.major;

List<String> chooseFirstCandidate(Map<String, List<String>> candidates) {
  final result = <String>[];
  for (final entry in candidates.entries) {
    result.add('${entry.key}:${entry.value.first}');
  }
  return result;
}

void main() {
  final current = Version.parse('3.14.1');
  print(current);
  print(current.isAtLeast(const Version(3, 14, 0)));
  print(compatibleWithCaret(const Version(4, 0, 0), current));
  print(
    chooseFirstCandidate({
      'http': ['1.6.0', '2.0.0'],
      'test': ['1.26.0'],
    }),
  );
}
