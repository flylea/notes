import 'dart:convert';
import 'dart:typed_data';

import 'package:dart_examples/dart_examples.dart';
import 'package:dart_examples/stdlib.dart';
import 'package:test/test.dart';

void main() {
  group('01', () {
    test(
      '值对象生成问候语',
      () => expect(greetUser(const User(name: '小明', age: 18)), '你好，小明'),
    );
    test('列出执行目标', () => expect(runtimeTargets(), contains('WebAssembly')));
    test('运行时区分 int 和 double', () => expect(inspectRuntimeType(2.0), 'double'));
  });

  group('02', () {
    test(
      'SDK 约束包含 3.14.1',
      () => expect(
        const SdkConstraint('3.14.0', '4.0.0').accepts('3.14.1'),
        isTrue,
      ),
    );
    test(
      '迁移命令先运行 dry-run',
      () => expect(commandFor('migrate'), contains('--dry-run')),
    );
    test(
      '命令可以展示给读者',
      () => expect(joinedCommand(const ['dart', 'test']), 'dart test'),
    );
  });

  group('03', () {
    test(
      '包名只使用小写字母、数字和下划线',
      () => expect(isValidPackageName('Bad-Name'), isFalse),
    );
    test('库路径指向 lib', () => expect(libraryPath('03'), 'lib/ch03.dart'));
    test('lib/src 不直接导出', () {
      expect(publicApiFiles(['lib/a.dart', 'lib/src/b.dart']), ['lib/a.dart']);
    });
  });

  group('04', () {
    test(
      '编译期值用 const',
      () => expect(declarationFor(changes: false, compileTime: true), 'const'),
    );
    test('num.parse 保留整数和浮点类别', () => expect(numberKind('2.5'), 'double'));
    test('字形簇和 UTF-16 长度不同', () {
      final result = inspectText('A👨‍👩‍👧');
      expect(result['graphemes'], 2);
      expect(result['length'], greaterThan(2));
    });
  });

  group('05', () {
    test('空字符串安全取值', () => expect(safeLength(null), 0));
    test('先判空再读取', () => expect(describeName('  小明  '), '小明'));
    test('空集合返回 null', () => expect(firstOrNullInt(<int>[]), isNull));
  });

  group('06', () {
    test('switch 表达式分类', () => expect(grade(75), '及格'));
    test('集合 for 和 if 筛选', () => expect(evenNumbers(7), [0, 2, 4, 6]));
    test('位运算优先级需要括号', () => expect(samePrecedenceResult(), isTrue));
  });

  group('07', () {
    test('闭包保留状态', () {
      final counter = makeCounter(3);
      expect([counter(), counter()], [4, 5]);
    });
    test('函数可以作为参数', () => expect(applyTwice(3, (value) => value * 2), 12));
    test('默认值只借给本次调用', () => expect(describeCall(name: '小明'), '小明 来自厦门'));
  });

  group('08', () {
    test('去重并保留首次出现顺序', () => expect(uniqueInOrder([2, 1, 2, 3]), [2, 1, 3]));
    test('分组保存空列表之外的结果', () => expect(groupByLength(['a', 'bb'])[1], ['a']));
    test('空感知元素跳过 null', () => expect(compactScores([1, null, 3]), [1, 3]));
  });

  group('09', () {
    test('私有命名参数对外叫 name', () => expect(User(name: '小明', age: 18).name, '小明'));
    test('主构造函数声明字段', () => expect(Point(2, 3).distanceSquared, 13));
    test('const 构造函数可写 assert', () => expect(const Age(1).value, 1));
    test('简洁构造函数省略类名', () => expect(Vector.zero().normSquared, 0));
    test('setter 拒绝空昵称', () {
      final account = NicknameAccount(name: '小明');
      expect(() => account.name = '  ', throwsArgumentError);
    });
    test('静态成员由实例共享', () {
      final before = Counter.total;
      Counter('测试');
      expect(Counter.total, before + 1);
    });
  });

  group('10', () {
    test(
      'mixin 增加能力',
      () => expect(ConsoleNotifier()..send('完成'), isA<Notifier>()),
    );
    test('右侧 mixin 覆盖同名方法', () {
      final value = StackedNotifier()..send('完成');
      expect(value.sent.single, endsWith('完成'));
    });
    test('接口约束调用方式', () {
      final Notifier notifier = ConsoleNotifier();
      notifier.send('完成');
      expect((notifier as ConsoleNotifier).sent.single, endsWith('完成'));
    });
  });

  group('11', () {
    test(
      '泛型保留输入信息',
      () => expect(const Box(3).map((value) => '$value').value, '3'),
    );
    test(
      '泛型函数减少重复',
      () => expect(sumBy(['a', 'bbb'], (value) => value.length), 4),
    );
    test(
      '运行时能区分 List<String>',
      () => expect(runtimeTypes(<String>['a']), ['List<String>']),
    );
  });

  group('12', () {
    test('串行和并发结果一致', () async {
      expect(await loadSequential([1, 2]), await loadParallel([1, 2]));
    });
    test('await 把错误带进 try', () async {
      expect(
        await describeFuture(Future<String>.error(StateError('离线'))),
        contains('失败'),
      );
    });
    test('Future.any 返回先完成的结果', () async {
      expect(await firstCompleted([Future.value(1), delayedValue(2)]), 1);
    });
    test('无效用户 ID 通过 Future 抛出 ArgumentError', () async {
      expect(loadProfile(-1), throwsArgumentError);
    });
    test('Future.wait 汇总并发结果', () async {
      expect(await Future.wait([loadScore(1), loadScore(2)]), [11, 12]);
    });
  });

  group('13', () {
    test(
      'async* 生成连续值',
      () async => expect(await collect(countdown(3)), [3, 2, 1]),
    );
    test('转换链逐项清洗', () async {
      expect(await collect(trimLines(Stream.fromIterable([' a ', '', 'b']))), [
        'a',
        'b',
      ]);
    });
    test('debounce 只保留停顿后的值', () async {
      final values = await collect(
        debounce(Stream.fromIterable([1, 2]), const Duration(milliseconds: 1)),
      );
      expect(values, [2]);
    });
  });

  group('14', () {
    test('成功值可以解包', () => expect(unpackOr(parsePositive('8'), 0), 8));
    test(
      'FormatException 被映射为 Failure',
      () => expect(unpackOr(parsePositive('x'), 0), 0),
    );
    test('重试成功后停止', () async {
      var attempts = 0;
      final result = await retry(() async {
        attempts++;
        if (attempts < 2) throw StateError('暂时失败');
        return 9;
      });
      expect((result, attempts), (9, 2));
    });
  });

  group('15', () {
    test('解析三段版本', () => expect(Version.parse('3.14.1').toString(), '3.14.1'));
    test('caret 不跨主版本', () {
      expect(
        compatibleWithCaret(const Version(4, 0, 0), const Version(3, 14, 0)),
        isFalse,
      );
    });
    test('解析器选择候选版本的第一个', () {
      expect(
        cheapestResolution({
          'http': ['1.6.0', '2.0.0'],
        }),
        ['http:1.6.0'],
      );
    });
  });

  group('16', () {
    test('增强枚举保存字段', () => expect(OrderStatus.fromCode('A').label, '已支付'));
    test(
      'Map 模式忽略额外键',
      () => expect(describeJson({'type': 'text', 'value': 'hi'}), '文本：hi'),
    );
    test('可空枚举由 null 分支收口', () => expect(describeStatus(null), '未选择'));
  });

  group('17', () {
    test('Record 是结构值', () => expect((x: 1, y: 2), (x: 1, y: 2)));
    test('更新命名字段不改原值', () => expect(move((x: 1, y: 2), dx: 2), (x: 3, y: 2)));
    test(
      'sealed switch 覆盖全部状态',
      () => expect(describeState(const Data('完成')), '成功：完成'),
    );
  });

  group('18', () {
    test('扩展方法给 String 加能力', () => expect('  '.isBlank, isTrue));
    test(
      '扩展类型阻止普通字符串混入',
      () => expect(fetchUser(UserId.checked('u_42')), '用户 42'),
    );
    test(
      '校验构造拒绝脏数据',
      () => expect(() => UserId.checked('42'), throwsFormatException),
    );
  });

  group('19', () {
    test(
      'Isolate.run 返回计算结果',
      () async => expect(await sumInIsolate([1, 2, 3]), 6),
    );
    test('端口完成请求和回复', () async => expect(await pingPong('你好'), 'echo:你好'));
    test(
      '多个 Isolate 可以并发计算',
      () async => expect(
        await mapInPool([
          [1, 2],
          [3],
        ]),
        [
          [2, 4],
          [6],
        ],
      ),
    );
  });

  group('20', () {
    test('is 检查触发类型提升', () => expect(stringLength('Dart'), 4));
    test('协变写入在运行时检查', () => expect(covarianceProbe().single, isA<Dog>()));
    test('switch 同时使用类型和守卫', () => expect(typeFamily(2), '正整数'));
  });

  group('21', () {
    test('C 类型映射到 FFI 类型', () => expect(nativeTypeFor('uint64'), 'Uint64'));
    test('本机指针宽度可查询', () => expect(nativePointerSize(), anyOf(4, 8)));
    test(
      'Web 不能使用 dart:ffi',
      () => expect(
        platformDecision(browser: true, needsNative: true),
        contains('js_interop'),
      ),
    );
  });

  group('22', () {
    test('不可变状态通过复制更新', () {
      const before = CounterState();
      final after = increment(before);
      expect((before.count, after.count), (0, 1));
    });
    test('加载态和完成态可预测', () {
      var state = startLoading(const CounterState());
      state = finishLoading(state, ok: true);
      expect(state, isA<CounterState>());
      expect(state.count, 1);
    });
    test(
      '界面标签由状态派生',
      () => expect(renderLabel(startLoading(const CounterState())), '加载中'),
    );
  });

  group('附录：标准库', () {
    test('JSON 编码与对象解码', () {
      final raw = encodeJson({'name': '小明', 'age': 18});
      expect(decodeJsonObject(raw)['name'], '小明');
    });
    test('Base64 保留 UTF-8 文本', () => expect(base64RoundTrip('你好'), '你好'));
    test(
      'ByteData 读取大端整数',
      () =>
          expect(readUint32BigEndian(Uint8List.fromList([0, 0, 0, 42]), 0), 42),
    );
    test('流式 UTF-8 解码读取首行', () async {
      final stream = Stream<List<int>>.value(utf8.encode('第一行\n第二行').toList());
      expect(await readFirstLine(stream), '第一行');
    });
    test('dart:io 写入并清理临时目录', () async {
      expect(await writeAndReadRoundTrip('内容'), '内容');
    });
    test('Zone 接住未归属 Future 的异步错误', () async {
      expect(await caughtAsyncError(), startsWith('caught:'));
    });
  });
}
