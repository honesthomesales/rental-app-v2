-- Run once in Supabase so the Expenses page can save the permanent checkbox.
-- Existing rows stay not permanent.

alter table public."RENT_expenses"
  add column if not exists is_permanent boolean not null default false;
