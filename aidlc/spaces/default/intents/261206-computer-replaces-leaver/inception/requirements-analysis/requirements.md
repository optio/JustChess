# Requirements: The computer takes over from a player who left

## Intent Analysis

- **Goal:** a player whose online opponent has left can finish the game against the computer instead of only claiming the win. Today *Claim win (opponent left)* is the only way out, and it ends the game. [desc] GitHub issue #2
- **Type:** enhancement of existing online play (brownfield), touching rooms and seats, the room API, the live updates and the game screen.
- **Scope:** multi-component (server room logic, API, client view model and game screen), one room type (online friend rooms).
- **Complexity:** standard. The computer can only sit in seat B, so seats have to be swapped when the creator is the one who left (codekb component-inventory.md, "Computer Stand-in" and "Room Modes and Seat Moves").
- **Depth:** Minimal (express plan).

## Functional Requirements

### FR1: Offer to play the computer when the opponent has left
- **FR1.1** The game screen shall show *Play the computer instead* exactly when it shows *Claim win (opponent left)*: an online game in progress, the viewer holds a seat, and the opponent's presence is "abandoned" (not connected and last seen more than `rooms.claim_win_away_hours` ago). [desc]
- **FR1.2** Both players can use it, the room's creator (seat A) and the player who joined (seat B). [desc]
- **FR1.3** Choosing it asks for the computer's level with the same level choice the game already uses when the computer sits in for a friend who hasn't joined yet. Cancelling changes nothing. [desc]
- **FR1.4** The server shall refuse the switch (409, with the room unchanged) when the opponent is not abandoned, the game is not in progress, the room is not an online room with two people, or the caller has no seat (403).
- **FR1.5** *Claim win (opponent left)* keeps working unchanged for as long as the switch has not been made. [desc]

### FR2: The computer plays the absent player's side
- **FR2.1** After the switch the computer plays the absent player's colour from the current position, at the chosen level. If it is the computer's turn, it moves. [desc]
- **FR2.2** The remaining player always ends up in seat A and the computer in seat B. If the absent player held seat A, the remaining player moves to seat A, and everything stored per seat moves with them: room score, colour in the current game, rematch request, player link, notification settings, and their saved seat on their devices. [desc] (database constraint: the computer may only sit in seat B)
- **FR2.3** The remaining player's devices keep working without reloading: the game shows the same board, their colour and the computer as opponent. A watcher keeps watching.
- **FR2.4** Both players' devices and watchers see the switch live (the room broadcast that already carries every move). [desc]

### FR3: Counting
- **FR3.1** From the switch on, the current game doesn't count toward the friends' room score, whatever its result. [desc]
- **FR3.2** The game stays uncounted after the friend comes back (FR4). The next game in the room counts as usual once two people play it. [Q3]

### FR4: The side can be taken back through the game link
- **FR4.1** While the computer plays the absent player's side, anyone who opens the game link takes that side over from the computer (the same rule as a friend joining a room where the computer sits in). The game continues from the current position as a normal online game. [Q1]
- **FR4.2** The friend who left, opening the game again on their own device, takes the side back through the same path, without having to know their seat was replaced. [desc] [Q1]
- **FR4.3** Both players are told live that a person took over from the computer (the existing announcement "Your friend took over from the computer."). [desc]

### FR5: What the remaining player can do after the switch
- **FR5.1** The remaining player has the same tools as in other games where the computer sits in: hint, takeback, resign and switching colours. [Q2]
- **FR5.2** *Stop the computer* removes the computer from the absent player's side. The game keeps its position, waits for a friend to take that side through the game link, and accepts no moves until then. [Q2]
- **FR5.3** *Claim win (opponent left)* no longer shows after the switch: the opponent is the computer. [desc]

### FR6: Telling the friend who left
- **FR6.1** When the friend who left opens the app again, their "Your games" list shows that the computer is playing their side in that game (for example "The computer is playing for you"). [Q4]
- **FR6.2** Opening that game shows a short note that the computer took over their side, before or as they take it back. [Q4]
- **FR6.3** No push notification is sent for the switch. [Q4]

## Non-Functional Requirements

- **NFR1 Consistency:** the switch is one database transaction: either all seat data, score, colours and the computer's seat change together, or nothing changes. Verified on SQLite and on PostgreSQL 17.
- **NFR2 Engine unavailable:** when the computer engine is unavailable the switch is refused with 503 and the room is unchanged (same rule as starting a stand-in from the room menu).
- **NFR3 Responsiveness:** the switch answers within 1 s at the 95th percentile on the local stack (excluding the computer's first move), and the other devices see it within the existing live update time (2 s move-delivery SLO).
- **NFR4 Security:** only a player holding a seat token for the room can make the switch; the absent player's old seat token stops working for that seat after the switch (it can only join again through the link like anyone else). No token appears in logs or in responses to other players.
- **NFR5 Compatibility:** no core schema change; `SCHEMA_VERSION` stays 5. Any new data goes into an additive runtime table, as the stand-in and saved positions already do. Existing rooms, games and tests keep working.
- **NFR6 Accessibility:** the new button and note follow the existing game-screen patterns (real buttons with text labels, keyboard reachable, announced through the existing live region).

## Constraints

- The computer may only sit in seat B, and a computer seat has no token hash (database CHECKs in db.py). [codekb]
- Production runs on Vercel serverless with Neon PostgreSQL. Preview and Production share the database, so tests on the Preview must not destroy data.
- Plain ES modules on the client (no framework); FastAPI on the server.

## Assumptions

- The level choice offers the same levels and the same default as the existing stand-in level dialog. [assumption] Reuse keeps the two flows consistent.
- "Anyone with the link" (Q1) includes the friend who left: their old seat token no longer matches a seat, so their device joins through the link like a newcomer. To tell them (FR6), the server remembers which player and seat token the computer replaced. [assumption] Needed to satisfy both Q1 and Q4.
- After *Stop the computer*, the room behaves like a friend room waiting for a friend whose game already has moves: whoever opens the link takes the empty side. [assumption] Same as stopping a stand-in today.
- Switching colours after the switch follows the existing computer-room rule (any time while the game is playing). [assumption]

## Out of Scope

- Push notifications for the switch (Q4).
- Changing when a player counts as "left" (the 24-hour setting stays as it is).
- Letting the computer take over in pass-along games or lobby computer games.
- Counting the game again after the friend returns (Q3).

## Open Questions

None. The design step decides how the seat swap and the live connections move from seat B to seat A.
