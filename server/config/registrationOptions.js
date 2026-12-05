// Allowed values for the registration form. These must match the CHECK
// constraints in supabase/schema.sql.

const TRACKS = [
  '#1 . Healthcare',
  '#2 . Finance & Business',
  '#3 . AI',
  '#4 . Cybersecurity',
  '#5 . Education',
];

const TEAM_STATUSES = ['Solo', 'Find at event', 'Create a Team', 'Join a Team'];
const TSHIRT_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const TEAM_NAME_MAX_LENGTH = 50;

module.exports = {
  TRACKS,
  TEAM_STATUSES,
  TSHIRT_SIZES,
  TEAM_NAME_MAX_LENGTH,
};
