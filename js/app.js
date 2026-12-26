// Round Reel Crew: the crew phone app.
// One page, no build step. Everything is saved on this phone first.
import { RESULTS, JOBS, liveEntries, holeState, scoreName, matchStatus, describe, toCSV } from './scoring.js';
import { makeEntry, makeVoid } from './log.js';
import { createStore, blankEvent, parsePlayers, sampleEvent } from './store.js';

const VERSION = '0.1';
const COURSE_API = 'https://api.opengolfapi.org/v1';
const store = createStore(window.localStorage);
const app = document.getElementById('app');

const ui = {
  route: 'home', eventId: null, groupId: null, job: 'Scorer', hole: 1,
  playerId: null, result: null, yards: '', note: '',
  cam: 'Camera A', spot: 'With players',
  draft: null, confirmDelete: false, toast: '', filterGroup: 'all', filterJob: 'all',
  course: { q: '', busy: false, results: null, holes: null, error: '' },
};

const esc = (v) => String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clockText = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const teamClass = (team) => (team === 'Blue' ? 'team-blue' : team === 'Red' ? 'team-red' : 'team-other');

function applyTheme() {
  const pref = store.settings.appearance;
  const dark = pref === 'dark' || (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0E1110' : '#FFFFFF');
}

function toast(text) {
  ui.toast = text;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { ui.toast = ''; render(); }, 2600);
}

function go(route, patch = {}) {
  Object.assign(ui, patch, { route, confirmDelete: false });
  render();
  window.scrollTo(0, 0);
}

const currentEvent = () => store.event(ui.eventId);
const currentGroup = (ev) => (ev ? ev.groups.find((g) => g.id === ui.groupId) || null : null);
const currentHole = (ev) => ev.holes.find((h) => h.n === ui.hole) || ev.holes[0];
const groupPlayers = (ev, group) => group.playerIds.map((id) => ev.players.find((p) => p.id === id)).filter(Boolean);

function ctx(ev, job) {
  return { eventId: ev.id, groupId: ui.groupId, hole: ui.hole, job: job || ui.job, by: store.settings.name, device: store.settings.device };
}

function add(ev, fields, job) {
  const ok = store.addEntry(makeEntry(fields, ctx(ev, job)));
  if (!ok) toast('Could not save. This phone is out of storage.');
  return ok;
}

function remember() {
  store.setSettings({ last: { eventId: ui.eventId, groupId: ui.groupId, job: ui.job, hole: ui.hole } });
}

// ---------- screens ----------

function homeView() {
  const events = store.events();
  const list = events.length
    ? events.map((ev) => {
        const n = liveEntries(store.entries(ev.id)).length;
        return `<div class="card stack">
          <h2>${esc(ev.name || 'Untitled event')}</h2>
          <p class="muted small">${esc(ev.course || 'No course yet')}. ${ev.groups.length} ${ev.groups.length === 1 ? 'group' : 'groups'}, ${ev.players.length} players, ${n} ${n === 1 ? 'entry' : 'entries'}.</p>
          <div class="row wrap">
            <button class="btn primary grow" data-act="open" data-id="${ev.id}">Start logging</button>
            <button class="btn" data-act="timeline" data-id="${ev.id}">Timeline</button>
            <button class="btn" data-act="edit" data-id="${ev.id}">Edit</button>
          </div>
        </div>`;
      }).join('')
    : '<p class="muted">No events yet. Make one, or load the sample to look around.</p>';
  return `
    <div class="bar"><h1>Round Reel Crew</h1><button class="btn quiet" data-act="settings">Settings</button></div>
    <p class="muted">Log shots, notes, cameras and audio while you film. Everything saves on this phone, with or without signal.</p>
    ${list}
    <div class="row wrap">
      <button class="btn primary grow" data-act="new">New event</button>
      <button class="btn grow" data-act="sample">Load the sample event</button>
    </div>`;
}

