class Holder {
  Holder(this._items);
  final Object? _items;
}

void main() {
  final holder = Holder([2]);
  if (holder._items case [int item]) {
    print(item.isEven);
  }
}
