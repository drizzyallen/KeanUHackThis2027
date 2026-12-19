const { supabaseAdmin } = require('../config/supabase');
const { getUserFromRequest } = require('../utils/auth');
const { getUserTeam } = require('../services/teamService');
const { sendError } = require('../utils/errors');

async function getCurrentUser(req, res) {
  const { user, error: authError } = await getUserFromRequest(req);

  if (authError) {
    return res.status(401).json({ success: false, error: authError });
  }

  const { data: profile, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('first_name, last_name')
    .eq('user_id', user.id)
    .single();

  if (profileError) {
    return sendError(res, profileError, 'Profile could not be loaded.', 500);
  }

  const { data: registration, error: registrationError } = await supabaseAdmin
    .from('registrations')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (registrationError) {
    return sendError(res, registrationError, 'Registration could not be loaded.', 500);
  }

  let team = null;
  try {
    team = await getUserTeam(user.id);
  } catch (teamError) {
    return sendError(res, teamError, 'Team could not be loaded.', 500);
  }

  return res.json({
    success: true,
    user: {
      id: user.id,
      email: user.email,
      firstName: profile.first_name,
      lastName: profile.last_name,
    },
    registration,
    team,
  });
}

module.exports = {
  getCurrentUser,
};
