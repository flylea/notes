import 'package:test/test.dart';

class Database {
  bool isConnected = false;

  void connect() {
    isConnected = true;
    print('  数据库已连接');
  }

  void disconnect() {
    isConnected = false;
    print('  数据库已断开');
  }

  String query(String sql) {
    if (!isConnected) throw Exception('未连接数据库');
    return '查询结果: $sql';
  }
}

void main() {
  group('Database 测试', () {
    late Database db;

    setUp(() {
      db = Database();
      db.connect();
      print('  [setUp] 准备测试环境');
    });

    tearDown(() {
      db.disconnect();
      print('  [tearDown] 清理测试环境');
    });

    test('query() 正常查询', () {
      var result = db.query('SELECT * FROM users');
      expect(result, contains('users'));
    });

    test('query() 连接后可以执行多次查询', () {
      var r1 = db.query('SELECT 1');
      var r2 = db.query('SELECT 2');
      expect(r1, isNotEmpty);
      expect(r2, isNotEmpty);
    });

    test('未连接时查询会抛异常', () {
      db.disconnect();
      expect(() => db.query('SELECT 1'), throwsException);
    });
  });
}
