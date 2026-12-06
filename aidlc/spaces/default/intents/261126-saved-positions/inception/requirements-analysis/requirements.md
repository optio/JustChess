# Requirements: Saved Positions

## Intent Analysis

Initial description: "Add a feature that allows the user to store a situation for later training, against CPU or player. To either see how CPU does the situation, or try against CPU or another player. User should be able to delete previously stored situations." [desc]

The player wants to keep interesting moments from their own games and come back to them: watch how the computer would handle the position, then play it themselves against the computer or a friend, as many times as they like. The feature turns any ongoing game into training material that follows the player across devices.

- Type: new feature on an existing app (brownfield). Scope: multi-component (game screen, Training page, rooms and games on the server, player profile).
- Workflow-selected scope: express, Minimal depth. [scope]

## Functional Requirements

### FR1 Save a position from a game
- **FR1.1** A seated player can save the current position of an ongoing game of any kind: against the computer, pass-along, or online with a friend. [Q1] Pass: a "Save position" control on the game screen stores the board as it is now. Watchers and finished games do not get the control.
- **FR1.2** A saved position records the moves played so far, the side to move, the saver's colour in that game, the opponent (computer level, friend's nickname, or pass-along), and the date. Pass: reopening the position shows exactly the saved board with the right side to move.
- **FR1.3** After saving, the app clearly says the position is kept under Training, in the "Saved" tab, with a link there. [Q8] Pass: the confirmation names Training and Saved and links to `/learn/saved`.
- **FR1.4** At most 20 positions can be saved from any one game by the same player. There is no overall limit. [Q9] Pass: the 21st save from the same game is refused with a clear message, and saving from another game still works.

### FR2 Keep saved positions with the player profile
- **FR2.1** Saved positions belong to the player's anonymous profile on the server, so they appear on every device restored with the private player link. [Q2] Pass: a position saved on one device is listed on another device after restoring the same player link.
- **FR2.2** Only the owning player can list, rename, open or delete their saved positions. Pass: a request with another player's token is refused, and the response reveals no position details.

### FR3 List, name and delete saved positions
- **FR3.1** The Training page has a "Saved" tab listing the player's saved positions, newest first. Each row shows its name, a small board preview or a description of the side to move, and the date. [Q8] Pass: the tab lists every saved position. With none, it shows a short hint explaining how to save one from a game.
- **FR3.2** Each position gets an automatic name, for example "Move 14, White to move, vs Tomek, 26 Nov". [Q7] Pass: a fresh save shows that name.
- **FR3.3** The player can rename a position (1 to 60 characters, the same character rules as nicknames). [Q7] Pass: the new name is shown everywhere the position appears. An empty or too-long name is refused with a message.
- **FR3.4** The player can delete a position after confirming in a styled dialog. Games already started from it are not affected. [Q8] [desc] Pass: Cancel keeps the position, Delete removes it from the list on every device, and an existing game from it still plays.

### FR4 Choose a colour when starting from a saved position
- **FR4.1** Starting a game from a saved position against the computer or a friend (FR5, FR6) asks for a colour each time: White, Black or Random. The colour the player had when saving is preselected and labelled as recommended. [Q6] Pass: the dialog opens with the saver's colour selected, and the player can pick another.

### FR5 Play a saved position against the computer
- **FR5.1** "Play the computer" starts a normal computer game (chosen level and colour) whose board begins at the saved position. It appears in Your games, with takeback, hints and resign as usual. [Q4] Pass: the new game shows the saved board, and the computer moves first when it is the computer's turn.
- **FR5.2** "Back to the saved position" resets the game to the saved position at any time. [Q4] Pass: after several moves, pressing it (and confirming) shows the saved board again with the same side to move.
- **FR5.3** Your games and the game screen show that the game started from a saved position, with its name. [Q4] Pass: the game row reads, for example, "From saved: Move 14 …".
- **FR5.4** Takeback never goes back past the saved position. Pass: with no moves since the saved position, takeback is unavailable.

### FR6 Play a saved position against another player
- **FR6.1** "Play a friend" starts a friend game whose board begins at the saved position, shared with a link like any friend game. Pass-along can be switched on as usual. [Q5] Pass: a friend opening the link joins and sees the saved board. Switching to pass-along works as in any friend game.
- **FR6.2** The game shows that it started from a saved position, as in FR5.3. "Back to the saved position" (FR5.2) is available while the game is pass-along. [assumption] Pass: the label shows in both players' views, and the reset button shows only in pass-along.

