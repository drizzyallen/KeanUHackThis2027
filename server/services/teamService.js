const { supabaseAdmin } = require('../config/supabase');

const TEAM_MAX_MEMBERS = 4;

// Postgres "deadlock detected" / "serialization failure". These can happen
// only when two people change the same team at the exact same moment; the
// database rolls one back cleanly, so it is always safe to retry.
const RETRYABLE_CODES = new Set(['40P01', '40001']);

function httpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function callTeamFunction(name, params) {
  for (let attempt = 1; ; attempt += 1) {
    const { data, error } = await supabaseAdmin.rpc(name, params);
    if (!error) return data;

    if (RETRYABLE_CODES.has(error.code) && attempt < 3) continue;

    // P0001 = an error raised on purpose inside the SQL function (a message
    // meant for the user). Anything else is unexpected.
    throw httpError(error.message, error.code === 'P0001' ? 400 : 500);
  }
}

function fullName(profile) {
  return [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
}

async function getTeamDetails(teamId, currentUserId) {
  const { data: team, error: teamError } = await supabaseAdmin
    .from('teams')
    .select('id, team_name, team_code, creator_id, created_at')
    .eq('id', teamId)
    .single();

  if (teamError) throw teamError;

  const { data: members, error: membersError } = await supabaseAdmin
    .from('team_members')
    .select('user_id, joined_at')
    .eq('team_id', team.id)
    .order('joined_at', { ascending: true });

  if (membersError) throw membersError;

  const userIds = (members || []).map(member => member.user_id);
  const { data: profiles, error: profilesError } = userIds.length
    ? await supabaseAdmin
      .from('profiles')
      .select('user_id, first_name, last_name, email')
      .in('user_id', userIds)
    : { data: [], error: null };

  if (profilesError) throw profilesError;

  const profileById = new Map((profiles || []).map(profile => [profile.user_id, profile]));

  // Creator is always slot 1, everyone else in the order they joined.
  const orderedMembers = (members || [])
    .map(member => {
      const profile = profileById.get(member.user_id);
      return {
        userId: member.user_id,
        name: fullName(profile) || 'Unknown Member',
        email: profile?.email || null,
        isCreator: member.user_id === team.creator_id,
        joinedAt: member.joined_at,
      };
    })
    .sort((a, b) => Number(b.isCreator) - Number(a.isCreator));

  const creator = orderedMembers.find(member => member.isCreator);
  const isCreator = currentUserId === team.creator_id;

  return {
    id: team.id,
    teamName: team.team_name,
    // Only the creator gets the code back; they decide who to share it with.
    teamCode: isCreator ? team.team_code : null,
    creatorId: team.creator_id,
    creatorName: creator?.name || 'Unknown Creator',
    memberCount: orderedMembers.length,
    maxMembers: TEAM_MAX_MEMBERS,
    isFull: orderedMembers.length >= TEAM_MAX_MEMBERS,
    isCreator,
    members: orderedMembers,
  };
}

async function getUserTeam(userId) {
  const { data: membership, error } = await supabaseAdmin
    .from('team_members')
    .select('team_id')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  if (!membership) return null;

  return getTeamDetails(membership.team_id, userId);
}

// Creates a team with a fresh unique code, or renames the team if this user
// already created one (the code never changes).
async function createTeam(userId, teamName) {
  const result = await callTeamFunction('create_team', {
    p_user_id: userId,
    p_team_name: String(teamName || ''),
  });

  return {
    outcome: result.outcome, // 'created' | 'renamed'
    team: await getTeamDetails(result.team_id, userId),
  };
}

// outcome: 'joined' | 'invalid' | 'full' | 'own_team' | 'already_member'
// For every outcome except 'joined', nothing changed in the database.
async function joinTeamByCode(userId, teamCode) {
  const result = await callTeamFunction('join_team_by_code', {
    p_user_id: userId,
    p_code: String(teamCode || ''),
  });

  const hasTeam = result.outcome === 'joined' || result.outcome === 'already_member';

  return {
    outcome: result.outcome,
    teamName: result.team_name || null,
    team: hasTeam ? await getTeamDetails(result.team_id, userId) : null,
  };
}

// Leaves the current team (a creator leaving deletes the team) and sets the
// registration's team status to 'Solo' or 'Find at event'.
async function leaveTeam(userId, newStatus = 'Solo') {
  return callTeamFunction('leave_team', {
    p_user_id: userId,
    p_new_status: newStatus,
  });
}

async function removeTeamMember({ memberUserId, requesterUserId }) {
  await callTeamFunction('remove_team_member', {
    p_creator_id: requesterUserId,
    p_member_id: memberUserId,
  });

  return getUserTeam(requesterUserId);
}

async function deleteCreatedTeam(userId) {
  const team = await getUserTeam(userId);

  if (!team?.isCreator) {
    throw httpError('No created team found.', 404);
  }

  await leaveTeam(userId, 'Solo');
}

module.exports = {
  TEAM_MAX_MEMBERS,
  createTeam,
  deleteCreatedTeam,
  getUserTeam,
  joinTeamByCode,
  leaveTeam,
  removeTeamMember,
};
