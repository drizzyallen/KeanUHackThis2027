import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { SCHOOLS, MAJORS } from '../utils/data';
import {
  TRACK_OPTIONS, TEAM_NAME_MAX_LENGTH, TEAM_CODE_PATTERN, RESUME_ACCEPT, DISCORD_URL, resumeFileError,
} from '../utils/registrationOptions';

type TeamResult =
  | { outcome: 'created'; teamName: string; teamCode: string }
  | { outcome: 'joined'; teamName: string }
  | { outcome: 'full'; teamName?: string }
  | { outcome: 'invalid' }
  | { outcome: 'error' };

import { BACKEND_URL } from "../config";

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
    track: '', tshirt: 'M',
    dietary: { none: true, vegetarian: false, vegan: false, halal: false, kosher: false, glutenFree: false, nutAllergy: false, other: false },
    dietaryOtherText: '',
    hearAbout: '', notes: '', photoConsent: false
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [submitErrorMessage, setSubmitErrorMessage] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeUploadFailed, setResumeUploadFailed] = useState(false);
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
      gsap.fromTo(".reg-hero-inner", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.9, ease: "power3.out", delay: 0.1 });
      gsap.fromTo(".reg-form-card", { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.8, ease: "power3.out", delay: 0.25 });
      gsap.fromTo(".reg-sidebar", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.8, ease: "power3.out", delay: 0.4 });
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
      if (!formData.track) errs.track = "Pick a track";
    } else if (s === 4) {
      if (!formData.photoConsent) errs.photoConsent = "Required";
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
        intended_track: formData.track,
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
    setLoading(false);
    setSuccess(true);
    
    setTimeout(() => {
      gsap.fromTo("#submit-success", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" });
    }, 50);
  };

  return (
    <div className="page-wrap">
      <nav className="site-nav-reg" id="site-nav">
        <Link to="/" className="nav-logo">
          <img src="/uploads/hackathon_logo2026.png" alt="KeanUHackThis logo" />
          <span className="nav-logo-text">KeanUHackThis</span>
        </Link>
        <Link to="/" className="nav-back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
          Back to site
        </Link>
      </nav>

      <section className="reg-hero">
        <div className="reg-hero-bg"></div>
        <div className="reg-hero-bg-grid"></div>
        <div className="reg-hero-inner">
          <p className="reg-eyebrow">Spring 2027 Application</p>
          <h1 className="reg-title">Secure<br/>your spot.</h1>
          <p className="reg-sub">
            Join 400+ builders for 48 hours of uninterrupted shipping at Kean University.
            Spots are limited. No application fee. No prior experience required.
          </p>
          <div className="reg-badges">
            <span className="reg-badge">Registration Open</span>
            <span className="reg-badge">Closes in 14 days</span>
          </div>
        </div>
      </section>

      <div className="reg-body">
        <div className="reg-layout">
          <div className="reg-main-col">
            <div className="reg-form-card">
              {!success && !loading && (
                <div className="reg-steps">
                  {[1, 2, 3, 4].map(s => (
                    <div key={s} className={`reg-step ${step === s ? 'active' : ''} ${step > s ? 'done' : ''}`} onClick={() => {
                      if (s < firstStep) return;
                      if (s < step || (s === step + 1 && validateStep(step))) setStep(s);
                    }} style={{ cursor: s >= firstStep && (s <= step || s === step + 1) ? 'pointer' : 'default' }}>
                      <div className="reg-step-num">{step > s ? '✓' : s}</div>
                      <span className="reg-step-label">
                        {s === 1 && 'Account'}
                        {s === 2 && 'Profile'}
                        {s === 3 && 'Team'}
                        {s === 4 && 'Details'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {!success && !loading && existingAccount && (
                <div style={{ marginBottom: '24px', padding: '12px 16px', background: 'rgba(48, 96, 200, 0.1)', border: '1px solid rgba(92, 141, 232, 0.35)', borderRadius: '8px', fontSize: '13px', color: 'var(--badge-lt)' }}>
                  Registering as <strong>{existingAccount.email}</strong>. Your account is already set up, so just fill in the rest.
                </div>
              )}

              {!success && !loading && !existingAccount && (
                <div style={{ marginBottom: '24px', padding: '12px 16px', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ fontSize: '13px', color: 'var(--warn)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                    <span>Already have an account?</span>
                  </div>
                  <Link to="/?login=1" style={{ fontSize: '12px', fontWeight: 700, padding: '6px 12px', background: 'var(--warn)', color: '#000', borderRadius: '6px', textDecoration: 'none' }}>Or log in &rarr;</Link>
                </div>
              )}

              {loading && (
                <div id="submit-loading" style={{ display: 'flex' }}>
                  <div className="spinner"></div>
                  <div>
                    <h3>Securing your spot...</h3>
                    <p style={{ color: 'var(--dim)', fontSize: '14px', marginTop: '4px' }}>Encrypting credentials &amp; registering</p>
                    {slowServer && (
                      <p style={{ color: 'var(--warn)', fontSize: '13px', marginTop: '8px' }}>
                        Still working. The server may be waking up, which can take up to a minute. Please don't refresh.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {success && (
                <div id="submit-success" style={{ display: 'flex' }}>
                  <div className="success-icon">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                  </div>
                  <p className="thanks-eyebrow">Thank you for registering</p>
                  <h3 className="success-title">Welcome to KeanUHackThis!</h3>

                  {teamResult?.outcome === 'created' && (
                    <div className="thanks-team">
                      <span className="thanks-team-label">Your team</span>
                      <span className="thanks-team-name">{teamResult.teamName}</span>
                      <span className="thanks-team-label">Team code</span>
                      <div className="thanks-code-row">
                        <span className="thanks-code">{teamResult.teamCode}</span>
                        <button type="button" className="thanks-copy" onClick={() => copyTeamCode(teamResult.teamCode)}>
                          {codeCopied ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                      <span className="thanks-hint">Share this code with up to 3 teammates. Codes are case-sensitive.</span>
                    </div>
                  )}

                  {teamResult?.outcome === 'joined' && (
                    <div className="thanks-team">
                      <span className="thanks-team-name">You've joined {teamResult.teamName}</span>
                    </div>
                  )}

                  {teamResult?.outcome === 'invalid' && (
                    <div className="thanks-team thanks-warning">
                      Team doesn't exist or code is invalid, registration is done and you are default back to solo as a team status
                    </div>
                  )}

                  {teamResult?.outcome === 'full' && (
                    <div className="thanks-team thanks-warning">
                      {teamResult.teamName || 'That team'} is already full (4/4), registration is done and you are default back to solo as a team status
                    </div>
                  )}

                  {teamResult?.outcome === 'error' && (
                    <div className="thanks-team thanks-warning">
                      Registration is done, but your team couldn't be set up, so you are solo for now. You can create or join a team from your dashboard.
                    </div>
                  )}

                  {resumeUploadFailed && (
                    <p className="thanks-hint" style={{ color: 'var(--warn)' }}>
                      Your resume couldn't be uploaded. You can add it from your dashboard.
                    </p>
                  )}

                  <a className="thanks-discord" href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
                    Join our Discord &rarr;
                  </a>

                  <div style={{ marginTop: '12px', display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
                    <Link to="/" className="btn-back">Back to Home</Link>
                    <Link to="/dashboard" className="btn-submit" id="go-dashboard-btn" style={{ display: 'inline-flex' }}>Go to Dashboard &rarr;</Link>
                  </div>
                </div>
              )}

              {submitError && !loading && !success && (
                <div id="submit-error" style={{ display: 'block' }}>
                  <strong>Error saving registration.</strong> {submitErrorMessage || "Please try again or contact support if the issue persists."}
                </div>
              )}

              {!loading && !success && (
                <>
                  <div className={`reg-panel ${step === 1 ? 'active' : ''}`} id="panel-1">
                    <div>
                      <div className="panel-section-title">01 &mdash; Account Setup</div>
                      <p style={{ fontSize: '13px', color: 'var(--dim)', marginTop: '8px' }}>
                        This will be used to log into the hacker dashboard and claim your prizes. Use an email you check frequently.
                      </p>
                    </div>
                    
                    <div className="field-group full">
                      <label htmlFor="email">Email Address <span className="req">*</span></label>
                      <input type="email" id="email" value={formData.email} onChange={handleChange} className={errors.email ? 'error' : ''} placeholder="you@university.edu" />
                      {errors.email && <div className="field-error show">{errors.email}</div>}
                    </div>

                    <div className="field-row">
                      <div className="field-group">
                        <label htmlFor="firstName">First Name <span className="req">*</span></label>
                        <input type="text" id="firstName" value={formData.firstName} onChange={handleChange} className={errors.firstName ? 'error' : ''} placeholder="Grace" />
                        {errors.firstName && <div className="field-error show">{errors.firstName}</div>}
                      </div>
                      <div className="field-group">
                        <label htmlFor="lastName">Last Name <span className="req">*</span></label>
                        <input type="text" id="lastName" value={formData.lastName} onChange={handleChange} className={errors.lastName ? 'error' : ''} placeholder="Hopper" />
                        {errors.lastName && <div className="field-error show">{errors.lastName}</div>}
                      </div>
                    </div>

                    <div className="field-row">
                      <div className="field-group">
                        <label htmlFor="password">Password <span className="req">*</span></label>
                        <div className="password-input-wrap">
                          <input type={showPassword ? "text" : "password"} id="password" value={formData.password} onChange={handleChange} className={errors.password ? 'error' : ''} placeholder="&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;" />
                          <button type="button" className="password-toggle" onClick={() => setShowPassword(prev => !prev)}>
                            {showPassword ? "Hide" : "Show"}
                          </button>
                        </div>
                        {errors.password && <div className="field-error show">{errors.password}</div>}
                      </div>
                      <div className="field-group">
                        <label htmlFor="confirmPassword">Confirm Password <span className="req">*</span></label>
                        <div className="password-input-wrap">
                          <input type={showConfirmPassword ? "text" : "password"} id="confirmPassword" value={formData.confirmPassword} onChange={handleChange} className={errors.confirmPassword ? 'error' : ''} placeholder="&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;" />
                          <button type="button" className="password-toggle" onClick={() => setShowConfirmPassword(prev => !prev)}>
                            {showConfirmPassword ? "Hide" : "Show"}
                          </button>
                        </div>
                        {errors.confirmPassword && <div className="field-error show">{errors.confirmPassword}</div>}
                      </div>
                    </div>
                  </div>

                  <div className={`reg-panel ${step === 2 ? 'active' : ''}`} id="panel-2">
                    <div>
                      <div className="panel-section-title">02 &mdash; Hacker Profile</div>
                      <p style={{ fontSize: '13px', color: 'var(--dim)', marginTop: '8px' }}>
                        Tell us a bit about who you are. This helps us tailor the workshops and mentorship.
                      </p>
                    </div>

                    <div className="field-row">
                      <div className="field-group">
                        <label htmlFor="phone">Phone Number <span className="req">*</span></label>
                        <input type="tel" id="phone" value={formData.phone} onChange={handleChange} className={errors.phone ? 'error' : ''} placeholder="(555) 123-4567" />
                        {errors.phone && <div className="field-error show">{errors.phone}</div>}
                      </div>
                      <div className="field-group">
                        <label htmlFor="age">Age <span className="req">*</span></label>
                        <input type="number" id="age" value={formData.age} onChange={handleChange} className={errors.age ? 'error' : ''} placeholder="18" min="18" max="99" />
                        {errors.age && <div className="field-error show">{errors.age}</div>}
                      </div>
                    </div>

                    <div className="field-row">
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

                    <div className="field-row">
                      <div className="field-group field-autocomplete" ref={schoolWrapRef}>
                        <label htmlFor="school">University / School <span className="req">*</span></label>
                        <input type="text" id="school" value={formData.school} onChange={handleSchoolChange} className={errors.school ? 'error' : ''} placeholder="Search university..." autoComplete="off" />
                        {errors.school && <div className="field-error show">{errors.school}</div>}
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
                        <input type="text" id="major" value={formData.major} onChange={handleMajorChange} className={errors.major ? 'error' : ''} placeholder="Search major..." autoComplete="off" />
                        {errors.major && <div className="field-error show">{errors.major}</div>}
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
                    </div>

                    <div className="field-row">
                      <div className="field-group">
                        <label htmlFor="year">Year of Study</label>
                        <select id="year" value={formData.year} onChange={handleChange}>
                          <option value="Freshman">Freshman</option>
                          <option value="Sophomore">Sophomore</option>
                          <option value="Junior">Junior</option>
                          <option value="Senior">Senior</option>
                          <option value="Graduate">Graduate</option>
                        </select>
                      </div>
                      <div className="field-group">
                        <label htmlFor="level">Level of Study</label>
                        <select id="level" value={formData.level} onChange={handleChange}>
                          <option value="Undergraduate">Undergraduate</option>
                          <option value="Graduate">Graduate</option>
                          <option value="Bootcamp/Other">Bootcamp / Other</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className={`reg-panel ${step === 3 ? 'active' : ''}`} id="panel-3">
                    <div>
                      <div className="panel-section-title">03 &mdash; Team &amp; Track</div>
                      <p style={{ fontSize: '13px', color: 'var(--dim)', marginTop: '8px' }}>
                        Teams can have up to 4 members. You can fly solo, bring friends, or find a team at the event.
                      </p>
                    </div>

                    <div className="field-group full">
                      <label htmlFor="teamStatus">Team Status <span className="req">*</span></label>
                      <select id="teamStatus" value={formData.teamStatus} onChange={handleChange}>
                        <option value="Solo">Solo (No team yet)</option>
                        <option value="Find at event">I want to find a team at the event</option>
                        <option value="Create a Team">Create a Team</option>
                        <option value="Join a Team">Join an Existing Team</option>
                      </select>
                    </div>

                    {formData.teamStatus === 'Create a Team' && (
                      <div className="team-fields visible">
                        <div className="field-group">
                          <label htmlFor="teamName">Team Name <span className="req">*</span></label>
                          <input type="text" id="teamName" value={formData.teamName} onChange={handleChange} className={errors.teamName ? 'error' : ''} placeholder="e.g. The Debuggers" maxLength={TEAM_NAME_MAX_LENGTH} />
                          {errors.teamName && <div className="field-error show">{errors.teamName}</div>}
                          <div className="field-hint">You'll be member #1. After you submit, you'll get a 6-character team code to share with up to 3 teammates.</div>
                        </div>
                      </div>
                    )}

                    {formData.teamStatus === 'Join a Team' && (
                      <div className="team-fields visible">
                        <div className="field-group">
                          <label htmlFor="teamCode">Team Code <span className="req">*</span></label>
                          <input
                            type="text"
                            id="teamCode"
                            value={formData.teamCode}
                            onChange={handleChange}
                            className={errors.teamCode ? 'error' : ''}
                            placeholder="e.g. aB3dE9"
                            maxLength={6}
                            autoComplete="off"
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                            style={{ fontFamily: '"JetBrains Mono", monospace', letterSpacing: '0.15em' }}
                          />
                          {errors.teamCode && <div className="field-error show">{errors.teamCode}</div>}
                          <div className="field-hint">Ask your team creator for their code. It's case-sensitive.</div>
                        </div>
                      </div>
                    )}

                    <div className="field-group full" style={{ marginTop: '16px' }}>
                      <label htmlFor="track">Intended Track <span className="req">*</span></label>
                      <select id="track" value={formData.track} onChange={handleChange} className={errors.track ? 'error' : ''}>
                        <option value="">Select a track...</option>
                        {TRACK_OPTIONS.map(t => (
                          <option key={t.value} value={t.value}>{t.label}</option>
                        ))}
                      </select>
                      {errors.track && <div className="field-error show">{errors.track}</div>}
                    </div>
                  </div>

                  <div className={`reg-panel ${step === 4 ? 'active' : ''}`} id="panel-4">
                    <div>
                      <div className="panel-section-title">04 &mdash; Final Details</div>
                    </div>

                    <div className="field-group full">
                      <label htmlFor="tshirt">T-Shirt Size</label>
                      <select id="tshirt" value={formData.tshirt} onChange={handleChange}>
                        <option value="S">Small (S)</option>
                        <option value="M">Medium (M)</option>
                        <option value="L">Large (L)</option>
                        <option value="XL">X-Large (XL)</option>
                        <option value="XXL">XX-Large (XXL)</option>
                      </select>
                    </div>

                    <div className="field-group full">
                      <label>Dietary Restrictions</label>
                      <div className="dietary-grid">
                        <label className="diet-check">
                          <input type="checkbox" checked={formData.dietary.none} onChange={() => handleDietaryChange('none')} />
                          None
                        </label>
                        <label className="diet-check">
                          <input type="checkbox" checked={formData.dietary.vegetarian} onChange={() => handleDietaryChange('vegetarian')} />
                          Vegetarian
                        </label>
                        <label className="diet-check">
                          <input type="checkbox" checked={formData.dietary.vegan} onChange={() => handleDietaryChange('vegan')} />
                          Vegan
                        </label>
                        <label className="diet-check">
                          <input type="checkbox" checked={formData.dietary.halal} onChange={() => handleDietaryChange('halal')} />
                          Halal
                        </label>
                        <label className="diet-check">
                          <input type="checkbox" checked={formData.dietary.kosher} onChange={() => handleDietaryChange('kosher')} />
                          Kosher
                        </label>
                        <label className="diet-check">
                          <input type="checkbox" checked={formData.dietary.glutenFree} onChange={() => handleDietaryChange('glutenFree')} />
                          Gluten-Free
                        </label>
                        <label className="diet-check">
                          <input type="checkbox" checked={formData.dietary.nutAllergy} onChange={() => handleDietaryChange('nutAllergy')} />
                          Nut Allergy
                        </label>
                        <label className="diet-check">
                          <input type="checkbox" checked={formData.dietary.other} onChange={() => handleDietaryChange('other')} />
                          Other
                        </label>
                      </div>
                      {formData.dietary.other && (
                        <div className="dietary-other-wrap visible">
                          <input type="text" id="dietaryOtherText" value={formData.dietaryOtherText} onChange={handleChange} placeholder="Please specify..." />
                        </div>
                      )}
                    </div>

                    <div className="field-group full">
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
                      <label htmlFor="resume">Resume <span style={{ color: 'var(--dim)', fontWeight: 500 }}>(optional)</span></label>
                      <input
                        ref={resumeInputRef}
                        type="file"
                        id="resume"
                        accept={RESUME_ACCEPT}
                        onChange={handleResumeChange}
                        className={errors.resume ? 'error' : ''}
                      />
                      {resumeFile && (
                        <div className="field-hint" style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                          <span>Selected: {resumeFile.name}</span>
                          <button type="button" className="password-toggle" style={{ position: 'static', transform: 'none' }} onClick={clearResume}>Remove</button>
                        </div>
                      )}
                      {errors.resume && <div className="field-error show">{errors.resume}</div>}
                      <div className="field-hint">Image of your resume (PNG, JPG, WEBP, HEIC...), max 5 MB.</div>
                    </div>

                    <div className="field-group full">
                      <label htmlFor="notes">Anything else we should know?</label>
                      <textarea id="notes" value={formData.notes} onChange={handleChange} placeholder="Accommodations, special hardware requests, etc."></textarea>
                    </div>

                    <div className="checkbox-group" style={errors.photoConsent ? { borderColor: 'var(--error)' } : {}} onClick={() => setFormData(prev => ({ ...prev, photoConsent: !prev.photoConsent }))}>
                      <input type="checkbox" id="photoConsent" checked={formData.photoConsent} readOnly />
                      <div className="checkbox-label">
                        I agree to the <a href="#">Terms &amp; Conditions</a> and understand that photos/videos may be taken during the event for promotional purposes. <span className="req">*</span>
                      </div>
                    </div>
                  </div>

                  <div className="reg-nav">
                    {step > firstStep ? (
                      <button className="btn-back" onClick={prevStep}>&larr; Back</button>
                    ) : (
                      <Link to="/" className="btn-back">&larr; Cancel</Link>
                    )}
                    
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                      <span className="step-hint">Step {step} of {totalSteps}</span>
                      {step < totalSteps ? (
                        <button className="btn-next" onClick={nextStep}>Next &rarr;</button>
                      ) : (
                        <button className="btn-submit" onClick={handleSubmit}>Complete Registration</button>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="reg-sidebar">
            <div className="sidebar-card">
              <div className="sidebar-head">Quick Info</div>
              <div className="sidebar-item">
                <span className="sidebar-item-icon">&#128197;</span>
                <div><strong>When is it?</strong><br/>Spring 2027 (Date TBD)<br/>Check-in starts Friday @ 5 PM</div>
              </div>
              <div className="sidebar-item">
                <span className="sidebar-item-icon">&#128205;</span>
                <div><strong>Where is it?</strong><br/>STEM Building<br/>Kean University, NJ</div>
              </div>
              <div className="sidebar-item">
                <span className="sidebar-item-icon">&#128176;</span>
                <div><strong>Cost?</strong><br/>100% Free.<br/>Food and swag included.</div>
              </div>
            </div>
            <div className="sidebar-card">
              <div className="sidebar-head">Need Help?</div>
              <p style={{ fontSize: '13px', lineHeight: 1.5, color: 'var(--dim)' }}>
                Having trouble registering or have questions about the event? Shoot us an email and we'll get back to you ASAP.
              </p>
              <a href="mailto:acmkeanchapter@kean.edu" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--badge-lt)' }}>acmkeanchapter@kean.edu &rarr;</a>
            </div>
          </div>
        </div>
      </div>

      <footer className="reg-footer">
        <span className="reg-footer-copy">&copy; 2027 KeanUHackThis</span>
        <div style={{ display: 'flex', gap: '24px' }}>
          <a href="#">Privacy Policy</a>
          <a href="#">Code of Conduct</a>
        </div>
      </footer>
    </div>
  );
}
