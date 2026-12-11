/**
 * @fileoverview "Delete my account" card + confirmation dialog. Used in the
 *               client settings page and on the public /legal/delete-account
 *               page (the URL declared in Google Play's Data safety form).
 * @module components/features/account/DeleteAccountSection
 */
'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { AlertTriangle, Trash2 } from 'lucide-react';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Modal from '@/components/ui/Modal';
import { useAuthContext } from '@/components/providers/AuthProvider';
import { createClient } from '@/lib/supabase/client';
import { APP_CONFIG } from '@/lib/constants/config';
import { DELETE_ACCOUNT_CONFIRMATION } from '@/lib/constants/account';
import { ROUTES } from '@/lib/constants/routes';

const dangerButton = 'bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-500/30';

export default function DeleteAccountSection() {
  const { user, profile, isLoading } = useAuthContext();

  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmed = confirmation.trim().toUpperCase() === DELETE_ACCOUNT_CONFIRMATION;

  function closeDialog() {
    if (submitting) return;
    setOpen(false);
    setPassword('');
    setConfirmation('');
    setError(null);
  }

  async function handleDelete(e: FormEvent) {
    e.preventDefault();
    if (!confirmed || !password) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/me/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, confirmation }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || 'No pudimos eliminar tu cuenta. Intenta de nuevo.');
        setSubmitting(false);
        return;
      }
      // The user no longer exists: drop the local session and reload fresh.
      await createClient().auth.signOut({ scope: 'local' }).catch(() => undefined);
      window.location.assign(`${ROUTES.DELETE_ACCOUNT}?status=deleted`);
    } catch {
      setError('Error de conexión. Revisa tu internet e intenta de nuevo.');
      setSubmitting(false);
    }
  }

  if (isLoading) return null;

  const heading = (
    <h3 className="text-lg font-bold text-neutral-900 flex items-center gap-2 mb-3">
      <Trash2 className="h-5 w-5 text-red-500" /> Eliminar cuenta
    </h3>
  );

  if (!user) {
    return (
      <Card variant="bordered" className="border-red-100">
        {heading}
        <p className="text-sm text-neutral-600 mb-4">
          Inicia sesión con la cuenta que quieres eliminar y vuelve a esta página, o ve a
          <strong> Mi panel → Configuración</strong>.
        </p>
        <Link
          href={ROUTES.LOGIN}
          className="inline-flex h-9 items-center rounded-xl border-2 border-brand-200 bg-white px-3 text-sm font-semibold text-brand-900 hover:border-brand-300 hover:bg-brand-50"
        >
          Iniciar sesión
        </Link>
      </Card>
    );
  }

  if (profile?.role === 'agent' || profile?.role === 'admin') {
    return (
      <Card variant="bordered" className="border-red-100">
        {heading}
        <p className="text-sm text-neutral-600">
          Las cuentas de gestor y de administrador las da de baja un administrador. Escríbenos a{' '}
          <a href={`mailto:${APP_CONFIG.supportEmail}`} className="text-brand-600 underline break-all">
            {APP_CONFIG.supportEmail}
          </a>{' '}
          desde el correo de tu cuenta.
        </p>
      </Card>
    );
  }

  return (
    <Card variant="bordered" className="border-red-100">
      {heading}
      <p className="text-sm text-neutral-600 mb-4">
        Se eliminarán tu perfil, tus puntos de lealtad, tus reseñas y tus conversaciones. Tus reservas y
        pagos se conservan sin vínculo a tu cuenta por obligaciones fiscales y contables. Esta acción no
        se puede deshacer.
      </p>
      <Button
        size="sm"
        className={`${dangerButton} [&>span]:inline-flex [&>span]:items-center [&>span]:gap-2`}
        onClick={() => setOpen(true)}
      >
        <Trash2 className="h-4 w-4" /> Eliminar mi cuenta
      </Button>

      <Modal open={open} onClose={closeDialog} title="Eliminar cuenta">
        <form onSubmit={handleDelete} className="space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50">
              <AlertTriangle className="h-5 w-5 text-red-600" />
            </span>
            <div>
              <p className="text-lg font-bold text-neutral-900">¿Eliminar tu cuenta?</p>
              <p className="text-sm text-neutral-500">{user.email}</p>
            </div>
          </div>

          <ul className="list-disc pl-5 text-sm text-neutral-600 space-y-1">
            <li>Perderás tus puntos de lealtad y tus reseñas.</li>
            <li>Ya no podrás ver tus reservas ni descargar tus vouchers. Si tienes un viaje pendiente,
              descárgalos antes.</li>
            <li>Esta acción es inmediata y no se puede deshacer.</li>
          </ul>

          <div className="space-y-1">
            <label htmlFor="delete-account-password" className="text-sm font-medium text-neutral-700">
              Tu contraseña
            </label>
            <Input
              id="delete-account-password"
              type="password"
              showPasswordToggle
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="delete-account-confirm" className="text-sm font-medium text-neutral-700">
              Escribe <strong>{DELETE_ACCOUNT_CONFIRMATION}</strong> para confirmar
            </label>
            <Input
              id="delete-account-confirm"
              autoComplete="off"
              autoCapitalize="characters"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              required
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={closeDialog} disabled={submitting}>
              Cancelar
            </Button>
            <Button
              type="submit"
              className={dangerButton}
              isLoading={submitting}
              disabled={!confirmed || !password || submitting}
            >
              Eliminar definitivamente
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
