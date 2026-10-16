// Keep SQL here so its PostgreSQL type contracts can be regression tested without a database connection.
export const VIABLE_SQL = `from recipes r
where ($1::text is null or r.cuisine = $1::text)
  and not exists (
    select 1 from recipe_ingredients ri
    where ri.recipe_id = r.id
      and ri.is_required
      and ri.ingredient_id = any($2::text[])
  )`;

export const QUESTION_SQL = `with viable_recipes as (
  select r.id ${VIABLE_SQL}
), totals as (
  select count(*)::numeric as total from viable_recipes
), frequencies as (
  select ri.ingredient_id,
         count(*)::numeric as required_count,
         totals.total
  from recipe_ingredients ri
  join viable_recipes vr on vr.id = ri.recipe_id
  join ingredients i on i.id = ri.ingredient_id
  cross join totals
  where ri.is_required
    and not i.is_staple
    and not (ri.ingredient_id = any($3::text[]))
  group by ri.ingredient_id, totals.total
)
select ingredient_id as id, required_count::integer, total::integer
from frequencies
where required_count > 0 and required_count < total and total > 0
order by -(
  (required_count / total) * log(2::numeric, required_count / total)
  + (1::numeric - required_count / total)
    * log(2::numeric, 1::numeric - required_count / total)
) desc,
required_count desc,
ingredient_id
limit 1`;

export const RESULTS_SQL = `with viable_recipes as (
  select r.* ${VIABLE_SQL}
), candidates as (
  select vr.*,
         coalesce(array_agg(ri.ingredient_id) filter (where ri.is_required), '{}'::text[]) as required,
         coalesce(array_agg(ri.ingredient_id) filter (
           where ri.is_required
             and not i.is_staple
             and not (ri.ingredient_id = any($3::text[]))
         ), '{}'::text[]) as missing
  from viable_recipes vr
  join recipe_ingredients ri on ri.recipe_id = vr.id
  join ingredients i on i.id = ri.ingredient_id
  group by vr.id, vr.title, vr.minutes, vr.spice, vr.heaviness, vr.effort,
           vr.cuisine, vr.category, vr.image_url, vr.description, vr.instructions,
           vr.tags, vr.created_at, vr.updated_at
)
select id, title, minutes, spice, heaviness, effort, image_url as image,
       cuisine, category, missing, required,
       cardinality(required)::integer as "requiredCount",
       (cardinality(required) - cardinality(missing))::double precision
         / greatest(cardinality(required), 1)::double precision as completeness
from candidates
order by
  case when $4::integer is null then 0 else minutes end,
  (
    (cardinality(required) - cardinality(missing))::double precision
      / greatest(cardinality(required), 1)::double precision
    - coalesce(abs(spice - $5::integer), 0)
    - coalesce(abs(heaviness - $6::integer), 0)
    - coalesce(abs(effort - $7::integer), 0)
  ) desc,
  cardinality(missing) asc,
  id
limit $8::integer offset $9::integer`;
