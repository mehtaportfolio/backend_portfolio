import { beforeAll, describe, expect, it, jest } from '@jest/globals';

let handleTick;

beforeAll(async () => {
  process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || 'dummy-key';
  ({ handleTick } = await import('../services/angelLiveService.js'));
});

describe('handleTick', () => {
  it('ignores heartbeat messages like pong without warning', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(() => handleTick('pong')).not.toThrow();
    expect(warnSpy).not.toHaveBeenCalled();

    warnSpy.mockRestore();
  });
});
