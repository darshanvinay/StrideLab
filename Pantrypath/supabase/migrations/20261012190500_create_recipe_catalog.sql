-- PantryPath's normalized recipe catalog. Source recipe IDs remain text because
-- Food.com IDs use the `food-` prefix and future data providers may not be numeric.
create table if not exists public.recipes (
  id text primary key,
  title text not null check (length(trim(title)) > 0),
  minutes integer check (minutes is null or minutes >= 0),
  spice smallint not null default 0 check (spice between 0 and 3),
  heaviness smallint not null default 0 check (heaviness between 0 and 3),
  effort smallint not null default 0 check (effort between 0 and 3),
  cuisine text,
  category text,
  image_url text,
  description text,
  instructions jsonb,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ingredients (
  id text primary key,
  name text not null check (length(trim(name)) > 0),
  category text not null,
  is_staple boolean not null default false
);

create table if not exists public.recipe_ingredients (
  recipe_id text not null references public.recipes(id) on delete cascade,
  ingredient_id text not null references public.ingredients(id),
  is_required boolean not null,
  original_quantity text,
  primary key (recipe_id, ingredient_id)
);

-- A substitution can require a bundle (for example, multiple replacement ingredients).
create table if not exists public.substitutions (
  id bigint generated always as identity primary key,
  from_ingredient_id text not null references public.ingredients(id),
  note text not null default ''
);

create table if not exists public.substitution_replacements (
  substitution_id bigint not null references public.substitutions(id) on delete cascade,
  ingredient_id text not null references public.ingredients(id),
  primary key (substitution_id, ingredient_id)
);

-- Rebuilt by the importer; avoids client-side O(ingredients × recipes) frequency work.
create table if not exists public.ingredient_stats (
  ingredient_id text primary key references public.ingredients(id) on delete cascade,
  required_recipe_count integer not null check (required_recipe_count >= 0),
  refreshed_at timestamptz not null default now()
);

create index if not exists recipes_cuisine_idx on public.recipes (cuisine);
create index if not exists recipes_minutes_idx on public.recipes (minutes) where minutes is not null;
create index if not exists recipe_ingredients_required_ingredient_recipe_idx
  on public.recipe_ingredients (ingredient_id, recipe_id) where is_required;
create index if not exists recipe_ingredients_recipe_required_idx
  on public.recipe_ingredients (recipe_id, is_required);
create index if not exists substitution_replacements_ingredient_idx
  on public.substitution_replacements (ingredient_id, substitution_id);
