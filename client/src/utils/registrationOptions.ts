// Must match server/config/registrationOptions.js and the CHECK constraints
// in server/supabase/schema.sql. `value` is exactly what the database stores.
export const TRACK_OPTIONS = [
  { value: '#1 . Healthcare', label: '1. Healthcare' },
  { value: '#2 . Finance & Business', label: '2. Finance & Business' },
  { value: '#3 . AI', label: '3. AI' },
  { value: '#4 . Cybersecurity', label: '4. Cybersecurity' },
  { value: '#5 . Education', label: '5. Education' },
];

export const TEAM_NAME_MAX_LENGTH = 50;

// 6 letters/numbers, case-sensitive.
export const TEAM_CODE_PATTERN = /^[A-Za-z0-9]{6}$/;

export const RESUME_MAX_BYTES = 5 * 1024 * 1024;
export const RESUME_ACCEPT = 'application/pdf,.pdf,image/png,image/jpeg,image/gif,image/webp,image/bmp,image/tiff,image/heic,image/heif,image/avif,.heic,.heif';

// TODO: put the real Discord invite link here.
export const DISCORD_URL = '#';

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
