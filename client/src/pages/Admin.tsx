import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BACKEND_URL } from '../config';
import './LightPages.css';
import './Register.css';
import './Admin.css';

// Committee dashboard. The server decides who is allowed (ADMIN_EMAILS);
// this page only shows what the server sends back.

type Registrant = {
  order: number;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  age: number | null;
  gender: string | null;
  school: string;
  major: string;
  year: string | null;
  level: string | null;
  teamStatus: string;
  teamName: string;
  teamRole: string;
  tshirt: string;
  dietary: string | null;
  referral: string | null;
  notes: string | null;
  hasResume: boolean;
  registeredAt: string;
};

type Team = {
  id: number;
  name: string;
  code: string;
  createdAt: string;
  members: { userId: string; name: string; email: string; isCreator: boolean }[];
};

type AdminSession = { token: string; expiresAt: number; email: string };

const SESSION_KEY = 'kuh_admin';
const REFRESH_MS = 15000;
const SHIRT_LIMIT = 100;
const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

function loadSession(): AdminSession | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    return s && s.token && s.expiresAt > Date.now() ? s : null;
  } catch {
    return null;
  }
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function fullName(r: Registrant) {
  return `${r.firstName} ${r.lastName}`.trim() || 'Unknown';
}

function teamLabel(r: Registrant) {
  if (r.teamName) return `${r.teamName}${r.teamRole === 'Creator' ? ' (creator)' : ''}`;
  return r.teamStatus;
}

