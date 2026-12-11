// @vitest-environment node
/**
 * Unit tests for POST /api/me/delete-account (Supabase clients mocked).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const USER = { id: 'user-1', email: 'cliente@example.com' };

const state = {
  sessionUser: USER as typeof USER | null,
  role: 'client' as string | null,
  throttleAllowed: true,
  passwordOk: true,
  storageFiles: {} as Record<string, { name: string; id: string | null }[]>,
  rpcResult: { data: 'deleted' as string | null, error: null as { code: string } | null },
  deleteUserError: null as { message: string } | null,
};

const calls = {
  throttleHit: vi.fn(),
  rpcDelete: vi.fn(),
  removed: vi.fn(),
  adminDeleteUser: vi.fn(),
  signOut: vi.fn(),
};

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: state.sessionUser } }),
      signOut: async (opts: unknown) => { calls.signOut(opts); return { error: null }; },
    },
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: state.role === null ? null : { role: state.role },
            error: null,
          }),
        }),
      }),
    }),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn === 'auth_throttle_peek') return { data: state.throttleAllowed, error: null };
      if (fn === 'auth_throttle_hit') { calls.throttleHit(args); return { data: null, error: null }; }
      if (fn === 'delete_user_account') { calls.rpcDelete(args); return state.rpcResult; }
      throw new Error(`unexpected rpc ${fn}`);
    },
    storage: {
      from: () => ({
        list: async (prefix: string, { offset }: { offset: number }) => ({
          data: offset === 0 ? state.storageFiles[prefix] ?? [] : [],
          error: null,
        }),
        remove: async (paths: string[]) => { calls.removed(paths); return { data: [], error: null }; },
      }),
    },
    auth: {
      admin: {
        deleteUser: async (id: string) => { calls.adminDeleteUser(id); return { error: state.deleteUserError }; },
      },
    },
  }),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: async () => ({
        error: state.passwordOk ? null : { message: 'Invalid login credentials' },
      }),
    },
  }),
}));

const { POST } = await import('./route');

function request(body: unknown) {
  return new NextRequest('http://localhost/api/me/delete-account', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

const valid = { password: 'secreta123', confirmation: 'ELIMINAR' };

beforeEach(() => {
  state.sessionUser = USER;
  state.role = 'client';
  state.throttleAllowed = true;
  state.passwordOk = true;
  state.storageFiles = {};
  state.rpcResult = { data: 'deleted', error: null };
  state.deleteUserError = null;
  Object.values(calls).forEach((c) => c.mockReset());
});

describe('POST /api/me/delete-account', () => {
  it('rejects a missing or wrong confirmation word', async () => {
    expect((await POST(request({ password: 'x', confirmation: 'borrar' }))).status).toBe(400);
    expect((await POST(request({ password: 'x' }))).status).toBe(400);
    expect(calls.rpcDelete).not.toHaveBeenCalled();
  });

  it('accepts the confirmation word in any case', async () => {
    const res = await POST(request({ password: 'x', confirmation: ' eliminar ' }));
    expect(res.status).toBe(200);
  });

  it('requires a session', async () => {
    state.sessionUser = null;
    expect((await POST(request(valid))).status).toBe(401);
    expect(calls.rpcDelete).not.toHaveBeenCalled();
  });

  it.each(['agent', 'admin'])('refuses %s accounts', async (role) => {
    state.role = role;
    expect((await POST(request(valid))).status).toBe(403);
    expect(calls.rpcDelete).not.toHaveBeenCalled();
  });

  it('counts a wrong password against the throttle and deletes nothing', async () => {
    state.passwordOk = false;
    expect((await POST(request(valid))).status).toBe(401);
    expect(calls.throttleHit).toHaveBeenCalledWith({ p_key: 'delete-account:user-1', p_window_seconds: 900 });
    expect(calls.rpcDelete).not.toHaveBeenCalled();
  });

  it('is locked out after too many failed attempts', async () => {
    state.throttleAllowed = false;
    expect((await POST(request(valid))).status).toBe(429);
    expect(calls.rpcDelete).not.toHaveBeenCalled();
  });

  it('deletes review photos, the account and clears the session', async () => {
    state.storageFiles = {
      'user-1': [{ name: 'booking-a', id: null }],
      'user-1/booking-a': [{ name: '1.jpg', id: 'f1' }, { name: '2.jpg', id: 'f2' }],
    };
    const res = await POST(request(valid));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(calls.removed).toHaveBeenCalledWith(['user-1/booking-a/1.jpg', 'user-1/booking-a/2.jpg']);
    expect(calls.rpcDelete).toHaveBeenCalledWith({ p_user_id: 'user-1' });
    expect(calls.adminDeleteUser).not.toHaveBeenCalled();
    expect(calls.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('finishes through the Admin API when the DB could only delete the profile', async () => {
    state.rpcResult = { data: 'profile_deleted', error: null };
    expect((await POST(request(valid))).status).toBe(200);
    expect(calls.adminDeleteUser).toHaveBeenCalledWith('user-1');
  });

  it('reports a failure of the Admin API step', async () => {
    state.rpcResult = { data: 'profile_deleted', error: null };
    state.deleteUserError = { message: 'boom' };
    expect((await POST(request(valid))).status).toBe(500);
    expect(calls.signOut).not.toHaveBeenCalled();
  });

  it('answers 503 while migration 044 is not applied', async () => {
    state.rpcResult = { data: null, error: { code: 'PGRST202' } };
    expect((await POST(request(valid))).status).toBe(503);
    expect(calls.signOut).not.toHaveBeenCalled();
  });

  it('answers 500 when the database refuses the deletion', async () => {
    state.rpcResult = { data: null, error: { code: 'P0001' } };
    expect((await POST(request(valid))).status).toBe(500);
    expect(calls.signOut).not.toHaveBeenCalled();
  });
});
