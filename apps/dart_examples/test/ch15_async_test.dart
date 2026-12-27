import 'package:test/test.dart';

Future<String> fetchUserData(int userId) async {
  await Future.delayed(Duration(milliseconds: 100));

  if (userId <= 0) {
    throw Exception('无效的用户 ID');
  }

  return '用户 $userId 的数据';
}

Future<List<int>> fetchNumbers() async {
  await Future.delayed(Duration(milliseconds: 50));
  return [1, 2, 3, 4, 5];
}

void main() {
  group('异步测试', () {
    test('fetchUserData() 正常获取数据', () async {
      var data = await fetchUserData(1);
      expect(data, equals('用户 1 的数据'));
    });

    test('fetchUserData() 无效 ID 抛异常', () async {
      expect(() => fetchUserData(-1), throwsA(isA<Exception>()));
    });

    test('fetchNumbers() 返回正确的列表', () async {
      var numbers = await fetchNumbers();
      expect(numbers, hasLength(5));
      expect(numbers, contains(3));
      expect(numbers.first, equals(1));
    });

    test('连续异步操作', () async {
      var data1 = await fetchUserData(1);
      var data2 = await fetchUserData(2);

      expect(data1, isNot(equals(data2)));
      expect(data1, contains('1'));
      expect(data2, contains('2'));
    });
  });
}
