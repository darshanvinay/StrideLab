import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleCoachRequest } from '../server/gemini.ts'

export const config = { api: { bodyParser: false } }

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleCoachRequest(req, res)
}
