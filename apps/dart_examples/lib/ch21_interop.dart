import 'dart:ffi';

class ApiNote {
  const ApiNote(this.text);

  final String text;
}

@ApiNote('只能作为元数据，不能运行时反射')
class NativeBridge {
  static const int pointerBytes = 8;
}

String nativeTypeFor(String type) => switch (type) {
  'int32' => 'Int32',
  'uint64' => 'Uint64',
  'double' => 'Double',
  'char*' => 'Pointer<Uint8>',
  _ => throw ArgumentError('未知 C 类型：$type'),
};

int nativePointerSize() => sizeOf<IntPtr>();

String platformDecision({required bool browser, required bool needsNative}) {
  if (browser && needsNative) return '使用 js_interop 或 WebAssembly，FFI 不可用';
  if (needsNative) return '使用 FFI，并隔离平台加载';
  return '优先保持纯 Dart';
}
