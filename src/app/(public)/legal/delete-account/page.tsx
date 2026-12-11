/**
 * @fileoverview Legal — Account deletion page. This is the public URL to
 *               declare in Google Play Console (Data safety → account
 *               deletion): it explains how to delete the account, what is
 *               deleted and what is kept, and lets a signed-in client do it.
 * @module app/(public)/legal/delete-account/page
 */
import type { Metadata } from 'next';
import { CheckCircle } from 'lucide-react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import DeleteAccountSection from '@/components/features/account/DeleteAccountSection';
import { APP_CONFIG } from '@/lib/constants/config';
import { ROUTES } from '@/lib/constants/routes';

export const metadata: Metadata = {
  title: 'Eliminar tu cuenta — Global Solutions Travel',
  description: 'Cómo eliminar tu cuenta de Global Solutions Travel y qué datos se eliminan.',
  robots: { index: false, follow: true },
};

export default function DeleteAccountPage({
  searchParams,
}: {
  searchParams: { status?: string };
}) {
  const deleted = searchParams.status === 'deleted';
  const mailto = `mailto:${APP_CONFIG.supportEmail}?subject=${encodeURIComponent('Eliminar mi cuenta')}`;

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-white pt-[72px]">
        <div className="mx-auto max-w-3xl px-6 py-16">
          <h1 className="font-display text-3xl font-bold text-brand-950 mb-8">
            Eliminar tu cuenta
          </h1>

          {deleted && (
            <div
              role="status"
              className="mb-8 flex items-start gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
            >
              <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Tu cuenta fue eliminada. Gracias por haber viajado con Global Solutions Travel.
              </p>
            </div>
          )}

          <div className="prose prose-neutral max-w-none space-y-6 text-sm leading-relaxed text-neutral-700">
            <section>
              <h2 className="text-lg font-bold text-brand-900">1. Desde la app o la web</h2>
              <p>
                Puedes eliminar tu cuenta de Global Solutions Travel en cualquier momento, desde la
                app de Android o desde este sitio:
              </p>
              <ol className="list-decimal pl-5 space-y-1 mt-2">
                <li>Inicia sesión con tu cuenta.</li>
                <li>Abre <strong>Mi panel → Configuración</strong>.</li>
                <li>Pulsa <strong>Eliminar mi cuenta</strong>, escribe tu contraseña y confirma.</li>
              </ol>
              <p className="mt-2">
                La cuenta se elimina en el momento.{!deleted && ' También puedes hacerlo aquí mismo:'}
              </p>
            </section>

            {!deleted && (
              <div className="not-prose">
                <DeleteAccountSection />
              </div>
            )}

            <section>
              <h2 className="text-lg font-bold text-brand-900">2. Si no puedes iniciar sesión</h2>
              <p>
                Escríbenos a{' '}
                <a href={mailto} className="text-brand-600 underline hover:text-brand-700 break-all">
                  {APP_CONFIG.supportEmail}
                </a>{' '}
                desde el correo con el que te registraste, con el asunto &quot;Eliminar mi
                cuenta&quot;. Para proteger tu cuenta podemos pedirte que confirmes tu identidad.
                Atendemos la solicitud en un plazo máximo de 30 días.
              </p>
              <p className="mt-2">
                Las cuentas de gestor (agente) también se dan de baja por esta vía.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-brand-900">3. Qué datos se eliminan</h2>
              <ul className="list-disc pl-5 space-y-2 mt-2">
                <li>Tu perfil: nombre, correo electrónico, teléfono y contraseña.</li>
                <li>Tus puntos de lealtad y su historial.</li>
                <li>Tus reseñas y las fotos que subiste con ellas.</li>
                <li>Tus conversaciones con el asistente y con soporte, y tus notificaciones.</li>
                <li>Tu solicitud para ser gestor, si la hiciste.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-bold text-brand-900">4. Qué datos conservamos</h2>
              <p>
                Las reservas y cotizaciones, los datos de los pasajeros incluidos en ellas, los
                comprobantes de pago y los boletos emitidos se conservan <strong>sin vínculo con tu cuenta</strong> durante
                <strong> 5 años</strong>, por obligaciones fiscales, contables y legales, y después se
                eliminan, como indica nuestra{' '}
                <a href={ROUTES.PRIVACY} className="text-brand-600 underline hover:text-brand-700">
                  Política de Privacidad
                </a>
                . Los registros técnicos de seguridad se conservan sin datos que te identifiquen.
              </p>
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