function setupView() {
  const d = ui.draft;
  const c = ui.course;
  const groups = d.groups.map((g, i) => `
    <div class="card stack">
      <div class="row">
        <label class="field grow">Group name<input type="text" data-field="group-name" data-i="${i}" value="${esc(g.name)}"></label>
        <label class="field" style="flex: 0 0 120px">Tee time<input type="text" data-field="group-tee" data-i="${i}" value="${esc(g.tee)}" placeholder="8:00 AM"></label>
      </div>
      <label class="field">Players<span class="hint">One per line. Add a team after a comma, such as: Solomon, Blue</span>
        <textarea data-field="group-players" data-i="${i}" autocapitalize="words">${esc(g.text)}</textarea></label>
      ${d.groups.length > 1 ? `<button class="btn quiet" data-act="remove-group" data-i="${i}" style="align-self: flex-start">Remove this group</button>` : ''}
    </div>`).join('');
  let found = '';
  if (c.error) found = `<p class="small" style="color: var(--danger)">${esc(c.error)}</p>`;
  else if (c.busy) found = '<p class="muted small">Looking...</p>';
  else if (c.holes) {
    found = `<p class="small">Pick the tees you are playing:</p><div class="row wrap">${c.holes.tees.map((t) => `<button class="btn" data-act="course-tees" data-tee="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
  } else if (c.results) {
    found = c.results.length
      ? c.results.map((r) => `<button class="btn block" data-act="course-pick" data-id="${esc(r.id)}" style="justify-content: flex-start; text-align: left; padding: 8px 12px">${esc(r.name)}, ${esc(r.city)}, ${esc(r.state)}</button>`).join('')
      : '<p class="muted small">No course found with that name. You can type the details in yourself.</p>';
  }
  const holes = d.holes.map((h, i) => `
    <span class="label">${h.n}</span>
    <input type="number" inputmode="numeric" min="3" max="6" aria-label="Hole ${h.n} par" data-field="hole-par" data-i="${i}" value="${esc(h.par)}">
    <input type="number" inputmode="numeric" min="1" aria-label="Hole ${h.n} yards" data-field="hole-yards" data-i="${i}" value="${esc(h.yards === null ? '' : h.yards)}" placeholder="yards">`).join('');
  return `
    <div class="bar"><button class="btn quiet" data-act="home">Back</button><span class="title">${d.isNew ? 'New event' : 'Edit event'}</span><span style="width: 56px"></span></div>
    <label class="field">Event name<input type="text" data-field="name" value="${esc(d.name)}" placeholder="Blue v Red at Edgebrook"></label>
    <div class="card stack">
      <label class="field">Course<input type="text" data-field="course" value="${esc(d.course)}" placeholder="Course name"></label>
      <div class="row">
        <input type="search" class="grow" data-field="course-q" value="${esc(c.q)}" placeholder="Find a course to fill in pars and yards" aria-label="Find a course">
        <button class="btn" data-act="course-search">Find</button>
      </div>
      ${found}
      <p class="muted small">Tees: ${esc(d.tees || 'not set')}. Course data &copy; OpenStreetMap contributors (ODbL) via OpenGolfAPI.</p>
      <details><summary>Pars and yards, hole by hole</summary>
        <div class="holes-edit"><span class="label">Hole</span><span class="label">Par</span><span class="label">Yards</span>${holes}</div>
      </details>
    </div>
    <h2>Groups</h2>
    ${groups}
    <button class="btn" data-act="add-group">Add a group</button>
    <button class="btn primary big" data-act="save-event">Save event</button>
    ${d.isNew ? '' : `<button class="btn danger" data-act="delete-event">${ui.confirmDelete ? 'Tap again to delete this event and its log' : 'Delete this event'}</button>`}`;
}

