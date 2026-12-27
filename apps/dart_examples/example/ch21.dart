import 'dart:ffi';

class ApiNote {
  const ApiNote(this.text);

  final String text;
}

@ApiNote('注解是给工具读取的静态信息')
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
  if (browser && needsNative) {
    return '使用 js_interop 或 WebAssembly，FFI 不可用';
  }
  if (needsNative) return '使用 FFI，并隔离平台加载';
  return '优先保持纯 Dart';
}

void main() {
  print(nativeTypeFor('uint64'));
  print(nativePointerSize());
  print(platformDecision(browser: true, needsNative: true));
  print(platformDecision(browser: false, needsNative: true));
  print(platformDecision(browser: true, needsNative: false));

  print(const ApiNote('注解随代码编译，但不会自动生成界面').text);
  print(NativeBridge.pointerBytes);
}
