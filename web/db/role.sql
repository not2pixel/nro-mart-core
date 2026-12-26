-- The role the website connects with. It can only reach the duoshop schema.
-- `npm run db:sql` swaps the password placeholder for a random one; never write a real password here.

begin;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'duoshop_app') then
    create role duoshop_app;
  end if;
end $$;

-- connection limit + timeouts: a busy shop cannot use up the connections Ruined Waves needs.
alter role duoshop_app login noinherit nocreatedb nocreaterole connection limit 18 password '__APP_PASSWORD__';
alter role duoshop_app set statement_timeout = '8s';
alter role duoshop_app set idle_in_transaction_session_timeout = '10s';
alter role duoshop_app set search_path = duoshop;

grant usage on schema duoshop to duoshop_app;
grant select, insert, update, delete on all tables in schema duoshop to duoshop_app;
grant usage on all sequences in schema duoshop to duoshop_app;
revoke update, delete on duoshop.money_transactions from duoshop_app;

-- The Supabase Data API roles (used by Ruined Waves) cannot reach shop data either.
do $$ declare r text; begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on schema duoshop from %I', r);
      execute format('revoke all on all tables in schema duoshop from %I', r);
    end if;
  end loop;
end $$;

commit;
