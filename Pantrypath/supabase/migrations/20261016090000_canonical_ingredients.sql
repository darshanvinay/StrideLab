-- Canonical metadata is stored with the ingredient row so every API consumer
-- sees the same label, aliases, grouping, and question wording.
alter table public.ingredients add column if not exists aliases text[] not null default '{}';
alter table public.ingredients add column if not exists subgroup text;
alter table public.ingredients add column if not exists question_label text;
alter table public.ingredients add column if not exists icon text;

create index if not exists ingredients_category_name_idx
  on public.ingredients (category, name);
