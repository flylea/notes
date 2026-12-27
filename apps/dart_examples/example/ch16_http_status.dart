// 增强枚举：可以拥有成员变量、构造函数和方法
enum HttpStatus {
  // 枚举值通过构造函数传递参数
  ok(200, '请求成功'),
  created(201, '资源已创建'),
  badRequest(400, '请求错误'),
  unauthorized(401, '未授权'),
  notFound(404, '资源未找到'),
  serverError(500, '服务器内部错误');

  // 成员变量：每个枚举值都有 code 和 message
  final int code;
  final String message;

  // 构造函数：必须是 const
  const HttpStatus(this.code, this.message);

  // 枚举方法
  bool get isSuccess => code >= 200 && code < 300;
  bool get isClientError => code >= 400 && code < 500;
  bool get isServerError => code >= 500;

  // 静态方法：根据状态码查找枚举
  static HttpStatus? fromCode(int code) {
    try {
      return HttpStatus.values.firstWhere((s) => s.code == code);
    } catch (_) {
      return null;
    }
  }
}

void main() {
  var status = HttpStatus.notFound;

  print('RUNOOB HTTP 状态: $status');
  print('状态码: ${status.code}');
  print('消息: ${status.message}');
  print('是否成功: ${status.isSuccess}');
  print('是否客户端错误: ${status.isClientError}');

  // 使用静态方法查找
  var found = HttpStatus.fromCode(201);
  if (found != null) {
    print('找到状态: ${found.message}');
  }

  var unknown = HttpStatus.fromCode(999);
  print('未知状态码: $unknown');
}
