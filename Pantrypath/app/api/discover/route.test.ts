import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ discover: vi.fn() }));
vi.mock('../../../lib/catalog', () => ({ discover: mocks.discover }));
import { POST } from './route';

const validState = {
  have: [],
  haveNot: [],
  asked: [],
  cuisine: null,
  mood: {},
  page: 0,
  pageSize: 20,
};

describe('POST /api/discover', () => {
  beforeEach(() => mocks.discover.mockReset());

  it('returns a stable validation response for malformed state', async () => {
    const response = await POST(
      new Request('http://localhost/api/discover', { method: 'POST', body: '{}' }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'The discovery request was invalid.',
      code: 'INVALID_DISCOVERY_STATE',
    });
  });

  it('does not expose PostgreSQL details when a query fails', async () => {
    mocks.discover.mockRejectedValueOnce(
      new Error('function log(integer, double precision) does not exist; password=secret'),
    );
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await POST(
      new Request('http://localhost/api/discover', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(validState),
      }),
    );
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: 'Recipes could not be refreshed. Please try again.',
      code: 'DISCOVERY_UNAVAILABLE',
    });
    expect(JSON.stringify(body)).not.toContain('log(');
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
