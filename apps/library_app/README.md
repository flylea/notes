# 图书馆应用

Flutter 教程项目二。对应第 23 到 34 章。

## 运行

```bash
flutter pub get
flutter run -d chrome
```

默认使用本地演示数据：登录页已填演示账号，书单、搜索、分页、收藏、借阅、归还和离线开关都能走通。

## 真实后端

```bash
supabase start
supabase db reset
flutter run -d chrome \
  --dart-define=SUPABASE_URL=https://your-project.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=your-publishable-key
```

迁移与 RLS 在 `supabase/migrations/`。配置 Supabase 后，书单走 `SupabaseBookRepository`；未配置时走 `MockBookRepository`。

## 结构

```text
lib/
  core/
    config/       环境配置
    network/      在线状态
    router/       路由与守卫
    supabase/     Supabase 初始化
    theme/        主题
  features/
    auth/         会话与登录
    books/        书目、分页、搜索、收藏
    loans/        借阅与归还
    settings/     主题与离线开关
  shared/widgets/ 通用空态
```

## 验证

```bash
flutter analyze
flutter test
flutter build web --release
```
