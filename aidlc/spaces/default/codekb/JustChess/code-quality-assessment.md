# Code Quality Assessment

> Historical baseline retained from earlier scans. The Current footer sections below supersede conflicting identity/presentation statements. Outside-focus prose is preserved, not newly verified.

## Verified strengths

Server-authoritative legal moves and replayed histories preserve repetition and outcomes. Version checks, short explicit transactions and per-room locks protect local mutation ordering. Tokens are hashed at rest and omitted from invitation links/logging. Origin/body controls, push destination checks and safe content loaders constrain input. Engine results are revalidated after asynchronous computation. Frontend pure reducers and injected clocks/network/storage support isolated tests.

## Current risks and intent implications

SQLite and PostgreSQL now share schema version 4 and a deliberately small compatibility adapter. New schema/SQL must work on both: the adapter handles qmarks outside single-quoted literals but explicitly assumes no comments or dollar-quoted SQL. New identity tables/columns require a version/startup strategy. SQLite archives/replaces older or unmarked files; PostgreSQL refuses unsupported or occupied unversioned schemas unchanged. A naïve version bump would archive existing SQLite rooms and refuse existing PostgreSQL startup. The user explicitly permits deletion/recreation because the app is not live and requires no backward compatibility. A migration is unnecessary for this feature, but recreation must be deliberately supported for both backends. No database was touched during this scan.

One worker remains required. Synchronous DB operations may block async requests; a remote database adds latency. api.py and the frontend shell have substantial orchestration responsibilities. Push event claims intentionally have no retry after a crash. In-memory rate/decline records reset on restart. These are observed limits, not changes made here.

## Verification boundary

The runtime, frontend, content loaders, authored lesson/endgame content and configuration were deeply read. Database/environment regression files were deeply read; remaining Python/Node/browser tests were inventoried and selected test names inspected. Tests include temporary SQLite fixtures, fake UCI, optional real-engine/browser/push checks. SQLite introspection/IntegrityError assertions should remain backend-specific. No test, build, live database, coverage measurement or security audit ran. README historical pass counts are not current verification. No committed deployment automation was discovered in the root inventory.


## Focused quality findings (2026-11-15)

Naming and explicit error handling: good in inspected storage/domain helpers. Function size: fair; large app/game/API orchestrators were only skimmed. Test presence: good for existing storage and settings, with broader browser/room/result coverage located. Duplication: fair; board choices appear in settings.js, boot.js, settings-panel.js and tokens.css. Dead code was not exhaustively assessed.

Personalized outcomes must distinguish watchers, pass-along uncounted practice, computer rooms, rematches with swapped colours and finished pages reopened later. Existing end lifecycle animates only a newly ended game and cancels on rematch. Confetti should preserve that lifecycle and reduced-motion behavior. Existing renderers use textContent, a suitable seam for untrusted nicknames; moderation rules (languages, normalization, length, false positives, updates) remain undecided.

No tests/builds or database connections ran in this focused scan. Only the two listed JavaScript storage/settings tests were deeply read; prior broad verification prose above is historical and demoted in the timestamp scope. No current test pass counts or code coverage are claimed.


## Current footer findings and verification boundary

Focused naming/error handling: good; renderers use textContent and credential requests avoid query strings. UI state clarity: fair; focused field preservation exists but there is no saved/edit state and no pending guard on nickname/regenerate controls. Clipboard fallback focuses a bookmarkable anchor and should remain usable after consolidation. A render may overwrite transient operation status; preserve errors/input deliberately during the new async edit flow.

Density is driven by two wrapping rows, broad margins and multiple explanatory lines, rather than a compact footer group. Inline icons need accessible labels and usable targets; saved nickname should be readonly until explicit edit. Compact styling should wrap without horizontal overflow or shrinking keyboard targets.

Existing browser tests depend on player-save and player-link, set the nickname field directly and override window.confirm before regeneration. Update those expectations for edit activation and actual modal confirm/cancel/Escape/focus return. Add meaningful failure/pending coverage; current Node tests exercise the client, not mountPlayerFooter DOM states. No tests, builds, screenshot checks or browser runs were executed for this scan. Backend/persistence and other prior prose are not reverified.

## Saved-positions findings (2026-11-26)

Risk: `SCHEMA_VERSION` changes do not migrate data (db.py docstring), so this feature must add tables only through `RUNTIME_SCHEMA`. Tests use temporary databases (tests/core/conftest.py, per HANDOVER); a new table needs SQLite and PostgreSQL-adapter coverage like the existing runtime tables. The engine queue is shared with live games, so any computer-vs-computer demo needs the endgame trainer's busy refusal and wait limit. No tests or builds were run for this scan.

## Seats, claims and stand-in findings (2026-12-06, issue #2)

Strengths: rule-bearing docstrings in rooms.py, games.py, api.py and saved.py; refusals returned as `DomainError` with fixed messages; every mutation runs under the room lock in one transaction, with the version checked; engine replies revalidated before they are applied; per-viewer snapshots built once per broadcast; a pure, Node-testable view model.

Constraints and risks for issue #2 (each recorded once here; architecture.md explains the mechanisms):

1. **The computer sits only in seat B** (db.py CHECKs). When seat A left, the remaining player must move to seat A, and every slot-keyed field must move with them (see dependencies.md "Data keyed by slot"). `token_hash` is UNIQUE, so free seat B's hash before writing it to A.
2. **Returning friend**: today a stand-in join gives a fresh token to anyone who opens the link (`_take_over_computer_seat`). To give the side back to the friend who left, keep the leaver's token hash (and their `player_id` link) through the switch and recognise it on join. Also decide what happens when a stranger opens the link.
3. **Counting**: the join route calls `games.mark_counted` for any created seat, which would count the substituted game again when the friend returns. The issue says the game stays uncounted from the switch on.
4. **Claim win after the switch**: claim routes and buttons are turned off in computer mode (`_refuse_in_computer_room`, `claimsOf`). Keeping claim win available needs a deliberate exception or a separate mode flag.
5. **Computer-mode extras**: `can_switch_side` (any time in computer mode), takeback, hint, resign, and "Wait for a friend instead" (`set_mode(..., "waiting")` deletes the computer seat) would all light up for the new room. Decide which stay.
6. **Live re-binding**: the hub keeps `Connection.slot` from the hello, and `broadcast_local` does not move a socket whose token now holds the other slot. The client's seat store also keeps the old slot. A slot move needs a `seat-moved` plus re-open, or a hub re-identify.
7. **set_mode is seat-A-only and online-refusing**: either seat may start the new switch, so it needs its own route or mode transition rather than a relaxed `set_mode`.
8. **Engine availability**: the switch must roll back with 503 when the engine is down, as `/mode` does today.

Quality ratings for the analyzed files: naming good; error handling good (fixed messages, 409 with the snapshot); function size fair (api.py 2204, app.js 1174, game.js 1045 lines); duplication fair (mode rules spread over rooms, saved, api and pass-along.js); tests present by name for stand-in, sides, takeover, live and saved positions. No tests, builds or coverage were run.

