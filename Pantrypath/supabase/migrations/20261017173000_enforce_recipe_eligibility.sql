-- Metadata needed to enforce pantry eligibility without loading the catalog into Node.js.
alter table public.recipes
  add column if not exists source_url text,
  add column if not exists is_valid boolean not null default true,
  add column if not exists validation_issues text[] not null default '{}';

alter table public.recipe_ingredients
  add column if not exists is_core boolean not null default false;

alter table public.substitutions
  add column if not exists ratio text,
  add column if not exists quality text not null default 'good'
    check (quality in ('great', 'good', 'changes the dish'));

-- The product's default staples are intentionally narrow and user-removable.
update public.ingredients set is_staple = id = any(array[
  'salt', 'water', 'vegetable_oil', 'olive_oil', 'canola_oil', 'black_pepper', 'sugar'
]);

create index if not exists recipes_valid_cuisine_idx
  on public.recipes (cuisine, id) where is_valid;
create index if not exists recipe_ingredients_recipe_required_core_idx
  on public.recipe_ingredients (recipe_id, is_required, is_core);
create index if not exists substitutions_from_quality_idx
  on public.substitutions (from_ingredient_id, quality);
