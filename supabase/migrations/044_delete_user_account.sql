-- ============================================
-- GLOBAL SOLUTIONS TRAVEL
-- Self-service account deletion (Google Play "account deletion" policy)
-- Migration: 044_delete_user_account.sql
--
-- ⚠️ APPLY BEFORE (or together with) the code deploy of this PR. Until it is
-- applied, POST /api/me/delete-account answers 503 and deletes nothing.
--
-- public.delete_user_account(p_user_id) deletes a CLIENT account in a single
-- transaction. The live schema has tables that are not in these migrations,
-- so every foreign key in schema `public` that points at profiles(id) or
-- auth.users(id) is discovered from pg_constraint and handled like this:
--
--   1. Personal tables (reviews, loyalty, notifications, chat, agent
--      requests): the user's rows are DELETED — matched by FK and also by a
--      uuid `user_id` / `profile_id` column, since some live tables have no FK.
--   2. Commercial / accounting tables (bookings, payments, passengers,
--      vouchers, commissions): the row is KEPT and the link to the user is set
--      to NULL — the privacy policy keeps these records 5 years for tax and
--      accounting. If such a column is NOT NULL the function aborts rather
--      than lose a financial record.
--   3. Any other FK without an ON DELETE action (NO ACTION / RESTRICT), which
--      would otherwise block the delete: NULL if the column allows it (row
--      kept, de-identified — e.g. audit_logs), otherwise the row is deleted.
--   4. FKs with ON DELETE CASCADE / SET NULL are left to Postgres.
--
-- Then auth.users is deleted (cascades to profiles). If this role may not
-- delete from auth.users, the profile is deleted instead and the function
-- returns 'profile_deleted'; the API then removes the auth user through the
-- Admin API. Otherwise it returns 'deleted'.
--
-- Admin and agent accounts are refused (staff accounts carry commissions and
-- fund history): they are closed by an admin. Service-role only.
-- ============================================

create or replace function public.delete_user_account(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  r record;
  v_personal constant text[] := array[
    'reviews', 'loyalty_transactions', 'notifications',
    'chat_conversations', 'agent_requests'
  ];
  v_protected constant text[] := array[
    'bookings', 'car_rental_bookings', 'booking_passengers', 'passengers',
    'booking_itineraries', 'payment_events', 'vouchers',
    'agent_commissions', 'agent_fund_history'
  ];
begin
  if p_user_id is null then
    raise exception 'delete_user_account: p_user_id is required'
      using errcode = '22004';
  end if;

  select p.role::text into v_role
    from public.profiles p
   where p.id = p_user_id
   for update;

  if v_role in ('admin', 'agent') then
    raise exception 'delete_user_account: staff accounts (%) must be closed by an admin', v_role
      using errcode = 'P0001', hint = 'staff_account';
  end if;

  -- 1. Personal tables without a FK to the user: delete by owner column.
  for r in
    select cl.relname as tbl, a.attname as col
      from pg_attribute a
      join pg_class cl    on cl.oid = a.attrelid
      join pg_namespace n on n.oid = cl.relnamespace
     where n.nspname = 'public'
       and cl.relkind in ('r', 'p')
       and cl.relname = any(v_personal)
       and a.attname in ('user_id', 'profile_id')
       and a.attnum > 0
       and not a.attisdropped
       and a.atttypid = 'uuid'::regtype
  loop
    execute format('delete from public.%I where %I = $1', r.tbl, r.col)
      using p_user_id;
  end loop;

  -- 1-4. Every FK in public that points at the user.
  for r in
    select n.nspname  as sch,
           cl.relname as tbl,
           a.attname  as col,
           a.attnotnull as not_null,
           c.confdeltype as on_delete
      from pg_constraint c
      join pg_class cl     on cl.oid = c.conrelid
      join pg_namespace n  on n.oid = cl.relnamespace
      join pg_attribute a  on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute fa on fa.attrelid = c.confrelid and fa.attnum = c.confkey[1]
     where c.contype = 'f'
       and n.nspname = 'public'
       and cardinality(c.conkey) = 1
       and fa.attname = 'id'
       and c.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
       -- profiles.id → auth.users(id) is the account itself, not a reference to it
       and not (c.conrelid = 'public.profiles'::regclass and a.attname = 'id')
     order by cl.relname, a.attname
  loop
    if r.tbl = any(v_personal) then
      execute format('delete from %I.%I where %I = $1', r.sch, r.tbl, r.col)
        using p_user_id;

    elsif r.tbl = any(v_protected) then
      if r.not_null then
        raise exception 'delete_user_account: %.%.% is NOT NULL; refusing to delete financial records',
          r.sch, r.tbl, r.col
          using errcode = 'P0001', hint = 'protected_table';
      end if;
      execute format('update %I.%I set %I = null where %I = $1', r.sch, r.tbl, r.col, r.col)
        using p_user_id;

    elsif r.on_delete in ('a', 'r') then  -- NO ACTION / RESTRICT
      if r.not_null then
        execute format('delete from %I.%I where %I = $1', r.sch, r.tbl, r.col)
          using p_user_id;
      else
        execute format('update %I.%I set %I = null where %I = $1', r.sch, r.tbl, r.col, r.col)
          using p_user_id;
      end if;
    end if;
  end loop;

  begin
    delete from auth.users where id = p_user_id;
    return 'deleted';
  exception when insufficient_privilege then
    delete from public.profiles where id = p_user_id;
    return 'profile_deleted';
  end;
end;
$$;

revoke all on function public.delete_user_account(uuid) from public, anon, authenticated;
grant execute on function public.delete_user_account(uuid) to service_role;
