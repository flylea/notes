import 'package:dio/dio.dart';
import 'package:quote_card/features/quote/domain/quote.dart';

abstract interface class QuoteSource {
  Future<Quote> fetch();

  void close();
}

class QuoteApiException implements Exception {
  const QuoteApiException(this.message);

  final String message;

  @override
  String toString() => message;
}

class QuoteApi implements QuoteSource {
  QuoteApi({Dio? dio})
    : _dio =
          dio ??
          Dio(
            BaseOptions(
              baseUrl: 'https://v1.hitokoto.cn/',
              connectTimeout: const Duration(seconds: 5),
              receiveTimeout: const Duration(seconds: 8),
              sendTimeout: const Duration(seconds: 8),
            ),
          );

  final Dio _dio;

  @override
  void close() => _dio.close(force: true);

  @override
  Future<Quote> fetch() async {
    try {
      final response = await _dio.get<Map<String, Object?>>('');
      final data = response.data;
      if (data == null) {
        throw const QuoteApiException('接口返回空数据');
      }
      return Quote.fromJson(data);
    } on DioException catch (error) {
      throw QuoteApiException(_messageFor(error));
    } on FormatException catch (error) {
      throw QuoteApiException('数据格式异常：${error.message}');
    }
  }

  String _messageFor(DioException error) {
    return switch (error.type) {
      DioExceptionType.connectionTimeout ||
      DioExceptionType.sendTimeout ||
      DioExceptionType.receiveTimeout => '请求超时，请稍后重试',
      DioExceptionType.connectionError => '网络不可用，请检查连接',
      DioExceptionType.badResponse =>
        '服务暂时不可用（${error.response?.statusCode ?? '未知状态'}）',
      DioExceptionType.cancel => '请求已取消',
      DioExceptionType.badCertificate => '证书校验失败',
      DioExceptionType.transformTimeout => '数据解析超时',
      DioExceptionType.unknown => '网络请求失败，请稍后重试',
    };
  }
}
