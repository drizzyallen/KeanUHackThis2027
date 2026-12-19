import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabase';
import './LightPages.css';
import './Register.css';

type Status = 'checking' | 'ready' | 'invalid' | 'saving' | 'done';

// Scanner-proof links (?token_hash=...&type=recovery): opening the page does
// NOT use up the link. It is only used when the user clicks "Update password",
// so email security scanners that open every link can't break it.
function recoveryTokenHash() {
  const query = new URLSearchParams(window.location.search);
  return query.get('type') === 'recovery' ? query.get('token_hash') : null;
}

function linkHasError() {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const query = new URLSearchParams(window.location.search);
  return Boolean(hash.get('error') || query.get('error'));
}

// Step 2 of "Forgot password?": the email link lands here. Supabase reads the
// one-time recovery token from the URL and signs the user in just long enough
// to choose a new password.
export default function ResetPassword() {
  // Expired or already-used links come back with an error in the URL.
  const [status, setStatus] = useState<Status>(() => {
    if (linkHasError()) return 'invalid';
    return recoveryTokenHash() ? 'ready' : 'checking';
  });
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  // True once the one-time token is used, so a retry (e.g. password rejected)
  // doesn't try to use it a second time.
  const verifiedRef = useRef(false);

  useEffect(() => {
    if (linkHasError() || recoveryTokenHash()) return;

    let settled = false;
    const markReady = () => { settled = true; setStatus('ready'); };

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (session && event === 'SIGNED_IN')) markReady();
    });

    // In case the token was already processed before we subscribed.
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) markReady();
    });

    // No usable token after a few seconds = bad or missing link.
    const timer = setTimeout(() => {
      if (!settled) setStatus(prev => (prev === 'checking' ? 'invalid' : prev));
    }, 4000);

    return () => {
      clearTimeout(timer);
      listener.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setStatus('saving');
    setError('');

    // Scanner-proof link: use the one-time token now, on the user's click.
    const tokenHash = recoveryTokenHash();
    if (tokenHash && !verifiedRef.current) {
      const { error: verifyError } = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: tokenHash });
      if (verifyError) {
        setStatus('invalid');
        return;
      }
      verifiedRef.current = true;
    }

    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setStatus('ready');
      setError(/same|different/i.test(updateError.message)
        ? 'Choose a password different from your old one.'
        : updateError.message || 'Could not update your password. Try the link again.');
      return;
    }

    // Done: end the temporary recovery session and clear any old dashboard
    // login, so the user signs in fresh with the new password.
    await supabase.auth.signOut();
    // Remove the used token from the address bar.
    window.history.replaceState(null, '', window.location.pathname);
    try { localStorage.removeItem('kuh_session'); } catch { /* ignore */ }
    setStatus('done');
  };

  return (
    <div className="kp-page kr">
      <header className="kp-topbar">
        <Link to="/" className="kp-logo">
          <img src="/uploads/hackathon_logo2026.png" alt="" />
          <span>KeanUHackThis</span>
        </Link>
      </header>

      <main className="kp-main kp-main-center">
        <section>
          <p className="kp-kicker">KeanUHackThis 2027 · Account</p>
          <h1 className="kp-title"><span>New</span> <strong>password</strong></h1>
        </section>

        <div className="kp-card kr-card">
          {status === 'checking' && (
            <div className="kr-loading" role="status">
              <div className="kr-spinner" aria-hidden="true"></div>
              <p className="kp-text kp-muted">Checking your reset link...</p>
            </div>
          )}

          {status === 'invalid' && (
            <>
              <h2 className="kp-card-title">This link doesn't work</h2>
              <p className="kp-text kp-muted">
                Reset links expire after about an hour and can only be used once. Request a new one and use the newest email.
              </p>
              <div className="kp-actions">
                <Link to="/forgot-password" className="hero-btn hero-btn-primary">Send a new link</Link>
              </div>
            </>
          )}

          {status === 'done' && (
            <>
              <h2 className="kp-card-title">Password updated!</h2>
              <p className="kp-text">You can now log in with your new password.</p>
              <div className="kp-actions">
                <Link to="/login" className="hero-btn hero-btn-primary">
                  Log in <span aria-hidden="true">&rarr;</span>
                </Link>
              </div>
            </>
          )}

          {(status === 'ready' || status === 'saving') && (
            <form className="kr-card" onSubmit={handleSubmit} noValidate>
              <div>
                <h2 className="kp-card-title">Choose a new password</h2>
                <p className="kp-text kp-muted" style={{ marginTop: '6px' }}>At least 8 characters.</p>
              </div>
              <div className="field-group">
                <label htmlFor="new-password">New password</label>
                <div className="kr-password">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="new-password"
                    maxLength={72}
                    value={password}
                    onChange={e => { setPassword(e.target.value); setError(''); }}
                    className={error ? 'error' : ''}
                    autoComplete="new-password"
                    autoFocus
                  />
                  <button type="button" className="kr-password-toggle" onClick={() => setShowPassword(p => !p)}>
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
              <div className="field-group">
                <label htmlFor="confirm-password">Confirm new password</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="confirm-password"
                  maxLength={72}
                  value={confirm}
                  onChange={e => { setConfirm(e.target.value); setError(''); }}
                  className={error ? 'error' : ''}
                  autoComplete="new-password"
                />
              </div>
              {error && <div className="field-error" role="alert">{error}</div>}
              <div className="kp-actions">
                <button type="submit" className="hero-btn hero-btn-primary" disabled={status === 'saving'}>
                  {status === 'saving' ? 'Saving...' : 'Update password'}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
