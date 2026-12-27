# 第 18 章 HTTP 与 JSON

Flutter 客户端经常从 HTTP API 读取数据。一次请求至少包含地址、方法、请求头、请求体、响应状态和响应体。网络会变慢、超时或失败，API 返回的 JSON 也可能不符合预期，界面必须能从异常中恢复。先把一条请求的生命周期写清楚，再按项目需要加入拦截器、认证和缓存。

## 添加 http 并复用 Client

简单请求可以直接用顶层函数，但真实应用通常注入一个 `http.Client`，便于统一超时、连接回收和测试替换。

```bash
flutter pub add http
```

安装依赖后，在服务代码中导入 HTTP 客户端和 JSON 编解码库：

```dart
import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
```

上面的导入提供请求与 JSON 解析能力。业务服务保存 Client，退出时关闭：

```dart
class BookApi {
  BookApi({http.Client? client}) : _client = client ?? http.Client();

  final http.Client _client;

  void close() => _client.close();

  Future<List<Book>> fetchBooks() async {
    final uri = Uri.parse('https://example.com/api/books');
    final response = await _client
        .get(uri, headers: const {'Accept': 'application/json'})
        .timeout(const Duration(seconds: 10));

    if (response.statusCode != 200) {
      throw ApiException('服务器返回 ${response.statusCode}');
    }

    final decoded = jsonDecode(utf8.decode(response.bodyBytes));
    if (decoded is! List) {
      throw const FormatException('响应不是 JSON 数组');
    }

    return decoded
        .whereType<Map<String, dynamic>>()
        .map(Book.fromJson)
        .toList();
  }
}
```

`response.body` 在某些响应头下可能使用非 UTF-8 编码。中文接口明确返回 UTF-8 时，使用 `utf8.decode(response.bodyBytes)` 更稳定。状态码 200 只表示成功，还要检查内容结构。

## GET 与查询参数

URL 拼接用 `Uri` 构造，不直接拼字符串，避免空格、中文和特殊字符编码错误。

```dart
final uri = Uri.https(
  'example.com',
  '/api/books',
  {
    'query': keyword,
    'page': page.toString(),
  },
);
final response = await _client.get(uri);
```

查询参数值仍然要由服务端校验。客户端已经 `trim` 或限制长度，不代表恶意请求不会绕过界面直接调用 API。

## POST、请求头与 JSON 请求体

创建资源通常发送 POST，并声明内容类型：

```dart
Future<Book> createBook(String title) async {
  final response = await _client
      .post(
        Uri.parse('https://example.com/api/books'),
        headers: const {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: jsonEncode({'title': title}),
      )
      .timeout(const Duration(seconds: 10));

  if (response.statusCode != 201) {
    throw ApiException('创建失败：${response.statusCode}');
  }

  final decoded = jsonDecode(utf8.decode(response.bodyBytes));
  if (decoded is! Map<String, dynamic>) {
    throw const FormatException('响应不是 JSON 对象');
  }
  return Book.fromJson(decoded);
}
```

`jsonEncode` 把 Dart Map 转成 JSON 字符串。不要把 Dart `toString()` 当作 JSON，也不要省略 Content-Type 让服务端猜测。

## JSON 解析与模型

动态 Map 会丢失字段类型。进入业务层前转换成不可变模型：

```dart
class Book {
  const Book({
    required this.id,
    required this.title,
    required this.author,
  });

  final String id;
  final String title;
  final String author;

  factory Book.fromJson(Map<String, dynamic> json) {
    final id = json['id'];
    final title = json['title'];
    final author = json['author'];
    if (id is! String || title is! String || author is! String) {
      throw const FormatException('图书字段缺失或类型错误');
    }
    return Book(id: id, title: title, author: author);
  }
}
```

需要生成大量模型时可以使用 `json_serializable` 等代码生成工具，但仍要处理未知字段、空值和版本兼容。服务端新增字段通常应被忽略，必填字段缺失应产生明确错误。

## 错误分类与界面恢复

网络错误至少分成以下几类：超时、连接失败、非成功状态码、响应格式错误和业务拒绝。界面对用户显示可行动的信息，日志记录技术细节。

```dart
class ApiException implements Exception {
  const ApiException(this.message, {this.statusCode});

  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}
```

超时可以重试；401 需要重新登录或刷新令牌；403 表示权限不足；404 表示资源不存在；500 表示服务端故障。不要把所有错误都显示为“网络错误”，也不要自动无限重试。

## 在页面中管理请求状态

`FutureBuilder` 适合一次性加载，但网络页面常需要刷新和重试。把 Future 保存在 State 字段，避免每次 `build` 重新创建并再次请求。

```dart
late Future<List<Book>> future;

@override
void initState() {
  super.initState();
  future = api.fetchBooks();
}

Future<void> reload() async {
  final next = api.fetchBooks();
  setState(() => future = next);
  await next;
}
```

`FutureBuilder` 分别处理 `hasError`、等待数据和成功数据。刷新时可保留旧列表并显示进度，首次加载显示占位，空列表显示说明。错误界面提供重试按钮，重新调用 `reload`。

## dio 与拦截器

`dio` 提供统一 base URL、超时、拦截器、取消令牌、表单和文件上传。安装后：

```bash
flutter pub add dio
```

安装依赖后，下面创建带基础地址和超时设置的 Dio 实例：

```dart
import 'package:dio/dio.dart';

final dio = Dio(
  BaseOptions(
    baseUrl: 'https://example.com/api/',
    connectTimeout: const Duration(seconds: 10),
    receiveTimeout: const Duration(seconds: 10),
  ),
);
```

请求拦截器可以添加认证头，响应拦截器可以统一转换错误，日志拦截器只能在调试模式开启并过滤令牌与隐私字段。拦截器能减少重复代码，也会隐藏实际请求流程，初学先写清普通请求，再把稳定重复逻辑移入拦截器。

## 安全与性能边界

HTTPS 保护传输，但 API 密钥若打进客户端仍可被提取。客户端令牌只代表用户身份，权限由服务端验证。日志不要打印 Authorization、cookie、密码或完整隐私响应。

取消请求可以节省带宽，取消后仍要保护界面状态更新。大 JSON 解析占用主 isolate，必要时使用后台解析或分页。缓存要有过期、离线与权限清理策略，不同用户的私有数据不能在退出登录后继续显示给下一个用户。
