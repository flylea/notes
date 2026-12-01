insert into public.books (id, title, author, isbn, description, stock)
values
  ('00000000-0000-0000-0000-000000000001', 'Dart 语言精讲', '林一', '9787000000011', '从类型系统到异步模型。', 3),
  ('00000000-0000-0000-0000-000000000002', 'Flutter 布局与渲染', '周衡', '9787000000028', '用约束解释界面为什么长这样。', 2),
  ('00000000-0000-0000-0000-000000000003', '可测试的 Flutter 应用', '许宁', '9787000000042', '单元、Widget 与集成测试。', 2)
on conflict (id) do nothing;

insert into public.book_copies (book_id, barcode, status, location)
select id, 'COPY-' || right(id::text, 4) || '-' || n, 'available', 'A-01'
from public.books
cross join generate_series(1, 3) as n
where id in (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-000000000003'
)
on conflict (barcode) do nothing;
