class Point {
  const Point(this.x, this.y);

  final int x;
  final int y;

  int get sum => x + y;

  @override
  bool operator ==(Object other) =>
      other is Point && other.x == x && other.y == y;

  @override
  int get hashCode => Object.hash(x, y);

  @override
  String toString() => 'Point($x, $y)';
}

void main() {
  const point = Point(1, 2);
  print(point);
  print(point == const Point(1, 2));
  print(point.sum);
  final x = 1;
  print({point, Point(x, 2)});
}
