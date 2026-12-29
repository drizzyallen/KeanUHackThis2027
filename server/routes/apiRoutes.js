const express = require('express');
const requireSupabase = require('../middleware/requireSupabase');
const { apiLimiter, loginLimiter, signupLimiter, resumeLimiter } = require('../middleware/rateLimits');
const { signup, login } = require('../controllers/authController');
const { getCurrentUser } = require('../controllers/userController');
const { cancelRegistration, createRegistration, updateRegistration } = require('../controllers/registrationController');
const { deleteMyTeam, deleteTeamMember, getMyTeam, leaveMyTeam } = require('../controllers/teamController');
const { MAX_BYTES, deleteResume, getResumeLink, uploadResume } = require('../controllers/resumeController');
const { adminLogin, getOverview, getResume, requireAdmin } = require('../controllers/adminController');

const router = express.Router();

router.use(apiLimiter);
router.use(requireSupabase);

router.post('/signup', signupLimiter, signup);
router.post('/login', loginLimiter, login);
router.get('/me', getCurrentUser);
router.post('/register', createRegistration);
router.patch('/register', updateRegistration);
router.delete('/register', cancelRegistration);

router.get('/my-team', getMyTeam);
router.post('/my-team/leave', leaveMyTeam);
router.delete('/teams/:teamId', deleteMyTeam);
router.delete('/teams/:teamId/members/:userId', deleteTeamMember);

// Resume upload body is the raw file bytes (any content type), max 5 MB.
router.post('/resume', resumeLimiter, express.raw({ type: () => true, limit: MAX_BYTES }), uploadResume);
router.get('/resume', getResumeLink);
router.delete('/resume', deleteResume);

// Committee dashboard. Only emails listed in ADMIN_EMAILS get in.
router.post('/admin/login', loginLimiter, adminLogin);
router.get('/admin/overview', requireAdmin, getOverview);
router.get('/admin/resume/:userId', requireAdmin, getResume);

module.exports = router;
