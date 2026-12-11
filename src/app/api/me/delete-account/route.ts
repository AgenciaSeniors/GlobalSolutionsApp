export const runtime = 'nodejs';

/**
 * POST /api/me/delete-account
 *
 * Self-service deletion of the signed-in CLIENT account (Google Play requires
 * in-app account deletion for apps that let users sign up).
 *
 * Body: { password: string, confirmation: "ELIMINAR" }
 *
 * 1. Verifies the session and re-checks the password (throttled: 5 failed
 *    attempts / 15 min per user), so a stolen or forgotten-open session
 *    cannot delete the account.
 * 2. Removes the user's review photos from Storage.
 * 3. Calls public.delete_user_account (migration 044), which deletes personal
 *    data and the auth user in one transaction and keeps bookings/payments
 *    unlinked from the user for the legal retention period.
 * 4. Clears the session cookies.
 *
 * Agent and admin accounts are refused: they are closed by an admin.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { DELETE_ACCOUNT_CONFIRMATION } from '@/lib/constants/account';

const bodySchema = z.object({
  password: z.string().min(1).max(200),
  confirmation: z.string().trim(),
});

type AdminClient = ReturnType<typeof createAdminClient>;

/** Lists every object under `prefix` (folders included, recursively). */
async function listObjectPaths(admin: AdminClient, bucket: string, prefix: string): Promise<string[]> {
  const paths: string[] = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: pageSize, offset });
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const entry of data) {
      const path = `${prefix}/${entry.name}`;
      // Folders come back without an id.
      if (!entry.id) paths.push(...(await listObjectPaths(admin, bucket, path)));
      else paths.push(path);
    }
    if (data.length < pageSize) break;
  }
  return paths;
}

async function removeReviewPhotos(admin: AdminClient, userId: string): Promise<void> {
  // Review photos are stored as `${userId}/${bookingId}/${file}`.
  const paths = await listObjectPaths(admin, 'review-photos', userId);
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await admin.storage.from('review-photos').remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    let parsed: z.infer<typeof bodySchema>;
    try {
      parsed = bodySchema.parse(await req.json());
    } catch {
      return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 400 });
    }
    if (parsed.confirmation.toUpperCase() !== DELETE_ACCOUNT_CONFIRMATION) {
      return NextResponse.json(
        { error: `Escribe ${DELETE_ACCOUNT_CONFIRMATION} para confirmar.` },
        { status: 400 },
      );
    }

    const supabaseAuth = await createClient();
    const { data: { user } } = await supabaseAuth.auth.getUser();
    if (!user?.email) {
      return NextResponse.json({ error: 'No autenticado.' }, { status: 401 });
    }

    const admin = createAdminClient();

    const { data: profile, error: profileErr } = await admin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (profileErr) {
      console.error('[me/delete-account] profile', profileErr);
      return NextResponse.json({ error: 'Error interno del servidor.' }, { status: 500 });
    }
    if (profile?.role === 'admin' || profile?.role === 'agent') {
      return NextResponse.json(
        { error: 'Las cuentas de gestor y de administrador las da de baja un administrador. Contacta a soporte.' },
        { status: 403 },
      );
    }

    // Re-check the password, with a per-user lockout.
    const throttleKey = `delete-account:${user.id}`;
    const { data: allowed } = await admin.rpc('auth_throttle_peek', { p_key: throttleKey, p_limit: 5 });
    if (allowed === false) {
      return NextResponse.json(
        { error: 'Demasiados intentos fallidos. Espera unos minutos e intenta de nuevo.' },
        { status: 429 },
      );
    }
    const verifier = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
    );
    const { error: pwErr } = await verifier.auth.signInWithPassword({
      email: user.email,
      password: parsed.password,
    });
    if (pwErr) {
      await admin.rpc('auth_throttle_hit', { p_key: throttleKey, p_window_seconds: 900 });
      return NextResponse.json({ error: 'La contraseña no es correcta.' }, { status: 401 });
    }

    try {
      await removeReviewPhotos(admin, user.id);
    } catch (e) {
      // Not fatal: the photos lose their review below and are only reachable by
      // unguessable path. Logged so they can be cleaned up by hand.
      console.error('[me/delete-account] review photos', user.id, e);
    }

    const { data: result, error: rpcErr } = await admin.rpc('delete_user_account', { p_user_id: user.id });
    if (rpcErr) {
      // PGRST202 / 42883: migration 044 not applied yet.
      if (rpcErr.code === 'PGRST202' || rpcErr.code === '42883') {
        console.error('[me/delete-account] delete_user_account() missing — apply migration 044');
        return NextResponse.json(
          { error: 'La eliminación de cuentas no está disponible en este momento. Contacta a soporte.' },
          { status: 503 },
        );
      }
      console.error('[me/delete-account] rpc', user.id, rpcErr);
      return NextResponse.json(
        { error: 'No pudimos eliminar tu cuenta. Intenta de nuevo o contacta a soporte.' },
        { status: 500 },
      );
    }

    if (result === 'profile_deleted') {
      // The DB role may not delete auth.users: finish through the Admin API.
      const { error: delErr } = await admin.auth.admin.deleteUser(user.id);
      if (delErr) {
        // Retrying is safe: the function is idempotent and this step runs again.
        console.error('[me/delete-account] auth.admin.deleteUser', user.id, delErr);
        return NextResponse.json(
          { error: 'No pudimos terminar de eliminar tu cuenta. Intenta de nuevo o contacta a soporte.' },
          { status: 500 },
        );
      }
    }

    console.info('[me/delete-account] account deleted', user.id);

    // Clear the session cookies; the user no longer exists, so ignore errors.
    await supabaseAuth.auth.signOut({ scope: 'local' }).catch(() => undefined);

    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    console.error('[me/delete-account]', e);
    return NextResponse.json({ error: 'Error interno del servidor.' }, { status: 500 });
  }
}
