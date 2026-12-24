import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Mail, ArrowLeft, Inbox } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Locale } from '../../lib/types';
import { botonPrincipal, botonSecundario, campo, etiqueta, enlace, hoja, Mensaje } from '../../components/linterna';

const IDIOMAS: { value: Locale; label: string; lang: string }[] = [
  { value: 'es', label: 'ES', lang: 'es' },
  { value: 'en', label: 'EN', lang: 'en' },
  { value: 'ja', label: '日本語', lang: 'ja' },
];

declare global {
  interface Window {
    google?: any;
  }
}

function safeReturnTo(raw: string | null, fallback: string) {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return fallback;
  return raw;
}

const GoogleG = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

/** /account/login (step 1) and /account/verify (step 2). Step 2 only renders with a live challenge. */
export const CustomerLogin: React.FC<{ step: 'login' | 'verify' }> = ({ step }) => {
  const [, setLocation] = useLocation();
  const { t, config, session, sessionLoaded, refreshSession, showNotification, logout, locale, setLocale } = useApp();
  const errorKey = (code?: string) =>
    code === 'EMAIL_INVALID' ? 'emailInvalid' : code === 'EMAIL_SEND_FAILED' ? 'emailSendFailed' : code === 'EMAIL_NOT_CONFIGURED' ? 'emailNotConfigured' : code === 'RATE_LIMITED' ? 'tooManyAttempts' : 'networkError';
  const returnTo = safeReturnTo(new URLSearchParams(window.location.search).get('returnTo'), '/account');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorParams, setErrorParams] = useState<Record<string, number | string>>({});
  const [pending, setPending] = useState(false);
  const [challenge, setChallenge] = useState<any>(null);
  const [checking, setChecking] = useState(step === 'verify');
  const [code, setCode] = useState('');
  const [now, setNow] = useState(Date.now());
  const [chooser, setChooser] = useState(false);
  const googleDiv = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Step 2 requires a pending challenge; otherwise go back to step 1.
  useEffect(() => {
    if (step !== 'verify') return;
    fetch('/api/auth/otp/challenge')
      .then((r) => r.json())
      .then((d) => {
        if (!d.challenge) setLocation(`/account/login?returnTo=${encodeURIComponent(returnTo)}`);
        else setChallenge(d.challenge);
      })
      .catch(() => setLocation('/account/login'))
      .finally(() => setChecking(false));
  }, [step]);

  const finish = async (data: any) => {
    try {
      new BroadcastChannel('kns-auth').postMessage('login');
    } catch {}
    await refreshSession();
    showNotification(t('auth.signedInAs', { name: data.customer?.name || '' }));
    setLocation(data.returnTo || returnTo);
  };

  // Real Google Identity Services button when a client id is configured.
  useEffect(() => {
    if (step !== 'login' || !config?.googleClientId || !googleDiv.current) return;
    const render = () => {
      window.google?.accounts.id.initialize({
        client_id: config.googleClientId,
        callback: async (resp: any) => {
          setPending(true);
          const r = await fetch('/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential: resp.credential, returnTo }) });
          const d = await r.json().catch(() => ({}));
          setPending(false);
          if (r.ok) finish(d);
          else setError('networkError');
        },
        ux_mode: 'popup',
        cancel_on_tap_outside: true,
      });
      window.google?.accounts.id.renderButton(googleDiv.current, { theme: 'filled_black', size: 'large', shape: 'pill', width: 320, text: 'continue_with' });
    };
    if (window.google?.accounts?.id) return render();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = render;
    document.head.appendChild(s);
  }, [step, config?.googleClientId]);

  const simulatedGoogle = async (who: 'a' | 'b') => {
    setPending(true);
    const r = await fetch('/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ simulatedIdentity: who, returnTo }) });
    const d = await r.json().catch(() => ({}));
    setPending(false);
    if (r.ok) finish(d);
    else setError('networkError');
  };

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (pending) return;
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email.trim())) return setError('emailInvalid');
    setPending(true);
    try {
      const r = await fetch('/api/auth/otp/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, locale }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(errorKey(d.error));
      else setLocation(`/account/verify?returnTo=${encodeURIComponent(returnTo)}`);
    } catch {
      setError('networkError');
    } finally {
      setPending(false);
    }
  };

  const resend = async () => {
    setPending(true);
    setError(null);
    const r = await fetch('/api/auth/otp/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ locale }) });
    setPending(false);
    const d = await r.json().catch(() => ({}));
    if (r.status === 429) setError(d.error === 'RESEND_LIMIT' ? 'resendLimit' : 'networkError');
    else if (!r.ok) setError(errorKey(d.error));
    const c = await (await fetch('/api/auth/otp/challenge')).json();
    if (c.challenge) setChallenge(c.challenge);
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending || code.length !== 6) return;
    setPending(true);
    setError(null);
    try {
      const r = await fetch('/api/auth/otp/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, returnTo }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) return finish(d);
      if (d.error === 'INVALID_CODE') {
        setError('wrongCode');
        setErrorParams({ n: d.attemptsLeft });
        setChallenge((c: any) => ({ ...c, attemptsLeft: d.attemptsLeft }));
      } else if (d.error === 'CODE_EXPIRED' || d.error === 'TOO_MANY_ATTEMPTS' || d.error === 'CHALLENGE_NOT_FOUND') {
        showNotification(t(d.error === 'TOO_MANY_ATTEMPTS' ? 'auth.tooManyAttempts' : 'auth.codeExpired'));
        setLocation(`/account/login?returnTo=${encodeURIComponent(returnTo)}`);
      } else setError('networkError');
    } catch {
      setError('networkError');
    } finally {
      setPending(false);
      setCode('');
    }
  };

  const card = `${hoja} shadow-hoja p-6 space-y-5`;
  const cooldown = challenge ? Math.max(0, 30 - Math.floor((now - new Date(challenge.lastSentAt).getTime()) / 1000)) : 0;
  const expiresIn = challenge ? Math.max(0, Math.floor((new Date(challenge.expiresAt).getTime() - now) / 1000)) : 0;

  let body: React.ReactNode;
  if (sessionLoaded && session?.kind === 'staff') {
    body = (
      <div className={card}>
        <p>{t('auth.staffSessionOnCustomer')}</p>
        <button type="button" onClick={logout} className={`${botonSecundario} w-full`}>
          {t('auth.signOut')}
        </button>
      </div>
    );
  } else if (step === 'verify') {
    body =
      checking || !challenge ? (
        <div className={card} role="status">
          <p>{t('auth.checking')}</p>
        </div>
      ) : (
        <div className={card}>
          <div className="space-y-2">
            <h1 className="font-titulo font-semibold text-seccion text-balance">{t('auth.verifyTitle')}</h1>
            <p className="break-words">{t('auth.verifySubtitle', { email: challenge.maskedEmail })}</p>
          </div>
          {challenge.simulatedCode && (
            <div className="rounded-hoja border border-dashed border-borde bg-superficie-alta p-4 space-y-1" aria-live="polite">
              <p className="flex items-center gap-2 text-nota font-bold">
                <Inbox size={18} aria-hidden="true" />
                {t('auth.simulatedMailbox')}
              </p>
              <p className="text-nota">{t('auth.simulatedMailboxHint')}</p>
              <p className="text-seccion font-bold tabular-nums tracking-[0.4em]" data-testid="simulated-code" translate="no">
                {challenge.simulatedCode}
              </p>
            </div>
          )}
          <form onSubmit={verify} className="space-y-3">
            <div>
              <label htmlFor="otp-codigo" className={etiqueta}>
                {t('auth.code')}
              </label>
              <input
                id="otp-codigo"
                name="codigo"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                spellCheck={false}
                maxLength={6}
                data-autofoco
                autoFocus
                className={`${campo} text-seccion font-bold tabular-nums tracking-[0.5em] text-center`}
                aria-describedby="code-help"
              />
            </div>
            <p id="code-help" className="text-nota flex justify-between gap-3">
              <span>{t('auth.attemptsLeft', { n: challenge.attemptsLeft })}</span>
              <span className="tabular-nums">
                {Math.floor(expiresIn / 60)}:{String(expiresIn % 60).padStart(2, '0')}
              </span>
            </p>
            {error && <Mensaje tipo="error">{t(`auth.${error}`, errorParams)}</Mensaje>}
            <button type="submit" disabled={pending || code.length !== 6} className={`${botonPrincipal} w-full`}>
              {t('auth.verify')}
            </button>
          </form>
          <div className="flex flex-wrap justify-between gap-2">
            <Link href={`/account/login?returnTo=${encodeURIComponent(returnTo)}`} className={`${enlace} inline-flex items-center gap-1.5 min-h-toque`}>
              <ArrowLeft size={16} aria-hidden="true" />
              {t('auth.useOtherEmail')}
            </Link>
            <button
              type="button"
              onClick={resend}
              disabled={pending || cooldown > 0 || challenge.resendsLeft <= 0}
              className={`${enlace} min-h-toque disabled:no-underline disabled:font-medium disabled:cursor-not-allowed tabular-nums`}
            >
              {cooldown > 0 ? t('auth.resendIn', { s: cooldown }) : t('auth.resend')}
            </button>
          </div>
        </div>
      );
  } else {
    body = (
      <div className={card}>
        <div className="space-y-2">
          <h1 className="font-titulo font-semibold text-seccion text-balance">{t('auth.customerTitle')}</h1>
          <p>{t('auth.customerSubtitle')}</p>
        </div>

        {config?.googleClientId ? (
          <div ref={googleDiv} className="flex justify-center min-h-toque" />
        ) : config?.demoTools ? (
          chooser ? (
            <fieldset className="space-y-2 rounded-hoja border border-divisor p-3">
              <legend className="px-1 text-nota font-bold">{t('auth.chooseAccount')}</legend>
              {[
                { id: 'a' as const, name: 'Mia Larsson', email: 'mia_guest@example.com' },
                { id: 'b' as const, name: 'Kenji Tanaka', email: 'kenji.tanaka@example.com' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => simulatedGoogle(p.id)}
                  disabled={pending}
                  className="w-full text-left min-h-toque px-3 py-2 rounded-campo border border-divisor hover:bg-superficie-alta foco-linterna"
                >
                  <span className="block font-bold">{p.name}</span>
                  <span className="block text-nota">{p.email}</span>
                </button>
              ))}
            </fieldset>
          ) : (
            <button type="button" onClick={() => setChooser(true)} className={`${botonSecundario} w-full`}>
              <GoogleG /> {t('auth.googleSimulated')}
            </button>
          )
        ) : (
          <button type="button" disabled className={`${botonSecundario} w-full`} aria-describedby="google-nota">
            <GoogleG /> {t('auth.continueGoogle')}
          </button>
        )}
        {!config?.googleClientId && !config?.demoTools && (
          <p id="google-nota" className="text-nota">
            {t('auth.googleUnavailable')}
          </p>
        )}

        <div className="flex items-center gap-3 text-nota" aria-hidden="true">
          <span className="h-px flex-1 bg-divisor" />
          {t('auth.or')}
          <span className="h-px flex-1 bg-divisor" />
        </div>

        <form onSubmit={sendCode} className="space-y-3" noValidate>
          <div>
            <label htmlFor="login-correo" className={etiqueta}>
              {t('auth.email')}
            </label>
            <div className="relative">
              <Mail size={18} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                id="login-correo"
                name="email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com…"
                className={`${campo} pl-11`}
              />
            </div>
          </div>
          {error && <Mensaje tipo="error">{t(`auth.${error}`)}</Mensaje>}
          <button type="submit" disabled={pending} className={`${botonPrincipal} w-full`}>
            {pending ? t('auth.sending') : t('auth.sendCode')}
          </button>
        </form>
        <p className="text-nota">
          {t('auth.termsNotice')}{' '}
          <Link href="/legal/terms" className={enlace}>
            {t('auth.terms')}
          </Link>
          {' · '}
          <Link href="/legal/privacy" className={enlace}>
            {t('auth.privacy')}
          </Link>
        </p>
      </div>
    );
  }

  return (
    <main id="contenido" className="flex-1 flex items-center justify-center px-margen py-seccion">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-baseline gap-2 min-h-toque foco-linterna rounded-campo" translate="no">
            <span className="font-titulo font-semibold text-plato">Kaonashi</span>
            <span className="font-titulo text-nota" lang="ja">
              カオナシ
            </span>
          </Link>
          <div>
            <label className="sr-only" htmlFor="login-idioma">
              {t('nav.language')}
            </label>
            <select id="login-idioma" value={locale} onChange={(e) => setLocale(e.target.value as Locale)} className={`${campo} w-auto`}>
              {IDIOMAS.map((i) => (
                <option key={i.value} value={i.value} lang={i.lang}>
                  {i.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {body}
        <p className="text-center">
          <Link href="/login" className={`${enlace} inline-flex items-center min-h-toque text-nota`}>
            {t('auth.staffLink')}
          </Link>
        </p>
      </div>
    </main>
  );
};
