import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  LockKeyhole,
  Map,
  ShieldCheck,
  UserRoundPlus,
  WalletCards,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { demoCredentials, getAuthConfig, type AuthConfig } from '../lib/auth';
import { useAuth } from '../lib/auth-context';

export function LoginPage() {
  const { login, loginDemo, register } = useAuth();
  const [entryMode, setEntryMode] = useState<'account' | 'demo'>('demo');
  const [accountView, setAccountView] = useState<'login' | 'register'>('login');
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [configError, setConfigError] = useState(false);
  const [configGeneration, setConfigGeneration] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileGeneration, setTurnstileGeneration] = useState(0);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const activeEntryMode = config
    ? !config.demoEnabled
      ? 'account'
      : !config.personalAccountsEnabled
        ? 'demo'
        : entryMode
    : entryMode;

  useEffect(() => {
    let active = true;
    getAuthConfig()
      .then((result) => {
        if (active) setConfig(result);
      })
      .catch(() => {
        if (active) setConfigError(true);
      });
    return () => {
      active = false;
    };
  }, [configGeneration]);

  const receiveTurnstileToken = useCallback((token: string) => setTurnstileToken(token), []);

  const chooseEntryMode = (mode: 'account' | 'demo') => {
    setEntryMode(mode);
    setError('');
  };

  const submitDemo = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      await loginDemo(String(form.get('email')), String(form.get('password')));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Couldn’t open the demo. Try again.');
      setPending(false);
    }
  };

  const submitLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      await login(String(form.get('email')), String(form.get('password')));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Couldn’t sign in. Try again.');
      setPending(false);
    }
  };

  const submitRegistration = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password'));
    if (password !== String(form.get('confirmPassword'))) {
      setError('The two passwords do not match.');
      return;
    }
    if (!turnstileToken) {
      setError('Complete the security check first.');
      return;
    }

    setPending(true);
    setError('');
    try {
      await register({
        displayName: String(form.get('displayName')),
        email: String(form.get('email')),
        password,
        inviteCode: String(form.get('inviteCode')),
        turnstileToken,
      });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Couldn’t create your account. Try again.',
      );
      setPending(false);
      setTurnstileToken('');
      setTurnstileGeneration((value) => value + 1);
    }
  };

  return (
    <main className="login-page">
      <section className="login-story" aria-labelledby="login-product-title">
        <div className="login-brand">
          <BrandMark />
          <span>
            Pockets <i>&</i> Paths
          </span>
        </div>
        <div className="login-story__copy">
          <h1 id="login-product-title">Budget for everyday life and trips.</h1>
          <p>Plan your monthly spending, trips, and events in the currency each budget uses.</p>
        </div>
        <div className="login-features">
          <span>
            <WalletCards size={18} />
            Monthly and one-time budgets
          </span>
          <span>
            <Map size={18} />
            One currency per budget
          </span>
          <span>
            <ShieldCheck size={18} />
            {config?.demoEnabled === false
              ? 'Private account access'
              : 'Try the app with sample data'}
          </span>
        </div>
      </section>

      <section className="login-panel" aria-labelledby="login-title">
        <div className="login-card">
          <span className="login-card__icon" aria-hidden="true">
            {accountView === 'register' && activeEntryMode === 'account' ? (
              <UserRoundPlus size={23} />
            ) : (
              <LockKeyhole size={23} />
            )}
          </span>
          {config?.demoEnabled && config.personalAccountsEnabled && (
            <div className="login-mode-switch" role="group" aria-label="Sign-in options">
              <button
                type="button"
                className={activeEntryMode === 'demo' ? 'login-mode-switch__active' : ''}
                aria-pressed={activeEntryMode === 'demo'}
                onClick={() => chooseEntryMode('demo')}
              >
                Try the demo
              </button>
              <button
                type="button"
                className={activeEntryMode === 'account' ? 'login-mode-switch__active' : ''}
                aria-pressed={activeEntryMode === 'account'}
                onClick={() => chooseEntryMode('account')}
              >
                Personal account
              </button>
            </div>
          )}

          {activeEntryMode === 'demo' ? (
            <form key="demo" className="login-card__form" onSubmit={submitDemo}>
              <h2 id="login-title">Sign in to the demo</h2>
              <p className="login-card__intro">
                Use the sample sign-in details below. Your changes are saved for this browser.
              </p>
              <label className="form-field">
                <span>Email</span>
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  defaultValue={demoCredentials.email}
                />
              </label>
              <label className="form-field">
                <span>Password</span>
                <input
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  defaultValue={demoCredentials.password}
                />
              </label>
              <div className="demo-credentials">
                <span>Demo account</span>
                <code>{demoCredentials.email}</code>
                <code>{demoCredentials.password}</code>
              </div>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary-button login-button" type="submit" disabled={pending}>
                {pending ? 'Opening your demo…' : 'Enter demo'}
                {!pending && <ArrowRight size={18} />}
              </button>
            </form>
          ) : accountView === 'login' ? (
            <form key="account" className="login-card__form" onSubmit={submitLogin}>
              <h2 id="login-title">Sign in to your account</h2>
              <p className="login-card__intro">Sign in to access your budgets from any device.</p>
              <label className="form-field">
                <span>Email</span>
                <input name="email" type="email" required autoComplete="username" />
              </label>
              <label className="form-field">
                <span>Password</span>
                <input
                  name="password"
                  type="password"
                  required
                  maxLength={128}
                  autoComplete="current-password"
                />
              </label>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary-button login-button" type="submit" disabled={pending}>
                {pending ? 'Signing in…' : 'Sign in'}
                {!pending && <ArrowRight size={18} />}
              </button>
              {config?.registrationEnabled && (
                <button
                  className="login-card__link"
                  type="button"
                  onClick={() => {
                    setAccountView('register');
                    setError('');
                  }}
                >
                  Create an invite-only account
                </button>
              )}
            </form>
          ) : (
            <form
              className="login-card__form login-card__form--register"
              onSubmit={submitRegistration}
            >
              <h2 id="login-title">Create your account</h2>
              <p className="login-card__intro">You’ll need an invite code to create an account.</p>
              {configError ? (
                <div className="auth-configuration-note" role="alert">
                  <span>Couldn’t check whether sign-up is available.</span>
                  <button
                    className="login-card__link"
                    type="button"
                    onClick={() => {
                      setConfig(null);
                      setConfigError(false);
                      setConfigGeneration((value) => value + 1);
                    }}
                  >
                    Try again
                  </button>
                </div>
              ) : config === null ? (
                <div className="auth-configuration-note" role="status">
                  Checking sign-up availability…
                </div>
              ) : !config.registrationEnabled ? (
                <div className="auth-configuration-note" role="status">
                  Sign-up is currently closed.
                </div>
              ) : (
                <>
                  <label className="form-field">
                    <span>Display name</span>
                    <input name="displayName" required maxLength={60} autoComplete="name" />
                  </label>
                  <label className="form-field">
                    <span>Email</span>
                    <input name="email" type="email" required autoComplete="username" />
                  </label>
                  <div className="form-row">
                    <label className="form-field form-field--grow">
                      <span>Password</span>
                      <input
                        name="password"
                        type="password"
                        required
                        minLength={12}
                        maxLength={128}
                        autoComplete="new-password"
                      />
                    </label>
                    <label className="form-field form-field--grow">
                      <span>Confirm password</span>
                      <input
                        name="confirmPassword"
                        type="password"
                        required
                        minLength={12}
                        maxLength={128}
                        autoComplete="new-password"
                      />
                    </label>
                  </div>
                  <p className="form-note">Use 12 to 128 characters.</p>
                  <label className="form-field">
                    <span>Invite code</span>
                    <input
                      name="inviteCode"
                      type="password"
                      required
                      maxLength={200}
                      autoComplete="off"
                    />
                  </label>
                  <TurnstileWidget
                    key={turnstileGeneration}
                    siteKey={config.turnstileSiteKey!}
                    onToken={receiveTurnstileToken}
                  />
                  {error && (
                    <p className="form-error" role="alert">
                      {error}
                    </p>
                  )}
                  <button
                    className="primary-button login-button"
                    type="submit"
                    disabled={pending || !turnstileToken}
                  >
                    {pending ? 'Creating account…' : 'Create account'}
                    {!pending && <ArrowRight size={18} />}
                  </button>
                </>
              )}
              <button
                className="login-card__link"
                type="button"
                onClick={() => {
                  setAccountView('login');
                  setError('');
                }}
              >
                Back to sign-in
              </button>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
