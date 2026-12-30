String nativeTypeFor(String type) => switch (type) {
  'int32' => 'Int32',
  'uint64' => 'Uint64',
  'double' => 'Double',
  'char*' => 'Pointer<Uint8>',
  _ => throw ArgumentError('未知 C 类型：$type'),
};

String platformDecision({required bool browser, required bool needsNative}) {
  if (browser && needsNative) {
    return '使用 js_interop 或 WebAssembly，FFI 不可用';
  }
  if (needsNative) return '使用 FFI，并隔离平台加载';
  return '优先保持纯 Dart';
}

void main() {
  print(nativeTypeFor('uint64'));
  print(platformDecision(browser: true, needsNative: true));
  print(platformDecision(browser: false, needsNative: true));
  print(platformDecision(browser: true, needsNative: false));
}
