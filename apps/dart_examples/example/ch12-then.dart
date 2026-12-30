Future<String> fetchData(String url) => Future<String>.value('来自 $url 的数据');

void main() {
  fetchData('https://dart.dev')
      .then((data) => '$data，已处理')
      .then(print)
      .catchError((Object error) => print('请求失败: $error'))
      .whenComplete(() => print('请求结束'));

  print('请求已发出');
}