function scorerBody(ev, group, hole, entries) {
  const players = groupPlayers(ev, group);
  const st = holeState(entries, group.id, hole.n, group.playerIds);
  if (!players.some((p) => p.id === ui.playerId)) ui.playerId = players.length ? players[0].id : null;
  const sel = players.find((p) => p.id === ui.playerId);
  if (!sel) return '<p class="muted">This group has no players yet. Add them under Edit on the home screen.</p>';
  const s = st[sel.id];
  const done = s.score !== null;
  const ready = !done && ui.result;
  const head = done ? `${esc(sel.name)}: ${scoreName(s.score, hole.par)} with a ${s.score}` : `Shot ${s.strokes + 1} for ${esc(sel.name)}: where did it end up`;
  return `
    <div class="stack"><span class="label">Who is hitting</span>
      <div class="grid2">${players.map((p) => {
        const ps = st[p.id];
        const status = ps.score !== null ? `${scoreName(ps.score, hole.par)} ${ps.score}` : `Shot ${ps.strokes + 1}`;
        return `<button class="player" data-act="player" data-id="${p.id}" aria-pressed="${p.id === sel.id}">
          <span><span class="name">${esc(p.name)}</span><span class="team ${teamClass(p.team)}">${esc(p.team ? p.team + ' team' : 'No team')}</span></span>
          <span class="status ${ps.score !== null ? 'done' : ''}">${status}</span></button>`;
      }).join('')}</div>
    </div>
    <div class="row yards" ${done ? 'hidden' : ''}>
      <span class="grow"><span class="label">Yards to the pin</span><br><span class="muted small">Optional. From a rangefinder.</span></span>
      <button class="step" data-act="yards" data-d="-1" aria-label="One yard less">-</button>
      <input type="number" inputmode="numeric" min="0" data-field="yards" value="${esc(ui.yards)}" aria-label="Yards to the pin">
      <button class="step" data-act="yards" data-d="1" aria-label="One yard more">+</button>
    </div>
    <div class="stack"><span class="label">${head}</span>
      <div class="grid3">${RESULTS.map((r) => `<button class="pick" data-act="result" data-r="${r}" aria-pressed="${ui.result === r}" ${done ? 'disabled' : ''}>${r}</button>`).join('')}</div>
    </div>
    <button class="btn primary big" data-act="save-shot" ${ready ? '' : 'disabled'}>${done ? 'Pick the next player' : ready ? 'Save shot' : 'Pick where it ended up'}</button>
    <div class="grid2">
      <button class="btn" data-act="undo">Undo my last entry</button>
      <button class="btn" data-act="finish-hole">${ui.hole < ev.holes.length ? 'Finish hole, go to ' + (ui.hole + 1) : 'Finish the last hole'}</button>
    </div>`;
}

function notesBody() {
  const quick = ['Great reaction', 'Funny line', 'Bet made', 'Trash talk', 'Use for the intro', 'Needs a retake'];
  return `
    <button class="btn amber big" data-act="highlight" style="min-height: 84px">Mark a highlight</button>
    <div class="stack"><span class="label">Quick notes, one tap each</span>
      <div class="grid2">${quick.map((q) => `<button class="btn" data-act="quick" data-text="${esc(q)}">${q}</button>`).join('')}</div>
    </div>
    <div class="row">
      <input type="text" class="grow" data-field="note" value="${esc(ui.note)}" placeholder="Type a note" aria-label="Type a note" enterkeyhint="send">
      <button class="btn primary" data-act="note">Add</button>
    </div>
    <p class="muted small">Every mark is saved at this exact second, so the editor can jump straight to it on every camera.</p>`;
}

function cameraBody() {
  const cams = ['Camera A', 'Camera B', 'Cart camera', 'Drone'];
  const spots = ['With players', 'At landing', 'At green'];
  return `
    <div class="stack"><span class="label">I am running</span>
      <div class="grid2">${cams.map((c) => `<button class="pick" data-act="cam" data-v="${c}" aria-pressed="${ui.cam === c}">${c}</button>`).join('')}</div></div>
    <div class="stack"><span class="label">I am standing</span>
      <div class="grid3">${spots.map((c) => `<button class="pick" data-act="spot" data-v="${c}" aria-pressed="${ui.spot === c}">${c}</button>`).join('')}</div></div>
    <button class="btn blue big" data-act="take">Got it. Keep this take</button>
    <button class="btn" data-act="card">I changed the card or battery</button>
    <p class="muted small">No need to log when recording starts and stops. That is read from the files later. Say which camera, where, and what was worth keeping.</p>`;
}

