// Must match server/config/registrationOptions.js and the CHECK constraints
// in server/supabase/schema.sql. `value` is exactly what the database stores.
export const TEAM_NAME_MAX_LENGTH = 50;

// Longest answer per text field. Keep in sync with FIELD_LIMITS in
// server/config/registrationOptions.js (the server enforces these).
export const FIELD_MAX_LENGTH = {
  name: 50,
  phone: 25,
  school: 150,
  major: 150,
  dietaryOther: 200,
  notes: 1000,
  password: 72,
};

// 6 letters/numbers, case-sensitive.
export const TEAM_CODE_PATTERN = /^[A-Za-z0-9]{6}$/;

export const RESUME_MAX_BYTES = 5 * 1024 * 1024;
export const RESUME_ACCEPT = 'application/pdf,.pdf,image/png,image/jpeg,image/gif,image/webp,image/bmp,image/tiff,image/heic,image/heif,image/avif,.heic,.heif';

export const DISCORD_URL = 'https://discord.gg/rJDb3bxbER';
export const TERMS_URL = 'https://docs.google.com/document/d/1VU949aslzdEBpd73Gqy5HfBTE_EV51LnsHfN6vYJwR0/edit?usp=sharing';
// Code of Conduct link in the homepage nav (same Google Doc as the terms).
export const CODE_OF_CONDUCT_URL = TERMS_URL;

// Returns an error message, or '' if the file is OK to upload.
export function resumeFileError(file: File): string {
  if (file.size > RESUME_MAX_BYTES) return 'File is too large (max 5 MB).';
  const name = file.name.toLowerCase();
  if (file.type === 'image/svg+xml' || name.endsWith('.svg')) return 'SVG files are not accepted. Use a PDF, PNG or JPG.';
  const looksLikePdf = file.type === 'application/pdf' || name.endsWith('.pdf');
  const looksLikeImage = file.type.startsWith('image/') || /\.(heic|heif|avif)$/.test(name);
  if (!looksLikePdf && !looksLikeImage) return 'Resume must be a PDF or an image (PNG, JPG, WEBP, HEIC, ...).';
  return '';
}
