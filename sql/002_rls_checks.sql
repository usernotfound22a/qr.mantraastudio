-- RLS smoke checks. Replace the placeholder UUIDs before running.
-- Run in Supabase SQL Editor. This file uses a transaction and rolls back.

begin;

-- 1) Anonymous visitors can read cafe metadata and the active menu.
set local role anon;
select count(*) as anon_can_read_demo_cafe
from public.cafes
where slug = 'lakeside-cafe';
-- Expected: 1

select count(*) as anon_can_read_active_items
from public.items
where cafe_id = '22222222-2222-4222-8222-222222222222';
-- Expected: greater than 0

-- 2) Anonymous visitors cannot read orders, feedback, or staff data.
set local role anon;
select count(*) from public.orders;
-- Expected: error 42501 (no SELECT grant)

select count(*) from public.feedback;
-- Expected: error 42501 (no SELECT grant)

select count(*) from public.profiles;
-- Expected: error 42501 (no SELECT grant)

-- 3) Owner A sees only their own tenant rows.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = 'PASTE_OWNER_A_USER_ID_HERE';
set local request.jwt.claims = '{"sub":"PASTE_OWNER_A_USER_ID_HERE"}';

select count(*) as owner_a_cafes
from public.cafes;
-- Expected: only cafes owned by client A

select count(*) as owner_a_cannot_see_cafe_b
from public.cafes
where id = 'PASTE_CAFE_B_ID_HERE';
-- Expected: 0

update public.cafes
set name = 'HACKED'
where id = 'PASTE_CAFE_B_ID_HERE'
returning id;
-- Expected: 0 rows returned

-- 4) Staff can update order status but not prices.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = 'PASTE_STAFF_USER_ID_HERE';
set local request.jwt.claims = '{"sub":"PASTE_STAFF_USER_ID_HERE"}';

update public.orders
set status = 'preparing'
where id = 'PASTE_ORDER_A_ID_HERE'
returning status;
-- Expected: one row with status preparing

update public.orders
set total_amount = 1
where id = 'PASTE_ORDER_A_ID_HERE'
returning total_amount;
-- Expected: error "Staff accounts can only update order status"

-- 5) Super admin sees everything.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = 'PASTE_SUPER_ADMIN_USER_ID_HERE';
set local request.jwt.claims = '{"sub":"PASTE_SUPER_ADMIN_USER_ID_HERE"}';

select count(*) as admin_sees_all_cafes from public.cafes;
select count(*) as admin_sees_all_orders from public.orders;
select count(*) as admin_sees_audit_log from public.audit_log;

rollback;
