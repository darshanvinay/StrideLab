import { getDatabasePool } from '../../../../lib/db';
export const runtime='nodejs';
export async function GET(_request: Request, context: RouteContext<'/api/recipes/[id]'>) {
 const {id}=await context.params;
 const db=getDatabasePool();
 const recipe=await db.query(`select id,title,minutes,spice,heaviness,effort,cuisine,category,image_url image,description,instructions,tags from recipes where id=$1`,[id]);
 if (!recipe.rows[0]) return Response.json({error:'Recipe not found'},{status:404});
 const ingredients=await db.query(`select i.id,i.name,ri.is_required as "isRequired",ri.original_quantity as quantity from recipe_ingredients ri join ingredients i on i.id=ri.ingredient_id where ri.recipe_id=$1 order by ri.is_required desc,i.name`,[id]);
 return Response.json({...recipe.rows[0],ingredients:ingredients.rows});
}
