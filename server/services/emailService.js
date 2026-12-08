// Registration receipt emails, sent through Resend (https://resend.com).
//
// Turned OFF until both env vars are set:
//   RESEND_API_KEY  - from the Resend dashboard (secret, server only)
//   EMAIL_FROM      - e.g. "KeanUHackThis <noreply@yourdomain.com>"
//                     (the domain must be verified in Resend)
// Optional:
//   SITE_URL        - public site link used in the email (defaults to the
//                     first CLIENT_ORIGIN)
//
// Sending never blocks or undoes a registration: failures are only logged.

const { supabaseAdmin } = require('../config/supabase');

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

function emailEnabled() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

function siteUrl() {
  const explicit = (process.env.SITE_URL || '').trim();
  const fromOrigins = (process.env.CLIENT_ORIGIN || '').split(',')[0].trim();
  return (explicit || fromOrigins || 'http://localhost:5173').replace(/\/+$/, '');
}

// Everything users typed (names, team names) is escaped before going into HTML.
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function trackLabel(track) {
  // "#3 . AI" -> "3. AI"
  const match = /^#(\d+) \. (.+)$/.exec(track || '');
  return match ? `${match[1]}. ${match[2]}` : (track || '');
}

function teamSection(teamResult) {
  const box = (inner) => `
    <div style="margin:20px 0;padding:16px 18px;border:3px solid #073247;border-radius:18px;background:#ffffff;">${inner}</div>`;

  switch (teamResult?.outcome) {
    case 'created':
      return {
        html: box(`
          <div style="font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#4a6a78;">Your team</div>
          <div style="font-size:20px;font-weight:800;color:#073247;margin:2px 0 12px;">${escapeHtml(teamResult.teamName)}</div>
          <div style="font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#4a6a78;">Team code (case-sensitive)</div>
          <div style="font-family:'Courier New',monospace;font-size:28px;font-weight:700;letter-spacing:.18em;color:#005eb8;margin-top:2px;">${escapeHtml(teamResult.teamCode)}</div>
          <div style="font-size:13px;color:#4a6a78;margin-top:10px;">Share this code with up to 3 teammates so they can join.</div>`),
        text: `Your team: ${teamResult.teamName}\nTeam code (case-sensitive): ${teamResult.teamCode}\nShare this code with up to 3 teammates so they can join.`,
      };
    case 'joined':
      return {
        html: box(`<div style="font-size:18px;font-weight:800;color:#073247;">You've joined ${escapeHtml(teamResult.teamName)}</div>`),
        text: `You've joined ${teamResult.teamName}.`,
      };
    case 'invalid':
    case 'full':
    case 'error':
      return {
        html: box(`<div style="font-size:14px;font-weight:700;color:#073247;">We couldn't add you to that team, so you're registered as Solo for now. You can create or join a team any time from your dashboard.</div>`),
        text: "We couldn't add you to that team, so you're registered as Solo for now. You can create or join a team any time from your dashboard.",
      };
    default:
      return { html: '', text: '' };
  }
}

function buildReceipt({ firstName, registration, teamResult }) {
  const name = firstName || 'there';
  const dashboard = `${siteUrl()}/dashboard`;
  const team = teamSection(teamResult);
  const details = [
    ['Track', trackLabel(registration?.intended_track)],
    ['School', registration?.college_university],
    ['T-shirt', registration?.tshirt_size],
  ].filter(([, v]) => v);

  const detailRows = details.map(([label, value]) => `
      <tr>
        <td style="padding:4px 12px 4px 0;font-size:13px;font-weight:800;color:#4a6a78;text-transform:uppercase;letter-spacing:.04em;">${escapeHtml(label)}</td>
        <td style="padding:4px 0;font-size:15px;font-weight:700;color:#073247;">${escapeHtml(value)}</td>
      </tr>`).join('');

  const html = `<!doctype html>
<html><body style="margin:0;padding:24px 12px;background:#aee6fa;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:560px;margin:0 auto;padding:28px 26px;border:4px solid #073247;border-radius:26px;background:#fff8ea;">
    <div style="font-family:'Courier New',monospace;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#073247;">Thank you for registering</div>
    <h1 style="margin:8px 0 4px;font-size:30px;line-height:1.1;color:#073247;text-transform:uppercase;">Welcome to <span style="color:#005eb8;">KeanUHackThis!</span></h1>
    <p style="font-size:15px;line-height:1.55;color:#073247;margin:12px 0 0;">Hi ${escapeHtml(name)}, your spot at KeanUHackThis 2027 is confirmed.</p>
    ${team.html}
    ${detailRows ? `<table role="presentation" style="border-collapse:collapse;margin:8px 0 4px;">${detailRows}</table>` : ''}
    <p style="margin:24px 0 8px;">
      <a href="${escapeHtml(dashboard)}" style="display:inline-block;padding:14px 26px;border:3px solid #073247;border-radius:999px;background:#005eb8;color:#ffffff;font-weight:800;font-size:15px;text-decoration:none;">Go to my dashboard &rarr;</a>
    </p>
    <p style="font-size:13px;line-height:1.5;color:#4a6a78;margin:16px 0 0;">You can update your details, team, or resume from your dashboard any time. Questions? Reply to <a href="mailto:acmkeanchapter@kean.edu" style="color:#005eb8;">acmkeanchapter@kean.edu</a>.</p>
  </div>
</body></html>`;

  const text = [
    `Welcome to KeanUHackThis!`,
    ``,
    `Hi ${name}, your spot at KeanUHackThis 2027 is confirmed.`,
    team.text ? `\n${team.text}` : '',
    ...details.map(([l, v]) => `${l}: ${v}`),
    ``,
    `Your dashboard: ${dashboard}`,
    `Questions? Email acmkeanchapter@kean.edu`,
  ].join('\n');

  return { subject: "You're registered for KeanUHackThis 2027!", html, text };
}

async function sendRegistrationReceipt({ userId, email, registration, teamResult }) {
  if (!emailEnabled()) return { skipped: true };
  if (!email) return { skipped: true };

  let firstName = '';
  try {
    const { data } = await supabaseAdmin
      .from('profiles')
      .select('first_name')
      .eq('user_id', userId)
      .maybeSingle();
    firstName = data?.first_name || '';
  } catch {
    // Name is only cosmetic; send anyway.
  }

  const { subject, html, text } = buildReceipt({ firstName, registration, teamResult });

  const response = await fetch(RESEND_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [email],
      subject,
      html,
      text,
      reply_to: 'acmkeanchapter@kean.edu',
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Resend ${response.status}: ${detail.slice(0, 300)}`);
  }
  return { sent: true };
}

module.exports = {
  emailEnabled,
  buildReceipt,
  sendRegistrationReceipt,
};
