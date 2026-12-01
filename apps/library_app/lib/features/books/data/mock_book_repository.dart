import 'dart:async';

import 'package:library_app/core/failures.dart';
import 'package:library_app/features/books/domain/book.dart';
import 'package:library_app/features/books/domain/book_repository.dart';

class MockBookRepository implements BookRepository {
  MockBookRepository({
    List<Book>? books,
    Set<String>? favorites,
    bool online = true,
    this.latency = const Duration(milliseconds: 120),
  })  : _books = List.of(books ?? _seedBooks),
        _favorites = Set.of(favorites ?? const {}),
        _online = online;

  final List<Book> _books;
  final Set<String> _favorites;
  final Duration latency;
  final _changes = StreamController<void>.broadcast();
  bool _online;

  bool get online => _online;

  set online(bool value) {
    _online = value;
    _changes.add(null);
  }

  @override
  Stream<void> get changes => _changes.stream;

  @override
  Future<BookPage> browse({
    String query = '',
    String? cursor,
    int limit = 8,
  }) async {
    await _wait();
    final lowered = query.trim().toLowerCase();
    final filtered = lowered.isEmpty
        ? List<Book>.of(_books)
        : _books
            .where(
              (book) =>
                  book.title.toLowerCase().contains(lowered) ||
                  book.author.toLowerCase().contains(lowered) ||
                  (book.isbn ?? '').contains(lowered),
            )
            .toList(growable: false);
    final offset = int.tryParse(cursor ?? '0') ?? 0;
    final items = filtered.skip(offset).take(limit).toList(growable: false);
    final nextOffset = offset + items.length;
    return BookPage(
      items: items,
      nextCursor: nextOffset < filtered.length ? '$nextOffset' : null,
      total: filtered.length,
    );
  }

  @override
  Future<Book> byId(String id) async {
    await _wait();
    return _find(id);
  }

  @override
  Future<void> borrow(String id) async {
    await _wait();
    if (!_online) {
      throw const OfflineFailure();
    }
    final book = _find(id);
    if (!book.isAvailable) {
      throw const ConflictFailure('库存不足，暂时借不到');
    }
    final index = _books.indexWhere((item) => item.id == id);
    _books[index] = book.copyWith(stock: book.stock - 1);
    _changes.add(null);
  }

  @override
  Future<void> returnBook(String id) async {
    await _wait();
    final index = _books.indexWhere((item) => item.id == id);
    if (index == -1) {
      throw const NotFoundFailure('找不到这本书');
    }
    final book = _books[index];
    _books[index] = book.copyWith(stock: book.stock + 1);
    _changes.add(null);
  }

  @override
  Future<Set<String>> favoriteIds() async {
    await _wait();
    return Set.unmodifiable(_favorites);
  }

  @override
  Future<void> setFavorite(String id, bool favorite) async {
    await _wait();
    if (favorite) {
      _favorites.add(id);
    } else {
      _favorites.remove(id);
    }
    _changes.add(null);
  }

  Book _find(String id) {
    for (final book in _books) {
      if (book.id == id) {
        return book;
      }
    }
    throw const NotFoundFailure('找不到这本书');
  }

  Future<void> _wait() async {
    if (latency > Duration.zero) {
      await Future<void>.delayed(latency);
    }
  }

  static const _seedBooks = [
    Book(
      id: 'book-01',
      title: 'Dart 语言精讲',
      author: '林一',
      stock: 4,
      isbn: '9787000000011',
      description: '从类型系统到异步模型，建立稳定的 Dart 基础。',
    ),
    Book(
      id: 'book-02',
      title: 'Flutter 布局与渲染',
      author: '周衡',
      stock: 2,
      isbn: '9787000000028',
      description: '用约束、Element 和 RenderObject 解释界面为什么长这样。',
    ),
    Book(
      id: 'book-03',
      title: '状态管理的边界',
      author: '陈舟',
      stock: 0,
      isbn: '9787000000035',
      description: '从 setState 到 Riverpod，按变化范围选择状态方案。',
    ),
    Book(
      id: 'book-04',
      title: '可测试的 Flutter 应用',
      author: '许宁',
      stock: 3,
      isbn: '9787000000042',
      description: '单元、Widget、集成与 Golden 测试的分工。',
    ),
    Book(
      id: 'book-05',
      title: '移动端网络层设计',
      author: '沈知',
      stock: 1,
      isbn: '9787000000059',
      description: '超时、重试、取消、错误映射和令牌刷新。',
    ),
    Book(
      id: 'book-06',
      title: '离线优先',
      author: '顾南',
      stock: 2,
      isbn: '9787000000066',
      description: '缓存、同步队列、冲突处理和幂等写入。',
    ),
    Book(
      id: 'book-07',
      title: 'Postgres 与 RLS 实战',
      author: '陆遥',
      stock: 5,
      isbn: '9787000000073',
      description: '把权限写进数据库，而不是只写在按钮上。',
    ),
    Book(
      id: 'book-08',
      title: 'Flutter 性能排查',
      author: '程野',
      stock: 2,
      isbn: '9787000000080',
      description: '从帧图、时间线到图片解码和内存泄漏。',
    ),
    Book(
      id: 'book-09',
      title: '动画与交互',
      author: '苏禾',
      stock: 3,
      isbn: '9787000000097',
      description: '隐式、显式、手势和物理动画的选型。',
    ),
    Book(
      id: 'book-10',
      title: 'Flutter 工程化',
      author: '叶川',
      stock: 1,
      isbn: '9787000000103',
      description: '目录、lint、CI、构建缓存和发布流水线。',
    ),
    Book(
      id: 'book-11',
      title: '从需求到架构',
      author: '唐清',
      stock: 4,
      isbn: '9787000000110',
      description: '先写用例，再决定分层和接口。',
    ),
    Book(
      id: 'book-12',
      title: 'Dart 异步编程',
      author: '林一',
      stock: 6,
      isbn: '9787000000127',
      description: '事件循环、Future、Stream 与 Isolate。',
    ),
    Book(
      id: 'book-13',
      title: 'Flutter 路由设计',
      author: '周衡',
      stock: 2,
      isbn: '9787000000134',
      description: '声明式路由、深链、守卫和多套栈。',
    ),
    Book(
      id: 'book-14',
      title: '移动端安全',
      author: '沈知',
      stock: 3,
      isbn: '9787000000141',
      description: '令牌存储、越权、日志脱敏和发布签名。',
    ),
    Book(
      id: 'book-15',
      title: '数据建模与序列化',
      author: '陆遥',
      stock: 4,
      isbn: '9787000000158',
      description: '不可变模型、JSON 边界和版本兼容。',
    ),
  ];
}
