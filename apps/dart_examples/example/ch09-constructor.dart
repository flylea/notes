class Point(final int x, final int y) {
  Point.zero() : this(0, 0);

  int get distanceSquared => x * x + y * y;
}

class Vector {
  final int x;
  final int y;

  new(this.x, this.y);

  new zero() : this(0, 0);

  int get normSquared => x * x + y * y;
}

void main() {
  print(Point(3, 4).distanceSquared);
  print(Point.zero().distanceSquared);
  print(Vector(3, 4).normSquared);
  print(Vector.zero().normSquared);
}
