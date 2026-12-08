-- Per-cafe business profile.
-- Adds public-facing details (about, contact, socials, banner) to cafes and
-- exposes them through cafe_public_status for the customer menu.
-- Safe to re-run.

alter table public.cafes
  add column if not exists tagline text check (tagline is null or char_length(tagline) <= 120),
  add column if not exists description text check (description is null or char_length(description) <= 1200),
  add column if not exists address text check (address is null or char_length(address) <= 220),
  add column if not exists phone text check (phone is null or phone = '' or phone ~ '^[0-9]{6,15}$'),
  add column if not exists email text check (email is null or email = '' or email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  add column if not exists website text check (website is null or website = '' or website ~* '^https?://'),
  add column if not exists instagram text check (instagram is null or instagram = '' or instagram ~* '^https?://'),
  add column if not exists facebook text check (facebook is null or facebook = '' or facebook ~* '^https?://'),
  add column if not exists banner_url text check (banner_url is null or banner_url = '' or banner_url ~* '^https?://');

-- The return type of these functions is changing, so they must be dropped first.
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

revoke all on function private.cafe_public_status(text) from public;
grant execute on function private.cafe_public_status(text) to anon, authenticated, service_role;

revoke all on function public.cafe_public_status(text) from public, anon;
grant execute on function public.cafe_public_status(text) to anon, authenticated;
