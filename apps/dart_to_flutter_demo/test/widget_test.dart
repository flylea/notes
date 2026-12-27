import 'package:dart_to_flutter_demo/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('点击按钮后计数增加', (tester) async {
    await tester.pumpWidget(const DemoApp());
    expect(find.text('点击次数：0'), findsOneWidget);

    await tester.tap(find.byType(FloatingActionButton));
    await tester.pump();
    expect(find.text('加载中'), findsOneWidget);

    await tester.pump(const Duration(milliseconds: 10));
    expect(find.text('点击次数：1'), findsOneWidget);
  });
}
