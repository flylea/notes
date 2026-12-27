import 'dart:ffi';

@Native<Int32 Function(Int32, Int32)>(
  assetId: 'package:native_hooks_example/src/add.dart',
)
external int addI32(int left, int right);