### FR7 Watch the computer play a saved position
- **FR7.1** "Watch the computer" opens a game in which the computer plays both sides from the saved position at a level the player chooses. Moves come at a pace a person can follow. The watcher can pause, resume and step one move forward while paused. [Q3] Pass: moves appear one at a time; pause stops them; step plays exactly one move.
- **FR7.2** The screen also shows the computer's best line, the next few moves it expects, for the current position. [Q3] Pass: a line of at least 3 moves in standard notation is shown and updates after each move.
- **FR7.3** At any point the player can take over either side and continue against the computer. The game then plays like FR5.1. [Q3] Pass: after "Take over White", the computer stops moving White and the player moves White.
- **FR7.4** The watch game has the usual share code and link. Another real player who opens it can take over a side with the existing take-over request. [Q3] Pass: a second browser opening the link can take a computer-held side and play it.
- **FR7.5** "Back to the saved position" (FR5.2) is available in the watch game, so the demonstration can be replayed. [assumption] Pass: the reset shows the saved board, and the computer resumes from there.

## Non-Functional Requirements

- **NFR1 Data safety.** The feature adds tables only through the additive runtime-schema path and never changes `SCHEMA_VERSION`, so existing SQLite and PostgreSQL data is kept. It works on both databases. Pass: tests run against SQLite and the PostgreSQL adapter, and production data is untouched by deploying.
- **NFR2 Privacy and abuse.** Saved positions are reachable only with the owner's player token. Their ids are not guessable. Save, rename and delete are rate-limited like the other player actions. Inputs are validated: moves are replayed legally, and names are length- and character-checked. Pass: tests cover a foreign token, an invalid move list and an over-long name.
- **NFR3 Shared engine.** Watch games (FR7) and the best line use the shared engine queue with the same busy refusal and limits as computer games, so live games keep their priority. Pass: when the engine is busy or down, the watch screen says so and nothing breaks.
- **NFR4 Accessibility and layout.** New controls are keyboard reachable with visible focus and accessible names. Text contrast is at least 4.5:1 and controls at least 3:1. The new screens work from 320 px wide up to desktop, with touch targets of at least 44 px. Pass: contrast checks and browser tests at 320, 390 and 1280 px.
- **NFR5 Responsiveness.** Save, list, rename and delete answer within 1 second on the production setup under normal load. Pass: measured in browser tests against the local server; no endpoint replays more than one game per request.
- **NFR6 Tests.** Each FR has at least one automated test, and the existing suite stays green (express Minimal strategy). Pass: pytest, node tests and CI are green.

## Constraints

- Boards are rebuilt by replaying stored moves from the standard start (code notes, architecture.md "Saved-positions seams"). A position is therefore stored as its move list, and games from it are seeded with those moves.
- Schema version changes discard data. New tables go only in the runtime schema (code-quality-assessment.md).
- The seats table only lets the computer hold seat B. Watch games (FR7) must work within that rule or with an additive table; the design stage decides how.
- Production runs several instances on Vercel with Neon PostgreSQL. Real-time updates must keep using the existing broadcast path.

## Assumptions

- [assumption] Saving requires the anonymous player profile the app already creates for every browser. A browser without one creates it on first save.
- [assumption] "Back to the saved position" in an online friend game (FR6.2) is left out to avoid one player wiping the other's moves; "Play again" starts again from the saved position instead. It is offered in computer, pass-along and watch games.
- [assumption] "Play again" after a game from a saved position starts again from the saved position, with the usual colour rules.
- [assumption] The watch game step control goes forward only; going back uses "Back to the saved position".
- [assumption] With no overall limit (FR1.4), the normal rate limits are the only safeguard against excessive saving.

## Out of Scope

- Saving from the trainers (lessons, puzzles, endgames), from finished games, or as a watcher. [Q1]
- Entering a position by FEN or setting up pieces by hand. [Q1]
- Sharing a saved-positions list with other players, or exporting and importing it.

## Open Questions

None.

## Sources

- [desc] Initial description: the verbatim request above.
- [scope] Workflow-selected scope: express.
- [Q1]–[Q9] and Follow-up 1: answers in requirements-analysis-questions.md.
- Code notes: aidlc/spaces/default/codekb/JustChess/ (business-overview.md, architecture.md, code-structure.md).
