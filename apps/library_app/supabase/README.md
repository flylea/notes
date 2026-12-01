# Supabase 本地开发

```bash
cd apps/library_app
supabase start
supabase db reset
supabase db push
```

`20261202000100_init.sql` 与教程第 22–24 章对应：`books`、`book_copies`、`loans`、RLS、借阅与归还 RPC。

应用默认使用本地演示数据。配置真实后端时，用 `--dart-define` 传入项目地址和 publishable key：

```bash
flutter run -d chrome \
  --dart-define=SUPABASE_URL=https://your-project.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=your-publishable-key
```

不要把 `service_role` 密钥打进客户端。
