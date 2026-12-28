const { supabaseAdmin } = require('../config/supabase');
const { getUserFromRequest } = require('../utils/auth');
const { TEAM_STATUSES, TSHIRT_SIZES, TEAM_NAME_MAX_LENGTH, fieldLimitError } = require('../config/registrationOptions');
const { createTeam, getUserTeam, joinTeamByCode, leaveTeam } = require('../services/teamService');
const { sendRegistrationReceipt } = require('../services/emailService');
const { notifyCancellation, notifyRegistration } = require('../services/discordService');
const { sendError } = require('../utils/errors');

function badRequest(res, error) {
  return res.status(400).json({ success: false, error });
}

function cleanTeamName(value) {
  return String(value || '').trim();
}

function teamNameError(teamName) {
  if (!teamName) return 'Team name is required.';
  if (teamName.length > TEAM_NAME_MAX_LENGTH) return `Team name must be ${TEAM_NAME_MAX_LENGTH} characters or fewer.`;
  return null;
}

async function loadRegistration(userId) {
  const { data, error } = await supabaseAdmin
    .from('registrations')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function createRegistration(req, res) {
  const { user, error: authError } = await getUserFromRequest(req);

  if (authError) {
    return res.status(401).json({ success: false, error: authError });
  }

  const {
    phone,
    age,
    gender,
    college_university,
    major,
    year_of_study,
    level_of_study,
    team_status,
    tshirt_size,
    dietary_restrictions,
    referral_source,
    additional_info,
    terms_accepted,
    team_name,
    team_code,
  } = req.body || {};

  const limitError = fieldLimitError(req.body);
  if (limitError) return badRequest(res, limitError);

  const parsedAge = Number(age);

  if (!phone || !String(phone).trim() || !Number.isInteger(parsedAge)) {
    return badRequest(res, 'Phone and valid age are required.');
  }
  if (parsedAge < 1 || parsedAge > 120) return badRequest(res, 'Please enter a real age.');

  if (!college_university || !major || !team_status || !tshirt_size) {
    return badRequest(res, 'School, major, team status, and T-shirt size are required.');
  }

  if (!TEAM_STATUSES.includes(team_status)) return badRequest(res, 'Invalid team status.');
  if (!TSHIRT_SIZES.includes(tshirt_size)) return badRequest(res, 'Invalid T-shirt size.');
  if (terms_accepted !== true) return badRequest(res, 'Terms must be accepted.');

  const teamName = cleanTeamName(team_name);
  if (team_status === 'Create a Team') {
    const nameError = teamNameError(teamName);
    if (nameError) return badRequest(res, nameError);
  }

  // Create/Join start as 'Solo'. The team functions switch the status in the
  // same transaction that actually creates/joins the team, so if the code is
  // invalid or anything fails, the person correctly stays 'Solo'.
  const startingStatus = team_status === 'Create a Team' || team_status === 'Join a Team'
    ? 'Solo'
    : team_status;

  const { error: registrationError } = await supabaseAdmin
    .from('registrations')
    .insert({
      user_id: user.id,
      phone: String(phone).trim(),
      age: parsedAge,
      gender: gender || null,
      college_university: String(college_university).trim(),
      major: String(major).trim(),
      year_of_study: year_of_study || null,
      level_of_study: level_of_study || null,
      team_status: startingStatus,
      tshirt_size,
      dietary_restrictions: dietary_restrictions || null,
      referral_source: referral_source || null,
      additional_info: additional_info || null,
      terms_accepted,
    });

  if (registrationError) {
    if (registrationError.code === '23505') {
      return res.status(409).json({ success: false, error: 'You are already registered. Log in to view your dashboard.' });
    }
    return sendError(res, registrationError, 'Registration could not be saved. Please check your answers and try again.', 400);
  }

  // From here on the registration is saved. Team problems never undo it;
  // they are reported to the Thank You page through teamResult.
  let teamResult = null;
  let team = null;

  try {
    if (team_status === 'Create a Team') {
      const created = await createTeam(user.id, teamName);
      team = created.team;
      teamResult = { outcome: 'created', teamName: team.teamName, teamCode: team.teamCode };
    } else if (team_status === 'Join a Team') {
      const joined = await joinTeamByCode(user.id, team_code);
      if (joined.outcome === 'joined') {
        team = joined.team;
        teamResult = { outcome: 'joined', teamName: team.teamName };
      } else if (joined.outcome === 'full') {
        teamResult = { outcome: 'full', teamName: joined.teamName };
      } else {
        teamResult = { outcome: 'invalid' };
      }
    }
  } catch (error) {
    console.error('[register] team step failed:', error);
    teamResult = { outcome: 'error' };
  }

  let registration = null;
  try {
    registration = await loadRegistration(user.id);
  } catch {
    registration = null;
  }

  // Welcome / receipt email. Fire-and-forget: never delays or fails the
  // registration (and does nothing until RESEND_API_KEY + EMAIL_FROM are set).
  sendRegistrationReceipt({ userId: user.id, email: user.email, registration, teamResult })
    .catch(error => console.error('[register] receipt email failed:', error.message));

  // Organizer card in Discord. Also fire-and-forget (off until DISCORD_WEBHOOK_URL is set).
  notifyRegistration({ userId: user.id, registration, teamResult });

  return res.status(201).json({ success: true, registration, team, teamResult });
}

// Applies a team status change from the dashboard. Unlike sign-up, a bad
// code here changes NOTHING: the person keeps their current team.
async function applyDashboardTeamChange(userId, teamStatus, { teamName, teamCode }) {
  if (teamStatus === 'Solo' || teamStatus === 'Find at event') {
    await leaveTeam(userId, teamStatus);
    return null;
  }

  if (teamStatus === 'Create a Team') {
    const { team } = await createTeam(userId, teamName);
    return team;
  }

  // 'Join a Team'
  const code = String(teamCode || '').trim();

  if (!code) {
    // No new code typed: keep the team they're already on (if they're a member).
    const current = await getUserTeam(userId);
    if (current && !current.isCreator) return current;

    const error = new Error('Enter the 6-character team code from your team creator.');
    error.statusCode = 400;
    throw error;
  }

  const result = await joinTeamByCode(userId, code);
  const messages = {
    invalid: "Team doesn't exist or code is invalid. Your team was not changed.",
    full: `${result.teamName || 'That team'} is already full (4/4). Your team was not changed.`,
    own_team: "That's your own team's code. Share it with your teammates instead.",
  };

  if (messages[result.outcome]) {
    const error = new Error(messages[result.outcome]);
    error.statusCode = 400;
    throw error;
  }

  return result.team; // 'joined' or 'already_member'
}

async function updateRegistration(req, res) {
  const { user, error: authError } = await getUserFromRequest(req);

  if (authError) {
    return res.status(401).json({ success: false, error: authError });
  }

  const {
    first_name,
    last_name,
    phone,
    age,
    gender,
    college_university,
    major,
    year_of_study,
    level_of_study,
    team_status,
    tshirt_size,
    dietary_restrictions,
    referral_source,
    additional_info,
    team_name,
    team_code,
  } = req.body || {};

  // 1) Validate everything before writing anything.
  const limitError = fieldLimitError(req.body);
  if (limitError) return badRequest(res, limitError);

  const profileUpdates = {};
  const updates = {};

  if (first_name !== undefined) {
    const firstName = String(first_name).trim();
    if (!firstName) return badRequest(res, 'First name is required.');
    profileUpdates.first_name = firstName;
  }

  if (last_name !== undefined) {
    const lastName = String(last_name).trim();
    if (!lastName) return badRequest(res, 'Last name is required.');
    profileUpdates.last_name = lastName;
  }

  if (phone !== undefined) {
    const trimmedPhone = String(phone).trim();
    if (!trimmedPhone) return badRequest(res, 'Phone is required.');
    updates.phone = trimmedPhone;
  }

  if (age !== undefined) {
    const parsedAge = Number(age);
    if (!Number.isInteger(parsedAge)) return badRequest(res, 'Valid age is required.');
    if (parsedAge < 1 || parsedAge > 120) return badRequest(res, 'Please enter a real age.');
    updates.age = parsedAge;
  }

  if (gender !== undefined) updates.gender = gender || null;
  if (college_university !== undefined) {
    const school = String(college_university).trim();
    if (!school) return badRequest(res, 'School is required.');
    updates.college_university = school;
  }
  if (major !== undefined) {
    const trimmedMajor = String(major).trim();
    if (!trimmedMajor) return badRequest(res, 'Major is required.');
    updates.major = trimmedMajor;
  }
  if (year_of_study !== undefined) updates.year_of_study = year_of_study || null;
  if (level_of_study !== undefined) updates.level_of_study = level_of_study || null;
  if (tshirt_size !== undefined) {
    if (!TSHIRT_SIZES.includes(tshirt_size)) return badRequest(res, 'Invalid T-shirt size.');
    updates.tshirt_size = tshirt_size;
  }
  if (dietary_restrictions !== undefined) updates.dietary_restrictions = dietary_restrictions || null;
  if (referral_source !== undefined) updates.referral_source = referral_source || null;
  if (additional_info !== undefined) updates.additional_info = additional_info || null;

  // team_status is never written directly; it only changes through the team
  // functions, so it can't claim a team the person isn't on.
  if (team_status !== undefined) {
    if (!TEAM_STATUSES.includes(team_status)) return badRequest(res, 'Invalid team status.');
    if (team_status === 'Create a Team') {
      const nameError = teamNameError(cleanTeamName(team_name));
      if (nameError) return badRequest(res, nameError);
    }
  }

  if (Object.keys(profileUpdates).length === 0 && Object.keys(updates).length === 0 && team_status === undefined) {
    return badRequest(res, 'No registration updates provided.');
  }

  const existing = await loadRegistration(user.id).catch(() => null);
  if (!existing) {
    return res.status(404).json({ success: false, error: 'Registration not found.' });
  }

  // 2) Team change first: if the code is wrong, nothing else is saved either.
  let team = null;
  try {
    team = team_status !== undefined
      ? await applyDashboardTeamChange(user.id, team_status, { teamName: cleanTeamName(team_name), teamCode: team_code })
      : await getUserTeam(user.id);
  } catch (error) {
    return sendError(res, error, 'Team could not be saved.');
  }

  // 3) Everything else.
  if (Object.keys(profileUpdates).length > 0) {
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .update(profileUpdates)
      .eq('user_id', user.id);

    if (profileError) return sendError(res, profileError, 'Your changes could not be saved.');
  }

  if (Object.keys(updates).length > 0) {
    const { error: registrationError } = await supabaseAdmin
      .from('registrations')
      .update(updates)
      .eq('user_id', user.id);

    if (registrationError) return sendError(res, registrationError, 'Your changes could not be saved.');
  }

  const { data: profile, error: savedProfileError } = await supabaseAdmin
    .from('profiles')
    .select('first_name, last_name')
    .eq('user_id', user.id)
    .single();

  if (savedProfileError) return sendError(res, savedProfileError, 'Your changes were saved, but could not be reloaded. Refresh the page.');

  let registration;
  try {
    registration = await loadRegistration(user.id);
  } catch (error) {
    return sendError(res, error, 'Your changes were saved, but could not be reloaded. Refresh the page.');
  }

  return res.json({
    success: true,
    profile,
    registration,
    team,
  });
}

// DELETE /api/register — cancel my registration.
// Keeps the account/profile (so they can log in and re-register later) but
// deletes the registration. The database then cleans up the team for us:
//   - a creator cancelling deletes their team; teammates reset to 'Find at event'
//   - a member cancelling frees their slot
async function cancelRegistration(req, res) {
  const { user, error: authError } = await getUserFromRequest(req);

  if (authError) {
    return res.status(401).json({ success: false, error: authError });
  }

  // Team snapshot for the Discord notice (the team may be gone after the delete).
  const teamBefore = await getUserTeam(user.id).catch(() => null);

  const { data: deleted, error: deleteError } = await supabaseAdmin
    .from('registrations')
    .delete()
    .eq('user_id', user.id)
    .select('id, resume_path');

  if (deleteError) {
    return res.status(500).json({ success: false, error: 'Registration could not be cancelled.' });
  }

  if (!deleted || deleted.length === 0) {
    return res.status(404).json({ success: false, error: 'No registration to cancel.' });
  }

  // Best effort: delete the resume file too. The registration is already
  // gone, so a storage hiccup only leaves an orphaned file (logged).
  if (deleted[0].resume_path) {
    const { error: storageError } = await supabaseAdmin.storage
      .from('resumes')
      .remove([`${user.id}/resume`]);
    if (storageError) console.error('[cancel] resume file not removed:', storageError);
  }

  // Organizer notice in Discord (fire-and-forget).
  notifyCancellation({ userId: user.id, team: teamBefore });

  return res.json({ success: true });
}

module.exports = {
  cancelRegistration,
  createRegistration,
  updateRegistration,
};
