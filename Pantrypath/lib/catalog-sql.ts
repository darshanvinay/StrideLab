// Keep SQL here so PostgreSQL type contracts can be regression tested without a database connection.
// Shared parameters: cuisine, rejected ingredients, strict mode, picker selections, strict categories.
export const VIABLE_SQL = `from recipes r
where ($1::text is null or r.cuisine = $1::text)
  and not exists (
    select 1 from recipe_ingredients rejected
    where rejected.recipe_id = r.id
      and rejected.is_required
      and rejected.ingredient_id = any($2::text[])
  )
  and (
    not $3::boolean
    or not exists (
      select 1
      from recipe_ingredients strict_ingredient
      join ingredients strict_meta on strict_meta.id = strict_ingredient.ingredient_id
      where strict_ingredient.recipe_id = r.id
        and strict_ingredient.is_required
        and not strict_meta.is_staple
        and strict_meta.category = any($5::text[])
        and not (strict_ingredient.ingredient_id = any($4::text[]))
    )
  )`;

export const METRICS_SQL = `with viable_recipes as (
  select r.id ${VIABLE_SQL}
), recipe_missing as (
  select vr.id,
         count(*) filter (
           where ri.is_required
             and not i.is_staple
             and not (ri.ingredient_id = any($6::text[]))
         )::integer as missing_count
  from viable_recipes vr
  join recipe_ingredients ri on ri.recipe_id = vr.id
  join ingredients i on i.id = ri.ingredient_id
  group by vr.id
)
select count(*)::integer as total,
       count(*) filter (where missing_count = 0)::integer as "makeNowCount",
       count(*) filter (where missing_count between 1 and 2)::integer as "nearMatchCount"
from recipe_missing`;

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
    and not (ri.ingredient_id = any($6::text[]))
  group by ri.ingredient_id, totals.total
), scored as (
  select ingredient_id, required_count, total,
    -(
      (required_count / total) * log(2::numeric, required_count / total)
      + (1::numeric - required_count / total)
        * log(2::numeric, 1::numeric - required_count / total)
    ) as entropy
  from frequencies
  where required_count > 0 and required_count < total and total > 0
)
select ingredient_id as id, required_count::integer, total::integer, entropy::double precision
from scored
order by entropy desc, required_count desc, ingredient_id
limit 1`;

export const RESULTS_SQL = `with viable_recipes as (
  select r.* ${VIABLE_SQL}
), candidates as (
  select vr.*,
         coalesce(array_agg(ri.ingredient_id) filter (where ri.is_required), '{}'::text[]) as required,
         coalesce(array_agg(ri.ingredient_id) filter (
           where ri.is_required
             and not i.is_staple
             and not (ri.ingredient_id = any($6::text[]))
         ), '{}'::text[]) as missing,
         count(*) filter (where ri.is_required and (i.is_staple or ri.ingredient_id = any($6::text[])))::integer as owned_assumed,
         count(*) filter (where ri.is_required and not i.is_staple and ri.ingredient_id = any($6::text[]))::integer as owned_confirmed,
         count(*) filter (where ri.is_required)::integer as required_count
  from viable_recipes vr
  join recipe_ingredients ri on ri.recipe_id = vr.id
  join ingredients i on i.id = ri.ingredient_id
  group by vr.id, vr.title, vr.minutes, vr.spice, vr.heaviness, vr.effort,
           vr.cuisine, vr.category, vr.image_url, vr.description, vr.instructions,
           vr.tags, vr.created_at, vr.updated_at
), scored as (
  select *,
    owned_assumed::double precision / greatest(required_count, 1)::double precision as completeness,
    (
      0.70 * owned_assumed::double precision / greatest(required_count, 1)::double precision
      + 0.30 * least(ln(1::numeric + owned_confirmed::numeric) / ln(9::numeric), 1::numeric)::double precision
      - case when cardinality($6::text[]) > 0 and owned_confirmed = 0 then 0.35 else 0 end
    ) as pantry_score,
    -(
      case when $7::integer is null then 0 else abs(minutes - $7::integer)::double precision / 30 end
      + case when $8::integer is null then 0 else abs(spice - $8::integer)::double precision / 3 end
      + case when $9::integer is null then 0 else abs(heaviness - $9::integer)::double precision / 3 end
      + case when $10::integer is null then 0 else abs(effort - $10::integer)::double precision / 3 end
    ) as mood_fit
  from candidates
)
select id, title, minutes, spice, heaviness, effort, image_url as image,
       cuisine, category, missing, required,
       required_count as "requiredCount", owned_confirmed as "ownedCount",
       completeness, pantry_score as "pantryScore", mood_fit as "moodFit"
from scored
order by pantry_score desc, cardinality(missing) asc, mood_fit desc, id
limit $11::integer offset $12::integer`;
