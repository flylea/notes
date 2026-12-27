import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

String encodeJson(Map<String, Object?> value) => jsonEncode(value);

Map<String, Object?> decodeJsonObject(String source) {
  final value = jsonDecode(source);
  if (value is! Map<String, Object?>) {
    throw const FormatException('需要 JSON 对象');
  }
  return value;
}

String base64RoundTrip(String text) {
  final bytes = utf8.encode(text);
  return utf8.decode(base64Decode(base64Encode(bytes)));
}

int readUint32BigEndian(Uint8List bytes, int offset) {
  if (offset < 0 || offset + 4 > bytes.length) {
    throw RangeError.range(offset, 0, bytes.length - 4, 'offset');
  }
  return ByteData.sublistView(bytes).getUint32(offset, Endian.big);
}

Future<String> readFirstLine(Stream<List<int>> bytes) async {
  final lines = bytes.transform(utf8.decoder).transform(const LineSplitter());
  await for (final line in lines) {
    return line;
  }
  return '';
}

Future<String> writeAndReadRoundTrip(String text) async {
  final directory = await Directory.systemTemp.createTemp('dart_note_');
  final file = File('${directory.path}/sample.txt');
  try {
    await file.writeAsString(text);
    return file.readAsStringSync();
  } finally {
    await directory.delete(recursive: true);
  }
}

Future<String> caughtAsyncError() async {
  final result = Completer<String>();
  runZonedGuarded(
    () {
      scheduleMicrotask(() {
        throw StateError('后台任务失败');
      });
    },
    (error, stackTrace) {
      if (!result.isCompleted) result.complete('caught:$error');
    },
  );
  return result.future;
}
