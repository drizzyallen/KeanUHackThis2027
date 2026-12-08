import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabase';
import './LightPages.css';
import './Register.css';

// Step 1 of "Forgot password?": ask for the email, Supabase sends the link.
// The reset link brings the user to /reset-password (ResetPassword.tsx).
export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Enter the email you registered with.');
      return;
    }

    setSending(true);
    setError('');
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmed, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setSending(false);

    // Rate limits are worth telling the user about. Anything else gets the same
    // message as success, so this page can't be used to discover who has an account.
    if (resetError && /rate limit|too many|seconds/i.test(resetError.message)) {
      setError('Too many requests. Please wait a minute and try again.');
      return;
    }
    setSent(true);
  };

  return (
    <div className="kp-page kr">
      <header className="kp-topbar">
        <Link to="/" className="kp-logo">
          <img src="/uploads/hackathon_logo2026.png" alt="" />
          <span>KeanUHackThis</span>
        </Link>
        <Link to="/login" className="hero-btn hero-btn-secondary kp-btn-sm">
          <span aria-hidden="true">&larr;</span> Back to log in
        </Link>
      </header>

      <main className="kp-main kp-main-center">
        <section>
          <p className="kp-kicker">KeanUHackThis 2027 · Account</p>
          <h1 className="kp-title"><span>Forgot</span> <strong>password?</strong></h1>
        </section>

        <div className="kp-card kr-card">
          {sent ? (
            <>
              <h2 className="kp-card-title">Check your email</h2>
              <p className="kp-text">
                If <strong>{email.trim().toLowerCase()}</strong> has a KeanUHackThis account, we just sent it a link to reset your password.
              </p>
              <p className="kp-text kp-muted">
                The link expires in about an hour. Don't see it? Check your spam folder, or try again in a minute.
              </p>
              <div className="kp-actions">
                <Link to="/login" className="hero-btn hero-btn-primary">Back to log in</Link>
                <button type="button" className="hero-btn hero-btn-tertiary" onClick={() => setSent(false)}>
                  Use a different email
                </button>
              </div>
            </>
          ) : (
            <form className="kr-card" onSubmit={handleSubmit} noValidate>
              <div>
                <h2 className="kp-card-title">Reset your password</h2>
                <p className="kp-text kp-muted" style={{ marginTop: '6px' }}>
                  Enter the email you used to create your account and we'll send you a reset link.
                </p>
              </div>
              <div className="field-group">
                <label htmlFor="forgot-email">Email address</label>
                <input
                  type="email"
                  id="forgot-email"
                  value={email}
                  onChange={e => { setEmail(e.target.value); setError(''); }}
                  className={error ? 'error' : ''}
                  placeholder="you@university.edu"
                  autoComplete="email"
                  autoFocus
                />
                {error && <div className="field-error" role="alert">{error}</div>}
              </div>
              <div className="kp-actions">
                <button type="submit" className="hero-btn hero-btn-primary" disabled={sending}>
                  {sending ? 'Sending...' : 'Send reset link'}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
