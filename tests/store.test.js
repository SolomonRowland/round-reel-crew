import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, blankEvent, parsePlayers, sampleEvent } from '../js/store.js';
import { makeEntry } from '../js/log.js';

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, data };
}

test('defaults to the light appearance', () => {
  assert.equal(createStore(fakeStorage()).settings.appearance, 'light');
});

test('events and entries survive a reload', () => {
  const storage = fakeStorage();
  const a = createStore(storage);
  const ev = sampleEvent(1000);
  a.saveEvent(ev);
  a.addEntry(makeEntry({ type: 'note', text: 'hi' }, { now: 5, eventId: ev.id, groupId: ev.groups[0].id, hole: 1, job: 'Notes', tz: 0 }));
  a.setSettings({ appearance: 'dark', name: 'Sam' });
  const b = createStore(storage);
  assert.equal(b.events().length, 1);
  assert.equal(b.entries(ev.id).length, 1);
  assert.equal(b.entries(ev.id)[0].seq, 1);
  assert.equal(b.settings.appearance, 'dark');
  assert.equal(b.settings.device, a.settings.device);
});

test('damaged storage starts clean and a full phone reports failure', () => {
  assert.equal(createStore(fakeStorage({ 'rrc.v1': '{not json' })).events().length, 0);
  const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  assert.equal(createStore(full).saveEvent(blankEvent()), false);
});

test('deleting an event removes its log', () => {
  const s = createStore(fakeStorage());
  const ev = sampleEvent();
  s.saveEvent(ev);
  s.deleteEvent(ev.id);
  assert.equal(s.events().length, 0);
  assert.deepEqual(s.entries(ev.id), []);
});

test('sample event has four groups of four on two teams', () => {
  const ev = sampleEvent();
  assert.equal(ev.groups.length, 4);
  assert.equal(ev.players.length, 16);
  assert.equal(new Set(ev.players.map((p) => p.id)).size, 16);
  assert.equal(ev.holes.length, 18);
  assert.deepEqual(ev.holes[0], { n: 1, par: 4, yards: 320 });
  for (const g of ev.groups) assert.deepEqual(g.playerIds.map((id) => ev.players.find((p) => p.id === id).team), ['Blue', 'Blue', 'Red', 'Red']);
});

test('players are read from lines and keep their ids when edited', () => {
  const first = parsePlayers('Solomon, blue\n\n  John ,BLUE\nDaniel');
  assert.deepEqual(first.map((p) => [p.name, p.team]), [['Solomon', 'Blue'], ['John', 'Blue'], ['Daniel', '']]);
  const second = parsePlayers('John, Red\nSolomon, Blue\nMike, Red', first);
  assert.equal(second[0].id, first[1].id);
  assert.equal(second[1].id, first[0].id);
  assert.equal(second[0].team, 'Red');
  assert.ok(!first.some((p) => p.id === second[2].id));
});
