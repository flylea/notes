typedef GridPoint = ({int x, int y});

GridPoint move(GridPoint point, {int dx = 0, int dy = 0}) =>
    (x: point.x + dx, y: point.y + dy);

void main() {
  const point = (x: 1, y: 2);
  const moved = (x: 3, y: 2);

  print(point);
  print(move(point, dx: 2));
  print(moved == (x: 3, y: 2));
  print(point.x);
  print(point.y);

  final (:x, :y) = point;
  print('$x,$y');

  const pair = (200, 'Dart', ok: true);
  print(pair.$1);
  print(pair.$2);
  print(pair.ok);

  final (code, text, :ok) = pair;
  print('$code $text $ok');
}
