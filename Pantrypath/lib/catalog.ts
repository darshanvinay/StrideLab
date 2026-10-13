import 'server-only';
import { getDatabasePool } from './db';
import type { DiscoveryCard, DiscoveryInput, DiscoveryResponse } from './discovery';
import type { Ingredient } from './types';

const viable = `from recipes r where ($1::text is null or r.cuisine = $1)
 and not exists (select 1 from recipe_ingredients ri where ri.recipe_id=r.id and ri.is_required and ri.ingredient_id = any($2::text[]))`;

export async function discover(input: DiscoveryInput): Promise<DiscoveryResponse> {
 const db=getDatabasePool(), have=input.have, known=[...new Set([...input.have,...input.haveNot,...input.asked])];
 const [ingredients,cuisines,total,question,results]=await Promise.all([
  db.query<Ingredient>('select id, category, is_staple as "isStaple" from ingredients order by category,id'),
  db.query<{cuisine:string}>('select distinct cuisine from recipes where cuisine is not null order by cuisine'),
  db.query<{count:string}>(`select count(*) ${viable}`,[input.cuisine??null,input.haveNot]),
  db.query<{id:string}>(`with v as (select r.id ${viable}), n as (select count(*)::numeric total from v) select ri.ingredient_id id from recipe_ingredients ri join v on v.id=ri.recipe_id join ingredients i on i.id=ri.ingredient_id cross join n where ri.is_required and not i.is_staple and not (ri.ingredient_id=any($3::text[])) group by ri.ingredient_id,n.total having count(*)>0 and count(*)<n.total order by -((count(*)::numeric/n.total)*log(2::numeric,count(*)::numeric/n.total)+(1-count(*)::numeric/n.total)*log(2::numeric,1-count(*)::numeric/n.total)) desc, count(*) desc, ri.ingredient_id limit 1`,[input.cuisine??null,input.haveNot,known]),
  db.query<DiscoveryCard & {required:string[]}>(`with v as (select r.* ${viable}), c as (select v.*, array_agg(ri.ingredient_id) filter(where ri.is_required) required, array_agg(ri.ingredient_id) filter(where ri.is_required and not i.is_staple and not (ri.ingredient_id=any($3::text[]))) missing from v join recipe_ingredients ri on ri.recipe_id=v.id join ingredients i on i.id=ri.ingredient_id group by v.id,v.title,v.minutes,v.spice,v.heaviness,v.effort,v.cuisine,v.category,v.image_url,v.description,v.instructions,v.tags,v.created_at,v.updated_at) select id,title,minutes,spice,heaviness,effort,image_url image,cuisine,category,coalesce(missing,'{}') missing,required from c order by case when $4::integer is null then 0 else minutes end, ((cardinality(required)-cardinality(missing))::float/greatest(cardinality(required),1) - coalesce(abs(spice-$5::int),0)-coalesce(abs(heaviness-$6::int),0)-coalesce(abs(effort-$7::int),0)) desc,id limit $8 offset $9`,[input.cuisine??null,input.haveNot,have,input.mood.time??null,input.mood.spice??null,input.mood.heaviness??null,input.mood.effort??null,input.pageSize!,input.page!*input.pageSize!])
 ]);
 return {question:question.rows[0]?.id??null,candidateCount:Number(total.rows[0].count),results:results.rows,cuisines:cuisines.rows.map(x=>x.cuisine),ingredients:ingredients.rows,continueAsking:Number(total.rows[0].count)>5&&!!question.rows[0]};
}
