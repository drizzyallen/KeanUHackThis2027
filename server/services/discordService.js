// Posts a card to a private Discord channel for every new registration.
//
// Turned OFF until DISCORD_WEBHOOK_URL is set (Render -> Environment).
// The webhook URL is a secret: anyone who has it can post to the channel.
// The cards contain personal details, so the channel must be organizers-only.
//
// Like the receipt email, this never blocks or fails a registration:
// every error is only logged.
//
// Resumes are uploaded in a second request right after registering. When
// that happens within a few minutes, the original card is edited to add the
// resume link. Later uploads (from the dashboard) post a short follow-up.

const { supabaseAdmin } = require('../config/supabase');

const RESUME_BUCKET = 'resumes';
const RESUME_LINK_SECONDS = 7 * 24 * 60 * 60; // download links work for 7 days
const EDIT_WINDOW_MS = 15 * 60 * 1000;        // edit the card if the resume arrives within 15 min
const NAVY = 0x083248;

// userId -> { promise (resolves to { messageId, embed } or null), expires }
const recentCards = new Map();

function webhookUrl() {
  return (process.env.DISCORD_WEBHOOK_URL || '').trim();
}

function discordEnabled() {
  return /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(webhookUrl());
}

// Discord would otherwise render user text as markdown or links. Escaping
// keeps form answers as plain text. Mentions are also disabled per message.
function plain(value, max = 1000) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const cut = text.length > max ? `${text.slice(0, max - 1)}…` : text;
  return cut.replace(/([\\*_~`|>\[\]()#:<-])/g, '\\$1');
}

function orDash(value, max) {
  return plain(value, max) || '—';
}

function teamLine(registration, teamResult) {
  const name = teamResult?.teamName ? `"${plain(teamResult.teamName, 60)}"` : '';
  switch (teamResult?.outcome) {
    case 'created':
      return `Created ${name}  (code \`${String(teamResult.teamCode || '').replace(/[^A-Za-z0-9]/g, '')}\`)`;
    case 'joined':
      return `Joined ${name}`;
    case 'full':
      return `Tried to join ${name} but it was full → Solo`;
    case 'invalid':
      return 'Entered an invalid team code → Solo';
    case 'error':
      return 'Team step failed → Solo (they can fix it from the dashboard)';
    default:
      return orDash(registration?.team_status);
  }
}

async function registrantCount() {
  const { count, error } = await supabaseAdmin
    .from('registrations')
    .select('id', { count: 'exact', head: true });
  return error ? null : count;
}

async function loadProfile(userId) {
  const { data } = await supabaseAdmin
    .from('profiles')
    .select('first_name, last_name, email')
    .eq('user_id', userId)
    .maybeSingle();
  return data || {};
}

function fullName(profile) {
  return plain(`${profile.first_name || ''} ${profile.last_name || ''}`, 110) || 'Unknown name';
}

async function resumeValue(path) {
  if (!path) return 'None uploaded';
  const { data, error } = await supabaseAdmin.storage
    .from(RESUME_BUCKET)
    .createSignedUrl(path, RESUME_LINK_SECONDS);
  const shownPath = `\`${String(path).replace(/`/g, '')}\``;
  if (error || !data?.signedUrl) return `Uploaded. Find it in Storage at ${shownPath}`;
  return `[Download resume](${data.signedUrl}) (link works for 7 days)\npath: ${shownPath}`;
}

function setResumeField(embed, value) {
  const fields = embed.fields.map(f => (f.name === '📄 Resume' ? { ...f, value } : f));
  return { ...embed, fields };
}

