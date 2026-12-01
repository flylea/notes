class Item {
  const Item(this.name, this.price);

  final String name;
  final double price;
}

class Cart {
  final _items = <Item>[];

  List<Item> get items => List.unmodifiable(_items);
  double get total => _items.fold(0, (sum, item) => sum + item.price);

  void add(Item item) => _items.add(item);
  void clear() => _items.clear();
}
