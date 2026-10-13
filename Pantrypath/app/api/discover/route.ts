import { discover } from '../../../lib/catalog';
import { parseDiscoveryInput } from '../../../lib/discovery';
export const runtime='nodejs';
export async function POST(request: Request) { try { return Response.json(await discover(parseDiscoveryInput(await request.json()))); } catch (error) { return Response.json({error:error instanceof Error?error.message:'Bad request'},{status:400}); } }
