-- ============================================================
-- 投资共享账本 · Supabase 数据库迁移
-- 用法：Supabase Dashboard → SQL Editor → 粘贴全文 → Run（整体运行一次）
-- 作用：按应用隔离的独立 schema「invest」+ 三张业务表 + 常用基金表
-- ============================================================

-- 1. 创建独立 schema（多应用共用本项目时，各应用各建自己的 schema）
create schema if not exists invest;

-- 2. 建表
create table if not exists invest.members (
  id         text primary key,
  name       text not null,
  color      text,
  created_at timestamptz not null default now()
);

create table if not exists invest.investments (
  id               text primary key,
  member_id        text not null references invest.members(id) on delete cascade,
  fund             text,
  invest_date      date,
  amount           numeric,
  deduction        numeric,
  paid             numeric,
  status           text,
  confirm_date     date,
  fee              numeric,
  confirmed_amount numeric
);

create table if not exists invest.returns (
  id        text primary key,
  member_id text not null references invest.members(id) on delete cascade,
  fund      text,
  date      date,
  amount    numeric,
  type      text not null default 'daily'   -- daily=每日收益，dividend=分红
);

-- 兼容已有库：补齐收益类型字段（幂等）
alter table invest.returns add column if not exists type text not null default 'daily';

-- 卖出/赎回记录：确认日期为空=待确认，填了=已确认；持仓成本按确认金额扣减
create table if not exists invest.sells (
  id               text primary key,
  member_id        text not null references invest.members(id) on delete cascade,
  fund             text,
  date             date,
  fee              numeric,                        -- 手续费（手填）
  confirm_date     date,                           -- 确认日期（空=待确认）
  confirmed_amount numeric                         -- 确认金额／实际到账
);

create table if not exists invest.funds (
  name text primary key
);

-- 3. 行级安全：公开链接场景，anon 角色可读可写（与「谁拿链接都能记」一致）
alter table invest.members     enable row level security;
alter table invest.investments enable row level security;
alter table invest.returns     enable row level security;
alter table invest.sells       enable row level security;
alter table invest.funds       enable row level security;

create policy "anon_all" on invest.members     for all to anon using (true) with check (true);
create policy "anon_all" on invest.investments for all to anon using (true) with check (true);
create policy "anon_all" on invest.returns     for all to anon using (true) with check (true);
create policy "anon_all" on invest.sells       for all to anon using (true) with check (true);
create policy "anon_all" on invest.funds       for all to anon using (true) with check (true);

-- 4. 授权：自定义 schema 默认不给 anon 任何权限，必须显式 GRANT
grant usage on schema invest to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema invest to anon, authenticated, service_role;
-- ON ALL TABLES 不会自动覆盖之后新建的表，补一次显式授权
grant select, insert, update, delete on invest.sells to anon, authenticated, service_role;

-- 5. 暴露 schema 给 REST API（PostgREST）
--    注意：手动设置后，Dashboard 的「Exposed schemas」将不再接管；如需恢复，运行：
--    alter role authenticator reset pgrst.db_schemas; notify pgrst, 'reload config';
alter role authenticator set pgrst.db_schemas = 'public, invest';
notify pgrst, 'reload config';

-- 6. 导入当前实际数据（成员 / 投入 / 收益）
insert into invest.members (id, name, color, created_at) values
  ('m1', '永恒君', '#d6403a', '2026-09-01T00:00:00+00:00'),
  ('m2', '三三',   '#3f6bb5', '2026-09-01T00:00:01+00:00');

insert into invest.investments (id, member_id, fund, invest_date, amount, deduction, paid, status, confirm_date, fee, confirmed_amount) values
  ('i1', 'm1', '南方红利低波50ETF联接A', '2026-08-30', 50, 0,    50,    'confirmed', '2026-09-01', 0.06, 49.94),
  ('i2', 'm1', '南方红利低波50ETF联接A', '2026-09-03', 50, 0.06, 49.94, 'pending',   null,          null, null);

insert into invest.returns (id, member_id, fund, date, amount) values
  ('r1', 'm1', '南方红利低波50ETF联接A', '2026-09-01', 0.43),
  ('r2', 'm1', '南方红利低波50ETF联接A', '2026-09-02', -0.16),
  ('r3', 'm1', '南方红利低波50ETF联接A', '2026-09-03', -0.02);
