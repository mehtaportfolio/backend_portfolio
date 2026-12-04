import { describe, expect, it, beforeAll } from '@jest/globals';

process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy-key';

let shouldCreateScriptLogEntry;

beforeAll(async () => {
  ({ shouldCreateScriptLogEntry } = await import('../utils/logger.js'));
});

describe('shouldCreateScriptLogEntry', () => {
  it('returns true when there is no prior run', () => {
    const now = new Date('2026-07-26T12:00:00.000Z');
    expect(shouldCreateScriptLogEntry(null, now)).toBe(true);
  });

  it('returns false when the latest run was less than 24 hours ago', () => {
    const now = new Date('2026-07-26T12:00:00.000Z');
    const previousRun = new Date('2026-07-25T20:00:00.000Z');
    expect(shouldCreateScriptLogEntry(previousRun, now)).toBe(false);
  });

  it('returns true when the latest run is older than 24 hours', () => {
    const now = new Date('2026-07-26T12:00:00.000Z');
    const previousRun = new Date('2026-07-24T11:59:59.000Z');
    expect(shouldCreateScriptLogEntry(previousRun, now)).toBe(true);
  });
});
