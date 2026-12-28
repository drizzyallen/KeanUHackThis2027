const { supabaseAdmin } = require('../config/supabase');
const { getUserFromRequest } = require('../utils/auth');
const { notifyResume } = require('../services/discordService');

const BUCKET = 'resumes';
const MAX_BYTES = 5 * 1024 * 1024;

// Each user has exactly one resume file at "<user_id>/resume". The path is
// always built from the logged-in user's id, never taken from the request.
function resumePath(userId) {
  return `${userId}/resume`;
}

// Identify the file type from the file's actual bytes instead of trusting
// the filename or the browser. Only PDFs and real images are accepted.
// SVG is not accepted on purpose (it can contain scripts).
function detectResumeType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  const ascii = (start, end) => buffer.toString('ascii', start, end);

  // PDF: "%PDF-" header (allowed within the first 1 KB, per the PDF spec)
  if (buffer.subarray(0, 1024).includes('%PDF-')) return 'application/pdf';

  if (buffer[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (buffer[0] === 0x42 && buffer[1] === 0x4d) return 'image/bmp';
  if (
    (buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00)
    || (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a)
  ) return 'image/tiff';
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis'].includes(brand)) return 'image/heic';
    if (['mif1', 'msf1'].includes(brand)) return 'image/heif';
    if (['avif', 'avis'].includes(brand)) return 'image/avif';
  }

  return null;
}

async function requireRegistration(userId) {
  const { data, error } = await supabaseAdmin
    .from('registrations')
    .select('id, resume_path, resume_uploaded_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

// POST /api/resume — body is the raw file bytes (PDF or image).
async function uploadResume(req, res) {
  const { user, error: authError } = await getUserFromRequest(req);
  if (authError) return res.status(401).json({ success: false, error: authError });

  const buffer = req.body;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return res.status(400).json({ success: false, error: 'No file was uploaded.' });
  }
  if (buffer.length > MAX_BYTES) {
    return res.status(413).json({ success: false, error: 'File is too large (max 5 MB).' });
  }

  const contentType = detectResumeType(buffer);
  if (!contentType) {
    return res.status(400).json({
      success: false,
      error: 'Resume must be a PDF or an image (PNG, JPG, GIF, WEBP, BMP, TIFF, HEIC, or AVIF).',
    });
  }

  try {
    const registration = await requireRegistration(user.id);
    if (!registration) {
      return res.status(404).json({ success: false, error: 'Register before uploading a resume.' });
    }

    const path = resumePath(user.id);
    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(path, buffer, { contentType, upsert: true });

    if (uploadError) throw uploadError;

    const uploadedAt = new Date().toISOString();
    const { error: updateError } = await supabaseAdmin
      .from('registrations')
      .update({ resume_path: path, resume_uploaded_at: uploadedAt })
      .eq('user_id', user.id);

    if (updateError) throw updateError;

    // Adds the resume link to the organizer card in Discord (fire-and-forget).
    notifyResume({ userId: user.id, path });

    return res.json({ success: true, resume: { hasResume: true, uploadedAt } });
  } catch (error) {
    console.error('[resume] upload failed:', error);
    return res.status(500).json({ success: false, error: 'Resume could not be uploaded.' });
  }
}

// GET /api/resume — short-lived link so the owner can view their resume.
async function getResumeLink(req, res) {
  const { user, error: authError } = await getUserFromRequest(req);
  if (authError) return res.status(401).json({ success: false, error: authError });

  try {
    const registration = await requireRegistration(user.id);
    if (!registration?.resume_path) {
      return res.json({ success: true, resume: { hasResume: false } });
    }

    const { data, error } = await supabaseAdmin.storage
      .from(BUCKET)
      .createSignedUrl(resumePath(user.id), 60);

    if (error) throw error;

    return res.json({
      success: true,
      resume: { hasResume: true, uploadedAt: registration.resume_uploaded_at, url: data.signedUrl },
    });
  } catch (error) {
    console.error('[resume] link failed:', error);
    return res.status(500).json({ success: false, error: 'Resume link could not be created.' });
  }
}

// DELETE /api/resume
async function deleteResume(req, res) {
  const { user, error: authError } = await getUserFromRequest(req);
  if (authError) return res.status(401).json({ success: false, error: authError });

  try {
    const { error: removeError } = await supabaseAdmin.storage
      .from(BUCKET)
      .remove([resumePath(user.id)]);

    if (removeError) throw removeError;

    const { error: updateError } = await supabaseAdmin
      .from('registrations')
      .update({ resume_path: null, resume_uploaded_at: null })
      .eq('user_id', user.id);

    if (updateError) throw updateError;

    return res.json({ success: true, resume: { hasResume: false } });
  } catch (error) {
    console.error('[resume] delete failed:', error);
    return res.status(500).json({ success: false, error: 'Resume could not be removed.' });
  }
}

module.exports = {
  MAX_BYTES,
  deleteResume,
  detectResumeType,
  getResumeLink,
  uploadResume,
};
