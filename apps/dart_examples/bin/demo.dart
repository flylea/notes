import 'dart:async';

import 'package:dart_examples/dart_examples.dart';

Future<void> main(List<String> args) async {
  final chapter = args.isEmpty ? '01' : args.first.padLeft(2, '0');
  print('第 $chapter 章示例');
  switch (chapter) {
    case '01':
      final user = const User(name: '小明', age: 18);
      print(greetUser(user));
      print(runtimeTargets().join('、'));
      print(inspectRuntimeType(2.0));
    case '02':
      const constraint = SdkConstraint('3.14.0', '4.0.0');
      print(constraint.accepts('3.14.1'));
      print(joinedCommand(commandFor('migrate')));
      print(joinedCommand(commandFor('test')));
    case '03':
      print(isValidPackageName('dart_examples'));
      print(libraryPath('03'));
      print(
        publicApiFiles(['lib/src/a.dart', 'lib/a.dart', 'test/a_test.dart']),
      );
    case '04':
      print(declarationFor(changes: false, compileTime: true));
      print(numberKind('2.5'));
      print(inspectText('A👨‍👩‍👧'));
    case '05':
      print(safeLength(null));
      print(describeName('  小明  '));
      print(firstOrNullInt([7, 8]));
    case '06':
      print(grade(75));
      print(evenNumbers(7));
      print(samePrecedenceResult());
    case '07':
      final counter = makeCounter(3);
      print(counter());
      print(counter());
      print(applyTwice(3, (value) => value * 2));
    case '08':
      print(uniqueInOrder([2, 1, 2, 3]));
      print(groupByLength(['a', 'bb', 'cc']));
      print(compactScores([1, null, 3]));
    case '09':
      final user = User(name: '小明', age: 18);
      print(user.name);
      print(Point.zero().distanceSquared);
      print(ValueBox.same(2).value);
    case '10':
      final notifier = ConsoleNotifier()..send('完成');
      print(notifier.sent.single);
      final stacked = StackedNotifier()..send('完成');
      print(stacked.sent.single.endsWith('完成'));
      final Object value = stacked;
      print(value is Notifier);
    case '11':
      final box = const Box<int>(3);
      print(box.map((value) => value * 2).value);
      print(sumBy(['a', 'bbb'], (value) => value.length));
      print(runtimeTypes(<String>['a']));
    case '12':
      print(await loadSequential([1, 2]));
      print(await loadParallel([1, 2]));
      print(await describeFuture(Future<String>.error(StateError('离线'))));
    case '13':
      print(await collect(countdown(3)));
      print(await collect(trimLines(Stream.fromIterable([' a ', '', 'b']))));
      print(
        await collect(
          debounce(
            Stream.fromIterable([1, 2]),
            const Duration(milliseconds: 1),
          ),
        ),
      );
    case '14':
      print(unpackOr(parsePositive('8'), 0));
      print(unpackOr(parsePositive('-1'), 0));
      print(await retry(() async => 42));
    case '15':
      final current = Version.parse('3.14.1');
      print(current.isAtLeast(const Version(3, 14, 0)));
      print(compatibleWithCaret(current, const Version(3, 0, 0)));
      print(
        cheapestResolution({
          'http': ['1.6.0', '2.0.0'],
        }),
      );
    case '16':
      print(OrderStatus.fromCode('A').label);
      print(describeJson({'type': 'text', 'value': '你好', 'extra': true}));
      print(describeStatus(null));
    case '17':
      const point = (x: 1, y: 2);
      print(move(point, dx: 2));
      print(describeState(const Data('完成')));
      print(maxOf(point, (x: 5, y: 0)));
    case '18':
      print('  '.isBlank);
      print([3, 1, 2].sortedBy((value) => value));
      print(fetchUser(UserId.checked('u_42')));
    case '19':
      print(await sumInIsolate([1, 2, 3]));
      print(await pingPong('你好'));
      print(
        await mapInPool([
          [1, 2],
          [3],
        ]),
      );
    case '20':
      print(stringLength('Dart'));
      print(covarianceProbe().length);
      print(typeFamily(<String>['a']));
    case '21':
      print(nativeTypeFor('uint64'));
      print(nativePointerSize());
      print(platformDecision(browser: true, needsNative: true));
    case '22':
      var state = const CounterState();
      state = startLoading(state);
      print(renderLabel(state));
      state = finishLoading(state, ok: true);
      print(renderLabel(increment(state)));
    default:
      throw ArgumentError('章节应在 01～22：$chapter');
  }
}
