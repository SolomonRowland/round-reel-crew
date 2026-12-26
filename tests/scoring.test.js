import test from 'node:test';
import assert from 'node:assert/strict';
import { liveEntries, holeState, scoreName, matchStatus, teamHoleScores, describe, toCSV } from '../js/scoring.js';
import { makeEntry, makeVoid, newId } from '../js/log.js';

const event = {
  id: 'ev', name: 'Test', holes: [{ n: 1, par: 4, yards: 320 }, { n: 2, par: 5, yards: 475 }, { n: 3, par: 3, yards: 175 }],
  players: [{ id: 's', name: 'Solomon', team: 'Blue' }, { id: 'j', name: 'John', team: 'Blue' }, { id: 'd', name: 'Daniel', team: 'Red' }, { id: 'm', name: 'Mike', team: 'Red' }],
  groups: [{ id: 'g1', name: 'Group 1', playerIds: ['s', 'j', 'd', 'm'] }],
};
let clock = 1000;
const shot = (playerId, hole, n, result, yards) =>
  makeEntry({ type: 'shot', playerId, shot: n, result, yards }, { now: (clock += 1000), eventId: 'ev', groupId: 'g1', hole, job: 'Scorer', tz: 360 });
const play = (playerId, hole, results) => results.map((r, i) => shot(playerId, hole, i + 1, r));

test('ids are unique', () => {
  const ids = new Set();
  for (let i = 0; i < 5000; i += 1) ids.add(newId(42));
  assert.equal(ids.size, 5000);
});

test('hole state counts strokes and stops at holed', () => {
  const entries = play('s', 1, ['Fairway', 'Green', 'Holed']);
  const st = holeState(entries, 'g1', 1, ['s', 'j']);
  assert.deepEqual(st.s, { strokes: 3, last: 'Holed', score: 3 });
  assert.deepEqual(st.j, { strokes: 0, last: null, score: null });
});

test('a penalty costs an extra stroke', () => {
  const entries = play('s', 1, ['Penalty', 'Green', 'Holed']);
  assert.equal(holeState(entries, 'g1', 1, ['s']).s.score, 4);
});

test('undo removes an entry without deleting it', () => {
  const entries = play('s', 1, ['Fairway', 'Green']);
  const undo = makeVoid(entries[1], { now: 9e6, eventId: 'ev', job: 'Scorer', tz: 0 });
  const all = [...entries, undo];
  assert.equal(all.length, 3);
  assert.equal(liveEntries(all).length, 1);
  assert.equal(holeState(all, 'g1', 1, ['s']).s.strokes, 1);
  assert.equal(undo.groupId, 'g1');
});

test('entries from another hole or group are ignored', () => {
  const entries = [...play('s', 1, ['Fairway']), ...play('s', 2, ['Rough', 'Rough'])];
  entries.push(makeEntry({ type: 'shot', playerId: 's', shot: 1, result: 'Green' }, { now: 5, eventId: 'ev', groupId: 'g2', hole: 1, job: 'Scorer', tz: 0 }));
  assert.equal(holeState(entries, 'g1', 1, ['s']).s.strokes, 1);
});

test('score names', () => {
  assert.equal(scoreName(3, 4), 'Birdie');
  assert.equal(scoreName(4, 4), 'Par');
  assert.equal(scoreName(3, 5), 'Eagle');
  assert.equal(scoreName(5, 4), 'Bogey');
  assert.equal(scoreName(6, 4), 'Double bogey');
  assert.equal(scoreName(8, 4), '+4');
  assert.equal(scoreName(1, 3), 'Hole in one');
});

test('better-ball match status', () => {
  assert.equal(matchStatus(event, [], event.groups[0]).text, 'Not started');
  const entries = [
    ...play('s', 1, ['Fairway', 'Green', 'Holed']), ...play('j', 1, ['Rough', 'Green', 'Green', 'Holed']),
    ...play('d', 1, ['Fairway', 'Green', 'Green', 'Holed']), ...play('m', 1, ['Bunker', 'Green', 'Green', 'Green', 'Holed']),
  ];
  assert.equal(matchStatus(event, entries, event.groups[0]).text, 'Blue 1 up thru 1');
  entries.push(...play('s', 2, ['Fairway', 'Fairway', 'Green', 'Green', 'Holed']), ...play('d', 2, ['Fairway', 'Green', 'Green', 'Holed']));
  assert.equal(matchStatus(event, entries, event.groups[0]).text, 'All square thru 2');
  assert.deepEqual(teamHoleScores(event, entries, event.groups[0])[0].best, { Blue: 3, Red: 4 });
});

test('a hole only one team has finished does not count yet', () => {
  const entries = play('s', 1, ['Green', 'Holed']);
  assert.equal(matchStatus(event, entries, event.groups[0]).text, 'Not started');
});

test('a group without two teams has no match', () => {
  const solo = { ...event, players: [{ id: 's', name: 'Solomon', team: '' }], groups: [{ id: 'g1', name: 'G', playerIds: ['s'] }] };
  assert.equal(matchStatus(solo, [], solo.groups[0]), null);
});

test('plain words and spreadsheet export', () => {
  const e = shot('s', 1, 2, 'Green', 152);
  assert.equal(describe(e, event), 'Solomon, shot 2, 152 yds, green');
  const note = makeEntry({ type: 'note', text: 'He said "wow", twice' }, { now: 5000, eventId: 'ev', groupId: 'g1', hole: 1, job: 'Notes', by: 'Sam', tz: 0 });
  const csv = toCSV(event, [e, note, makeVoid(e, { now: 6000, eventId: 'ev', job: 'Scorer', tz: 0 })]);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('time_iso,time_ms,group,hole,job'));
  assert.ok(lines[1].includes('"He said ""wow"", twice"'));
  assert.ok(lines[1].includes('1970-01-01T00:00:05.000Z'));
});
