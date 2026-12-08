-- QR Mantraa - full Supabase setup
-- Run this once in Supabase Dashboard > SQL Editor > New query.
-- It is safe to re-run: it uses create-if-not-exists and drop-policy-if-exists.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- Core tables
create table if not exists public.platform_settings (
  id boolean primary key default true check (id),
  subscription_grace_days integer not null default 3 check (subscription_grace_days between 0 and 365),
  order_rate_limit integer not null default 12 check (order_rate_limit between 0 and 1000),
  order_rate_window_minutes integer not null default 10 check (order_rate_window_minutes between 1 and 1440),
  feedback_rate_limit integer not null default 3 check (feedback_rate_limit between 0 and 1000),
  feedback_rate_window_minutes integer not null default 60 check (feedback_rate_window_minutes between 1 and 1440),
  updated_at timestamptz not null default now()
);

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  monthly_price numeric(10,2) not null default 0 check (monthly_price >= 0),
  max_cafes integer,
  max_tables_per_cafe integer,
  max_items_per_cafe integer,
  max_staff_per_tenant integer,
  analytics_enabled boolean not null default true,
  feedback_enabled boolean not null default true,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  owner_user_id uuid references auth.users(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('super_admin', 'owner', 'staff')),
  tenant_id uuid references public.tenants(id) on delete set null,
  email text,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cafes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 60),
  logo_url text check (logo_url is null or logo_url = '' or logo_url ~* '^https?://'),
  brand_color text not null default '#0f766e' check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  whatsapp text not null check (whatsapp ~ '^[0-9]{8,15}$'),
  currency text not null default 'Rs' check (char_length(currency) between 1 and 8),
  language text not null default 'en' check (language in ('en', 'ne')),
  opening_hours jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active', 'paused')),
  tagline text check (tagline is null or char_length(tagline) <= 120),
  description text check (description is null or char_length(description) <= 1200),
  address text check (address is null or char_length(address) <= 220),
  phone text check (phone is null or phone = '' or phone ~ '^[0-9]{6,15}$'),
  email text check (email is null or email = '' or email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  website text check (website is null or website = '' or website ~* '^https?://'),
  instagram text check (instagram is null or instagram = '' or instagram ~* '^https?://'),
  facebook text check (facebook is null or facebook = '' or facebook ~* '^https?://'),
  banner_url text check (banner_url is null or banner_url = '' or banner_url ~* '^https?://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cafe_tables (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  number integer not null check (number between 1 and 999),
  name text,
  qr_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  unique (cafe_id, number)
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  name_en text not null check (char_length(name_en) between 1 and 80),
  name_ne text,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  name_en text not null check (char_length(name_en) between 1 and 120),
  name_ne text,
  description_en text not null default '' check (char_length(description_en) <= 500),
  description_ne text check (char_length(coalesce(description_ne, '')) <= 500),
  price numeric(10,2) not null check (price >= 0),
  photo_url text check (photo_url is null or photo_url = '' or photo_url ~* '^https?://'),
  available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.item_options (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  kind text not null check (kind in ('size', 'addon')),
  group_name text not null default '' check (char_length(group_name) <= 60),
  name_en text not null check (char_length(name_en) between 1 and 80),
  name_ne text,
  price_extra numeric(10,2) not null default 0 check (price_extra >= 0),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  cafe_id uuid not null unique references public.cafes(id) on delete cascade,
  plan_id uuid references public.plans(id) on delete set null,
  plan_name text not null default 'Basic',
  monthly_price numeric(10,2) not null default 0 check (monthly_price >= 0),
  paid_until date,
  status text not null default 'active' check (status in ('active', 'past_due', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.menu_templates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants(id) on delete cascade,
  cafe_id uuid references public.cafes(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  description text not null default '' check (char_length(description) <= 500),
  payload jsonb not null default '{"categories":[]}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  table_id uuid references public.cafe_tables(id) on delete set null,
  table_number integer,
  table_name text,
  order_type text not null check (order_type in ('dine_in', 'takeaway')),
  note text check (char_length(coalesce(note, '')) <= 500),
  status text not null default 'new' check (status in ('new', 'preparing', 'served', 'cancelled')),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  currency text not null default 'Rs',
  customer_token text not null check (char_length(customer_token) between 8 and 100),
  device_token text not null check (char_length(device_token) between 8 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  item_id uuid references public.items(id) on delete set null,
  name text not null check (char_length(name) between 1 and 160),
  name_ne text,
  price numeric(10,2) not null check (price >= 0),
  quantity integer not null check (quantity between 1 and 99),
  options_json jsonb not null default '[]'::jsonb,
  note text check (char_length(coalesce(note, '')) <= 300),
  line_total numeric(12,2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  table_number integer,
  device_token text not null check (char_length(device_token) between 8 and 120),
  rating_food integer not null check (rating_food between 1 and 5),
  rating_service integer not null check (rating_service between 1 and 5),
  rating_overall integer not null check (rating_overall between 1 and 5),
  comment text check (char_length(coalesce(comment, '')) <= 500),
  customer_name text check (char_length(coalesce(customer_name, '')) <= 80),
  customer_phone text check (customer_phone is null or customer_phone ~ '^[0-9+\-\s]{5,20}$'),
  created_at timestamptz not null default now()
);

create unique index if not exists feedback_one_per_order_device_idx
  on public.feedback (order_id, device_token) where order_id is not null;

create table if not exists public.daily_stats (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  day date not null,
  orders_count integer not null default 0,
  revenue numeric(14,2) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (cafe_id, day)
);

create table if not exists public.rate_limits (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  key text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  actor_email text,
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists profiles_tenant_id_idx on public.profiles (tenant_id);
create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists cafes_tenant_id_idx on public.cafes (tenant_id);
create index if not exists cafes_status_idx on public.cafes (status);
create index if not exists cafe_tables_cafe_id_idx on public.cafe_tables (cafe_id);
create index if not exists categories_cafe_id_sort_idx on public.categories (cafe_id, sort_order);
create index if not exists items_cafe_id_sort_idx on public.items (cafe_id, sort_order);
create index if not exists items_category_id_idx on public.items (category_id);
create index if not exists item_options_item_id_idx on public.item_options (item_id);
create index if not exists subscriptions_tenant_id_idx on public.subscriptions (tenant_id);
create index if not exists menu_templates_tenant_id_idx on public.menu_templates (tenant_id);
create index if not exists orders_cafe_created_idx on public.orders (cafe_id, created_at desc);
create index if not exists orders_tenant_created_idx on public.orders (tenant_id, created_at desc);
create index if not exists orders_status_created_idx on public.orders (status, created_at desc);
create index if not exists order_items_order_id_idx on public.order_items (order_id);
create index if not exists order_items_cafe_created_idx on public.order_items (cafe_id, created_at desc);
create index if not exists feedback_cafe_created_idx on public.feedback (cafe_id, created_at desc);
create index if not exists feedback_tenant_created_idx on public.feedback (tenant_id, created_at desc);
create index if not exists daily_stats_tenant_day_idx on public.daily_stats (tenant_id, day desc);
create index if not exists rate_limits_kind_key_created_idx on public.rate_limits (kind, key, created_at desc);
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);

-- Authorization helpers. These live in private so they are not exposed as an API.
create or replace function private.is_super_admin()
returns boolean language sql security definer stable set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'super_admin'
  );
$$;

create or replace function private.current_role()
returns text language sql security definer stable set search_path = '' as $$
  select coalesce(
    (select p.role from public.profiles p where p.id = (select auth.uid())),
    'anon'
  );
$$;

create or replace function private.tenant_ids_for_current_user()
returns setof uuid language sql security definer stable set search_path = '' as $$
  select p.tenant_id
  from public.profiles p
  where p.id = (select auth.uid())
    and p.tenant_id is not null
    and p.role in ('owner', 'staff');
$$;

create or replace function private.is_tenant_owner(p_tenant_id uuid)
returns boolean language sql security definer stable set search_path = '' as $$
  select (select private.is_super_admin()) or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'owner'
      and p.tenant_id = p_tenant_id
  );
$$;

create or replace function private.is_tenant_member(p_tenant_id uuid)
returns boolean language sql security definer stable set search_path = '' as $$
  select (select private.is_super_admin()) or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role in ('owner', 'staff')
      and p.tenant_id = p_tenant_id
  );
$$;

create or replace function private.cafe_is_public(p_cafe_id uuid)
returns boolean language sql security definer stable set search_path = '' as $$
  select exists (
    select 1
    from public.cafes c
    left join public.subscriptions s on s.cafe_id = c.id
    cross join public.platform_settings ps
    where c.id = p_cafe_id
      and c.status = 'active'
      and coalesce(s.status, 'active') <> 'cancelled'
      and (
        s.id is null
        or s.paid_until is null
        or s.paid_until >= (current_date - ps.subscription_grace_days)
      )
  );
$$;

create or replace function private.can_insert_order_item(p_order_id uuid, p_tenant_id uuid, p_cafe_id uuid)
returns boolean language sql security definer stable set search_path = '' as $$
  select exists (
    select 1 from public.orders o
    where o.id = p_order_id
      and o.tenant_id = p_tenant_id
      and o.cafe_id = p_cafe_id
      and o.created_at >= now() - interval '15 minutes'
  );
$$;

-- Safe public cafe status, used by customers to show a polite paused message.
-- Dropped first because the return type changes with the business profile columns.
drop function if exists public.cafe_public_status(text);
drop function if exists private.cafe_public_status(text);

create function private.cafe_public_status(p_slug text)
returns table (
  id uuid,
  name text,
  slug text,
  status text,
  brand_color text,
  logo_url text,
  banner_url text,
  currency text,
  language text,
  whatsapp text,
  tagline text,
  description text,
  address text,
  phone text,
  email text,
  website text,
  instagram text,
  facebook text,
  opening_hours jsonb
)
language sql security definer stable set search_path = '' as $$
  select
    c.id,
    c.name,
    c.slug,
    case when private.cafe_is_public(c.id) then 'active' else 'paused' end,
    c.brand_color,
    c.logo_url,
    nullif(c.banner_url, ''),
    c.currency,
    c.language,
    c.whatsapp,
    nullif(c.tagline, ''),
    nullif(c.description, ''),
    nullif(c.address, ''),
    nullif(c.phone, ''),
    nullif(c.email, ''),
    nullif(c.website, ''),
    nullif(c.instagram, ''),
    nullif(c.facebook, ''),
    coalesce(c.opening_hours, '[]'::jsonb)
  from public.cafes c
  where c.slug = p_slug;
$$;

create function public.cafe_public_status(p_slug text)
returns table (
  id uuid,
  name text,
  slug text,
  status text,
  brand_color text,
  logo_url text,
  banner_url text,
  currency text,
  language text,
  whatsapp text,
  tagline text,
  description text,
  address text,
  phone text,
  email text,
  website text,
  instagram text,
  facebook text,
  opening_hours jsonb
)
language sql security invoker stable set search_path = '' as $$
  select * from private.cafe_public_status(p_slug);
$$;

-- Starter menu used for every new cafe unless another template is supplied.
create or replace function private.starter_menu_payload()
returns jsonb language sql stable set search_path = '' as $$
select '{
  "categories": [
    {
      "name_en": "Coffee", "name_ne": "कफी", "sort_order": 1,
      "items": [
        {"name_en": "Espresso", "name_ne": "एस्प्रेसो", "description_en": "Strong black coffee", "description_ne": "", "price": 120, "available": true, "sort_order": 1,
         "options": [
           {"kind": "size", "group_name": "Size", "name_en": "Single", "name_ne": "सिङ्गल", "price_extra": 0, "sort_order": 1},
           {"kind": "size", "group_name": "Size", "name_en": "Double", "name_ne": "डबल", "price_extra": 60, "sort_order": 2}
         ]},
        {"name_en": "Cappuccino", "name_ne": "क्यापुचिनो", "description_en": "Espresso with steamed milk", "description_ne": "", "price": 180, "available": true, "sort_order": 2,
         "options": [
           {"kind": "size", "group_name": "Size", "name_en": "Regular", "name_ne": "साधारण", "price_extra": 0, "sort_order": 1},
           {"kind": "size", "group_name": "Size", "name_en": "Large", "name_ne": "ठूलो", "price_extra": 50, "sort_order": 2},
           {"kind": "addon", "group_name": "Extra", "name_en": "Extra shot", "name_ne": "", "price_extra": 40, "sort_order": 3}
         ]}
      ]
    },
    {
      "name_en": "Tea", "name_ne": "चिया", "sort_order": 2,
      "items": [
        {"name_en": "Masala Chai", "name_ne": "मसाला चिया", "description_en": "Spiced milk tea", "description_ne": "", "price": 90, "available": true, "sort_order": 1, "options": []},
        {"name_en": "Green Tea", "name_ne": "हरियो चिया", "description_en": "Light and fresh", "description_ne": "", "price": 100, "available": true, "sort_order": 2, "options": []}
      ]
    },
    {
      "name_en": "Snacks", "name_ne": "खाजा", "sort_order": 3,
      "items": [
        {"name_en": "Vegetable Sandwich", "name_ne": "तरकारी स्यान्डविच", "description_en": "With chutney", "description_ne": "", "price": 220, "available": true, "sort_order": 1,
         "options": [{"kind": "addon", "group_name": "Add", "name_en": "Cheese", "name_ne": "चिज", "price_extra": 40, "sort_order": 1}]},
        {"name_en": "Momos", "name_ne": "मोमो", "description_en": "Steamed dumplings", "description_ne": "", "price": 200, "available": true, "sort_order": 2, "options": []}
      ]
    },
    {
      "name_en": "Desserts", "name_ne": "मिठाई", "sort_order": 4,
      "items": [
        {"name_en": "Chocolate Cake", "name_ne": "चकलेट केक", "description_en": "Slice of chocolate cake", "description_ne": "", "price": 180, "available": true, "sort_order": 1, "options": []},
        {"name_en": "Banana Pancake", "name_ne": "केरा प्यानकेक", "description_en": "With honey", "description_ne": "", "price": 240, "available": true, "sort_order": 2, "options": []}
      ]
    }
  ]
}'::jsonb;
$$;

-- Timestamps and auth profile creation
create or replace function private.touch_updated_at()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_platform_settings_touch on public.platform_settings;
create trigger trg_platform_settings_touch before update on public.platform_settings for each row execute function private.touch_updated_at();

drop trigger if exists trg_tenants_touch on public.tenants;
create trigger trg_tenants_touch before update on public.tenants for each row execute function private.touch_updated_at();

drop trigger if exists trg_profiles_touch on public.profiles;
create trigger trg_profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();

drop trigger if exists trg_cafes_touch on public.cafes;
create trigger trg_cafes_touch before update on public.cafes for each row execute function private.touch_updated_at();

drop trigger if exists trg_items_touch on public.items;
create trigger trg_items_touch before update on public.items for each row execute function private.touch_updated_at();

drop trigger if exists trg_subscriptions_touch on public.subscriptions;
create trigger trg_subscriptions_touch before update on public.subscriptions for each row execute function private.touch_updated_at();

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, role, email, full_name)
  values (
    new.id,
    'owner',
    new.email,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

create or replace function private.guard_profile_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_super boolean := (select private.is_super_admin());
begin
  if new.role = 'super_admin' and not v_super then
    raise exception 'Only the platform owner can assign super_admin role';
  end if;

  if old.id = (select auth.uid()) and not v_super then
    if new.role is distinct from old.role or new.tenant_id is distinct from old.tenant_id then
      raise exception 'You cannot change your own role or tenant';
    end if;
  end if;

  if not v_super and old.role = 'staff' and new.role is distinct from 'staff' then
    raise exception 'Only the platform owner can change staff roles';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_guard on public.profiles;
create trigger trg_profiles_guard before update on public.profiles for each row execute function private.guard_profile_changes();

-- Rate limiting
create or replace function private.apply_rate_limit(p_kind text, p_device text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_headers jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ip text := coalesce(
    nullif(split_part(v_headers->>'x-forwarded-for', ',', 1), ''),
    nullif(split_part(coalesce(v_headers->>'x-real-ip', ''), ',', 1), ''),
    'unknown'
  );
  v_key text := v_ip || '|' || coalesce(p_device, 'anon');
  v_max integer := 10;
  v_window interval := interval '10 minutes';
  v_count integer := 0;
begin
  if p_kind = 'order' then
    select order_rate_limit, make_interval(mins => order_rate_window_minutes)
      into v_max, v_window
      from public.platform_settings;
  elsif p_kind = 'feedback' then
    select feedback_rate_limit, make_interval(mins => feedback_rate_window_minutes)
      into v_max, v_window
      from public.platform_settings;
  end if;

  if coalesce(v_max, 0) <= 0 then
    return;
  end if;

  select count(*) into v_count
  from public.rate_limits
  where kind = p_kind
    and key = v_key
    and created_at > now() - v_window;

  if v_count >= v_max then
    raise exception using
      message = 'Too many requests. Please try again shortly.',
      hint = 'Rate limit exceeded';
  end if;

  insert into public.rate_limits (kind, key, created_at) values (p_kind, v_key, now());
  delete from public.rate_limits where created_at < now() - interval '2 days';
end;
$$;

-- Fill tenant/cafe values on public inserts so clients never send another tenant's id.
create or replace function private.before_order_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_currency text;
begin
  select c.tenant_id, c.currency into new.tenant_id, v_currency
  from public.cafes c
  where c.id = new.cafe_id;

  if not found then
    raise exception 'Cafe not found';
  end if;

  if new.currency is null or new.currency = '' then
    new.currency := v_currency;
  end if;

  if new.table_id is not null then
    select t.number, t.name into new.table_number, new.table_name
    from public.cafe_tables t
    where t.id = new.table_id and t.cafe_id = new.cafe_id;
    if not found then
      raise exception 'Table not found for this cafe';
    end if;
  else
    new.table_id := null;
    new.table_number := null;
    new.table_name := null;
  end if;

  if new.status is null then
    new.status := 'new';
  end if;
  if new.note is null then
    new.note := '';
  end if;
  new.created_at := now();
  new.updated_at := now();

  perform private.apply_rate_limit('order', new.device_token);
  return new;
end;
$$;

drop trigger if exists trg_before_order_insert on public.orders;
create trigger trg_before_order_insert before insert on public.orders for each row execute function private.before_order_insert();

create or replace function private.before_order_item_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select o.tenant_id, o.cafe_id into new.tenant_id, new.cafe_id
  from public.orders o
  where o.id = new.order_id;

  if not found then
    raise exception 'Order not found';
  end if;

  if new.note is null then
    new.note := '';
  end if;
  if new.options_json is null then
    new.options_json := '[]'::jsonb;
  end if;
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists trg_before_order_item_insert on public.order_items;
create trigger trg_before_order_item_insert before insert on public.order_items for each row execute function private.before_order_item_insert();

create or replace function private.before_feedback_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_order record;
begin
  select c.tenant_id into new.tenant_id
  from public.cafes c
  where c.id = new.cafe_id;
  if not found then
    raise exception 'Cafe not found';
  end if;

  if new.order_id is not null then
    select o.table_number into v_order
    from public.orders o
    where o.id = new.order_id and o.cafe_id = new.cafe_id;
    if not found then
      raise exception 'Order not found for this cafe';
    end if;
    if new.table_number is null then
      new.table_number := v_order.table_number;
    end if;
  end if;

  if new.comment is null then new.comment := ''; end if;
  if new.customer_name is null then new.customer_name := ''; end if;

  perform private.apply_rate_limit('feedback', new.device_token);
  return new;
end;
$$;

drop trigger if exists trg_before_feedback_insert on public.feedback;
create trigger trg_before_feedback_insert before insert on public.feedback for each row execute function private.before_feedback_insert();

-- Daily stats pre-calculation
create or replace function private.refresh_daily_stats(p_tenant_id uuid, p_cafe_id uuid, p_day date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.daily_stats (tenant_id, cafe_id, day, orders_count, revenue, updated_at)
  select
    p_tenant_id,
    p_cafe_id,
    p_day,
    count(*)::integer,
    coalesce(sum(o.total_amount), 0),
    now()
  from public.orders o
  where o.tenant_id = p_tenant_id
    and o.cafe_id = p_cafe_id
    and o.created_at::date = p_day
    and o.status <> 'cancelled'
  on conflict (cafe_id, day) do update set
    orders_count = excluded.orders_count,
    revenue = excluded.revenue,
    updated_at = excluded.updated_at;
end;
$$;

create or replace function private.orders_stats_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform private.refresh_daily_stats(new.tenant_id, new.cafe_id, new.created_at::date);
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.refresh_daily_stats(old.tenant_id, old.cafe_id, old.created_at::date);
  end if;
  return null;
end;
$$;

drop trigger if exists trg_orders_daily_stats on public.orders;
create trigger trg_orders_daily_stats after insert or update or delete on public.orders for each row execute function private.orders_stats_trigger();

-- Staff may only change order status
create or replace function private.guard_staff_order_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select private.current_role()) = 'staff' and not (select private.is_super_admin()) then
    if new.tenant_id is distinct from old.tenant_id
      or new.cafe_id is distinct from old.cafe_id
      or new.table_id is distinct from old.table_id
      or new.table_number is distinct from old.table_number
      or new.table_name is distinct from old.table_name
      or new.order_type is distinct from old.order_type
      or new.note is distinct from old.note
      or new.total_amount is distinct from old.total_amount
      or new.currency is distinct from old.currency
      or new.customer_token is distinct from old.customer_token
      or new.device_token is distinct from old.device_token
      or new.created_at is distinct from old.created_at then
      raise exception 'Staff accounts can only update order status';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_staff_order_update on public.orders;
create trigger trg_guard_staff_order_update before update on public.orders for each row execute function private.guard_staff_order_update();

-- Configurable plan limits
create or replace function private.enforce_plan_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_max integer;
  v_count integer;
  v_label text;
  v_tenant_id uuid;
  v_cafe_id uuid;
begin
  if tg_table_name = 'profiles' then
    if tg_op = 'UPDATE' and new.role is not distinct from old.role and new.tenant_id is not distinct from old.tenant_id then
      return new;
    end if;
    if new.role <> 'staff' or new.tenant_id is null then
      return new;
    end if;
  end if;

  if tg_table_name = 'cafes' then
    v_tenant_id := new.tenant_id;
    v_label := 'cafes';
  elsif tg_table_name = 'cafe_tables' then
    v_tenant_id := new.tenant_id;
    v_cafe_id := new.cafe_id;
    v_label := 'tables';
  elsif tg_table_name = 'items' then
    v_tenant_id := new.tenant_id;
    v_cafe_id := new.cafe_id;
    v_label := 'menu items';
  elsif tg_table_name = 'profiles' then
    if new.role <> 'staff' or new.tenant_id is null then
      return new;
    end if;
    v_tenant_id := new.tenant_id;
    v_label := 'staff accounts';
  else
    return new;
  end if;

  select
    case v_label
      when 'cafes' then p.max_cafes
      when 'tables' then p.max_tables_per_cafe
      when 'menu items' then p.max_items_per_cafe
      when 'staff accounts' then p.max_staff_per_tenant
    end
  into v_max
  from public.subscriptions s
  join public.plans p on p.id = s.plan_id
  where s.tenant_id = v_tenant_id
  limit 1;

  if v_max is null then
    return new;
  end if;

  if v_label = 'cafes' then
    select count(*) into v_count from public.cafes where tenant_id = v_tenant_id;
  elsif v_label = 'tables' then
    select count(*) into v_count from public.cafe_tables where cafe_id = v_cafe_id;
  elsif v_label = 'menu items' then
    select count(*) into v_count from public.items where cafe_id = v_cafe_id;
  else
    select count(*) into v_count from public.profiles where tenant_id = v_tenant_id and role = 'staff';
  end if;

  if v_count >= v_max then
    raise exception using
      message = 'Plan limit reached for ' || v_label || '. Upgrade the plan to add more.',
      hint = 'Increase the limit in the admin Plans tab.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_plan_limit_cafes on public.cafes;
create trigger trg_plan_limit_cafes before insert on public.cafes for each row execute function private.enforce_plan_limit();

drop trigger if exists trg_plan_limit_tables on public.cafe_tables;
create trigger trg_plan_limit_tables before insert on public.cafe_tables for each row execute function private.enforce_plan_limit();

drop trigger if exists trg_plan_limit_items on public.items;
create trigger trg_plan_limit_items before insert on public.items for each row execute function private.enforce_plan_limit();

drop trigger if exists trg_plan_limit_staff_insert on public.profiles;
create trigger trg_plan_limit_staff_insert before insert on public.profiles for each row execute function private.enforce_plan_limit();
drop trigger if exists trg_plan_limit_staff_update on public.profiles;
create trigger trg_plan_limit_staff_update before update on public.profiles for each row execute function private.enforce_plan_limit();

-- Audit writer
create or replace function private.write_audit(
  p_action text,
  p_target_type text default null,
  p_target_id text default null,
  p_details jsonb default '{}'::jsonb
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, details)
  values (
    (select auth.uid()),
    (select email from public.profiles where id = (select auth.uid())),
    p_action,
    p_target_type,
    p_target_id,
    coalesce(p_details, '{}'::jsonb)
  );
end;
$$;

-- Template and clone helpers
create or replace function private.apply_template_payload(p_cafe_id uuid, p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tenant_id uuid;
  v_cat record;
  v_item record;
  v_opt record;
  v_cat_id uuid;
  v_item_id uuid;
begin
  select tenant_id into v_tenant_id from public.cafes where id = p_cafe_id;
  if not found then
    raise exception 'Cafe not found';
  end if;

  delete from public.item_options where cafe_id = p_cafe_id;
  delete from public.items where cafe_id = p_cafe_id;
  delete from public.categories where cafe_id = p_cafe_id;

  for v_cat in
    select value from jsonb_array_elements(coalesce(p_payload->'categories', '[]'::jsonb))
  loop
    v_cat_id := gen_random_uuid();
    insert into public.categories (id, tenant_id, cafe_id, name_en, name_ne, sort_order, active)
    values (
      v_cat_id,
      v_tenant_id,
      p_cafe_id,
      coalesce(nullif(v_cat.value->>'name_en', ''), 'Category'),
      nullif(v_cat.value->>'name_ne', ''),
      coalesce(nullif(v_cat.value->>'sort_order', '')::integer, 0),
      coalesce((v_cat.value->>'active')::boolean, true)
    );

    for v_item in
      select value from jsonb_array_elements(coalesce(v_cat.value->'items', '[]'::jsonb))
    loop
      v_item_id := gen_random_uuid();
      insert into public.items (
        id, tenant_id, cafe_id, category_id, name_en, name_ne,
        description_en, description_ne, price, photo_url, available, sort_order
      )
      values (
        v_item_id,
        v_tenant_id,
        p_cafe_id,
        v_cat_id,
        coalesce(nullif(v_item.value->>'name_en', ''), 'Item'),
        nullif(v_item.value->>'name_ne', ''),
        coalesce(v_item.value->>'description_en', ''),
        nullif(v_item.value->>'description_ne', ''),
        coalesce(nullif(v_item.value->>'price', '')::numeric, 0),
        nullif(v_item.value->>'photo_url', ''),
        coalesce((v_item.value->>'available')::boolean, true),
        coalesce(nullif(v_item.value->>'sort_order', '')::integer, 0)
      );

      for v_opt in
        select value from jsonb_array_elements(coalesce(v_item.value->'options', '[]'::jsonb))
      loop
        insert into public.item_options (
          tenant_id, cafe_id, item_id, kind, group_name, name_en, name_ne,
          price_extra, sort_order, active
        )
        values (
          v_tenant_id,
          p_cafe_id,
          v_item_id,
          coalesce(nullif(v_opt.value->>'kind', ''), 'addon'),
          coalesce(v_opt.value->>'group_name', ''),
          coalesce(nullif(v_opt.value->>'name_en', ''), 'Option'),
          nullif(v_opt.value->>'name_ne', ''),
          coalesce(nullif(v_opt.value->>'price_extra', '')::numeric, 0),
          coalesce(nullif(v_opt.value->>'sort_order', '')::integer, 0),
          coalesce((v_opt.value->>'active')::boolean, true)
        );
      end loop;
    end loop;
  end loop;
end;
$$;

create or replace function private.clone_menu(p_source_cafe_id uuid, p_target_cafe_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_source_tenant uuid;
  v_target_tenant uuid;
  v_cat record;
  v_item record;
  v_opt record;
  v_cat_id uuid;
  v_item_id uuid;
begin
  select tenant_id into v_source_tenant from public.cafes where id = p_source_cafe_id;
  select tenant_id into v_target_tenant from public.cafes where id = p_target_cafe_id;
  if v_source_tenant is null or v_target_tenant is null then
    raise exception 'Source or target cafe not found';
  end if;
  if v_source_tenant <> v_target_tenant then
    raise exception 'You can only clone menus between your own branches';
  end if;
  if not (select private.is_tenant_owner(v_source_tenant)) then
    raise exception 'Only the cafe owner can clone menus';
  end if;

  delete from public.item_options where cafe_id = p_target_cafe_id;
  delete from public.items where cafe_id = p_target_cafe_id;
  delete from public.categories where cafe_id = p_target_cafe_id;

  for v_cat in select * from public.categories where cafe_id = p_source_cafe_id order by sort_order, created_at loop
    v_cat_id := gen_random_uuid();
    insert into public.categories (id, tenant_id, cafe_id, name_en, name_ne, sort_order, active)
    values (v_cat_id, v_target_tenant, p_target_cafe_id, v_cat.name_en, v_cat.name_ne, v_cat.sort_order, v_cat.active);

    for v_item in select * from public.items where category_id = v_cat.id order by sort_order, created_at loop
      v_item_id := gen_random_uuid();
      insert into public.items (
        id, tenant_id, cafe_id, category_id, name_en, name_ne,
        description_en, description_ne, price, photo_url, available, sort_order
      )
      values (
        v_item_id, v_target_tenant, p_target_cafe_id, v_cat_id,
        v_item.name_en, v_item.name_ne, v_item.description_en, v_item.description_ne,
        v_item.price, v_item.photo_url, v_item.available, v_item.sort_order
      );

      for v_opt in select * from public.item_options where item_id = v_item.id order by sort_order, created_at loop
        insert into public.item_options (
          tenant_id, cafe_id, item_id, kind, group_name, name_en, name_ne,
          price_extra, sort_order, active
        )
        values (
          v_target_tenant, p_target_cafe_id, v_item_id, v_opt.kind, v_opt.group_name,
          v_opt.name_en, v_opt.name_ne, v_opt.price_extra, v_opt.sort_order, v_opt.active
        );
      end loop;
    end loop;
  end loop;
end;
$$;

-- Super-admin onboarding in one transaction
create or replace function private.create_client(
  p_client_name text,
  p_owner_user_id uuid,
  p_cafe_name text,
  p_slug text,
  p_whatsapp text,
  p_table_count integer,
  p_plan_id uuid,
  p_paid_until date,
  p_template_payload jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tenant_id uuid := gen_random_uuid();
  v_cafe_id uuid := gen_random_uuid();
  v_owner_email text;
  v_plan record;
  v_slug text := lower(trim(p_slug));
  v_whatsapp text := regexp_replace(coalesce(p_whatsapp, ''), '[^0-9]', '', 'g');
  v_paid_until date := coalesce(p_paid_until, current_date + 30);
begin
  if not (select private.is_super_admin()) then
    raise exception 'Only the platform owner can create clients';
  end if;
  if p_client_name is null or char_length(trim(p_client_name)) < 2 then
    raise exception 'Client name is too short';
  end if;
  if p_cafe_name is null or char_length(trim(p_cafe_name)) < 2 then
    raise exception 'Cafe name is too short';
  end if;
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) < 2 then
    raise exception 'Slug must use lowercase letters, numbers and hyphens only';
  end if;
  if exists (select 1 from public.cafes where slug = v_slug) then
    raise exception 'That slug is already used by another cafe';
  end if;
  if char_length(v_whatsapp) not between 8 and 15 then
    raise exception 'WhatsApp number must contain 8 to 15 digits';
  end if;
  if coalesce(p_table_count, 0) not between 1 and 999 then
    raise exception 'Number of tables must be between 1 and 999';
  end if;

  select email into v_owner_email from auth.users where id = p_owner_user_id;
  if v_owner_email is null then
    raise exception 'Owner user was not created. Try the email again.';
  end if;

  if exists (
    select 1 from public.profiles
    where id = p_owner_user_id
      and (role = 'super_admin' or (tenant_id is not null and role = 'owner'))
  ) then
    raise exception 'This email already belongs to another client account';
  end if;

  select * into v_plan
  from public.plans
  where case when p_plan_id is null then code = 'basic' else id = p_plan_id end
  limit 1;
  if not found then
    raise exception 'Plan not found';
  end if;

  insert into public.tenants (id, name, owner_user_id, status)
  values (v_tenant_id, trim(p_client_name), p_owner_user_id, 'active');

  insert into public.profiles (id, role, tenant_id, email, full_name)
  values (p_owner_user_id, 'owner', v_tenant_id, v_owner_email, trim(p_client_name))
  on conflict (id) do update set
    role = 'owner',
    tenant_id = v_tenant_id,
    email = v_owner_email,
    updated_at = now();

  insert into public.cafes (
    id, tenant_id, name, slug, brand_color, whatsapp, currency, language,
    opening_hours, status, created_at
  )
  values (
    v_cafe_id, v_tenant_id, trim(p_cafe_name), v_slug, '#0f766e', v_whatsapp,
    'Rs', 'en',
    '[{"day":"Sunday","open":"09:00","close":"21:00"},{"day":"Monday","open":"09:00","close":"21:00"},{"day":"Tuesday","open":"09:00","close":"21:00"},{"day":"Wednesday","open":"09:00","close":"21:00"},{"day":"Thursday","open":"09:00","close":"21:00"},{"day":"Friday","open":"09:00","close":"21:00"},{"day":"Saturday","open":"09:00","close":"21:00"}]'::jsonb,
    'active', now()
  );

  insert into public.subscriptions (
    tenant_id, cafe_id, plan_id, plan_name, monthly_price, paid_until, status
  )
  values (
    v_tenant_id, v_cafe_id, v_plan.id, v_plan.name, v_plan.monthly_price,
    v_paid_until, case when v_paid_until >= current_date then 'active' else 'past_due' end
  );

  for v_table_no in 1..p_table_count loop
    insert into public.cafe_tables (tenant_id, cafe_id, number, name)
    values (v_tenant_id, v_cafe_id, v_table_no, 'Table ' || v_table_no);
  end loop;

  perform private.apply_template_payload(
    v_cafe_id,
    coalesce(nullif(p_template_payload, '{}'::jsonb), private.starter_menu_payload())
  );

  perform private.write_audit(
    'client created',
    'tenant',
    v_tenant_id::text,
    jsonb_build_object('cafe_id', v_cafe_id, 'slug', v_slug, 'tables', p_table_count)
  );

  return jsonb_build_object('tenant_id', v_tenant_id, 'cafe_id', v_cafe_id, 'slug', v_slug);
end;
$$;

-- Public RPC wrappers. All authorization checks are inside.
create or replace function public.create_client(
  p_client_name text,
  p_owner_user_id uuid,
  p_cafe_name text,
  p_slug text,
  p_whatsapp text,
  p_table_count integer,
  p_plan_id uuid,
  p_paid_until date,
  p_template_payload jsonb default null
)
returns jsonb language sql security invoker volatile set search_path = '' as $$
  select private.create_client(
    p_client_name, p_owner_user_id, p_cafe_name, p_slug, p_whatsapp,
    p_table_count, p_plan_id, p_paid_until, p_template_payload
  );
$$;

create or replace function public.log_audit(
  p_action text,
  p_target_type text default null,
  p_target_id text default null,
  p_details jsonb default '{}'::jsonb
)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not (select private.is_super_admin()) then
    raise exception 'Only the platform owner can write audit logs';
  end if;
  perform private.write_audit(p_action, p_target_type, p_target_id, p_details);
end;
$$;

create or replace function public.assign_staff(p_user_id uuid, p_tenant_id uuid, p_role text default 'staff')
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_super boolean := (select private.is_super_admin());
begin
  if p_role not in ('staff', 'owner') then
    raise exception 'Invalid role';
  end if;
  if p_role = 'owner' and not v_super then
    raise exception 'Only the platform owner can assign another owner';
  end if;
  if not ((select private.is_tenant_owner(p_tenant_id))) then
    raise exception 'You cannot manage staff for this client';
  end if;

  update public.profiles
  set role = p_role, tenant_id = p_tenant_id, updated_at = now()
  where id = p_user_id;

  if not found then
    raise exception 'User profile not found. Ask the staff member to sign in once first.';
  end if;

  perform private.write_audit(
    'staff account added',
    'profile',
    p_user_id::text,
    jsonb_build_object('tenant_id', p_tenant_id, 'role', p_role)
  );
end;
$$;

create or replace function public.pause_cafe(p_cafe_id uuid, p_reason text default null)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not (select private.is_super_admin()) then
    raise exception 'Only the platform owner can pause a cafe';
  end if;
  update public.cafes set status = 'paused', updated_at = now() where id = p_cafe_id;
  if not found then
    raise exception 'Cafe not found';
  end if;
  perform private.write_audit('cafe paused', 'cafe', p_cafe_id::text, jsonb_build_object('reason', p_reason));
end;
$$;

create or replace function public.activate_cafe(p_cafe_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not (select private.is_super_admin()) then
    raise exception 'Only the platform owner can activate a cafe';
  end if;
  update public.cafes set status = 'active', updated_at = now() where id = p_cafe_id;
  if not found then
    raise exception 'Cafe not found';
  end if;
  perform private.write_audit('cafe activated', 'cafe', p_cafe_id::text, '{}'::jsonb);
end;
$$;

create or replace function public.delete_cafe(p_cafe_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_slug text;
begin
  if not (select private.is_super_admin()) then
    raise exception 'Only the platform owner can delete a cafe';
  end if;
  select slug into v_slug from public.cafes where id = p_cafe_id;
  if v_slug is null then
    raise exception 'Cafe not found';
  end if;
  delete from public.cafes where id = p_cafe_id;
  perform private.write_audit('cafe deleted', 'cafe', p_cafe_id::text, jsonb_build_object('slug', v_slug));
end;
$$;

create or replace function public.mark_paid(
  p_cafe_id uuid,
  p_paid_until date,
  p_plan_id uuid,
  p_activate boolean default true
)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_tenant_id uuid;
  v_plan record;
begin
  if not (select private.is_super_admin()) then
    raise exception 'Only the platform owner can mark a cafe as paid';
  end if;
  if p_paid_until is null then
    raise exception 'Choose a paid-until date';
  end if;

  select tenant_id into v_tenant_id from public.cafes where id = p_cafe_id;
  if v_tenant_id is null then
    raise exception 'Cafe not found';
  end if;

  if p_plan_id is not null then
    select * into v_plan from public.plans where id = p_plan_id;
    if not found then
      raise exception 'Plan not found';
    end if;
  end if;

  insert into public.subscriptions (tenant_id, cafe_id, plan_id, plan_name, monthly_price, paid_until, status)
  values (
    v_tenant_id, p_cafe_id, p_plan_id,
    coalesce(v_plan.name, 'Basic'), coalesce(v_plan.monthly_price, 0),
    p_paid_until, 'active'
  )
  on conflict (cafe_id) do update set
    plan_id = excluded.plan_id,
    plan_name = excluded.plan_name,
    monthly_price = excluded.monthly_price,
    paid_until = excluded.paid_until,
    status = 'active',
    updated_at = now();

  if p_activate then
    update public.cafes set status = 'active', updated_at = now() where id = p_cafe_id;
  end if;

  perform private.write_audit(
    'subscription marked paid',
    'cafe',
    p_cafe_id::text,
    jsonb_build_object('paid_until', p_paid_until, 'plan', coalesce(v_plan.name, 'Basic'))
  );
end;
$$;

create or replace function public.update_platform_settings(
  p_grace_days integer,
  p_order_rate_limit integer,
  p_order_window_minutes integer,
  p_feedback_rate_limit integer,
  p_feedback_window_minutes integer
)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not (select private.is_super_admin()) then
    raise exception 'Only the platform owner can change platform settings';
  end if;
  update public.platform_settings
  set
    subscription_grace_days = p_grace_days,
    order_rate_limit = p_order_rate_limit,
    order_rate_window_minutes = p_order_window_minutes,
    feedback_rate_limit = p_feedback_rate_limit,
    feedback_rate_window_minutes = p_feedback_window_minutes,
    updated_at = now()
  where id = true;
  perform private.write_audit('platform settings updated', 'platform_settings', '1', '{}'::jsonb);
end;
$$;

create or replace function public.clone_menu(p_source_cafe_id uuid, p_target_cafe_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.clone_menu(p_source_cafe_id, p_target_cafe_id);
$$;

create or replace function public.apply_template(p_cafe_id uuid, p_template_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_tenant_id uuid;
  v_payload jsonb;
begin
  select tenant_id into v_tenant_id from public.cafes where id = p_cafe_id;
  if v_tenant_id is null then
    raise exception 'Cafe not found';
  end if;
  if not (select private.is_tenant_owner(v_tenant_id)) then
    raise exception 'Only the cafe owner can change the menu';
  end if;

  select payload into v_payload
  from public.menu_templates
  where id = p_template_id
    and (tenant_id is null or tenant_id = v_tenant_id);
  if v_payload is null then
    raise exception 'Template not found';
  end if;

  perform private.apply_template_payload(p_cafe_id, v_payload);
end;
$$;

-- Enable RLS on every public table
alter table public.platform_settings enable row level security;
alter table public.plans enable row level security;
alter table public.tenants enable row level security;
alter table public.profiles enable row level security;
alter table public.cafes enable row level security;
alter table public.cafe_tables enable row level security;
alter table public.categories enable row level security;
alter table public.items enable row level security;
alter table public.item_options enable row level security;
alter table public.subscriptions enable row level security;
alter table public.menu_templates enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.feedback enable row level security;
alter table public.daily_stats enable row level security;
alter table public.rate_limits enable row level security;
alter table public.audit_log enable row level security;

-- Grants: expose only what each role needs. New Supabase projects need explicit grants.
revoke all on table public.platform_settings from anon, authenticated;
grant select, update on table public.platform_settings to authenticated;

revoke all on table public.plans from anon, authenticated;
grant select on table public.plans to authenticated;
grant select, insert, update, delete on table public.plans to authenticated;

revoke all on table public.tenants from anon, authenticated;
grant select, insert, update, delete on table public.tenants to authenticated;

revoke all on table public.profiles from anon, authenticated;
grant select, update on table public.profiles to authenticated;
grant insert, delete on table public.profiles to authenticated;

revoke all on table public.cafes from anon, authenticated;
grant select on table public.cafes to anon;
grant select, insert, update, delete on table public.cafes to authenticated;

revoke all on table public.cafe_tables from anon, authenticated;
grant select on table public.cafe_tables to anon;
grant select, insert, update, delete on table public.cafe_tables to authenticated;

revoke all on table public.categories from anon, authenticated;
grant select on table public.categories to anon;
grant select, insert, update, delete on table public.categories to authenticated;

revoke all on table public.items from anon, authenticated;
grant select on table public.items to anon;
grant select, insert, update, delete on table public.items to authenticated;

revoke all on table public.item_options from anon, authenticated;
grant select on table public.item_options to anon;
grant select, insert, update, delete on table public.item_options to authenticated;

revoke all on table public.subscriptions from anon, authenticated;
grant select, insert, update, delete on table public.subscriptions to authenticated;

revoke all on table public.menu_templates from anon, authenticated;
grant select, insert, update, delete on table public.menu_templates to authenticated;

revoke all on table public.orders from anon, authenticated;
grant insert on table public.orders to anon;
grant select, update, delete on table public.orders to authenticated;

revoke all on table public.order_items from anon, authenticated;
grant insert on table public.order_items to anon;
grant select, delete on table public.order_items to authenticated;

revoke all on table public.feedback from anon, authenticated;
grant insert on table public.feedback to anon;
grant select, delete on table public.feedback to authenticated;

revoke all on table public.daily_stats from anon, authenticated;
grant select on table public.daily_stats to authenticated;

revoke all on table public.rate_limits from anon, authenticated;

revoke all on table public.audit_log from anon, authenticated;
grant select on table public.audit_log to authenticated;

grant references (id) on table public.tenants to anon;
grant references (id) on table public.cafes to anon;
grant references (id) on table public.cafe_tables to anon;
grant references (id) on table public.items to anon;
grant references (id) on table public.orders to anon;

-- RLS policies
drop policy if exists "platform settings readable by signed-in users" on public.platform_settings;
create policy "platform settings readable by signed-in users" on public.platform_settings
  for select to authenticated using (true);

drop policy if exists "platform owner updates settings" on public.platform_settings;
create policy "platform owner updates settings" on public.platform_settings
  for update to authenticated using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

drop policy if exists "signed-in users read plans" on public.plans;
create policy "signed-in users read plans" on public.plans
  for select to authenticated using (true);

drop policy if exists "platform owner manages plans" on public.plans;
create policy "platform owner manages plans" on public.plans
  for insert to authenticated with check ((select private.is_super_admin()));
drop policy if exists "platform owner edits plans" on public.plans;
create policy "platform owner edits plans" on public.plans
  for update to authenticated using ((select private.is_super_admin())) with check ((select private.is_super_admin()));
drop policy if exists "platform owner deletes plans" on public.plans;
create policy "platform owner deletes plans" on public.plans
  for delete to authenticated using ((select private.is_super_admin()));

drop policy if exists "clients read own tenant" on public.tenants;
create policy "clients read own tenant" on public.tenants
  for select to authenticated using ((select private.is_super_admin()) or id in (select private.tenant_ids_for_current_user()));
drop policy if exists "platform owner creates tenants" on public.tenants;
create policy "platform owner creates tenants" on public.tenants
  for insert to authenticated with check ((select private.is_super_admin()));
drop policy if exists "clients update own tenant" on public.tenants;
create policy "clients update own tenant" on public.tenants
  for update to authenticated using ((select private.is_tenant_owner(id))) with check ((select private.is_tenant_owner(id)));
drop policy if exists "platform owner deletes tenants" on public.tenants;
create policy "platform owner deletes tenants" on public.tenants
  for delete to authenticated using ((select private.is_super_admin()));

drop policy if exists "users read allowed profiles" on public.profiles;
create policy "users read allowed profiles" on public.profiles
  for select to authenticated using (
    (select private.is_super_admin())
    or id = (select auth.uid())
    or tenant_id in (select private.tenant_ids_for_current_user())
  );
drop policy if exists "platform owner creates profiles" on public.profiles;
create policy "platform owner creates profiles" on public.profiles
  for insert to authenticated with check ((select private.is_super_admin()));
drop policy if exists "users update allowed profiles" on public.profiles;
create policy "users update allowed profiles" on public.profiles
  for update to authenticated using (
    (select private.is_super_admin())
    or id = (select auth.uid())
    or ((select private.is_tenant_owner(tenant_id)) and role = 'staff')
  ) with check (
    (select private.is_super_admin())
    or id = (select auth.uid())
    or ((select private.is_tenant_owner(tenant_id)) and role = 'staff')
  );
drop policy if exists "platform owner deletes profiles" on public.profiles;
create policy "platform owner deletes profiles" on public.profiles
  for delete to authenticated using ((select private.is_super_admin()));

drop policy if exists "public reads cafe metadata" on public.cafes;
create policy "public reads cafe metadata" on public.cafes
  for select to anon using (true);
drop policy if exists "clients read own cafes" on public.cafes;
create policy "clients read own cafes" on public.cafes
  for select to authenticated using ((select private.is_super_admin()) or tenant_id in (select private.tenant_ids_for_current_user()));
drop policy if exists "owners create cafes" on public.cafes;
create policy "owners create cafes" on public.cafes
  for insert to authenticated with check ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "owners update own cafes" on public.cafes;
create policy "owners update own cafes" on public.cafes
  for update to authenticated using ((select private.is_tenant_owner(tenant_id))) with check ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "owners delete own cafes" on public.cafes;
create policy "owners delete own cafes" on public.cafes
  for delete to authenticated using ((select private.is_tenant_owner(tenant_id)));

drop policy if exists "public reads active cafe tables" on public.cafe_tables;
create policy "public reads active cafe tables" on public.cafe_tables
  for select to anon using ((select private.cafe_is_public(cafe_id)));
drop policy if exists "clients read own cafe tables" on public.cafe_tables;
create policy "clients read own cafe tables" on public.cafe_tables
  for select to authenticated using ((select private.is_super_admin()) or tenant_id in (select private.tenant_ids_for_current_user()));
drop policy if exists "owners manage cafe tables" on public.cafe_tables;
create policy "owners manage cafe tables" on public.cafe_tables
  for insert to authenticated with check ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "owners edit cafe tables" on public.cafe_tables;
create policy "owners edit cafe tables" on public.cafe_tables
  for update to authenticated using ((select private.is_tenant_owner(tenant_id))) with check ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "owners delete cafe tables" on public.cafe_tables;
create policy "owners delete cafe tables" on public.cafe_tables
  for delete to authenticated using ((select private.is_tenant_owner(tenant_id)));

drop policy if exists "public reads active categories" on public.categories;
create policy "public reads active categories" on public.categories
  for select to anon using (active and (select private.cafe_is_public(cafe_id)));
drop policy if exists "clients read own categories" on public.categories;
create policy "clients read own categories" on public.categories
  for select to authenticated using ((select private.is_super_admin()) or tenant_id in (select private.tenant_ids_for_current_user()));
drop policy if exists "owners manage categories" on public.categories;
create policy "owners manage categories" on public.categories
  for insert to authenticated with check ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "owners edit categories" on public.categories;
create policy "owners edit categories" on public.categories
  for update to authenticated using ((select private.is_tenant_owner(tenant_id))) with check ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "owners delete categories" on public.categories;
create policy "owners delete categories" on public.categories
  for delete to authenticated using ((select private.is_tenant_owner(tenant_id)));

drop policy if exists "public reads active items" on public.items;
create policy "public reads active items" on public.items
  for select to anon using (available and (select private.cafe_is_public(cafe_id)));
drop policy if exists "clients read own items" on public.items;
create policy "clients read own items" on public.items
  for select to authenticated using ((select private.is_super_admin()) or tenant_id in (select private.tenant_ids_for_current_user()));
drop policy if exists "owners manage items" on public.items;
create policy "owners manage items" on public.items
  for insert to authenticated with check ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "owners edit items" on public.items;
create policy "owners edit items" on public.items
  for update to authenticated using ((select private.is_tenant_owner(tenant_id))) with check ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "owners delete items" on public.items;
create policy "owners delete items" on public.items
  for delete to authenticated using ((select private.is_tenant_owner(tenant_id)));

drop policy if exists "public reads active item options" on public.item_options;
create policy "public reads active item options" on public.item_options
  for select to anon using (active and (select private.cafe_is_public(cafe_id)));
drop policy if exists "clients read own item options" on public.item_options;
create policy "clients read own item options" on public.item_options
  for select to authenticated using ((select private.is_super_admin()) or tenant_id in (select private.tenant_ids_for_current_user()));
drop policy if exists "owners manage item options" on public.item_options;
create policy "owners manage item options" on public.item_options
  for insert to authenticated with check ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "owners edit item options" on public.item_options;
create policy "owners edit item options" on public.item_options
  for update to authenticated using ((select private.is_tenant_owner(tenant_id))) with check ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "owners delete item options" on public.item_options;
create policy "owners delete item options" on public.item_options
  for delete to authenticated using ((select private.is_tenant_owner(tenant_id)));

drop policy if exists "clients read own subscriptions" on public.subscriptions;
create policy "clients read own subscriptions" on public.subscriptions
  for select to authenticated using ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "platform owner manages subscriptions" on public.subscriptions;
create policy "platform owner manages subscriptions" on public.subscriptions
  for insert to authenticated with check ((select private.is_super_admin()));
drop policy if exists "platform owner edits subscriptions" on public.subscriptions;
create policy "platform owner edits subscriptions" on public.subscriptions
  for update to authenticated using ((select private.is_super_admin())) with check ((select private.is_super_admin()));
drop policy if exists "platform owner deletes subscriptions" on public.subscriptions;
create policy "platform owner deletes subscriptions" on public.subscriptions
  for delete to authenticated using ((select private.is_super_admin()));

drop policy if exists "clients read templates" on public.menu_templates;
create policy "clients read templates" on public.menu_templates
  for select to authenticated using (
    (select private.is_super_admin()) or tenant_id is null or tenant_id in (select private.tenant_ids_for_current_user())
  );
drop policy if exists "owners create templates" on public.menu_templates;
create policy "owners create templates" on public.menu_templates
  for insert to authenticated with check (
    (select private.is_super_admin()) or (tenant_id is not null and (select private.is_tenant_owner(tenant_id)))
  );
drop policy if exists "owners edit templates" on public.menu_templates;
create policy "owners edit templates" on public.menu_templates
  for update to authenticated using (
    (select private.is_super_admin()) or (tenant_id is not null and (select private.is_tenant_owner(tenant_id)))
  ) with check (
    (select private.is_super_admin()) or (tenant_id is not null and (select private.is_tenant_owner(tenant_id)))
  );
drop policy if exists "owners delete templates" on public.menu_templates;
create policy "owners delete templates" on public.menu_templates
  for delete to authenticated using (
    (select private.is_super_admin()) or (tenant_id is not null and (select private.is_tenant_owner(tenant_id)))
  );

drop policy if exists "public submits orders" on public.orders;
create policy "public submits orders" on public.orders
  for insert to anon with check (
    (select private.cafe_is_public(cafe_id))
    and total_amount >= 0
    and char_length(coalesce(note, '')) <= 500
  );
drop policy if exists "clients read own orders" on public.orders;
create policy "clients read own orders" on public.orders
  for select to authenticated using ((select private.is_super_admin()) or tenant_id in (select private.tenant_ids_for_current_user()));
drop policy if exists "clients update own orders" on public.orders;
create policy "clients update own orders" on public.orders
  for update to authenticated using ((select private.is_super_admin()) or (select private.is_tenant_member(tenant_id)))
  with check ((select private.is_super_admin()) or (select private.is_tenant_member(tenant_id)));
drop policy if exists "platform owner deletes orders" on public.orders;
create policy "platform owner deletes orders" on public.orders
  for delete to authenticated using ((select private.is_super_admin()));

drop policy if exists "public submits order items" on public.order_items;
create policy "public submits order items" on public.order_items
  for insert to anon with check (
    (select private.can_insert_order_item(order_id, tenant_id, cafe_id))
    and quantity between 1 and 99
    and price >= 0
  );
drop policy if exists "clients read own order items" on public.order_items;
create policy "clients read own order items" on public.order_items
  for select to authenticated using ((select private.is_super_admin()) or tenant_id in (select private.tenant_ids_for_current_user()));
drop policy if exists "platform owner deletes order items" on public.order_items;
create policy "platform owner deletes order items" on public.order_items
  for delete to authenticated using ((select private.is_super_admin()));

drop policy if exists "public submits feedback" on public.feedback;
create policy "public submits feedback" on public.feedback
  for insert to anon with check (
    (select private.cafe_is_public(cafe_id))
    and rating_food between 1 and 5
    and rating_service between 1 and 5
    and rating_overall between 1 and 5
    and char_length(coalesce(comment, '')) <= 500
  );
drop policy if exists "clients read own feedback" on public.feedback;
create policy "clients read own feedback" on public.feedback
  for select to authenticated using ((select private.is_tenant_owner(tenant_id)));
drop policy if exists "platform owner deletes feedback" on public.feedback;
create policy "platform owner deletes feedback" on public.feedback
  for delete to authenticated using ((select private.is_super_admin()));

drop policy if exists "clients read own daily stats" on public.daily_stats;
create policy "clients read own daily stats" on public.daily_stats
  for select to authenticated using ((select private.is_tenant_owner(tenant_id)));

drop policy if exists "platform owner reads audit log" on public.audit_log;
create policy "platform owner reads audit log" on public.audit_log
  for select to authenticated using ((select private.is_super_admin()));

-- Function grants
revoke all on function private.is_super_admin() from public;
grant execute on function private.is_super_admin() to anon, authenticated, service_role;
revoke all on function private.current_role() from public;
grant execute on function private.current_role() to anon, authenticated, service_role;
revoke all on function private.tenant_ids_for_current_user() from public;
grant execute on function private.tenant_ids_for_current_user() to anon, authenticated, service_role;
revoke all on function private.is_tenant_owner(uuid) from public;
grant execute on function private.is_tenant_owner(uuid) to anon, authenticated, service_role;
revoke all on function private.is_tenant_member(uuid) from public;
grant execute on function private.is_tenant_member(uuid) to anon, authenticated, service_role;
revoke all on function private.cafe_is_public(uuid) from public;
grant execute on function private.cafe_is_public(uuid) to anon, authenticated, service_role;
revoke all on function private.can_insert_order_item(uuid, uuid, uuid) from public;
grant execute on function private.can_insert_order_item(uuid, uuid, uuid) to anon, authenticated, service_role;
revoke all on function private.cafe_public_status(text) from public;
grant execute on function private.cafe_public_status(text) to anon, authenticated, service_role;
revoke all on function private.write_audit(text, text, text, jsonb) from public;
grant execute on function private.write_audit(text, text, text, jsonb) to authenticated, service_role;
revoke all on function private.create_client(text, uuid, text, text, text, integer, uuid, date, jsonb) from public;
grant execute on function private.create_client(text, uuid, text, text, text, integer, uuid, date, jsonb) to authenticated, service_role;
revoke all on function private.clone_menu(uuid, uuid) from public;
grant execute on function private.clone_menu(uuid, uuid) to authenticated, service_role;
revoke all on function private.apply_template_payload(uuid, jsonb) from public;
grant execute on function private.apply_template_payload(uuid, jsonb) to authenticated, service_role;

revoke all on function public.cafe_public_status(text) from public, anon;
grant execute on function public.cafe_public_status(text) to anon, authenticated;
revoke all on function public.create_client(text, uuid, text, text, text, integer, uuid, date, jsonb) from public, anon;
grant execute on function public.create_client(text, uuid, text, text, text, integer, uuid, date, jsonb) to authenticated;
revoke all on function public.log_audit(text, text, text, jsonb) from public, anon;
grant execute on function public.log_audit(text, text, text, jsonb) to authenticated;
revoke all on function public.assign_staff(uuid, uuid, text) from public, anon;
grant execute on function public.assign_staff(uuid, uuid, text) to authenticated;
revoke all on function public.pause_cafe(uuid, text) from public, anon;
grant execute on function public.pause_cafe(uuid, text) to authenticated;
revoke all on function public.activate_cafe(uuid) from public, anon;
grant execute on function public.activate_cafe(uuid) to authenticated;
revoke all on function public.delete_cafe(uuid) from public, anon;
grant execute on function public.delete_cafe(uuid) to authenticated;
revoke all on function public.mark_paid(uuid, date, uuid, boolean) from public, anon;
grant execute on function public.mark_paid(uuid, date, uuid, boolean) to authenticated;
revoke all on function public.update_platform_settings(integer, integer, integer, integer, integer) from public, anon;
grant execute on function public.update_platform_settings(integer, integer, integer, integer, integer) to authenticated;
revoke all on function public.clone_menu(uuid, uuid) from public, anon;
grant execute on function public.clone_menu(uuid, uuid) to authenticated;
revoke all on function public.apply_template(uuid, uuid) from public, anon;
grant execute on function public.apply_template(uuid, uuid) to authenticated;

-- Realtime for live order list
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;

-- Optional: automatically pause cafes after grace period with pg_cron.
-- Enable the pg_cron extension in Supabase first, then uncomment:
-- select cron.schedule('pause-expired-cafes', '0 0 * * *', $$
--   update public.cafes c set status = 'paused', updated_at = now()
--   where c.status = 'active'
--     and exists (
--       select 1 from public.subscriptions s cross join public.platform_settings ps
--       where s.cafe_id = c.id
--         and s.status <> 'cancelled'
--         and s.paid_until is not null
--         and s.paid_until < current_date - ps.subscription_grace_days
--     );
-- $$);

-- Storage: public menu item photos, uploads restricted to the owning cafe.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'menu-images',
  'menu-images',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "menu images are publicly readable" on storage.objects;
create policy "menu images are publicly readable"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'menu-images');

drop policy if exists "cafe owners upload menu images" on storage.objects;
create policy "cafe owners upload menu images"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'menu-images'
  and exists (
    select 1
    from public.cafes c
    where c.id::text = (storage.foldername(storage.objects.name))[1]
      and private.is_tenant_owner(c.tenant_id)
  )
);

drop policy if exists "cafe owners delete menu images" on storage.objects;
create policy "cafe owners delete menu images"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'menu-images'
  and exists (
    select 1
    from public.cafes c
    where c.id::text = (storage.foldername(storage.objects.name))[1]
      and private.is_tenant_owner(c.tenant_id)
  )
);

-- Seed data: plans, settings, template, and one demo Pokhara cafe
insert into public.platform_settings (id) values (true) on conflict (id) do nothing;

insert into public.plans (code, name, monthly_price, max_cafes, max_tables_per_cafe, max_items_per_cafe, max_staff_per_tenant, analytics_enabled, feedback_enabled, sort_order)
values
  ('basic', 'Basic', 1500, 1, 15, 60, 2, true, true, 1),
  ('pro', 'Pro', 3500, 10, 100, 1000, 20, true, true, 2),
  ('growth', 'Growth', 8000, null, null, null, null, true, true, 3)
on conflict (code) do update set
  name = excluded.name,
  monthly_price = excluded.monthly_price,
  max_cafes = excluded.max_cafes,
  max_tables_per_cafe = excluded.max_tables_per_cafe,
  max_items_per_cafe = excluded.max_items_per_cafe,
  max_staff_per_tenant = excluded.max_staff_per_tenant,
  analytics_enabled = excluded.analytics_enabled,
  feedback_enabled = excluded.feedback_enabled,
  sort_order = excluded.sort_order;

insert into public.menu_templates (id, tenant_id, name, description, payload)
values (
  '33333333-3333-4333-8333-333333333333',
  null,
  'Starter cafe menu',
  'Coffee, tea, snacks and desserts for a new cafe.',
  private.starter_menu_payload()
)
on conflict (id) do nothing;

insert into public.tenants (id, name, status, created_at)
values ('11111111-1111-4111-8111-111111111111', 'Demo Pokhara Cafe', 'active', now() - interval '10 days')
on conflict (id) do nothing;

insert into public.cafes (
  id, tenant_id, name, slug, brand_color, whatsapp, currency, language,
  opening_hours, status, created_at
)
values (
  '22222222-2222-4222-8222-222222222222',
  '11111111-1111-4111-8111-111111111111',
  'Lakeside Cafe',
  'lakeside-cafe',
  '#0f766e',
  '977984123456',
  'Rs',
  'en',
  '[{"day":"Sunday","open":"08:00","close":"21:00"},{"day":"Monday","open":"08:00","close":"21:00"},{"day":"Tuesday","open":"08:00","close":"21:00"},{"day":"Wednesday","open":"08:00","close":"21:00"},{"day":"Thursday","open":"08:00","close":"21:00"},{"day":"Friday","open":"08:00","close":"21:00"},{"day":"Saturday","open":"08:00","close":"21:00"}]'::jsonb,
  'active',
  now() - interval '10 days'
)
on conflict (id) do nothing;

insert into public.cafe_tables (tenant_id, cafe_id, number, name)
select
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  n,
  'Table ' || n
from generate_series(1, 8) as n
on conflict (cafe_id, number) do nothing;

do $$
begin
  perform private.apply_template_payload(
    '22222222-2222-4222-8222-222222222222'::uuid,
    private.starter_menu_payload()
  );
end $$;

insert into public.subscriptions (tenant_id, cafe_id, plan_id, plan_name, monthly_price, paid_until, status)
select
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  id,
  name,
  monthly_price,
  current_date + 30,
  'active'
from public.plans
where code = 'basic'
on conflict (cafe_id) do update set
  plan_id = excluded.plan_id,
  plan_name = excluded.plan_name,
  monthly_price = excluded.monthly_price,
  paid_until = excluded.paid_until,
  status = 'active';

insert into public.orders (id, tenant_id, cafe_id, table_id, table_number, table_name, order_type, note, status, total_amount, currency, customer_token, device_token, created_at)
select
  '44444444-4444-4444-8444-444444444444',
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  (select id from public.cafe_tables where cafe_id = '22222222-2222-4222-8222-222222222222' and number = 3),
  3,
  'Table 3',
  'dine_in',
  'Less sugar',
  'served',
  300,
  'Rs',
  'demo-customer-token-001',
  'demo-device-token-001',
  now() - interval '2 hours'
on conflict (id) do nothing;

insert into public.order_items (id, tenant_id, cafe_id, order_id, item_id, name, name_ne, price, quantity, options_json, note, line_total, created_at)
select
  '55555555-5555-4555-8555-555555555555',
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '44444444-4444-4444-8444-444444444444',
  (select id from public.items where cafe_id = '22222222-2222-4222-8222-222222222222' and name_en = 'Cappuccino' limit 1),
  'Cappuccino',
  'क्यापुचिनो',
  180,
  1,
  '[{"group_name":"Size","name":"Regular","extra":0}]'::jsonb,
  '',
  180,
  now() - interval '2 hours'
on conflict (id) do nothing;

insert into public.order_items (id, tenant_id, cafe_id, order_id, item_id, name, name_ne, price, quantity, options_json, note, line_total, created_at)
select
  '66666666-6666-4666-8666-666666666666',
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '44444444-4444-4444-8444-444444444444',
  (select id from public.items where cafe_id = '22222222-2222-4222-8222-222222222222' and name_en = 'Momos' limit 1),
  'Momos',
  'मोमो',
  120,
  1,
  '[]'::jsonb,
  '',
  120,
  now() - interval '2 hours'
on conflict (id) do nothing;

insert into public.feedback (tenant_id, cafe_id, order_id, table_number, device_token, rating_food, rating_service, rating_overall, comment, customer_name, created_at)
values (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '44444444-4444-4444-8444-444444444444',
  3,
  'demo-device-token-001',
  5,
  4,
  5,
  'Great chai and quick service.',
  'Demo guest',
  now() - interval '1 hour'
)
on conflict do nothing;

insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, details)
values (null, 'system@qr-mantraa.local', 'demo data seeded', 'cafe', '22222222-2222-4222-8222-222222222222', '{"slug":"lakeside-cafe"}'::jsonb);

notify pgrst, 'reload schema';