async function send(method, url, body) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ allowed_mentions: { parse: [] }, ...body }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Discord ${response.status}: ${detail.slice(0, 200)}`);
  }
  return response.status === 204 ? null : response.json();
}

// The full registration card. Shared by live posts and the backfill script.
function buildCard({ title, profile, registration, teamText, resume }) {
  const r = registration || {};
  const registeredAt = Math.floor(new Date(r.created_at || Date.now()).getTime() / 1000);
  const studyBits = [r.year_of_study, r.level_of_study].filter(Boolean).map(v => plain(v, 40)).join(' · ');

  return {
    title,
    color: NAVY,
    description: [
      `**${fullName(profile)}**`,
      `📧 ${orDash(profile.email, 254)}`,
      `📞 ${orDash(r.phone, 25)}`,
    ].join('\n'),
    fields: [
      { name: '🎂 Age', value: orDash(r.age, 5), inline: true },
      { name: '🧑 Gender', value: orDash(r.gender, 50), inline: true },
      { name: '👕 T-shirt', value: orDash(r.tshirt_size, 5), inline: true },
      { name: '🏫 School', value: orDash(r.college_university, 150), inline: false },
      { name: '📚 Major', value: orDash(r.major, 150), inline: true },
      { name: '🎓 Year / Level', value: studyBits || '—', inline: true },
      { name: '👥 Team', value: teamText, inline: false },
      { name: '🍽️ Dietary', value: orDash(r.dietary_restrictions, 300), inline: true },
      { name: '📣 Heard about us', value: orDash(r.referral_source, 100), inline: true },
      { name: '📝 Notes', value: orDash(r.additional_info, 1000), inline: false },
      { name: '📄 Resume', value: resume, inline: false },
      { name: '🕒 Registered', value: `<t:${registeredAt}:f>`, inline: false },
    ],
    footer: { text: 'KeanUHackThis 2027' },
  };
}

async function postCard({ userId, registration, teamResult }) {
  const [profile, count, resume] = await Promise.all([
    loadProfile(userId),
    registrantCount(),
    resumeValue(registration?.resume_path),
  ]);

  const embed = buildCard({
    title: `🐾 New registration${count ? ` · ${count} registered so far` : ''}`,
    profile,
    registration,
    teamText: teamLine(registration, teamResult),
    resume,
  });

  const message = await send('POST', `${webhookUrl()}?wait=true`, { embeds: [embed] });
  return { messageId: message?.id, embed };
}

// Called right after a registration is saved (fire-and-forget).
function notifyRegistration({ userId, registration, teamResult }) {
  if (!discordEnabled() || !userId) return Promise.resolve();

  const promise = postCard({ userId, registration, teamResult }).catch(error => {
    console.error('[discord] registration card failed:', error.message);
    return null;
  });

  recentCards.set(userId, { promise, expires: Date.now() + EDIT_WINDOW_MS });
  for (const [id, entry] of recentCards) {
    if (entry.expires < Date.now()) recentCards.delete(id);
  }
  return promise;
}

// Called after a resume upload succeeds (fire-and-forget).
async function notifyResume({ userId, path }) {
  if (!discordEnabled() || !userId) return;

  try {
    const value = await resumeValue(path);
    const entry = recentCards.get(userId);
    const card = entry && entry.expires > Date.now() ? await entry.promise : null;

    if (card?.messageId) {
      const embed = setResumeField(card.embed, value);
      await send('PATCH', `${webhookUrl()}/messages/${card.messageId}`, { embeds: [embed] });
      card.embed = embed;
      return;
    }

    const profile = await loadProfile(userId);
    await send('POST', webhookUrl(), {
      embeds: [{
        title: '📄 Resume added',
        color: NAVY,
        description: `**${fullName(profile)}** (${orDash(profile.email, 254)}) uploaded a resume.\n${value}`,
        footer: { text: 'KeanUHackThis 2027' },
      }],
    });
  } catch (error) {
    console.error('[discord] resume update failed:', error.message);
  }
}

// Called after someone cancels their registration (fire-and-forget).
// team = their team snapshot from BEFORE the cancel (getUserTeam), or null.
async function notifyCancellation({ userId, team }) {
  if (!discordEnabled() || !userId) return;

  try {
    const [profile, count] = await Promise.all([loadProfile(userId), registrantCount()]);
    const lines = [`**${fullName(profile)}** (${orDash(profile.email, 254)}) cancelled their registration.`];

    if (team) {
      const name = `"${plain(team.teamName, 60)}"`;
      const others = (team.members || []).filter(m => m.userId !== userId).map(m => plain(m.name, 110));
      if (team.isCreator) {
        lines.push(`👥 They created ${name}, so that team was **deleted**.`);
        lines.push(others.length
          ? `Teammates now without a team (moved to Find at event): ${others.join(', ')}`
          : 'No other members were on the team.');
      } else {
        lines.push(`👥 They left ${name}. Still on the team (${others.length}/4): ${others.join(', ') || '—'}`);
      }
    }

    await send('POST', webhookUrl(), {
      embeds: [{
        title: `❌ Registration cancelled${count !== null ? ` · now ${count} registered` : ''}`,
        color: 0xc0392b,
        description: lines.join('\n'),
        footer: { text: 'KeanUHackThis 2027' },
      }],
    });
  } catch (error) {
    console.error('[discord] cancellation notice failed:', error.message);
  }
}

module.exports = {
  buildCard,
  discordEnabled,
  fullName,
  loadProfile,
  notifyCancellation,
  plain,
  resumeValue,
  send,
  webhookUrl,
  notifyRegistration,
  notifyResume,
};
