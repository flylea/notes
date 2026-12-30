abstract interface class Repository<T> {
  T? findById(String id);
  void save(String id, T value);
}

class MemoryRepository<T> implements Repository<T> {
  final Map<String, T> _items = {};

  @override
  T? findById(String id) => _items[id];

  @override
  void save(String id, T value) => _items[id] = value;
}

void main() {
  final users = MemoryRepository<String>();
  users.save('u1', '小明');

  print(users.findById('u1'));
  print(users.findById('u2'));
}
