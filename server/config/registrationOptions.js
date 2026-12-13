// Allowed values for the registration form. These must match the CHECK
// constraints in supabase/schema.sql.

const TEAM_STATUSES = ['Solo', 'Find at event', 'Create a Team', 'Join a Team'];
const TSHIRT_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const TEAM_NAME_MAX_LENGTH = 50;

module.exports = {
  TEAM_STATUSES,
  TSHIRT_SIZES,
  TEAM_NAME_MAX_LENGTH,
};
