create extension if not exists pg_trgm;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text,
  role text not null default 'reader'
    check (role in ('reader', 'librarian', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null,
  isbn text,
  description text not null default '',
  stock int not null default 0 check (stock >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.book_copies (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  barcode text not null unique,
  status text not null default 'available'
    check (status in ('available', 'borrowed', 'lost', 'maintenance')),
  location text,
  created_at timestamptz not null default now()
);

create table public.loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id),
  copy_id uuid not null references public.book_copies(id),
  status text not null default 'active'
    constraint loans_status_check
    check (status in ('active', 'returned', 'lost')),
  due_at timestamptz not null,
  returned_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

create table public.holds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  status text not null default 'waiting'
    check (status in ('waiting', 'ready', 'fulfilled', 'expired', 'cancelled')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index loans_user_created_idx on public.loans (user_id, created_at desc);
create index loans_overdue_idx on public.loans (due_at)
  where status = 'active';
create index books_title_trgm_idx on public.books using gin (title gin_trgm_ops);
create index book_copies_available_idx on public.book_copies (book_id)
  where status = 'available';
create unique index loans_one_active_per_copy
  on public.loans (copy_id)
  where status = 'active';
create unique index holds_active_unique
  on public.holds (book_id, user_id)
  where status in ('waiting', 'ready');

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger books_touch_updated_at
  before update on public.books
  for each row execute function public.touch_updated_at();

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

create or replace function public.is_librarian()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.profiles
     where id = auth.uid()
       and role in ('librarian', 'admin')
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nickname)
  values (new.id, new.raw_user_meta_data ->> 'nickname')
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.book_copies enable row level security;
alter table public.loans enable row level security;
alter table public.favorites enable row level security;
alter table public.holds enable row level security;

create policy "read own profile"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_librarian());

create policy "update own profile"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "librarians manage books"
  on public.books for all
  to authenticated
  using (public.is_librarian())
  with check (public.is_librarian());

create policy "authenticated read books"
  on public.books for select
  to authenticated
  using (true);

create policy "librarians manage copies"
  on public.book_copies for all
  to authenticated
  using (public.is_librarian())
  with check (public.is_librarian());

create policy "authenticated read copies"
  on public.book_copies for select
  to authenticated
  using (true);

create policy "read own loans"
  on public.loans for select
  to authenticated
  using (user_id = auth.uid() or public.is_librarian());

create policy "manage own favorites"
  on public.favorites for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "manage own holds"
  on public.holds for all
  to authenticated
  using (user_id = auth.uid() or public.is_librarian())
  with check (user_id = auth.uid() or public.is_librarian());

create or replace function public.borrow_book(p_book_id uuid)
returns public.loans
language plpgsql
security definer
set search_path = public
as $$
declare
  v_book public.books%rowtype;
  v_copy_id uuid;
  v_loan public.loans%rowtype;
begin
  if auth.uid() is null then
    raise exception '请先登录' using errcode = '28000';
  end if;

  select * into v_book
    from public.books
   where id = p_book_id
   for update;

  if not found then
    raise exception '图书不存在' using errcode = 'P0002';
  end if;
  if v_book.stock <= 0 then
    raise exception '库存不足' using errcode = 'P0001';
  end if;

  select id into v_copy_id
    from public.book_copies
   where book_id = p_book_id and status = 'available'
   order by barcode
   limit 1
   for update skip locked;

  if v_copy_id is null then
    raise exception '没有可借副本' using errcode = 'P0001';
  end if;

  update public.books
     set stock = stock - 1
   where id = p_book_id;

  update public.book_copies
     set status = 'borrowed'
   where id = v_copy_id;

  insert into public.loans (user_id, book_id, copy_id, due_at)
  values (auth.uid(), p_book_id, v_copy_id, now() + interval '30 days')
  returning * into v_loan;

  return v_loan;
end;
$$;

create or replace function public.return_book(p_book_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loan public.loans%rowtype;
begin
  if auth.uid() is null then
    raise exception '请先登录' using errcode = '28000';
  end if;

  select * into v_loan
    from public.loans
   where book_id = p_book_id
     and status = 'active'
     and (user_id = auth.uid() or public.is_librarian())
   order by created_at
   limit 1
   for update;

  if not found then
    raise exception '没有可归还的借阅' using errcode = 'P0002';
  end if;

  update public.loans
     set status = 'returned', returned_at = now()
   where id = v_loan.id;

  update public.book_copies
     set status = 'available'
   where id = v_loan.copy_id;

  update public.books
     set stock = stock + 1
   where id = v_loan.book_id;
end;
$$;

create or replace view public.loan_view
with (security_invoker = true)
as
select
  l.*,
  case
    when l.status = 'active' and l.due_at < now() then 'overdue'
    else l.status
  end as effective_status
from public.loans l;