function micStates(entries, group) {
  const bad = {};
  for (const e of liveEntries(entries)) if (e.type === 'mic' && e.groupId === group.id) bad[e.playerId] = e.state === 'down';
  return bad;
}

function audioBody(ev, group, entries) {
  const bad = micStates(entries, group);
  const players = groupPlayers(ev, group);
  if (!players.length) return '<p class="muted">This group has no players yet.</p>';
  return `
    <div class="stack"><span class="label">Who is wearing which mic</span>
      ${players.map((p, i) => `<div class="mic ${bad[p.id] ? 'bad' : ''}">
        <span><strong>Mic ${i + 1}</strong><br><span class="muted small">${esc(p.name)}</span></span>
        <button class="btn ${bad[p.id] ? 'danger' : ''}" data-act="mic" data-id="${p.id}" data-n="${i + 1}">${bad[p.id] ? 'Problem. Tap when fixed' : 'Working. Tap if it drops'}</button>
      </div>`).join('')}
    </div>
    <p class="muted small">Tap a mic when it drops out, and again when it is fixed. The editor sees exactly which stretch of that voice to replace.</p>`;
}

function entryRow(e, ev, withUndo) {
  return `<div class="entry"><span class="t">${clockText(e.at)}</span><span class="j job-${esc(e.job)}">${esc(e.job)}</span><span class="x">${esc(describe(e, ev))}</span>${withUndo ? `<button class="btn quiet small" data-act="void" data-id="${e.id}" style="min-height: 44px">Undo</button>` : ''}</div>`;
}

