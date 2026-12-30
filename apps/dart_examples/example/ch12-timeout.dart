import 'dart:async';

Future<String> slowRequest() async {
  await Future<void>.delayed(const Duration(milliseconds: 50));
  return '迟到';
}

Future<void> main() async {
  try {
    await slowRequest().timeout(const Duration(milliseconds: 5));
  } on TimeoutException {
    print('等待超时');
  }
}
