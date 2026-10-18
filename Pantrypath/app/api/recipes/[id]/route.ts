import { getDatabasePool } from '../../../../lib/db';
import { canonicalIngredient } from '../../../../lib/ingredients';
import { normalizeRecipeTitle } from '../../../../lib/text';
export const runtime = 'nodejs';
export async function GET(_request: Request, context: RouteContext<'/api/recipes/[id]'>) {
  try {
    const { id } = await context.params;
    const db = getDatabasePool();
    const recipe = await db.query(
      `select id,title,minutes,spice,heaviness,effort,cuisine,category,image_url image,
        source_url as "sourceUrl",description,instructions,tags from recipes where id=$1::text and is_valid`,
      [id],
    );
    if (!recipe.rows[0])
      return Response.json(
        { error: 'Recipe not found', code: 'RECIPE_NOT_FOUND' },
        { status: 404 },
      );
    const ingredients = await db.query<{
      id: string;
      name: string;
      isRequired: boolean;
      quantity?: string;
      isCore: boolean;
    }>(
      `select i.id,i.name,ri.is_required as "isRequired",ri.is_core as "isCore",
        ri.original_quantity as quantity from recipe_ingredients ri join ingredients i on i.id=ri.ingredient_id
        where ri.recipe_id=$1::text order by ri.is_required desc,i.name`,
      [id],
    );
    const canonical = new Map<
      string,
      { id: string; name: string; isRequired: boolean; quantity?: string }
    >();
    for (const row of ingredients.rows) {
      const item = canonicalIngredient(row.id);
      const previous = canonical.get(item.id);
      canonical.set(item.id, {
        id: item.id,
        name: item.name,
        isRequired: row.isRequired || previous?.isRequired || false,
        quantity: previous?.quantity ?? row.quantity,
      });
    }
    return Response.json({
      ...recipe.rows[0],
      title: normalizeRecipeTitle(recipe.rows[0].title),
      ingredients: [...canonical.values()],
    });
  } catch (error) {
    console.error(
      'PantryPath recipe detail query failed',
      JSON.stringify({
        name: error instanceof Error ? error.name : 'UnknownError',
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    return Response.json(
      {
        error: 'Recipe details could not be loaded. Please try again.',
        code: 'RECIPE_UNAVAILABLE',
      },
      { status: 503 },
    );
  }
}
