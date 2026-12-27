import 'dart:ffi';

typedef GetpidNative = Int32 Function();
typedef GetpidDart = int Function();

void main() {
  final library = DynamicLibrary.process();
  final getpid = library.lookupFunction<GetpidNative, GetpidDart>('getpid');

  print('PID 是正整数: ${getpid() > 0}');
  print('指针宽度: ${sizeOf<IntPtr>()}');
  print('Int32 大小: ${sizeOf<Int32>()}');
}
