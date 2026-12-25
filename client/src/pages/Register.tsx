import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { SCHOOLS, MAJORS } from '../utils/data';
import {
  FIELD_MAX_LENGTH, TEAM_NAME_MAX_LENGTH, TEAM_CODE_PATTERN, RESUME_ACCEPT, DISCORD_URL, TERMS_URL, resumeFileError,
} from '../utils/registrationOptions';

type TeamResult =
  | { outcome: 'created'; teamName: string; teamCode: string }
  | { outcome: 'joined'; teamName: string }
  | { outcome: 'full'; teamName?: string }
  | { outcome: 'invalid' }
  | { outcome: 'error' };

import { BACKEND_URL, TURNSTILE_SITE_KEY } from "../config";
import Turnstile from "../components/Turnstile";
import './LightPages.css';
import './Register.css';

const DIETARY_LABELS: Record<string, string> = {
  none: "None / No restrictions",
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  halal: "Halal",
  kosher: "Kosher",
  glutenFree: "Gluten-Free",
  nutAllergy: "Nut Allergy",
  other: "Other",
};

export default function Register() {
  const [step, setStep] = useState(1);
  const totalSteps = 4;
  
  const [formData, setFormData] = useState({
    email: '', firstName: '', lastName: '', password: '', confirmPassword: '',
    phone: '', age: '', gender: 'Male', school: '', major: '', year: 'Freshman', level: 'Undergraduate',
    teamStatus: 'Solo', teamName: '', teamCode: '',
    tshirt: 'M',
    dietary: { none: true, vegetarian: false, vegan: false, halal: false, kosher: false, glutenFree: false, nutAllergy: false, other: false },
    dietaryOtherText: '',
    hearAbout: '', notes: '', photoConsent: false
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaReset, setCaptchaReset] = useState(0);
  const [submitErrorMessage, setSubmitErrorMessage] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeUploadFailed, setResumeUploadFailed] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [teamResult, setTeamResult] = useState<TeamResult | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const resumeInputRef = useRef<HTMLInputElement>(null);

  // Set when someone who already has an account (e.g. cancelled earlier)
  // comes back to register again: we skip the Account step and reuse their login.
  const [existingAccount, setExistingAccount] = useState<{
    token: string; email: string; firstName: string; lastName: string; userId: string; expiresAt: number;
  } | null>(null);
  const [slowServer, setSlowServer] = useState(false);
  const submittingRef = useRef(false);
  const navigate = useNavigate();
  const firstStep = existingAccount ? 2 : 1;

  useEffect(() => {
    let saved: any = null;
    try {
      saved = JSON.parse(localStorage.getItem("kuh_session") || "null");
    } catch {
      saved = null;
    }
    if (!saved?.token || !(saved.expiresAt > Date.now())) return;

    let cancelled = false;
    fetch(`${BACKEND_URL}/me`, { headers: { Authorization: `Bearer ${saved.token}` } })
      .then(r => r.json())
      .then(data => {
        if (cancelled || !data.success) return;
        if (data.registration) {
          navigate('/dashboard');
          return;
        }
        setExistingAccount({
          token: saved.token,
          email: data.user.email,
          firstName: data.user.firstName,
          lastName: data.user.lastName,
          userId: data.user.id,
          expiresAt: saved.expiresAt,
        });
        setStep(prev => Math.max(prev, 2));
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [navigate]);

  // Autocomplete states
  const [schoolMatches, setSchoolMatches] = useState<any[]>([]);
  const [showSchoolMatches, setShowSchoolMatches] = useState(false);
  const [schoolActiveIdx, setSchoolActiveIdx] = useState(-1);
  
  const [majorMatches, setMajorMatches] = useState<any[]>([]);
  const [showMajorMatches, setShowMajorMatches] = useState(false);
  const [majorActiveIdx, setMajorActiveIdx] = useState(-1);

  // Refs for animations and clicks outside
  const schoolWrapRef = useRef<HTMLDivElement>(null);
  const majorWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Page load animation
    if (!window.matchMedia || !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.fromTo(".kr-hero", { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out", delay: 0.05 });
      gsap.fromTo(".kr-card", { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out", delay: 0.2 });
    }

    const handleClickOutside = (e: MouseEvent) => {
      if (schoolWrapRef.current && !schoolWrapRef.current.contains(e.target as Node)) {
        setShowSchoolMatches(false);
      }
      if (majorWrapRef.current && !majorWrapRef.current.contains(e.target as Node)) {
        setShowMajorMatches(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const handleResumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;

    const problem = resumeFileError(file);
    if (problem) {
      setResumeFile(null);
      setErrors(prev => ({ ...prev, resume: problem }));
      e.target.value = '';
      return;
    }

    setResumeFile(file);
    setErrors(prev => ({ ...prev, resume: '' }));
  };

  const clearResume = () => {
    setResumeFile(null);
    setErrors(prev => ({ ...prev, resume: '' }));
    if (resumeInputRef.current) resumeInputRef.current.value = '';
  };

  const copyTeamCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      // Clipboard can be blocked (e.g. non-https); the code is still on screen.
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { id, value, type } = e.target;
    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData(prev => ({ ...prev, [id]: checked }));
    } else {
      setFormData(prev => ({ ...prev, [id]: value }));
    }
    // clear error for this field
    if (errors[id]) {
      setErrors(prev => ({ ...prev, [id]: '' }));
    }
  };

  const handleDietaryChange = (key: keyof typeof formData.dietary) => {
    setFormData(prev => {
      const diet = { ...prev.dietary };
      if (key === 'none') {
        Object.keys(diet).forEach(k => diet[k as keyof typeof diet] = false);
        diet.none = true;
      } else {
        diet.none = false;
        diet[key] = !diet[key];
      }
      return { ...prev, dietary: diet };
    });
  };

  const getMatchList = (val: string, items: any[]) => {
    if (!val || val.length < 2) return [];
    const q = val.toLowerCase().trim();
    return items.filter(item => {
      if (item.n.toLowerCase().includes(q)) return true;
      return item.a.some((alias: string) => alias.toLowerCase().includes(q));
    }).slice(0, 5);
  };

  const handleSchoolChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    handleChange(e);
    const matches = getMatchList(val, SCHOOLS);
    setSchoolMatches(matches);
    setShowSchoolMatches(matches.length > 0);
    setSchoolActiveIdx(-1);
  };

  const handleMajorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    handleChange(e);
    const matches = getMatchList(val, MAJORS);
    setMajorMatches(matches);
    setShowMajorMatches(matches.length > 0);
    setMajorActiveIdx(-1);
  };

  const validateEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const validateStep = (s: number) => {
    const errs: Record<string, string> = {};
    let isValid = true;
    
    if (s === 1) {
      if (!formData.email) errs.email = "Required";
      else if (!validateEmail(formData.email)) errs.email = "Invalid email format";
      if (!formData.firstName.trim()) errs.firstName = "Required";
      if (!formData.lastName.trim()) errs.lastName = "Required";
      if (!formData.password) errs.password = "Required";
      else if (formData.password.length < 8) errs.password = "Must be at least 8 characters";
      if (formData.password !== formData.confirmPassword) errs.confirmPassword = "Passwords do not match";
    } else if (s === 2) {
      if (!formData.phone.trim()) errs.phone = "Required";
      if (!formData.age.trim()) errs.age = "Required";
      if (!formData.school.trim()) errs.school = "Required";
      if (!formData.major.trim()) errs.major = "Required";
    } else if (s === 3) {
      if (formData.teamStatus === 'Create a Team') {
        if (!formData.teamName.trim()) errs.teamName = "Required";
        else if (formData.teamName.trim().length > TEAM_NAME_MAX_LENGTH) errs.teamName = `Max ${TEAM_NAME_MAX_LENGTH} characters`;
      }
      if (formData.teamStatus === 'Join a Team') {
        const code = formData.teamCode.trim();
        if (!code) errs.teamCode = "Required";
        else if (!TEAM_CODE_PATTERN.test(code)) errs.teamCode = "Codes are exactly 6 letters/numbers";
      }
    } else if (s === 4) {
      if (!formData.photoConsent) errs.photoConsent = "Required";
      if (TURNSTILE_SITE_KEY && !existingAccount && !captchaToken) errs.captcha = "Required";
    }

    if (Object.keys(errs).length > 0) {
      isValid = false;
      setErrors(errs);
      
      // Add error flash animation to invalid fields
      Object.keys(errs).forEach(id => {
        const el = document.getElementById(id);
        if (el) {
          gsap.fromTo(el, { x: -4 }, { x: 4, duration: 0.08, yoyo: true, repeat: 3, onComplete: () => gsap.set(el, { x: 0 }) });
        }
      });
    }
    return isValid;
  };

  const nextStep = () => {
    if (validateStep(step)) {
      setStep(step + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const prevStep = () => {
    if (step > firstStep) {
      setStep(step - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSubmit = async () => {
    // Guard against double-clicks firing two submissions.
    if (submittingRef.current) return;
    if (!validateStep(4)) return;

    submittingRef.current = true;
    setLoading(true);
    setSubmitError(false);
    setSubmitErrorMessage('');
    // A sleeping server (free hosting) can take up to a minute to wake up.
    const slowTimer = setTimeout(() => setSlowServer(true), 6000);

    try {

      const dietKeys = Object.keys(formData.dietary).filter(k => formData.dietary[k as keyof typeof formData.dietary]);
      let dietaryStr = dietKeys
        .filter(k => k !== 'other')
        .map(k => DIETARY_LABELS[k] || k)
        .join(', ');
      if (formData.dietary.other && formData.dietaryOtherText) {
        dietaryStr += `${dietaryStr ? ', ' : ''}Other: ${formData.dietaryOtherText}`;
      } else if (formData.dietary.other) {
        dietaryStr += `${dietaryStr ? ', ' : ''}Other`;
      }

      // 1) Account: reuse the existing login, or create the account.
      let account = existingAccount;
      if (!account) {
        const signupResponse = await fetch(`${BACKEND_URL}/signup`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: formData.email,
            password: formData.password,
            first_name: formData.firstName,
            last_name: formData.lastName,
            captcha_token: captchaToken || undefined,
          }),
        });

        const signupData = await signupResponse.json();
        if (!signupData.success || !signupData.session?.access_token) {
          throw new Error(signupData.error || "Signup failed");
        }

        account = {
          token: signupData.session.access_token,
          email: signupData.user.email,
          firstName: signupData.user.first_name,
          lastName: signupData.user.last_name,
          userId: signupData.user.id,
          expiresAt: signupData.session.expires_at ? signupData.session.expires_at * 1000 : Date.now() + (7 * 24 * 60 * 60 * 1000),
        };
        // Remember the new account right away: if the next step fails, a
        // retry reuses this login instead of failing with "already registered".
        setExistingAccount(account);
        localStorage.setItem("kuh_session", JSON.stringify({
          email: account.email, firstName: account.firstName, lastName: account.lastName,
          token: account.token, userId: account.userId, expiresAt: account.expiresAt, status: "No Registration",
        }));
      }

      const registrationPayload = {
        phone: formData.phone,
        age: formData.age,
        gender: formData.gender,
        college_university: formData.school,
        major: formData.major,
        year_of_study: formData.year,
        level_of_study: formData.level,
        team_status: formData.teamStatus,
        team_name: formData.teamStatus === 'Create a Team' ? formData.teamName.trim() : undefined,
        team_code: formData.teamStatus === 'Join a Team' ? formData.teamCode.trim() : undefined,
        tshirt_size: formData.tshirt,
        dietary_restrictions: dietaryStr,
        referral_source: formData.hearAbout,
        additional_info: formData.notes,
        terms_accepted: formData.photoConsent,
      };

      const registrationResponse = await fetch(`${BACKEND_URL}/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${account.token}`,
        },
        body: JSON.stringify(registrationPayload)
      });

      const registrationData = await registrationResponse.json();
      if (!registrationData.success) {
        throw new Error(registrationData.error || "Registration failed");
      }

      // Optional resume. Registration is already saved, so a failed upload
      // is only a warning (they can upload it later from the dashboard).
      let resumeFailed = false;
      if (resumeFile) {
        try {
          const resumeResponse = await fetch(`${BACKEND_URL}/resume`, {
            method: "POST",
            headers: {
              "Content-Type": "application/octet-stream",
              Authorization: `Bearer ${account.token}`,
            },
            body: resumeFile,
          });
          const resumeData = await resumeResponse.json();
          resumeFailed = !resumeData.success;
        } catch {
          resumeFailed = true;
        }
      }

      handleSuccess({
        email: account.email,
        firstName: account.firstName,
        lastName: account.lastName,
        // The server's final status: an invalid code ends up as 'Solo'.
        teamStatus: registrationData.registration?.team_status || 'Solo',
        userId: account.userId,
        accessToken: account.token,
        expiresAt: account.expiresAt,
        registrationId: registrationData.registration?.id,
        teamResult: registrationData.teamResult || null,
        resumeFailed,
      });
    } catch (e) {
      const message = e instanceof TypeError
        ? "Could not reach the server. Check your connection and try again."
        : e instanceof Error ? e.message : "Registration failed";
      console.error("[Register] Submit failed:", e);
      setLoading(false);
      setSubmitError(true);
      setSubmitErrorMessage(message);
      // "I'm human" tokens work once: get a fresh one for the retry.
      if (TURNSTILE_SITE_KEY) setCaptchaReset(n => n + 1);
    } finally {
      clearTimeout(slowTimer);
      setSlowServer(false);
      submittingRef.current = false;
    }
  };

  const handleSuccess = (payload: any) => {
    const session = {
      email: payload.email,
      firstName: payload.firstName,
      lastName: payload.lastName,
      teamStatus: payload.teamStatus,
      status: "Registered",
      token: payload.accessToken,
      userId: payload.userId,
      registrationId: payload.registrationId,
      expiresAt: payload.expiresAt || Date.now() + (7 * 24 * 60 * 60 * 1000)
    };
    localStorage.setItem("kuh_session", JSON.stringify(session));

    setTeamResult(payload.teamResult);
    setResumeUploadFailed(Boolean(payload.resumeFailed));
    setConfirmEmail(payload.email || "");
    setLoading(false);
    setSuccess(true);
    
    setTimeout(() => {
      window.scrollTo(0, 0);
      gsap.fromTo("#submit-success", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" });
    }, 50);
  };

  if (success) {
    return (
      <div className="kp-page">

        <main className="kp-main kp-main-center">
          <div className="kp-card kp-confirm" id="submit-success">
            <div className="kp-confirm-check" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </div>

            <p className="kp-kicker">Thank you for registering</p>
            <h1 className="kp-title kp-confirm-title">
              <span>Welcome to</span> <strong>KeanUHackThis!</strong>
            </h1>

            <div className="kp-notice kp-email-notice" role="status">
              <strong>Watch for your confirmation email.</strong>{" "}
              We sent it to {confirmEmail ? <span className="kp-email-addr">{confirmEmail}</span> : "your email"}. It can take a few minutes to arrive.
              If you don&apos;t see it, please check your <strong>junk or spam folder</strong>.
              {/kean\.edu$/i.test(confirmEmail) && (
                <>
                  {" "}Kean email? Microsoft may hold it in <strong>Quarantine</strong>: check{" "}
                  <a href="https://security.microsoft.com/quarantine" target="_blank" rel="noopener noreferrer">security.microsoft.com/quarantine</a>
                  {" "}and release it.
                </>
              )}
            </div>

            {teamResult?.outcome === 'created' && (
              <div className="kp-box">
                <span className="kp-label">Your team</span>
                <div className="kp-confirm-team">{teamResult.teamName}</div>
                <span className="kp-label" style={{ marginTop: '14px' }}>Team code</span>
                <div className="kp-code-row">
                  <span className="kp-code">{teamResult.teamCode}</span>
                  <button
                    type="button"
                    className="hero-btn hero-btn-tertiary kp-btn-sm"
                    onClick={() => copyTeamCode(teamResult.teamCode)}
                  >
                    {codeCopied ? 'Copied!' : 'Copy code'}
                  </button>
                </div>
                <p className="kp-text kp-muted" style={{ marginTop: '10px', fontSize: '13px' }}>
                  Share this code with up to 3 teammates. Codes are case-sensitive.
                </p>
              </div>
            )}

            {teamResult?.outcome === 'joined' && (
              <div className="kp-box">
                <div className="kp-confirm-team">You've joined {teamResult.teamName}</div>
              </div>
            )}

            {teamResult?.outcome === 'invalid' && (
              <div className="kp-notice">
                Team doesn't exist or code is invalid, registration is done and you are default back to solo as a team status
              </div>
            )}

            {teamResult?.outcome === 'full' && (
              <div className="kp-notice">
                {teamResult.teamName || 'That team'} is already full (4/4), registration is done and you are default back to solo as a team status
              </div>
            )}

            {teamResult?.outcome === 'error' && (
              <div className="kp-notice">
                Registration is done, but your team couldn't be set up, so you are solo for now. You can create or join a team from your dashboard.
              </div>
            )}

            {resumeUploadFailed && (
              <div className="kp-notice">
                Your resume couldn't be uploaded. You can add it from your dashboard.
              </div>
            )}

            <div className="kp-actions kp-confirm-actions">
              <Link to="/dashboard" className="hero-btn hero-btn-primary" id="go-dashboard-btn">
                Go to Dashboard <span aria-hidden="true">&rarr;</span>
              </Link>
              <a className="hero-btn hero-btn-secondary" href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
                Join our Discord
              </a>
              <Link to="/" className="hero-btn hero-btn-tertiary">
                Back to Home
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const STEP_LABELS = ['Account', 'Profile', 'Team', 'Details'];
  const STEP_INTROS: Record<number, { title: string; text: string }> = {
    1: { title: 'Create your account', text: "You'll use this to log in to your dashboard. Use an email you check often." },
    2: { title: 'About you', text: 'A few basics so we can plan workshops and mentorship.' },
    3: { title: 'Your team', text: 'Teams have up to 4 people. Go solo, bring friends, or find a team at the event.' },
    4: { title: 'Final details', text: 'Almost done. Just a few last things.' },
  };

  return (
    <div className="kp-page kr">
      <header className="kp-topbar">
        <Link to="/" className="hero-btn hero-btn-secondary kp-btn-sm">
          <span aria-hidden="true">&larr;</span> Back to site
        </Link>
      </header>

      <main className="kp-main kr-main">
        <section className="kr-hero">
          <p className="kp-kicker">KeanUHackThis 2027 · Registration</p>
          <h1 className="kp-title">
            <span>Secure</span> <strong>your spot!</strong>
          </h1>
          <p className="kp-text kr-hero-sub">Free to attend · No experience needed · Kean University</p>
          <p className="kr-shirt-pill">
            <span aria-hidden="true">👕</span> First 100 sign-ups get a t-shirt · First come, first served
          </p>
        </section>

        <div className="kp-card kr-card">
          {loading ? (
            <div className="kr-loading" role="status">
              <div className="kr-spinner" aria-hidden="true"></div>
              <h2 className="kp-card-title">Securing your spot...</h2>
              <p className="kp-text kp-muted">Creating your registration. This only takes a moment.</p>
              {slowServer && (
                <div className="kp-notice">
                  Still working. The server may be waking up, which can take up to a minute. Please don't refresh.
                </div>
              )}
            </div>
          ) : (
            <>
              <ol className="kr-steps" aria-label="Registration steps">
                {[1, 2, 3, 4].map(s => {
                  const reachable = s >= firstStep && (s <= step || s === step + 1);
                  return (
                    <li key={s}>
                      <button
                        type="button"
                        className={`kr-step ${step === s ? 'is-active' : ''} ${step > s ? 'is-done' : ''}`}
                        aria-current={step === s ? 'step' : undefined}
                        disabled={!reachable}
                        onClick={() => {
                          if (s < firstStep) return;
                          if (s < step || (s === step + 1 && validateStep(step))) setStep(s);
                        }}
                      >
                        <span className="kr-step-num">{step > s ? '✓' : s}</span>
                        <span className="kr-step-label">{STEP_LABELS[s - 1]}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>

              {existingAccount ? (
                <div className="kp-notice kr-notice-info">
                  Registering as <strong>{existingAccount.email}</strong>. Your account is already set up, so just fill in the rest.
                </div>
              ) : step === 1 && (
                <div className="kr-login-hint">
                  Already have an account? <Link to="/?login=1">Log in</Link>
                </div>
              )}

              {submitError && (
                <div className="kp-notice is-danger" role="alert">
                  <strong>Error saving registration.</strong> {submitErrorMessage || "Please try again or contact support if the issue persists."}
                </div>
              )}

              <div className="kr-intro">
                <h2 className="kp-card-title">{STEP_INTROS[step].title}</h2>
                <p className="kp-text kp-muted">{STEP_INTROS[step].text}</p>
              </div>

              <div className={`kr-panel ${step === 1 ? 'is-active' : ''}`} id="panel-1">
                <div className="field-group full">
                  <label htmlFor="email">Email address <span className="req">*</span></label>
                  <input type="email" id="email" value={formData.email} onChange={handleChange} className={errors.email ? 'error' : ''} placeholder="you@university.edu" autoComplete="email" />
                  {errors.email && <div className="field-error">{errors.email}</div>}
                </div>

                <div className="field-group">
                  <label htmlFor="firstName">First name <span className="req">*</span></label>
                  <input type="text" id="firstName" maxLength={FIELD_MAX_LENGTH.name} value={formData.firstName} onChange={handleChange} className={errors.firstName ? 'error' : ''} placeholder="Grace" autoComplete="given-name" />
                  {errors.firstName && <div className="field-error">{errors.firstName}</div>}
                </div>
                <div className="field-group">
                  <label htmlFor="lastName">Last name <span className="req">*</span></label>
                  <input type="text" id="lastName" maxLength={FIELD_MAX_LENGTH.name} value={formData.lastName} onChange={handleChange} className={errors.lastName ? 'error' : ''} placeholder="Hopper" autoComplete="family-name" />
                  {errors.lastName && <div className="field-error">{errors.lastName}</div>}
                </div>

                <div className="field-group">
                  <label htmlFor="password">Password <span className="req">*</span></label>
                  <div className="kr-password">
                    <input type={showPassword ? "text" : "password"} id="password" maxLength={FIELD_MAX_LENGTH.password} value={formData.password} onChange={handleChange} className={errors.password ? 'error' : ''} placeholder="8+ characters" autoComplete="new-password" />
                    <button type="button" className="kr-password-toggle" onClick={() => setShowPassword(prev => !prev)}>
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                  {errors.password && <div className="field-error">{errors.password}</div>}
                </div>
                <div className="field-group">
                  <label htmlFor="confirmPassword">Confirm password <span className="req">*</span></label>
                  <div className="kr-password">
                    <input type={showConfirmPassword ? "text" : "password"} id="confirmPassword" maxLength={FIELD_MAX_LENGTH.password} value={formData.confirmPassword} onChange={handleChange} className={errors.confirmPassword ? 'error' : ''} placeholder="Type it again" autoComplete="new-password" />
                    <button type="button" className="kr-password-toggle" onClick={() => setShowConfirmPassword(prev => !prev)}>
                      {showConfirmPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                  {errors.confirmPassword && <div className="field-error">{errors.confirmPassword}</div>}
                </div>
              </div>

              <div className={`kr-panel ${step === 2 ? 'is-active' : ''}`} id="panel-2">
                <div className="field-group">
                  <label htmlFor="phone">Phone number <span className="req">*</span></label>
                  <input type="tel" id="phone" maxLength={FIELD_MAX_LENGTH.phone} value={formData.phone} onChange={handleChange} className={errors.phone ? 'error' : ''} placeholder="(555) 123-4567" autoComplete="tel" />
                  {errors.phone && <div className="field-error">{errors.phone}</div>}
                </div>
                <div className="field-group">
                  <label htmlFor="age">Age <span className="req">*</span></label>
                  <input type="number" id="age" value={formData.age} onChange={handleChange} className={errors.age ? 'error' : ''} placeholder="18" min="18" max="99" inputMode="numeric" />
                  {errors.age && <div className="field-error">{errors.age}</div>}
                </div>

                <div className="field-group field-autocomplete" ref={schoolWrapRef}>
                  <label htmlFor="school">University / School <span className="req">*</span></label>
                  <input type="text" id="school" maxLength={FIELD_MAX_LENGTH.school} value={formData.school} onChange={handleSchoolChange} className={errors.school ? 'error' : ''} placeholder="Search university..." autoComplete="off" />
                  {errors.school && <div className="field-error">{errors.school}</div>}
                  <div className={`autocomplete-list ${showSchoolMatches ? 'open' : ''}`}>
                    {schoolMatches.map((m, idx) => (
                      <div key={idx} className={`autocomplete-item ${schoolActiveIdx === idx ? 'hi' : ''}`} onClick={() => {
                        setFormData(prev => ({ ...prev, school: m.n }));
                        setShowSchoolMatches(false);
                      }}>
                        {m.n}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="field-group field-autocomplete" ref={majorWrapRef}>
                  <label htmlFor="major">Major <span className="req">*</span></label>
                  <input type="text" id="major" maxLength={FIELD_MAX_LENGTH.major} value={formData.major} onChange={handleMajorChange} className={errors.major ? 'error' : ''} placeholder="Search major..." autoComplete="off" />
                  {errors.major && <div className="field-error">{errors.major}</div>}
                  <div className={`autocomplete-list ${showMajorMatches ? 'open' : ''}`}>
                    {majorMatches.map((m, idx) => (
                      <div key={idx} className={`autocomplete-item ${majorActiveIdx === idx ? 'hi' : ''}`} onClick={() => {
                        setFormData(prev => ({ ...prev, major: m.n }));
                        setShowMajorMatches(false);
                      }}>
                        {m.n}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="field-group">
                  <label htmlFor="year">Year of study</label>
                  <select id="year" value={formData.year} onChange={handleChange}>
                    <option value="Freshman">Freshman</option>
                    <option value="Sophomore">Sophomore</option>
                    <option value="Junior">Junior</option>
                    <option value="Senior">Senior</option>
                    <option value="Graduate">Graduate</option>
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="level">Level of study</label>
                  <select id="level" value={formData.level} onChange={handleChange}>
                    <option value="Undergraduate">Undergraduate</option>
                    <option value="Graduate">Graduate</option>
                    <option value="Bootcamp/Other">Bootcamp / Other</option>
                  </select>
                </div>

                <div className="field-group full">
                  <label htmlFor="gender">Gender</label>
                  <select id="gender" value={formData.gender} onChange={handleChange}>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Non-binary">Non-binary</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>
              </div>

              <div className={`kr-panel ${step === 3 ? 'is-active' : ''}`} id="panel-3">
                <div className="field-group full">
                  <label htmlFor="teamStatus">Team status <span className="req">*</span></label>
                  <select id="teamStatus" value={formData.teamStatus} onChange={handleChange}>
                    <option value="Solo">Solo (No team yet)</option>
                    <option value="Find at event">I want to find a team at the event</option>
                    <option value="Create a Team">Create a Team</option>
                    <option value="Join a Team">Join an Existing Team</option>
                  </select>
                </div>

                {formData.teamStatus === 'Create a Team' && (
                  <div className="field-group full kr-team-box">
                    <label htmlFor="teamName">Team name <span className="req">*</span></label>
                    <input type="text" id="teamName" value={formData.teamName} onChange={handleChange} className={errors.teamName ? 'error' : ''} placeholder="e.g. The Debuggers" maxLength={TEAM_NAME_MAX_LENGTH} />
                    {errors.teamName && <div className="field-error">{errors.teamName}</div>}
                    <div className="field-hint">You'll be member #1. After you submit, you'll get a 6-character team code to share with up to 3 teammates.</div>
                  </div>
                )}

                {formData.teamStatus === 'Join a Team' && (
                  <div className="field-group full kr-team-box">
                    <label htmlFor="teamCode">Team code <span className="req">*</span></label>
                    <input
                      type="text"
                      id="teamCode"
                      value={formData.teamCode}
                      onChange={handleChange}
                      className={`kr-code-input ${errors.teamCode ? 'error' : ''}`}
                      placeholder="e.g. aB3dE9"
                      maxLength={6}
                      autoComplete="off"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                    {errors.teamCode && <div className="field-error">{errors.teamCode}</div>}
                    <div className="field-hint">Ask your team creator for their code. It's case-sensitive.</div>
                  </div>
                )}
              </div>

              <div className={`kr-panel ${step === 4 ? 'is-active' : ''}`} id="panel-4">
                <div className="kp-notice kr-shirt-notice">
                  <strong>Heads up: we only have 100 t-shirts.</strong> They go to the first 100 people who sign up,
                  first come, first served. Pick your size anyway so we have it if you make the cut.
                  Your confirmation email lists your size, but that isn&apos;t a guarantee. We&apos;ll tell you in person if you got one.
                </div>
                <div className="field-group">
                  <label htmlFor="tshirt">T-shirt size</label>
                  <select id="tshirt" value={formData.tshirt} onChange={handleChange}>
                    <option value="S">Small (S)</option>
                    <option value="M">Medium (M)</option>
                    <option value="L">Large (L)</option>
                    <option value="XL">X-Large (XL)</option>
                    <option value="XXL">XX-Large (XXL)</option>
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="hearAbout">How did you hear about us?</label>
                  <select id="hearAbout" value={formData.hearAbout} onChange={handleChange}>
                    <option value="">Select one...</option>
                    <option value="Friend/Teammate">Friend / Teammate</option>
                    <option value="Professor/Class">Professor / Class</option>
                    <option value="Social Media">Social Media</option>
                    <option value="Campus Flyer">Campus Flyer</option>
                    <option value="Club/Organization">Club / Organization</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="field-group full">
                  <span className="kr-label">Dietary restrictions</span>
                  <div className="dietary-grid">
                    {([
                      ['none', 'None'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan'], ['halal', 'Halal'],
                      ['kosher', 'Kosher'], ['glutenFree', 'Gluten-Free'], ['nutAllergy', 'Nut Allergy'], ['other', 'Other'],
                    ] as const).map(([key, text]) => (
                      <label className="diet-check" key={key}>
                        <input type="checkbox" checked={formData.dietary[key]} onChange={() => handleDietaryChange(key)} />
                        {text}
                      </label>
                    ))}
                  </div>
                  {formData.dietary.other && (
                    <input type="text" id="dietaryOtherText" maxLength={FIELD_MAX_LENGTH.dietaryOther} aria-label="Other dietary restriction" value={formData.dietaryOtherText} onChange={handleChange} placeholder="Please specify..." />
                  )}
                </div>

                <div className="field-group full">
                  <span className="kr-label">Resume <span className="kr-optional">(optional)</span></span>
                  <input
                    ref={resumeInputRef}
                    type="file"
                    id="resume"
                    accept={RESUME_ACCEPT}
                    onChange={handleResumeChange}
                    hidden
                  />
                  <div className={`kr-file ${errors.resume ? 'error' : ''}`}>
                    <button type="button" className="hero-btn hero-btn-tertiary kp-btn-sm" onClick={() => resumeInputRef.current?.click()}>
                      {resumeFile ? 'Change file' : 'Choose file'}
                    </button>
                    <span className="kr-file-name">{resumeFile ? resumeFile.name : 'No file chosen'}</span>
                    {resumeFile && (
                      <button type="button" className="kp-link-btn" onClick={clearResume}>Remove</button>
                    )}
                  </div>
                  {errors.resume && <div className="field-error">{errors.resume}</div>}
                  <div className="field-hint">PDF or image (PNG, JPG, WEBP, HEIC...), max 5 MB.</div>
                </div>

                <div className="field-group full">
                  <label htmlFor="notes">Anything else we should know?</label>
                  <textarea id="notes" maxLength={FIELD_MAX_LENGTH.notes} value={formData.notes} onChange={handleChange} placeholder="Accommodations, special hardware requests, etc."></textarea>
                </div>

                <label className={`kr-consent full ${errors.photoConsent ? 'error' : ''}`}>
                  <input
                    type="checkbox"
                    id="photoConsent"
                    checked={formData.photoConsent}
                    onChange={e => setFormData(prev => ({ ...prev, photoConsent: e.target.checked }))}
                  />
                  <span>
                    I agree to the <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">Terms &amp; Conditions</a> and understand that photos/videos may be taken during the event for promotional purposes. <span className="req">*</span>
                  </span>
                </label>
                {errors.photoConsent && <div className="field-error full">Please accept to continue.</div>}

                {/* Mounted only on step 4 so it can measure its real width. */}
                {TURNSTILE_SITE_KEY && !existingAccount && step === 4 && (
                  <div className="field-group full">
                    <Turnstile
                      siteKey={TURNSTILE_SITE_KEY}
                      resetSignal={captchaReset}
                      onToken={token => { setCaptchaToken(token); if (token) setErrors(prev => ({ ...prev, captcha: '' })); }}
                    />
                    {errors.captcha && <div className="field-error">Please complete the "I'm human" check.</div>}
                  </div>
                )}
              </div>

              <div className="kr-nav">
                {step > firstStep ? (
                  <button type="button" className="hero-btn hero-btn-tertiary" onClick={prevStep}>
                    <span aria-hidden="true">&larr;</span> Back
                  </button>
                ) : (
                  <Link to="/" className="hero-btn hero-btn-tertiary">Cancel</Link>
                )}
                <span className="kr-step-hint">Step {step} of {totalSteps}</span>
                {step < totalSteps ? (
                  <button type="button" className="hero-btn hero-btn-primary" id="reg-next" onClick={nextStep}>
                    Next <span aria-hidden="true">&rarr;</span>
                  </button>
                ) : (
                  <button type="button" className="hero-btn hero-btn-primary" id="reg-submit" onClick={handleSubmit}>
                    Complete registration
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        <p className="kr-help">
          Questions or trouble registering? Email <a href="mailto:acmkeanchapter@kean.edu">acmkeanchapter@kean.edu</a>
        </p>
      </main>
    </div>
  );
}
