import 'package:flutter/material.dart';

void main() => runApp(const DemoApp());

class DemoApp extends StatelessWidget {
  const DemoApp({super.key});

  @override
  Widget build(BuildContext context) {
    return const MaterialApp(home: CounterPage());
  }
}

class CounterPage extends StatefulWidget {
  const CounterPage({super.key});

  @override
  State<CounterPage> createState() => _CounterPageState();
}

class _CounterPageState extends State<CounterPage> {
  var _count = 0;
  var _loading = false;

  Future<void> _incrementAsync() async {
    setState(() => _loading = true);
    await Future<void>.delayed(const Duration(milliseconds: 10));
    if (!mounted) return;
    setState(() {
      _loading = false;
      _count++;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Dart 到 Flutter')),
      body: Center(
        child: Text(_loading ? '加载中' : '点击次数：$_count'),
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: _loading ? null : _incrementAsync,
        child: const Icon(Icons.add),
      ),
    );
  }
}
