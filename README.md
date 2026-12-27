# Round Reel Crew

A logging app for film crews shooting golf videos with several groups on the course at once.
Each crew member opens it on a phone, picks a group and a job, and taps what happens.
Every entry is saved with the exact time, group, hole and player, so the editor starts with an organized log instead of a pile of footage.

## What works in version 0.2

- People: save players, crew, vendors and others once, with phone and email, and pull them into any event.
- Event setup in six steps: basics, players, format, teams and groups, crew, rules.
- Formats: stroke play, match play, best ball, scramble, shamble, alternate shot, Chapman, skins, Stableford, modified Stableford, and a custom game. Any format can be scored another way, and a round can be split into several formats over different holes.
- Rules that follow the format, with extras, advantages and your own rules that can be switched on or off.
- The scoring screen follows the format: one ball per team in a scramble or alternate shot, one per player otherwise.
- Four jobs on the course, each with its own color: Scorer, Notes, Camera, Audio.
- Crew tasks for before, during and after the shoot.
- A day overview to print, save as a PDF or share as text.
- Works with no signal. Everything saves on the phone. Undo never deletes anything.
- Timeline with spreadsheet (CSV) and full (JSON) export.
- Light appearance by default for sunlight. Dark and Match phone are in Settings.

## Not built yet

- Accounts, and sending entries from several phones to one shared event (needs a server).
- Handicap strokes hole by hole (needs each hole's stroke index).
- The event board and the desktop studio that lines footage up with the log.

## Run it

There is no build step. Serve the folder and open it:

    npm start        # http://localhost:8080
    npm test         # unit tests for scoring, the log and storage

Course lookup uses OpenGolfAPI. Course data is (c) OpenStreetMap contributors, ODbL.
