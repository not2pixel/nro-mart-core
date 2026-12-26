-- DuoShop: all data lives in its own schema, `duoshop`.
-- NEVER create or change anything in public / auth / storage / game (they belong to Ruined Waves).
-- Idempotent: safe to run again. Run it as the postgres role.

begin;

create schema if not exists duoshop;
revoke all on schema duoshop from public;

create table if not exists duoshop.users (
  id bigint generated always as identity primary key,
  username text not null,
  email text not null,
  password text not null,                       -- scrypt
  role text not null default 'member' check (role in ('member','admin')),
  balance bigint not null default 0 check (balance >= 0),
  total_deposited bigint not null default 0,
  xp bigint not null default 0 check (xp >= 0),
  gem bigint not null default 0 check (gem >= 0),
  banned boolean not null default false,
  ip_address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists users_username_key on duoshop.users (lower(username));
create unique index if not exists users_email_key on duoshop.users (lower(email));

create table if not exists duoshop.sessions (
  token_hash text primary key,
  user_id bigint not null references duoshop.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists sessions_user_idx on duoshop.sessions (user_id);

create table if not exists duoshop.rate_limits (
  key text primary key,
  count integer not null,
  reset_at timestamptz not null
);

create table if not exists duoshop.configs (
  key text primary key,
  value text not null default ''
);

create table if not exists duoshop.images (
  id uuid primary key default gen_random_uuid(),
  mime text not null,
  size integer not null,
  data bytea not null,
  created_at timestamptz not null default now()
);

create table if not exists duoshop.account_categories (
  id bigint generated always as identity primary key,
  name text not null,
  slug text not null unique,
  thumbnail text not null default '',
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists duoshop.duo_accounts (
  id bigint generated always as identity primary key,
  category_id bigint not null references duoshop.account_categories(id) on delete restrict,
  account_name text not null,
  password text not null,
  price bigint not null check (price > 0),
  status text not null default 'available' check (status in ('available','sold')),
  course text not null default '',
  league text not null default 'Bronze',
  total_xp bigint not null default 0 check (total_xp >= 0),
  streak integer not null default 0 check (streak >= 0),
  gems bigint not null default 0 check (gems >= 0),
  has_super boolean not null default false,
  buyer_id bigint references duoshop.users(id) on delete restrict,
  sold_price bigint,
  sold_at timestamptz,
  note text not null default '',
  thumb text not null default '',
  images jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists duo_accounts_cat_idx on duoshop.duo_accounts (category_id, status);
create index if not exists duo_accounts_buyer_idx on duoshop.duo_accounts (buyer_id);

create table if not exists duoshop.random_categories (
  id bigint generated always as identity primary key,
  name text not null,
  slug text not null unique,
  thumbnail text not null default '',
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists duoshop.random_accounts (
  id bigint generated always as identity primary key,
  category_id bigint not null references duoshop.random_categories(id) on delete restrict,
  account_name text not null,
  password text not null,
  price bigint not null check (price > 0),
  status text not null default 'available' check (status in ('available','sold')),
  buyer_id bigint references duoshop.users(id) on delete restrict,
  sold_price bigint,
  sold_at timestamptz,
  note text not null default '',                -- public
  note_buyer text not null default '',          -- only the buyer sees this
  thumbnail text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists random_accounts_cat_idx on duoshop.random_accounts (category_id, status);
create index if not exists random_accounts_buyer_idx on duoshop.random_accounts (buyer_id);

create table if not exists duoshop.services (
  id bigint generated always as identity primary key,
  name text not null,
  slug text not null unique,
  thumbnail text not null default '',
  description text not null default '',
  icon text not null default 'fa-bolt',
  color text not null default 'green' check (color in ('green','blue','yellow','orange','red','purple')),
  requires_password boolean not null default true,  -- false: only the Duolingo username is needed
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists duoshop.service_packages (
  id bigint generated always as identity primary key,
  service_id bigint not null references duoshop.services(id) on delete restrict,
  name text not null,
  price bigint not null check (price > 0),
  estimated_time integer,
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists service_packages_service_idx on duoshop.service_packages (service_id);

create table if not exists duoshop.service_orders (
  id bigint generated always as identity primary key,
  user_id bigint not null references duoshop.users(id) on delete restrict,
  service_id bigint not null references duoshop.services(id) on delete restrict,
  service_package_id bigint not null references duoshop.service_packages(id) on delete restrict,
  duo_username text not null,
  duo_password text not null default '',        -- erased as soon as the order is completed or cancelled
  note text not null default '',
  price bigint not null check (price >= 0),
  status text not null default 'pending' check (status in ('pending','completed','cancelled')),
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists service_orders_user_idx on duoshop.service_orders (user_id);
create index if not exists service_orders_service_idx on duoshop.service_orders (service_id);
create index if not exists service_orders_package_idx on duoshop.service_orders (service_package_id);

create table if not exists duoshop.lucky_wheels (
  id bigint generated always as identity primary key,
  name text not null,
  slug text not null unique,
  thumbnail text not null default '',
  description text not null default '',
  rules text not null default '',
  active boolean not null default true,
  price_per_spin bigint not null check (price_per_spin > 0),
  config jsonb not null,                        -- 8 segments: {type, content, amount, probability}
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists duoshop.wheel_spins (
  id bigint generated always as identity primary key,
  user_id bigint not null references duoshop.users(id) on delete restrict,
  lucky_wheel_id bigint not null references duoshop.lucky_wheels(id) on delete restrict,
  spin_count integer not null check (spin_count between 1 and 10),
  total_cost bigint not null,
  reward_type text not null check (reward_type in ('xp','gem')),
  reward_amount bigint not null,                -- total credited (already multiplied by spins)
  description text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists wheel_spins_user_idx on duoshop.wheel_spins (user_id);
create index if not exists wheel_spins_wheel_idx on duoshop.wheel_spins (lucky_wheel_id, id desc);

-- Ledger: the app role can only insert and read, never update or delete.
create table if not exists duoshop.money_transactions (
  id bigint generated always as identity primary key,
  user_id bigint not null references duoshop.users(id) on delete restrict,
  type text not null check (type in ('deposit','withdraw','purchase','refund')),
  amount bigint not null,
  balance_before bigint not null,
  balance_after bigint not null,
  description text not null default '',
  reference_id text,
  created_at timestamptz not null default now(),
  check (balance_after = balance_before + amount)
);
create index if not exists money_transactions_user_idx on duoshop.money_transactions (user_id, id desc);
create index if not exists money_transactions_type_idx on duoshop.money_transactions (type, created_at);

create table if not exists duoshop.card_deposits (
  id bigint generated always as identity primary key,
  user_id bigint not null references duoshop.users(id) on delete restrict,
  telco text not null,
  amount bigint not null,
  received_amount bigint not null default 0,
  serial text not null,
  pin text not null,
  request_id text not null unique,
  status text not null default 'processing' check (status in ('success','error','processing')),
  response text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists card_deposits_user_idx on duoshop.card_deposits (user_id);

create table if not exists duoshop.bank_accounts (
  id bigint generated always as identity primary key,
  bank_name text not null,
  account_name text not null,
  account_number text not null,
  branch text not null default '',
  note text not null default '',
  is_active boolean not null default true,
  auto_confirm boolean not null default false,
  prefix text not null default 'duoshop' check (prefix ~ '^[A-Za-z]{3,20}$'),
  access_token text not null default '',        -- SePay API token (for the cron job)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists duoshop.bank_deposits (
  transaction_id text primary key,
  user_id bigint not null references duoshop.users(id) on delete restrict,
  account_number text not null,
  amount bigint not null check (amount > 0),
  content text not null,
  bank text not null,
  created_at timestamptz not null default now()
);
create index if not exists bank_deposits_user_idx on duoshop.bank_deposits (user_id);

create table if not exists duoshop.discount_codes (
  id bigint generated always as identity primary key,
  code text not null unique check (code = upper(code)),
  discount_type text not null default 'percentage' check (discount_type in ('percentage','fixed_amount')),
  discount_value bigint not null check (discount_value > 0),
  max_discount_value bigint,
  min_purchase_amount bigint not null default 0,
  is_active boolean not null default true,
  usage_limit integer,
  usage_count integer not null default 0,
  per_user_limit integer,
  applicable_to text check (applicable_to in ('account','random_account','service')),
  item_ids jsonb,
  expire_date timestamptz,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_type <> 'percentage' or discount_value <= 100)
);

create table if not exists duoshop.discount_usages (
  id bigint generated always as identity primary key,
  discount_code_id bigint not null references duoshop.discount_codes(id) on delete restrict,
  user_id bigint not null references duoshop.users(id) on delete restrict,
  context text not null check (context in ('account','random_account','service')),
  item_id bigint not null,
  original_price bigint not null,
  discounted_price bigint not null,
  discount_amount bigint not null,
  created_at timestamptz not null default now()
);
create index if not exists discount_usages_code_idx on duoshop.discount_usages (discount_code_id, user_id);
create index if not exists discount_usages_user_idx on duoshop.discount_usages (user_id);

create table if not exists duoshop.resource_withdrawals (
  id bigint generated always as identity primary key,
  user_id bigint not null references duoshop.users(id) on delete restrict,
  type text not null check (type in ('xp','gem')),
  amount bigint not null check (amount > 0),
  duo_username text not null,
  user_note text not null default '',
  admin_note text not null default '',
  status text not null default 'processing' check (status in ('success','error','processing')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists resource_withdrawals_user_idx on duoshop.resource_withdrawals (user_id);

create table if not exists duoshop.money_withdrawals (
  id bigint generated always as identity primary key,
  user_id bigint not null references duoshop.users(id) on delete restrict,
  amount bigint not null check (amount > 0),
  user_note text not null default '',
  admin_note text not null default '',
  status text not null default 'processing' check (status in ('success','error','processing')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists money_withdrawals_user_idx on duoshop.money_withdrawals (user_id);

create table if not exists duoshop.notifications (
  id bigint generated always as identity primary key,
  class_favicon text not null default 'fa-bell',
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

commit;
