// Everything is saved on the phone first, so the app keeps working with no signal.
import { newId } from './log.js';

const KEY = 'rrc.v1';

const DEFAULTS = () => ({
  settings: { appearance: 'light', name: '', device: newId() },
  events: [],
  entries: {},
});

export function createStore(storage) {
  let data = DEFAULTS();
  try {
    const raw = storage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      data = { ...DEFAULTS(), ...parsed, settings: { ...DEFAULTS().settings, ...(parsed.settings || {}) } };
    }
  } catch (e) {
    data = DEFAULTS();
  }

  const save = () => {
    try {
      storage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      return false;
    }
  };

  return {
    get settings() { return data.settings; },
    setSettings(patch) { data.settings = { ...data.settings, ...patch }; return save(); },
    events() { return data.events; },
    event(id) { return data.events.find((e) => e.id === id) || null; },
    saveEvent(event) {
      const i = data.events.findIndex((e) => e.id === event.id);
      if (i >= 0) data.events[i] = event; else data.events.push(event);
      if (!data.entries[event.id]) data.entries[event.id] = [];
      return save();
    },
    deleteEvent(id) {
      data.events = data.events.filter((e) => e.id !== id);
      delete data.entries[id];
      return save();
    },
    entries(eventId) { return data.entries[eventId] || []; },
    addEntry(entry) {
      if (!data.entries[entry.eventId]) data.entries[entry.eventId] = [];
      const list = data.entries[entry.eventId];
      entry.seq = list.length + 1;
      list.push(entry);
      return save();
    },
    exportAll() { return JSON.parse(JSON.stringify(data)); },
  };
}

export function blankEvent(now = Date.now()) {
  const holes = [];
  for (let n = 1; n <= 18; n += 1) holes.push({ n, par: 4, yards: null });
  return { id: newId(now), name: '', course: '', tees: '', holes, players: [], groups: [], createdAt: now };
}

/** Turns "Solomon, Blue" lines into players. Keeps the ids of players whose names did not change. */
export function parsePlayers(text, existing = []) {
  const out = [];
  for (const line of text.split('\n')) {
    const [rawName, rawTeam] = line.split(',');
    const name = (rawName || '').trim();
    if (!name) continue;
    const team = (rawTeam || '').trim();
    const old = existing.find((p) => p.name.toLowerCase() === name.toLowerCase() && !out.some((o) => o.id === p.id));
    out.push({ id: old ? old.id : newId(), name, team: team ? team[0].toUpperCase() + team.slice(1).toLowerCase() : '' });
  }
  return out;
}

/** A ready-made event to try the app with. Hole data for 1 to 7 is Edgebrook's white tees. */
export function sampleEvent(now = Date.now()) {
  const ev = blankEvent(now);
  ev.name = 'Sample: Blue v Red';
  ev.course = 'Edgebrook Country Club, Sandwich, Illinois';
  ev.tees = 'White';
  const known = [[4, 320], [5, 475], [3, 175], [4, 330], [4, 419], [5, 475], [4, 335]];
  known.forEach(([par, yards], i) => { ev.holes[i] = { n: i + 1, par, yards }; });
  const names = [['Solomon', 'John', 'Daniel', 'Mike'], ['Aaron', 'Ben', 'Caleb', 'Drew'], ['Eli', 'Finn', 'Grant', 'Hank'], ['Isaac', 'Jake', 'Kyle', 'Luke']];
  const tees = ['8:00 AM', '8:10 AM', '8:20 AM', '8:30 AM'];
  names.forEach((four, g) => {
    const ids = four.map((name, i) => {
      const p = { id: newId(now + g * 10 + i), name, team: i < 2 ? 'Blue' : 'Red' };
      ev.players.push(p);
      return p.id;
    });
    ev.groups.push({ id: newId(now + 100 + g), name: 'Group ' + (g + 1), tee: tees[g], playerIds: ids });
  });
  return ev;
}
