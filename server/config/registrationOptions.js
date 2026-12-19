// Allowed values for the registration form. These must match the CHECK
// constraints in supabase/schema.sql.

const TEAM_STATUSES = ['Solo', 'Find at event', 'Create a Team', 'Join a Team'];
const TSHIRT_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const TEAM_NAME_MAX_LENGTH = 50;

// Longest answer accepted for each text field, so nobody can store huge blobs.
// Keep in sync with FIELD_MAX_LENGTH in client/src/utils/registrationOptions.ts.
const FIELD_LIMITS = {
  email: { label: 'Email', max: 254 },
  first_name: { label: 'First name', max: 50 },
  last_name: { label: 'Last name', max: 50 },
  phone: { label: 'Phone', max: 25 },
  gender: { label: 'Gender', max: 50 },
  college_university: { label: 'School', max: 150 },
  major: { label: 'Major', max: 150 },
  dietary_restrictions: { label: 'Dietary restrictions', max: 300 },
  referral_source: { label: 'How you heard about us', max: 100 },
  additional_info: { label: 'Additional info', max: 1000 },
};

// Returns an error message for the first field that is too long or not text.
function fieldLimitError(body) {
  for (const [field, { label, max }] of Object.entries(FIELD_LIMITS)) {
    const value = body?.[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string' && typeof value !== 'number') return `${label} is not valid.`;
    if (String(value).trim().length > max) return `${label} must be ${max} characters or fewer.`;
  }
  return null;
}

module.exports = {
  TEAM_STATUSES,
  TSHIRT_SIZES,
  TEAM_NAME_MAX_LENGTH,
  FIELD_LIMITS,
  fieldLimitError,
};