// CSV cells are quoted, and cells that start with = + - @ get a leading '
// so spreadsheet apps never run them as formulas.
function csvCell(value: unknown) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(rows: Registrant[]) {
  const header = ['#', 'First name', 'Last name', 'Email', 'Phone', 'Age', 'Gender', 'School', 'Major', 'Year', 'Level',
    'Team status', 'Team', 'Team role', 'T-shirt', 'Dietary', 'Heard about us', 'Notes', 'Resume', 'Registered (ET)'];
  const lines = rows.map(r => [r.order, r.firstName, r.lastName, r.email, r.phone, r.age, r.gender, r.school, r.major,
    r.year, r.level, r.teamStatus, r.teamName, r.teamRole, r.tshirt, r.dietary, r.referral, r.notes,
    r.hasResume ? 'Yes' : 'No', formatTime(r.registeredAt)].map(csvCell).join(','));
  const blob = new Blob([[header.map(csvCell).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `keanuhackthis-registrants-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Admin() {
  const [session, setSession] = useState<AdminSession | null>(loadSession);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [registrants, setRegistrants] = useState<Registrant[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const knownIds = useRef<Set<string> | null>(null);

  const [tab, setTab] = useState<'people' | 'teams'>('people');
  const [search, setSearch] = useState('');

  // Keep this page out of search engines.
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    const oldTitle = document.title;
    document.title = 'Committee · KeanUHackThis 2027';
    return () => { meta.remove(); document.title = oldTitle; };
  }, []);

  const logOut = useCallback((message = '') => {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setRegistrants([]);
    setTeams([]);
    setLoaded(false);
    knownIds.current = null;
    setLoginError(message);
  }, []);

  const load = useCallback(async () => {
    if (!session) return;
    if (session.expiresAt <= Date.now()) { logOut('Your session expired. Please log in again.'); return; }
    try {
      const res = await fetch(`${BACKEND_URL}/admin/overview`, { headers: { Authorization: `Bearer ${session.token}` } });
      const data = await res.json();
      if (res.status === 401) { logOut('Your session expired. Please log in again.'); return; }
      if (!data.success) { setLoadError(data.error || 'Could not load the data.'); return; }

      const ids = new Set<string>(data.registrants.map((r: Registrant) => r.userId));
      if (knownIds.current) {
        const fresh = new Set([...ids].filter(id => !knownIds.current!.has(id)));
        if (fresh.size) setNewIds(fresh);
      }
      knownIds.current = ids;
      setRegistrants(data.registrants);
      setTeams(data.teams);
      setLoaded(true);
      setLoadError('');
      setUpdatedAt(Date.now());
    } catch {
      setLoadError('Could not reach the server. Retrying…');
    }
  }, [session, logOut]);

  // Load now, then every 15 s while the tab is visible.
  useEffect(() => {
    if (!session) return;
    const first = setTimeout(load, 0);
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearTimeout(first); clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [session, load]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!newIds.size) return;
    const t = setTimeout(() => setNewIds(new Set()), 10000);
    return () => clearTimeout(t);
  }, [newIds]);

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoggingIn(true);
    setLoginError('');
    try {
      const res = await fetch(`${BACKEND_URL}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      const data = await res.json();
      if (!data.success) {
        setLoginError(data.error || 'Login failed.');
      } else {
        const next = { token: data.token, expiresAt: data.expiresAt, email: data.email };
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
        setPassword('');
        setSession(next);
      }
    } catch {
      setLoginError('Could not reach the server.');
    }
    setLoggingIn(false);
  };

  const openResume = async (userId: string) => {
    if (!session) return;
    const win = window.open('', '_blank');
    try {
      const res = await fetch(`${BACKEND_URL}/admin/resume/${userId}`, { headers: { Authorization: `Bearer ${session.token}` } });
      const data = await res.json();
      if (data.success && win) { win.opener = null; win.location.href = data.url; return; }
      win?.close();
      alert(data.error || 'Could not open the resume.');
    } catch {
      win?.close();
      alert('Could not reach the server.');
    }
  };

  const q = search.trim().toLowerCase();
  const people = useMemo(() => (q
    ? registrants.filter(r => [fullName(r), r.email, r.phone, r.school, r.major, r.teamName, r.teamStatus]
      .some(v => String(v || '').toLowerCase().includes(q)))
    : registrants), [registrants, q]);
  const teamRows = useMemo(() => (q
    ? teams.filter(t => [t.name, t.code, ...t.members.map(m => m.name)].some(v => v.toLowerCase().includes(q)))
    : teams), [teams, q]);

  const sizeCounts = SIZES.map(s => `${s} ${registrants.filter(r => r.tshirt === s).length}`).join(' · ');
  const resumeCount = registrants.filter(r => r.hasResume).length;
  const secondsAgo = updatedAt ? Math.max(0, Math.round((now - updatedAt) / 1000)) : null;

  if (!session) {
    return (
      <div className="kp-page kr">
        <header className="kp-topbar">
          <Link to="/" className="hero-btn hero-btn-secondary kp-btn-sm">
            <span aria-hidden="true">&larr;</span> Back to site
          </Link>
        </header>
        <main className="kp-main kp-main-center">
          <section>
            <p className="kp-kicker">KeanUHackThis 2027 · Committee</p>
            <h1 className="kp-title"><span>Committee</span> <strong>log in</strong></h1>
          </section>
          <form className="kp-card kr-card" onSubmit={handleLogin} noValidate>
            <p className="kp-text kp-muted">For organizers only. Your email must be on the committee list.</p>
            <div className="field-group">
              <label htmlFor="admin-email">Email</label>
              <input id="admin-email" type="email" value={email} autoComplete="username" autoFocus
                onChange={e => { setEmail(e.target.value); setLoginError(''); }} />
            </div>
            <div className="field-group">
              <label htmlFor="admin-password">Password</label>
              <input id="admin-password" type="password" value={password} autoComplete="current-password"
                onChange={e => { setPassword(e.target.value); setLoginError(''); }} />
            </div>
            {loginError && <div className="kp-notice is-danger" role="alert">{loginError}</div>}
            <div className="kp-actions">
              <button type="submit" className="hero-btn hero-btn-primary" disabled={loggingIn || !email || !password}>
                {loggingIn ? 'Checking…' : 'Log in'}
              </button>
            </div>
          </form>
        </main>
      </div>
    );
  }

  return (
    <div className="kp-page kr ka">
      <header className="kp-topbar ka-topbar">
        <span className="ka-who">Signed in as <strong>{session.email}</strong></span>
        <button type="button" className="hero-btn hero-btn-secondary kp-btn-sm" onClick={() => logOut()}>Log out</button>
      </header>

      <main className="ka-main">
        <section className="ka-head">
          <div>
            <p className="kp-kicker">KeanUHackThis 2027 · Committee</p>
            <h1 className="kp-title"><span>Committee</span> <strong>dashboard</strong></h1>
          </div>
          <div className="ka-live" role="status">
            <span className={`ka-dot ${loadError ? 'is-off' : ''}`} aria-hidden="true" />
            {loadError
              ? loadError
              : secondsAgo === null ? 'Loading…' : `Live · updated ${secondsAgo}s ago`}
            <button type="button" className="kp-link-btn" onClick={load}>Refresh now</button>
          </div>
        </section>

        <section className="ka-stats" aria-label="Summary">
          <div className="ka-stat"><span>Registered</span><strong>{registrants.length}</strong></div>
          <div className="ka-stat"><span>Teams</span><strong>{teams.length}</strong></div>
          <div className="ka-stat"><span>Resumes</span><strong>{resumeCount}</strong></div>
          <div className="ka-stat ka-stat-wide"><span>T-shirt sizes</span><strong className="ka-sizes">{sizeCounts}</strong></div>
        </section>

        <div className="kp-card ka-card">
          <div className="ka-toolbar">
            <div className="ka-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'people'} className={tab === 'people' ? 'is-active' : ''}
                onClick={() => setTab('people')}>Registrants ({registrants.length})</button>
              <button type="button" role="tab" aria-selected={tab === 'teams'} className={tab === 'teams' ? 'is-active' : ''}
                onClick={() => setTab('teams')}>Teams ({teams.length})</button>
            </div>
            <input className="ka-search" type="search" placeholder="Search name, email, school, team…" value={search}
              onChange={e => setSearch(e.target.value)} aria-label="Search" />
            {tab === 'people' && (
              <button type="button" className="hero-btn hero-btn-tertiary kp-btn-sm" onClick={() => downloadCsv(registrants)}
                disabled={!registrants.length}>Download CSV</button>
            )}
          </div>

          {!loaded ? (
            <p className="kp-text kp-muted">Loading…</p>
          ) : tab === 'people' ? (
            <div className="ka-table-wrap">
              <table className="ka-table">
                <thead>
                  <tr>
                    <th>#</th><th>Name</th><th>Email</th><th>Phone</th><th>School</th><th>Major</th><th>Year / Level</th>
                    <th>Team</th><th>Shirt</th><th>Dietary</th><th>Age</th><th>Gender</th><th>Heard about us</th>
                    <th>Notes</th><th>Resume</th><th>Registered (ET)</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map(r => (
                    <tr key={r.userId} className={newIds.has(r.userId) ? 'is-new' : ''}>
                      <td className="ka-num">
                        {r.order}
                        {r.order <= SHIRT_LIMIT && <span className="ka-shirt" title="In the first 100 (t-shirt)">👕</span>}
                      </td>
                      <td className="ka-strong">{fullName(r)}{newIds.has(r.userId) && <span className="ka-new">NEW</span>}</td>
                      <td>{r.email}</td>
                      <td className="ka-nowrap">{r.phone}</td>
                      <td>{r.school}</td>
                      <td>{r.major}</td>
                      <td>{[r.year, r.level].filter(Boolean).join(' · ') || '—'}</td>
                      <td className="ka-teamcell">{teamLabel(r)}</td>
                      <td>{r.tshirt}</td>
                      <td>{r.dietary || '—'}</td>
                      <td>{r.age ?? '—'}</td>
                      <td>{r.gender || '—'}</td>
                      <td>{r.referral || '—'}</td>
                      <td className="ka-notes" title={r.notes || ''}>{r.notes || '—'}</td>
                      <td>
                        {r.hasResume
                          ? <button type="button" className="kp-link-btn" onClick={() => openResume(r.userId)}>Open</button>
                          : '—'}
                      </td>
                      <td className="ka-nowrap">{formatTime(r.registeredAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!people.length && <p className="kp-text kp-muted ka-empty">No one matches “{search}”.</p>}
            </div>
          ) : (
            <div className="ka-teams">
              {teamRows.map(t => (
                <article key={t.id} className="ka-team">
                  <header>
                    <h3>{t.name}</h3>
                    <span className={`ka-count ${t.members.length >= 4 ? 'is-full' : ''}`}>{t.members.length}/4</span>
                  </header>
                  <p className="ka-code">Code <code>{t.code}</code></p>
                  <ol>
                    {t.members.map(m => (
                      <li key={m.userId}>
                        <strong>{m.name}</strong>{m.isCreator && <span className="ka-role">creator</span>}
                        <span className="ka-email">{m.email}</span>
                      </li>
                    ))}
                  </ol>
                </article>
              ))}
              {!teamRows.length && <p className="kp-text kp-muted ka-empty">{search ? `No team matches “${search}”.` : 'No teams yet.'}</p>}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