function crewView() {
  const ev = currentEvent();
  if (!ev) return homeView();
  if (!ev.groups.length) return `<div class="bar"><button class="btn quiet" data-act="home">Back</button></div><p>This event has no groups yet.</p><button class="btn primary" data-act="edit" data-id="${ev.id}">Add groups</button>`;
  let group = currentGroup(ev);
  if (!group) { group = ev.groups[0]; ui.groupId = group.id; }
  const hole = currentHole(ev);
  ui.hole = hole.n;
  const entries = store.entries(ev.id);
  const body = ui.job === 'Scorer' ? scorerBody(ev, group, hole, entries) : ui.job === 'Notes' ? notesBody() : ui.job === 'Camera' ? cameraBody() : audioBody(ev, group, entries);
  const mine = liveEntries(entries).filter((e) => e.groupId === group.id);
  const match = matchStatus(ev, entries, group);
  const recent = mine.slice(-6).reverse();
  return `
    <div class="bar">
      <button class="btn quiet" data-act="home">Events</button>
      <select data-field="group" aria-label="Group" style="width: auto; min-width: 0; flex: 0 1 180px">${ev.groups.map((g) => `<option value="${g.id}" ${g.id === group.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>
      <span class="clock" id="clock">${clockText(Date.now())}</span>
    </div>
    <div class="grid4 tabs" role="group" aria-label="Your job">${JOBS.map((j) => `<button data-act="job" data-v="${j}" aria-pressed="${ui.job === j}">${j}</button>`).join('')}</div>
    <div class="hole">
      <button class="step" data-act="hole" data-d="-1" aria-label="Previous hole" ${hole.n <= 1 ? 'disabled' : ''}>&lsaquo;</button>
      <div style="text-align: center"><h1>Hole ${hole.n}</h1><span class="muted small">Par ${hole.par}${hole.yards ? ', ' + hole.yards + ' yds' : ''}${match ? '. ' + esc(match.text) : ''}</span></div>
      <button class="step" data-act="hole" data-d="1" aria-label="Next hole" ${hole.n >= ev.holes.length ? 'disabled' : ''}>&rsaquo;</button>
    </div>
    ${body}
    <div class="log">
      <div class="row"><span class="label grow">${esc(group.name)} timeline, all jobs: ${mine.length}</span><button class="btn quiet small" data-act="timeline" data-id="${ev.id}" style="min-height: 44px">See all</button></div>
      ${recent.length ? recent.map((e) => entryRow(e, ev, false)).join('') : '<p class="muted small">Nothing logged for this group yet.</p>'}
    </div>`;
}

function timelineView() {
  const ev = currentEvent();
  if (!ev) return homeView();
  let list = liveEntries(store.entries(ev.id));
  const total = list.length;
  if (ui.filterGroup !== 'all') list = list.filter((e) => e.groupId === ui.filterGroup);
  if (ui.filterJob !== 'all') list = list.filter((e) => e.job === ui.filterJob);
  const groupName = (id) => (ev.groups.find((g) => g.id === id) || {}).name || '';
  return `
    <div class="bar"><button class="btn quiet" data-act="back-crew">Back</button><span class="title">${esc(ev.name || 'Event')}</span><span style="width: 56px"></span></div>
    <h1>Timeline</h1>
    <p class="muted">${total} ${total === 1 ? 'entry' : 'entries'} saved on this phone. Newest first.</p>
    <div class="row">
      <select data-field="filter-group" aria-label="Show group"><option value="all">All groups</option>${ev.groups.map((g) => `<option value="${g.id}" ${ui.filterGroup === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>
      <select data-field="filter-job" aria-label="Show job"><option value="all">All jobs</option>${JOBS.map((j) => `<option ${ui.filterJob === j ? 'selected' : ''}>${j}</option>`).join('')}</select>
    </div>
    <div class="stack">${list.length ? list.slice().reverse().map((e) => `<div class="card stack" style="padding: 10px 12px; gap: 2px"><span class="muted small">${esc(groupName(e.groupId))}, hole ${e.hole}${e.by ? ', by ' + esc(e.by) : ''}</span>${entryRow(e, ev, true)}</div>`).join('') : '<p class="muted">Nothing here yet.</p>'}</div>
    <h2>Take the log with you</h2>
    <p class="muted small">The spreadsheet opens in Excel or Numbers. The full file keeps everything, including undone entries.</p>
    <div class="row wrap">
      <button class="btn grow" data-act="export-csv" ${total ? '' : 'disabled'}>Save as a spreadsheet</button>
      <button class="btn grow" data-act="export-json" ${total ? '' : 'disabled'}>Save the full file</button>
    </div>`;
}

function settingsView() {
  const s = store.settings;
  const opt = (v, label) => `<button class="pick" data-act="appearance" data-v="${v}" aria-pressed="${s.appearance === v}">${label}</button>`;
  return `
    <div class="bar"><button class="btn quiet" data-act="home">Back</button><span class="title">Settings</span><span style="width: 56px"></span></div>
    <div class="stack"><span class="label">Appearance</span>
      <div class="grid3">${opt('light', 'Light')}${opt('dark', 'Dark')}${opt('auto', 'Match phone')}</div>
      <p class="muted small">Light is easiest to read in sunlight.</p></div>
    <label class="field">Your name<span class="hint">Saved with every entry you log, so the editor knows who to ask.</span>
      <input type="text" data-field="my-name" value="${esc(s.name)}" autocapitalize="words" placeholder="Your name"></label>
    <div class="card stack">
      <strong>Where your log lives</strong>
      <p class="small">Everything is saved on this phone only. Use Timeline, then Save, to get it off the phone. Sending entries to a shared event from several phones comes in a later version.</p>
    </div>
    <p class="muted small">Version ${VERSION}</p>`;
}

function render() {
  const view = { home: homeView, setup: setupView, crew: crewView, timeline: timelineView, settings: settingsView }[ui.route] || homeView;
  app.innerHTML = view() + (ui.toast ? `<div class="toast" role="status">${esc(ui.toast)}</div>` : '');
}

// ---------- setup helpers ----------

function draftFrom(ev, isNew) {
  return {
    ...JSON.parse(JSON.stringify(ev)), isNew,
    groups: (ev.groups.length ? ev.groups : [{ id: null, name: 'Group 1', tee: '', playerIds: [] }]).map((g) => ({
      id: g.id, name: g.name, tee: g.tee || '',
      text: g.playerIds.map((id) => ev.players.find((p) => p.id === id)).filter(Boolean).map((p) => (p.team ? `${p.name}, ${p.team}` : p.name)).join('\n'),
    })),
  };
}

function saveDraft() {
  const d = ui.draft;
  const old = store.event(d.id);
  const players = [];
  const groups = d.groups.map((g, i) => {
    const prior = old ? old.players.filter((p) => (old.groups.find((x) => x.id === g.id) || { playerIds: [] }).playerIds.includes(p.id)) : [];
    const list = parsePlayers(g.text, prior);
    players.push(...list);
    return { id: g.id || blankEvent().id, name: g.name.trim() || 'Group ' + (i + 1), tee: g.tee.trim(), playerIds: list.map((p) => p.id) };
  });
  const ev = {
    id: d.id, name: d.name.trim() || 'Untitled event', course: d.course.trim(), tees: d.tees || '', createdAt: d.createdAt,
    holes: d.holes.map((h) => ({ n: h.n, par: Math.min(6, Math.max(3, parseInt(h.par, 10) || 4)), yards: parseInt(h.yards, 10) > 0 ? parseInt(h.yards, 10) : null })),
    players, groups,
  };
  if (!store.saveEvent(ev)) { toast('Could not save. This phone is out of storage.'); return; }
  toast('Event saved');
  go('home', { draft: null });
}

async function courseSearch() {
  const c = ui.course;
  const q = c.q.trim();
  if (q.length < 3) { c.error = 'Type at least three letters of the course name.'; render(); return; }
  Object.assign(c, { busy: true, error: '', results: null, holes: null });
  render();
  try {
    const res = await fetch(`${COURSE_API}/courses/search?q=${encodeURIComponent(q)}`);
    if (!res.ok) throw new Error('bad status');
    const data = await res.json();
    c.results = (data.courses || []).slice(0, 8).map((r) => ({ id: r.id, name: r.name || r.course_name, city: r.city || '', state: r.state || '' }));
  } catch (e) {
    c.error = 'Course lookup is not reachable right now. You can type the pars and yards in below.';
  }
  c.busy = false;
  render();
}

async function coursePick(id) {
  const c = ui.course;
  const picked = (c.results || []).find((r) => r.id === id);
  Object.assign(c, { busy: true, error: '' });
  render();
  try {
    const res = await fetch(`${COURSE_API}/courses/${encodeURIComponent(id)}/holes`);
    if (!res.ok) throw new Error('bad status');
    const data = await res.json();
    const holes = (data.holes || []).filter((h) => h.number >= 1 && h.number <= 18);
    if (!holes.length) throw new Error('no holes');
    const tees = [...new Set(holes.flatMap((h) => Object.keys(h.yardages || {})))];
    c.holes = { list: holes, tees };
    if (picked) ui.draft.course = [picked.name, picked.city, picked.state].filter(Boolean).join(', ');
    if (!tees.length) applyCourse(null);
  } catch (e) {
    c.error = 'That course has no hole details available. You can type the pars and yards in below.';
  }
  c.busy = false;
  render();
}

function applyCourse(tee) {
  const c = ui.course;
  for (const h of c.holes.list) {
    const slot = ui.draft.holes.find((x) => x.n === h.number);
    if (!slot) continue;
    if (h.par) slot.par = h.par;
    const yd = tee && h.yardages ? h.yardages[tee] : null;
    slot.yards = yd || null;
  }
  ui.draft.tees = tee ? tee[0].toUpperCase() + tee.slice(1) : '';
  Object.assign(c, { results: null, holes: null, q: '' });
  toast('Pars and yards filled in. Check them against the scorecard.');
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fileSafe = (s) => (s || 'event').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event';

// ---------- actions ----------

const actions = {
  home: () => go('home'),
  settings: () => go('settings'),
  new: () => { ui.course = { q: '', busy: false, results: null, holes: null, error: '' }; go('setup', { draft: draftFrom(blankEvent(), true) }); },
  sample: () => { store.saveEvent(sampleEvent()); toast('Sample event added'); render(); },
  edit: (el) => { ui.course = { q: '', busy: false, results: null, holes: null, error: '' }; go('setup', { draft: draftFrom(store.event(el.dataset.id), false) }); },
  open: (el) => {
    const ev = store.event(el.dataset.id);
    const last = store.settings.last;
    const same = last && last.eventId === ev.id && ev.groups.some((g) => g.id === last.groupId);
    go('crew', { eventId: ev.id, groupId: same ? last.groupId : (ev.groups[0] || {}).id || null, job: same ? last.job : 'Scorer', hole: same ? last.hole : 1, result: null, yards: '', playerId: null });
    primeYards(); render();
  },
  timeline: (el) => go('timeline', { eventId: el.dataset.id, cameFrom: ui.route }),
  'back-crew': () => go(ui.cameFrom === 'crew' ? 'crew' : 'home'),
  'add-group': () => { ui.draft.groups.push({ id: null, name: 'Group ' + (ui.draft.groups.length + 1), tee: '', text: '' }); render(); },
  'remove-group': (el) => { ui.draft.groups.splice(Number(el.dataset.i), 1); render(); },
  'save-event': saveDraft,
  'delete-event': () => {
    if (!ui.confirmDelete) { ui.confirmDelete = true; render(); return; }
    store.deleteEvent(ui.draft.id); toast('Event deleted'); go('home', { draft: null });
  },
  'course-search': courseSearch,
  'course-pick': (el) => coursePick(el.dataset.id),
  'course-tees': (el) => { applyCourse(el.dataset.tee); render(); },
  job: (el) => { ui.job = el.dataset.v; remember(); render(); },
  hole: (el) => { setHole(ui.hole + Number(el.dataset.d)); render(); },
  player: (el) => { ui.playerId = el.dataset.id; ui.result = null; primeYards(); render(); },
  result: (el) => { ui.result = el.dataset.r; render(); },
  yards: (el) => { const v = Math.max(0, (parseInt(ui.yards, 10) || 0) + Number(el.dataset.d)); ui.yards = v ? String(v) : ''; render(); },
  'save-shot': () => {
    const ev = currentEvent(); const group = currentGroup(ev); const hole = currentHole(ev);
    const st = holeState(store.entries(ev.id), group.id, hole.n, group.playerIds)[ui.playerId];
    if (!ui.result || !st || st.score !== null) return;
    const yards = parseInt(ui.yards, 10) > 0 ? parseInt(ui.yards, 10) : null;
    if (add(ev, { type: 'shot', playerId: ui.playerId, shot: st.strokes + 1, yards, result: ui.result }, 'Scorer')) { ui.result = null; ui.yards = ''; }
    render();
  },
  undo: () => {
    const ev = currentEvent();
    const mine = liveEntries(store.entries(ev.id)).filter((e) => e.device === store.settings.device && e.groupId === ui.groupId);
    const last = mine[mine.length - 1];
    if (!last) { toast('Nothing of yours to undo in this group'); render(); return; }
    store.addEntry(makeVoid(last, ctx(ev)));
    toast('Undone: ' + describe(last, ev)); ui.result = null; primeYards(); render();
  },
  void: (el) => {
    const ev = currentEvent();
    const e = store.entries(ev.id).find((x) => x.id === el.dataset.id);
    if (e) { store.addEntry(makeVoid(e, ctx(ev))); toast('Undone: ' + describe(e, ev)); }
    render();
  },
  'finish-hole': () => {
    const ev = currentEvent();
    add(ev, { type: 'hole-done' }, 'Scorer');
    if (ui.hole < ev.holes.length) setHole(ui.hole + 1); else toast('Last hole finished');
    render();
  },
  highlight: () => { const ev = currentEvent(); if (add(ev, { type: 'highlight', text: 'Highlight, hole ' + ui.hole }, 'Notes')) toast('Highlight marked'); render(); },
  quick: (el) => { add(currentEvent(), { type: 'note', text: el.dataset.text }, 'Notes'); render(); },
  note: () => { const t = ui.note.trim(); if (!t) return; if (add(currentEvent(), { type: 'note', text: t }, 'Notes')) ui.note = ''; render(); },
  cam: (el) => { if (ui.cam !== el.dataset.v) { ui.cam = el.dataset.v; add(currentEvent(), { type: 'camera', text: 'Now running ' + ui.cam, camera: ui.cam, spot: ui.spot }, 'Camera'); } render(); },
  spot: (el) => { if (ui.spot !== el.dataset.v) { ui.spot = el.dataset.v; add(currentEvent(), { type: 'camera', text: `${ui.cam} moved: ${ui.spot.toLowerCase()}`, camera: ui.cam, spot: ui.spot }, 'Camera'); } render(); },
  take: () => { if (add(currentEvent(), { type: 'take', text: 'Keep this take, ' + ui.cam, camera: ui.cam, spot: ui.spot }, 'Camera')) toast('Take marked'); render(); },
  card: () => { add(currentEvent(), { type: 'camera', text: ui.cam + ': new card or battery', camera: ui.cam }, 'Camera'); render(); },
  mic: (el) => {
    const ev = currentEvent(); const group = currentGroup(ev);
    const bad = micStates(store.entries(ev.id), group)[el.dataset.id];
    const p = ev.players.find((x) => x.id === el.dataset.id);
    add(ev, { type: 'mic', playerId: p.id, state: bad ? 'ok' : 'down', text: `Mic ${el.dataset.n} (${p.name}) ${bad ? 'fixed' : 'dropped out'}` }, 'Audio');
    render();
  },
  appearance: (el) => { store.setSettings({ appearance: el.dataset.v }); applyTheme(); render(); },
  'export-csv': () => { const ev = currentEvent(); download(fileSafe(ev.name) + '-log.csv', toCSV(ev, store.entries(ev.id)), 'text/csv'); },
  'export-json': () => { const ev = currentEvent(); download(fileSafe(ev.name) + '-log.json', JSON.stringify({ app: 'round-reel-crew', version: VERSION, event: ev, entries: store.entries(ev.id) }, null, 2), 'application/json'); },
};

function setHole(n) {
  const ev = currentEvent();
  ui.hole = Math.min(ev.holes.length, Math.max(1, n));
  ui.result = null;
  primeYards(); remember();
}

/** On the tee the yardage is the hole's length. After that it is left for the scorer to enter. */
function primeYards() {
  const ev = currentEvent(); const group = currentGroup(ev);
  if (!ev || !group) return;
  const hole = currentHole(ev);
  const pid = ui.playerId || group.playerIds[0];
  const st = holeState(store.entries(ev.id), group.id, hole.n, group.playerIds)[pid];
  ui.yards = st && st.strokes === 0 && hole.yards ? String(hole.yards) : '';
}

app.addEventListener('click', (event) => {
  const el = event.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (fn) fn(el);
});

app.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target.dataset.field === 'note') actions.note();
  if (event.key === 'Enter' && event.target.dataset.field === 'course-q') { event.preventDefault(); courseSearch(); }
});

// Typing never redraws the page, so the keyboard stays up and the cursor stays put.
function onField(event) {
  const el = event.target; const f = el.dataset.field;
  if (!f) return;
  const i = Number(el.dataset.i);
  const d = ui.draft;
  switch (f) {
    case 'yards': ui.yards = el.value; break;
    case 'note': ui.note = el.value; break;
    case 'name': d.name = el.value; break;
    case 'course': d.course = el.value; break;
    case 'course-q': ui.course.q = el.value; break;
    case 'group-name': d.groups[i].name = el.value; break;
    case 'group-tee': d.groups[i].tee = el.value; break;
    case 'group-players': d.groups[i].text = el.value; break;
    case 'hole-par': d.holes[i].par = el.value; break;
    case 'hole-yards': d.holes[i].yards = el.value; break;
    case 'my-name': store.setSettings({ name: el.value.trim() }); break;
    default: break;
  }
}
app.addEventListener('input', onField);
app.addEventListener('change', (event) => {
  const el = event.target; const f = el.dataset.field;
  if (f === 'group') { ui.groupId = el.value; ui.playerId = null; ui.result = null; primeYards(); remember(); render(); }
  if (f === 'filter-group') { ui.filterGroup = el.value; render(); }
  if (f === 'filter-job') { ui.filterJob = el.value; render(); }
});

setInterval(() => { const c = document.getElementById('clock'); if (c) c.textContent = clockText(Date.now()); }, 1000);
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

applyTheme();
render();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
