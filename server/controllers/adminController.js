// Committee dashboard (/admin on the website).
//
// Access is limited to the emails in ADMIN_EMAILS (Render -> Environment),
// comma-separated, e.g.  ADMIN_EMAILS=alice@kean.edu,bob@kean.edu
// Empty or missing = nobody is an admin. Removing an email revokes access on
// the next request.
//
// Admins log in with a normal Supabase account. It does NOT need a
// registration, so committee members don't count as registrants or take
// t-shirt spots. Create their account in Supabase -> Authentication -> Users
// -> Add user (with a password, "Auto Confirm User" on).

const { supabaseAuth, supabaseAdmin } = require('../config/supabase');
const { getUserFromRequest } = require('../utils/auth');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_ALLOWED = 'This account is not on the committee list.';

function adminEmails() {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(email => email.trim().toLowerCase())
    .filter(Boolean);
}

function isAdminEmail(email) {
  return Boolean(email) && adminEmails().includes(String(email).trim().toLowerCase());
}

function noStore(res) {
  res.set('Cache-Control', 'no-store');
}

// Middleware: valid login AND on the admin list.
async function requireAdmin(req, res, next) {
  noStore(res);
  const { user, error } = await getUserFromRequest(req);
  if (error) return res.status(401).json({ success: false, error: 'Please log in again.' });
  if (!isAdminEmail(user.email)) return res.status(403).json({ success: false, error: NOT_ALLOWED });
  req.adminUser = user;
  return next();
}

// POST /api/admin/login  { email, password }
// Non-admins never get a token from this endpoint.
async function adminLogin(req, res) {
  noStore(res);
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) {
    return res.status(400).json({ success: false, error: 'Email and password are required.' });
  }

  const { data, error } = await supabaseAuth.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    return res.status(401).json({ success: false, error: 'Wrong email or password.' });
  }
  if (!isAdminEmail(data.user.email)) {
    return res.status(403).json({ success: false, error: NOT_ALLOWED });
  }

  return res.json({
    success: true,
    token: data.session.access_token,
    expiresAt: data.session.expires_at ? data.session.expires_at * 1000 : Date.now() + 60 * 60 * 1000,
    email: data.user.email,
  });
}

async function selectAll(table, columns, order) {
  let query = supabaseAdmin.from(table).select(columns);
  if (order) query = query.order(order, { ascending: true });
  const { data, error } = await query.range(0, 9999);
  if (error) throw error;
  return data || [];
}

// GET /api/admin/overview — everything the committee page shows.
async function getOverview(req, res) {
  try {
    const [registrations, profiles, teams, members] = await Promise.all([
      selectAll('registrations', '*', 'created_at'),
      selectAll('profiles', 'user_id, email, first_name, last_name'),
      selectAll('teams', 'id, team_name, team_code, creator_id, created_at', 'created_at'),
      selectAll('team_members', 'team_id, user_id, joined_at', 'joined_at'),
    ]);

    const profileById = new Map(profiles.map(p => [p.user_id, p]));
    const teamById = new Map(teams.map(t => [t.id, t]));
    const teamIdByUser = new Map(members.map(m => [m.user_id, m.team_id]));
    const name = id => {
      const p = profileById.get(id);
      return p ? `${p.first_name || ''} ${p.last_name || ''}`.trim() : 'Unknown';
    };

    const registrants = registrations.map((r, i) => {
      const p = profileById.get(r.user_id) || {};
      const team = teamById.get(teamIdByUser.get(r.user_id));
      return {
        order: i + 1,
        userId: r.user_id,
        firstName: p.first_name || '',
        lastName: p.last_name || '',
        email: p.email || '',
        phone: r.phone,
        age: r.age,
        gender: r.gender,
        school: r.college_university,
        major: r.major,
        year: r.year_of_study,
        level: r.level_of_study,
        teamStatus: r.team_status,
        teamName: team?.team_name || '',
        teamRole: team ? (team.creator_id === r.user_id ? 'Creator' : 'Member') : '',
        tshirt: r.tshirt_size,
        dietary: r.dietary_restrictions,
        referral: r.referral_source,
        notes: r.additional_info,
        hasResume: Boolean(r.resume_path),
        registeredAt: r.created_at,
      };
    });

    const teamList = teams.map(t => {
      const ids = members.filter(m => m.team_id === t.id).map(m => m.user_id);
      const ordered = [t.creator_id, ...ids.filter(id => id !== t.creator_id)].filter(id => ids.includes(id));
      return {
        id: t.id,
        name: t.team_name,
        code: t.team_code,
        createdAt: t.created_at,
        members: ordered.map(id => ({
          userId: id,
          name: name(id),
          email: profileById.get(id)?.email || '',
          isCreator: id === t.creator_id,
        })),
      };
    });

    return res.json({
      success: true,
      generatedAt: new Date().toISOString(),
      registrants,
      teams: teamList,
    });
  } catch (error) {
    console.error('[admin] overview failed:', error.message);
    return res.status(500).json({ success: false, error: 'Could not load the data. Try again in a moment.' });
  }
}

// GET /api/admin/resume/:userId — 60-second download link.
async function getResume(req, res) {
  const { userId } = req.params;
  if (!UUID.test(userId || '')) return res.status(400).json({ success: false, error: 'Bad id.' });

  try {
    const { data: registration, error } = await supabaseAdmin
      .from('registrations')
      .select('resume_path')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!registration?.resume_path) return res.status(404).json({ success: false, error: 'No resume on file.' });

    const { data, error: signError } = await supabaseAdmin.storage
      .from('resumes')
      .createSignedUrl(registration.resume_path, 60);
    if (signError) throw signError;

    return res.json({ success: true, url: data.signedUrl });
  } catch (error) {
    console.error('[admin] resume link failed:', error.message);
    return res.status(500).json({ success: false, error: 'Could not open the resume.' });
  }
}

module.exports = {
  adminLogin,
  getOverview,
  getResume,
  requireAdmin,
};
