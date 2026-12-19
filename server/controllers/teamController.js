const { getUserFromRequest } = require('../utils/auth');
const { sendError } = require('../utils/errors');
const { deleteCreatedTeam, getUserTeam, leaveTeam, removeTeamMember } = require('../services/teamService');

// There is intentionally no "list all teams" endpoint anymore: teams are
// private and can only be joined with the code from the team creator.

async function getMyTeam(req, res) {
  const { user, error: authError } = await getUserFromRequest(req);

  if (authError) {
    return res.status(401).json({ success: false, error: authError });
  }

  try {
    const team = await getUserTeam(user.id);
    return res.json({ success: true, team });
  } catch (error) {
    return sendError(res, error, 'Team could not be loaded.');
  }
}

// A teammate leaving on their own. (A creator "leaving" deletes the team,
// so creators use the Delete Team button instead.)
async function leaveMyTeam(req, res) {
  const { user, error: authError } = await getUserFromRequest(req);

  if (authError) {
    return res.status(401).json({ success: false, error: authError });
  }

  try {
    const team = await getUserTeam(user.id);

    if (!team) {
      return res.status(404).json({ success: false, error: 'You are not on a team.' });
    }

    if (team.isCreator) {
      return res.status(400).json({
        success: false,
        error: 'Team creators cannot leave their own team. Delete the team instead.',
      });
    }

    await leaveTeam(user.id, 'Solo');
    return res.json({ success: true, team: null, teamStatus: 'Solo' });
  } catch (error) {
    return sendError(res, error, 'Could not leave the team.');
  }
}

async function deleteTeamMember(req, res) {
  const { user, error: authError } = await getUserFromRequest(req);

  if (authError) {
    return res.status(401).json({ success: false, error: authError });
  }

  try {
    const team = await removeTeamMember({
      memberUserId: req.params.userId,
      requesterUserId: user.id,
    });

    return res.json({ success: true, team });
  } catch (error) {
    return sendError(res, error, 'Team member could not be removed.');
  }
}

async function deleteMyTeam(req, res) {
  const { user, error: authError } = await getUserFromRequest(req);

  if (authError) {
    return res.status(401).json({ success: false, error: authError });
  }

  try {
    await deleteCreatedTeam(user.id);
    return res.json({ success: true, team: null });
  } catch (error) {
    return sendError(res, error, 'Team could not be deleted.');
  }
}

module.exports = {
  deleteMyTeam,
  deleteTeamMember,
  getMyTeam,
  leaveMyTeam,
};
