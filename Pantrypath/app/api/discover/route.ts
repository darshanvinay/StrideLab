import { discover } from '../../../lib/catalog';
import { parseDiscoveryInput } from '../../../lib/discovery';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  let input;
  try {
    input = parseDiscoveryInput(await request.json());
  } catch {
    return Response.json(
      { error: 'The discovery request was invalid.', code: 'INVALID_DISCOVERY_STATE' },
      { status: 400 },
    );
  }

  try {
    return Response.json(await discover(input));
  } catch (error) {
    // Log operational detail on the server while keeping SQL and connection details out of the UI.
    console.error(
      'PantryPath discovery query failed',
      JSON.stringify({
        name: error instanceof Error ? error.name : 'UnknownError',
        message: error instanceof Error ? error.message : String(error),
        cuisine: input.cuisine,
        pantryCounts: {
          have: input.have.length,
          haveNot: input.haveNot.length,
          asked: input.asked.length,
        },
        page: input.page,
      }),
    );
    return Response.json(
      { error: 'Recipes could not be refreshed. Please try again.', code: 'DISCOVERY_UNAVAILABLE' },
      { status: 503 },
    );
  }
}
