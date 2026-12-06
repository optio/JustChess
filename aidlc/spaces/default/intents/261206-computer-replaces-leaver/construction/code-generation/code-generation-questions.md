# Code Generation Plan Approval

AI-DLC built this plan without asking because plan approval is off for this
piece of work. This file is the record and asks nothing; to look at a plan
before it is built, ask in chat.

## Plan Approval

Built without asking: plan approval is off for this piece of work (from scope express).

- Builds: "Play the computer instead" next to "Claim win (opponent left)": the computer takes the absent player's seat (moving the remaining player to seat A when needed), the game stops counting, an...
- Touches: justchess/rooms.py, justchess/db.py (runtime table), justchess/api.py, justchess/live.py, justchess/summaries.py, justchess/players.py, justchess/games.py (snapshot field), static/js/api.j...
- Tests: about 14 requirement-driven tests: Python core tests (rooms and API on SQLite), one PostgreSQL round trip, node tests for the view model, Your games and the room flow

Full plan: aidlc/spaces/default/intents/261206-computer-replaces-leaver/construction/code-generation/code-generation-plan.md
Test instructions: aidlc/spaces/default/intents/261206-computer-replaces-leaver/construction/code-generation/unit-test-instructions.md

[Approval Fingerprint]: sha256:v3:a23d274939a61cc369841899a9293061e257879acd0d2b8c5eb8a16b78e18c77
[Planned Source]: 45dc8e7f4880e1e6881ad1df36537352ce2ee2228986a3d4954311908b2afd9a


[Answer]: Plan approval off
