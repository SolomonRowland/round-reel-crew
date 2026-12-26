# Round Reel Crew

A logging app for film crews shooting golf videos with several groups on the course at once.
Each crew member opens it on a phone, picks a group and a job, and taps what happens.
Every entry is saved with the exact time, group, hole and player, so the editor starts with an organized log instead of a pile of footage.

## What works in version 0.1

- Set up an event: course, pars and yards, groups, players and teams.
- Four jobs on the course: Scorer (shots, yards, results, score), Notes (highlights and comments), Camera (which camera, where, takes worth keeping), Audio (which mic dropped and when).
- Works with no signal. Everything saves on the phone.
- Undo never deletes anything. It adds a "void" entry, so the full history is kept.
- Timeline of everything logged, with spreadsheet (CSV) and full (JSON) export.
- Light appearance by default for reading in sunlight. Dark and Match phone are in Settings.

## Not built yet

- Sending entries from several phones to one shared event (needs a server).
- The event board and the desktop studio that lines footage up with the log.

## Run it

There is no build step. Serve the folder and open it:

    npm start        # http://localhost:8080
    npm test         # unit tests for scoring, the log and storage

Course lookup uses OpenGolfAPI. Course data is (c) OpenStreetMap contributors, ODbL.
