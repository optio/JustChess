# Business Overview

> Historical baseline retained from earlier scans. The Current footer sections below supersede conflicting identity/presentation statements. Outside-focus prose is preserved, not newly verified.

JustChess is a self-hosted chess application for anonymous friend games, pass-along play, five Stockfish levels and browser-local training. Invitations identify a six-character room; bearer seat tokens establish control without accounts. Training includes eighteen authored lessons, six puzzle themes and twelve positions across four endgame categories.

The server persists rooms, seats, games, moves, join requests and push delivery state. Training progress, preferences and saved seat credentials remain in the browser. There is no discovered account, payment or public matchmaking subsystem. A single server worker is required by process-local coordination.

Current persistence supports SQLite and optional PostgreSQL selected by nonempty DATABASE_URL. This intent adds account-free player identity, a bookmarkable cross-device recovery link, moderated nicknames, selection growth and personalized game results/confetti. That earlier absence finding is historical; the current footer section records the implemented client. Existing room-specific seat transfer is single-use and lasts ten minutes; it is not a durable identity bookmark.



## Current compact-footer focus

Account-free identity is now implemented: the shared footer sets a nickname and exposes a durable private recovery link. Recovery restores nickname and game seats across devices; link regeneration changes recovery without ending existing sessions. This intent improves footer density and clarity, adds explicit saved/edit nickname states and replaces native confirmation. It does not require a new player API contract.

## Saved-positions focus (2026-11-26)

The next intent lets a player store a position ("situation") for later training, then watch the computer play it, play it against the computer, or play it against a friend, and delete stored positions. Today the only positions a player can train from are authored ones: lessons, puzzles and endgames (files on the server). Nothing a player produces in a game is kept for training. Player-owned server data so far is the profile (nickname, recovery) and seat ownership, keyed by `players.player_id`; see architecture.md "Saved-positions seams".

## Saved positions, as built (verified 2026-12-06)

Saved positions shipped. A seated player saves the position of a playing game (at most 20 per game). They list, rename and delete saved positions under Training, Saved, and start a new room from one in three ways: against the computer, with a friend (a waiting friend room), or "watch", where the computer plays both sides at the viewer's pace (pause, step, best line) until the viewer takes over White or Black. "Back to the saved position" resets computer, pass-along and watch rooms; takeback never goes below the saved position. See api-documentation.md "Saved positions routes" and architecture.md "Saved positions as built".

## Computer replaces a player who left (issue #2 focus, 2026-12-06)

Today, when one player of an online friend game stays away long enough (by default 24 hours, `rooms.claim_win_away_hours`), the other player can only end the game with "Claim win (opponent left)". Issue #2 adds a second choice next to it, "Play the computer instead": the computer takes the absent player's side in the current position at a level the remaining player picks, for either seat. From the switch on, the game no longer counts toward the room score. If the friend who left comes back through the game link, they take their side back and the game continues online. Claim win must keep working, and every change shows live.

The nearest existing behaviour is the computer stand-in for a friend room that is still waiting for its second player. A later joiner takes over the computer's seat. Today that path works only before a friend has joined, and only seat A can start it. See architecture.md "Seats, presence, claim win and the stand-in" for the rules that constrain the new feature.

