-- Выполнить один раз: Supabase → SQL Editor → вставить → Run.

create table if not exists public.orders (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  status       text not null default 'new' check (status in ('new','work','done','cancel')),
  name         text not null,
  phone        text not null,
  city         text,
  comment      text,
  admin_note   text,
  items        jsonb not null,
  pcs          int not null,
  subtotal     numeric not null,
  discount_pct int not null default 0,
  total        numeric not null
);

-- Кто может открыть админку: впиши сюда email-ы админов.
create table if not exists public.admins (email text primary key);
-- insert into public.admins values ('admin@example.com');

alter table public.orders enable row level security;
alter table public.admins enable row level security;

-- Заказы создаёт только функция order (service role, RLS её не касается).
-- Читать и менять статус могут только админы из таблицы admins.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  -- email только подтверждённый: иначе кто-то мог бы зарегистрироваться на email админа раньше него
  select exists (
    select 1 from admins a join auth.users u on lower(u.email) = lower(a.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  )
$$;

-- Проект создан без автодоступа API к новым таблицам: даём явно и минимально.
revoke all on public.orders, public.admins from anon, authenticated;
grant select, update (status, admin_note) on public.orders to authenticated;
grant execute on function public.is_admin() to authenticated;
grant select, insert on public.orders to service_role;  -- функция order

drop policy if exists "admins read" on public.orders;
create policy "admins read" on public.orders for select to authenticated using (public.is_admin());
drop policy if exists "admins update" on public.orders;
create policy "admins update" on public.orders for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
