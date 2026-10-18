// PostgreSQL performs catalog narrowing and substitution coverage; Node receives one page only.
// Parameters 1..6: cuisine, rejected IDs, shop mode, unused picker IDs/categories, owned IDs.
export const VIABLE_SQL = `from recipes r
where r.is_valid
  and ($1::text is null or r.cuisine = $1::text)
  -- Retain explicit types for shared prepared-statement parameters used by results queries.
  and ($3::boolean is not null)
  and cardinality($4::text[]) >= 0
  and cardinality($5::text[]) >= 0
  and not exists (
    select 1 from recipe_ingredients rejected
    where rejected.recipe_id = r.id and rejected.is_required
      and rejected.ingredient_id = any($2::text[])
  )`;

const COVERAGE_SQL = `with viable_recipes as (
  select r.* ${VIABLE_SQL}
), ingredient_coverage as (
  select vr.id as recipe_id, ri.ingredient_id, ri.is_core,
    (ri.ingredient_id = any($6::text[])
      or (i.is_staple and not ri.ingredient_id = any($2::text[]))) as directly_covered,
    swap.swap_id, swap.replacements, swap.note, swap.ratio, swap.quality
  from viable_recipes vr
  join recipe_ingredients ri on ri.recipe_id = vr.id and ri.is_required
  join ingredients i on i.id = ri.ingredient_id
  left join lateral (
    select s.id as swap_id,
      array_agg(sr.ingredient_id order by sr.ingredient_id) as replacements,
      s.note, s.ratio, s.quality
    from substitutions s
    join substitution_replacements sr on sr.substitution_id = s.id
    join ingredients replacement on replacement.id = sr.ingredient_id
    where s.from_ingredient_id = ri.ingredient_id
      and s.quality in ('great', 'good') and not ri.is_core
    group by s.id
    having bool_and(
      (sr.ingredient_id = any($6::text[]) or replacement.is_staple)
      and not sr.ingredient_id = any($2::text[])
    )
    order by case s.quality when 'great' then 0 else 1 end, s.id
    limit 1
  ) swap on true
), candidates as (
  select vr.*,
    count(ic.ingredient_id)::integer as required_count,
    count(ic.ingredient_id) filter (where ic.directly_covered)::integer as owned_count,
    coalesce(array_agg(ic.ingredient_id) filter (
      where not ic.directly_covered and ic.swap_id is null
    ), '{}'::text[]) as missing,
    coalesce(jsonb_agg(jsonb_build_object(
      'from', ic.ingredient_id, 'to', ic.replacements, 'note', ic.note,
      'ratio', ic.ratio, 'quality', ic.quality
    )) filter (where not ic.directly_covered and ic.swap_id is not null), '[]'::jsonb) as swaps
  from viable_recipes vr
  join ingredient_coverage ic on ic.recipe_id = vr.id
  group by vr.id, vr.title, vr.minutes, vr.spice, vr.heaviness, vr.effort,
    vr.cuisine, vr.category, vr.image_url, vr.source_url, vr.description,
    vr.instructions, vr.tags, vr.is_valid, vr.validation_issues, vr.created_at, vr.updated_at
)`;

export const METRICS_SQL = `${COVERAGE_SQL}
select count(*) filter (where cardinality(missing) = 0)::integer as total,
  count(*) filter (where cardinality(missing) = 0 and jsonb_array_length(swaps) = 0)::integer as "makeNowCount",
  count(*) filter (where cardinality(missing) = 0 and jsonb_array_length(swaps) > 0)::integer as "nearMatchCount"
from candidates`;

// Ask for the single blocking ingredient that unlocks the most recipes.
export const QUESTION_SQL = `${COVERAGE_SQL}, unlocks as (
  select missing[1] as ingredient_id, count(*)::integer as unlock_count
  from candidates
  where cardinality(missing) = 1 and not missing[1] = any($7::text[])
  group by missing[1]
)
select ingredient_id as id, unlock_count as required_count,
  sum(unlock_count) over ()::integer as total, 1::double precision as entropy
from unlocks order by unlock_count desc, ingredient_id limit 1`;

export const RESULTS_SQL = `${COVERAGE_SQL}, scored as (
  select *,
    (required_count - cardinality(missing))::double precision / greatest(required_count, 1) as completeness,
    -(
      case when $7::integer is null then 0 else abs(minutes - $7::integer)::double precision / 30 end
      + case when $8::integer is null then 0 else abs(spice - $8::integer)::double precision / 3 end
      + case when $9::integer is null then 0 else abs(heaviness - $9::integer)::double precision / 3 end
      + case when $10::integer is null then 0 else abs(effort - $10::integer)::double precision / 3 end
    ) as mood_fit
  from candidates where cardinality(missing) = 0 or $3::boolean
)
select id, title, minutes, spice, heaviness, effort, image_url as image, source_url as "sourceUrl",
  cuisine, category, missing, swaps, required_count as "requiredCount",
  owned_count as "ownedCount", (required_count - cardinality(missing)) as "coveredCount",
  completeness, completeness as "pantryScore", mood_fit as "moodFit",
  case when cardinality(missing) > 0 then 'missing'
       when jsonb_array_length(swaps) > 0 then 'swaps' else 'ready' end as tier
from scored
order by case when cardinality(missing) = 0 and jsonb_array_length(swaps) = 0 then 0
              when cardinality(missing) = 0 then 1 else 2 end,
  cardinality(missing), mood_fit desc, completeness desc, id
limit $11::integer offset $12::integer`;
