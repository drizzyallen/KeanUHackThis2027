// One-time: post Discord cards for people who registered before the
// Discord cards existed, oldest first, numbered #1, #2, ...
//
// Run it on Render (keanuhackthis-api -> Shell) so the secret keys never
// leave the server:
//   node scripts/backfillDiscord.js          preview only, posts nothing
//   node scripts/backfillDiscord.js --send   actually posts the cards
//   node scripts/backfillDiscord.js --send --limit 16
//                                           only the 16 oldest registrations
//
// We don't know whether these people joined their team during registration
// or later from the dashboard, so their cards show their CURRENT team.

require('dotenv').config({ quiet: true });

const { supabaseAdmin } = require('../config/supabase');
const {
  buildCard, discordEnabled, loadProfile, plain, resumeValue, send, webhookUrl,
} = require('../services/discordService');

const SEND = process.argv.includes('--send');
const limitArg = process.argv.indexOf('--limit');
const LIMIT = limitArg > -1 ? Number(process.argv[limitArg + 1]) : null;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function currentTeams() {
  const [{ data: members, error: mErr }, { data: teams, error: tErr }] = await Promise.all([
    supabaseAdmin.from('team_members').select('user_id, team_id'),
    supabaseAdmin.from('teams').select('id, team_name, team_code, creator_id'),
  ]);
  if (mErr) throw mErr;
  if (tErr) throw tErr;
  const teamById = new Map((teams || []).map(t => [t.id, t]));
  return new Map((members || []).map(m => [m.user_id, teamById.get(m.team_id)]));
}

function teamText(registration, team) {
  if (!team) return plain(registration.team_status) || '—';
  const name = `"${plain(team.team_name, 60)}"`;
  if (team.creator_id === registration.user_id) {
    return `Created ${name}  (code \`${String(team.team_code).replace(/[^A-Za-z0-9]/g, '')}\`)`;
  }
  return `On team ${name}`;
}

(async () => {
  if (SEND && !discordEnabled()) {
    console.error('DISCORD_WEBHOOK_URL is not set (or not a Discord webhook). Nothing sent.');
    process.exit(1);
  }

  let query = supabaseAdmin.from('registrations').select('*').order('created_at', { ascending: true });
  if (LIMIT) query = query.limit(LIMIT);
  const { data: registrations, error } = await query;
  if (error) throw error;

  const teamByUser = await currentTeams();
  console.log(`${registrations.length} registration(s) found. ${SEND ? 'Posting to Discord...' : 'PREVIEW ONLY (add --send to post).'}`);

  for (const [i, registration] of registrations.entries()) {
    const profile = await loadProfile(registration.user_id);
    const team = teamByUser.get(registration.user_id);
    const name = `${profile.first_name || ''} ${profile.last_name || ''}`.trim() || 'Unknown name';
    console.log(`#${i + 1}  ${name}  ${registration.created_at}  team: ${team ? team.team_name : registration.team_status}`);

    if (!SEND) continue;

    const card = buildCard({
      title: `🐾 Registration #${i + 1} (posted later)`,
      profile,
      registration,
      teamText: teamText(registration, team),
      resume: await resumeValue(registration.resume_path),
    });
    card.footer = { text: 'KeanUHackThis 2027 · registered before Discord cards · team shown as of today' };

    await send('POST', webhookUrl(), { embeds: [card] });
    await sleep(1500); // stay well under Discord's webhook rate limit
  }

  console.log('Done.');
  process.exit(0);
})().catch(err => {
  console.error('Backfill failed:', err.message);
  process.exit(1);
});
