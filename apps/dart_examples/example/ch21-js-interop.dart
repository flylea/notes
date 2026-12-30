import 'dart:js_interop';

@JS('console.log')
external void log(JSAny? value);

void main() {
  log('Hello from Dart JS interop'.toJS);
}
