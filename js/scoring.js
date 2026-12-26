// Pure functions that turn the log into scores and exports.
// Nothing here touches the page or storage, so it can be tested with Node.

export const RESULTS = ['Fairway', 'Rough', 'Bunker', 'Green', 'Holed', 'Penalty'];
export const JOBS = ['Scorer', 'Notes', 'Camera', 'Audio'];

/** Entries that have not been undone, oldest first. */
export function liveEntries(entries) {
  const voided = new Set(entries.filter((e) => e.type === 'void').map((e) => e.ref));
  return entries
    .filter((e) => e.type !== 'void' && !voided.has(e.id))
    .sort((a, b) => a.at - b.at || (a.seq || 0) - (b.seq || 0));
}

/** Where each player stands on one hole: strokes so far, last result, final score. */
export function holeState(entries, groupId, hole, playerIds) {
  const state = {};
  for (const id of playerIds) state[id] = { strokes: 0, last: null, score: null };
  for (const e of liveEntries(entries)) {
    if (e.type !== 'shot' || e.groupId !== groupId || e.hole !== hole) continue;
    const s = state[e.playerId];
    if (!s || s.score !== null) continue;
    s.strokes += e.result === 'Penalty' ? 2 : 1;
    s.last = e.result;
    if (e.result === 'Holed') s.score = s.strokes;
  }
  return state;
}

export function scoreName(score, par) {
  const d = score - par;
  if (score === 1) return 'Hole in one';
  if (d <= -3) return 'Albatross';
  if (d === -2) return 'Eagle';
  if (d === -1) return 'Birdie';
  if (d === 0) return 'Par';
  if (d === 1) return 'Bogey';
  if (d === 2) return 'Double bogey';
  return '+' + d;
}

/** Best score per team on each hole for one group. Holes nobody finished are left out. */
export function teamHoleScores(event, entries, group) {
  const players = event.players.filter((p) => group.playerIds.includes(p.id));
  const teams = [...new Set(players.map((p) => p.team).filter(Boolean))];
  const out = [];
  for (const h of event.holes) {
    const st = holeState(entries, group.id, h.n, group.playerIds);
    const best = {};
    for (const p of players) {
      const sc = st[p.id].score;
      if (sc === null || !p.team) continue;
      best[p.team] = best[p.team] === undefined ? sc : Math.min(best[p.team], sc);
    }
    if (Object.keys(best).length) out.push({ hole: h.n, par: h.par, best, complete: teams.every((t) => best[t] !== undefined) });
  }
  return out;
}

/** Match-play standing for a two-team group, such as "Blue 1 up thru 3". */
export function matchStatus(event, entries, group) {
  const players = event.players.filter((p) => group.playerIds.includes(p.id));
  const teams = [...new Set(players.map((p) => p.team).filter(Boolean))];
  if (teams.length !== 2) return null;
  const [a, b] = teams;
  let up = 0;
  let thru = 0;
  for (const h of teamHoleScores(event, entries, group)) {
    if (!h.complete) continue;
    thru += 1;
    if (h.best[a] < h.best[b]) up += 1;
    else if (h.best[b] < h.best[a]) up -= 1;
  }
  if (!thru) return { text: 'Not started', leader: null, up: 0, thru: 0 };
  const leader = up > 0 ? a : up < 0 ? b : null;
  const text = leader ? `${leader} ${Math.abs(up)} up thru ${thru}` : `All square thru ${thru}`;
  return { text, leader, up: Math.abs(up), thru };
}

/** One line of plain words for an entry, used in the timeline and the exports. */
export function describe(entry, event) {
  const name = (id) => (event.players.find((p) => p.id === id) || {}).name || 'Unknown player';
  switch (entry.type) {
    case 'shot': {
      const yd = entry.yards ? `, ${entry.yards} yds` : '';
      const pen = entry.result === 'Penalty' ? ' (+1)' : '';
      return `${name(entry.playerId)}, shot ${entry.shot}${yd}, ${entry.result.toLowerCase()}${pen}`;
    }
    case 'hole-done':
      return `Hole ${entry.hole} finished`;
    default:
      return entry.text || entry.type;
  }
}

function csvCell(v) {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/** The whole log as a spreadsheet. Times are ISO so any editor or script can read them. */
export function toCSV(event, entries) {
  const groupName = (id) => (event.groups.find((g) => g.id === id) || {}).name || '';
  const rows = [['time_iso', 'time_ms', 'group', 'hole', 'job', 'type', 'player', 'shot', 'yards', 'result', 'text', 'logged_by', 'entry_id']];
  for (const e of liveEntries(entries)) {
    const player = e.playerId ? (event.players.find((p) => p.id === e.playerId) || {}).name || '' : '';
    rows.push([new Date(e.at).toISOString(), e.at, groupName(e.groupId), e.hole, e.job, e.type, player, e.shot, e.yards, e.result, describe(e, event), e.by, e.id]);
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}
