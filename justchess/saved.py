"""Saved positions: keep a position from a game and start new games from it.

A position is stored as the game's move list (UCI, space-separated) from the
standard start, because every board is rebuilt by replaying moves
(``games.replay_board``). Starting a game from it inserts those moves into the
new game (``games.seed_moves``), so repetition and the 50-move rule keep the
full history. Rows live in the additive runtime tables ``saved_positions``
(owned by a player, deleted with them) and ``room_origins`` (one per room
started from a position, deleted with the room); ``SCHEMA_VERSION`` is
unchanged.

Rules:

- **Save** (FR1): a seated player, a playing game of any kind (computer,
  pass-along, online friend). At most ``PER_GAME_LIMIT`` positions per player
  from one game (FR1.4); no overall limit. The name is generated (FR3.2).
- **Ownership** (FR2.2): every read and write is scoped to the player; another
  player's position answers 404 "No such saved position".
- **Start** (FR5.1, FR6.1, FR7.1): ``computer`` makes a computer room,
  ``friend`` a waiting friend room, ``watch`` a friend room whose seat B the
  computer stands in for, with ``autoplay`` on: the computer may then also play
  seat A's side, but only when seat A explicitly asks (``computer-move``), so
  the viewer controls the pace. A friend opening the link takes seat B as in
  any stand-in room (FR7.4); the room turns online and autoplay ends.
- **Reset** (FR5.2, FR7.5): back to the saved position in a computer or
  pass-along room; refused in an online friend room. Takeback stops at the
  saved position (FR5.4). Every later game in the room is seeded again.
- **Take over** (FR7.3): in a watch room seat A takes ``white`` or ``black``;
  autoplay ends and colours swap when needed.
"""
from __future__ import annotations

import secrets
import sqlite3
import time
import unicodedata

import chess

from justchess import DomainError, games, players, rooms

PER_GAME_LIMIT = 20
MAX_NAME = 60
KINDS = ("computer", "friend", "watch")

NOT_FOUND = "No such saved position"
LIMIT_REACHED = f"You've already saved {PER_GAME_LIMIT} positions from this game"
NOT_PLAYING = "You can save a position only while the game is being played"
SEATED_ONLY = "Only a player in this game can save its position"
NAME_RULES = f"Choose a name of 1 to {MAX_NAME} characters"
NO_ORIGIN = "This game didn't start from a saved position"
NO_RESET_ONLINE = "Going back to the saved position isn't available in a game with a friend online"
NOT_WATCHING = "The computer isn't playing both sides in this game"
UNKNOWN_KIND = "Unknown way to play"
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


# --- names ------------------------------------------------------------------

def clean_name(value: object) -> str:
    """FR3.3: 1-60 characters after trimming and collapsing spaces, no control characters."""
    if not isinstance(value, str):
        raise DomainError(400, NAME_RULES)
    clean = " ".join(unicodedata.normalize("NFKC", value).split())
    if not 1 <= len(clean) <= MAX_NAME or any(unicodedata.category(c).startswith("C") for c in clean):
        raise DomainError(400, NAME_RULES)
    return clean


def auto_name(board: chess.Board, opponent: str, now: float) -> str:
    """FR3.2: "Move 14, White to move, vs Tomek, 26 Nov" (UTC date)."""
    side = "White" if board.turn == chess.WHITE else "Black"
    day = time.gmtime(now)
    return clean_name(f"Move {board.fullmove_number}, {side} to move, vs {opponent}, {day.tm_mday} {MONTHS[day.tm_mon - 1]}")[:MAX_NAME]


def _opponent(conn: sqlite3.Connection, code: str, room: rooms.Room, slot: str) -> str:
    if room.mode == rooms.MODE_PASS_ALONG:
        return "pass-along"
    other = rooms.get_seats(conn, code).get(rooms.other_slot(slot))
    if other is not None and other.is_computer:
        return f"the computer ({(room.computer_level or '').capitalize()})"
    return players.names(conn, code).get(rooms.other_slot(slot)) or "a friend"


# --- rows -------------------------------------------------------------------

def _view(row: sqlite3.Row) -> dict[str, object]:
    board = chess.Board(row["fen"])
    return {"id": row["position_id"], "name": row["name"], "fen": row["fen"], "colour": row["colour"],
            "sideToMove": "white" if board.turn == chess.WHITE else "black", "opponent": row["opponent"],
            "plies": len(row["moves"].split()) if row["moves"] else 0, "createdAt": row["created_at"]}


def _row(conn: sqlite3.Connection, player_id: str, position_id: object) -> sqlite3.Row:
    if not isinstance(position_id, str):
        raise DomainError(404, NOT_FOUND)
    row = conn.execute("SELECT * FROM saved_positions WHERE position_id = ? AND player_id = ?",
                       (position_id, player_id)).fetchone()
    if row is None:
        raise DomainError(404, NOT_FOUND)
    return row


def save(conn: sqlite3.Connection, player_token: str | None, code: str, seat_token: str | None,
         now: float) -> dict[str, object]:
    """FR1: store the current position of the seat's playing game for the player."""
    player = players.authenticate(conn, player_token)
    seat = rooms.find_seat(conn, code, seat_token)
    if seat is None:
        raise DomainError(403, SEATED_ONLY)
    room, game = rooms.get_room(conn, code), games.current_game(conn, code)
    if game.status != games.PLAYING:
        raise DomainError(409, NOT_PLAYING)
    count = conn.execute("SELECT count(*) FROM saved_positions WHERE player_id = ? AND source_game_id = ?",
                         (player["player_id"], game.game_id)).fetchone()[0]
    if count >= PER_GAME_LIMIT:
        raise DomainError(409, LIMIT_REACHED)
    moves = games.load_moves(conn, game.game_id)
    board = games.replay_board(moves)
    opponent = _opponent(conn, code, room, seat.slot)
    position_id = secrets.token_urlsafe(12)
    conn.execute("INSERT INTO saved_positions (position_id, player_id, name, moves, fen, colour, source_game_id, "
                 "opponent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                 (position_id, player["player_id"], auto_name(board, opponent, now), " ".join(m.uci for m in moves),
                  board.fen(), game.colour_of(seat.slot), game.game_id, opponent, now))
    return _view(_row(conn, player["player_id"], position_id))


def list_for(conn: sqlite3.Connection, player_token: str | None) -> list[dict[str, object]]:
    """FR3.1: the player's positions, newest first."""
    player = players.authenticate(conn, player_token)
    rows = conn.execute("SELECT * FROM saved_positions WHERE player_id = ? ORDER BY created_at DESC, position_id",
                        (player["player_id"],)).fetchall()
    return [_view(row) for row in rows]


def rename(conn: sqlite3.Connection, player_token: str | None, position_id: object, name: object) -> dict[str, object]:
    """FR3.3."""
    player = players.authenticate(conn, player_token)
    _row(conn, player["player_id"], position_id)
    conn.execute("UPDATE saved_positions SET name = ? WHERE position_id = ?", (clean_name(name), position_id))
    return _view(_row(conn, player["player_id"], position_id))


def delete(conn: sqlite3.Connection, player_token: str | None, position_id: object) -> None:
    """FR3.4: games already started from it keep their own copy (``room_origins``)."""
    player = players.authenticate(conn, player_token)
    _row(conn, player["player_id"], position_id)
    conn.execute("DELETE FROM saved_positions WHERE position_id = ?", (position_id,))


# --- starting games ---------------------------------------------------------

def start(conn: sqlite3.Connection, player_token: str | None, position_id: object, kind: str, level: str | None,
          colour: str, now: float) -> tuple[str, str]:
    """FR4.1, FR5.1, FR6.1, FR7.1: create the room, seed its first game; return (code, seat A token).

    ``colour`` is seat A's colour, already resolved from "random" by the caller.
    """
    player = players.authenticate(conn, player_token)
    row = _row(conn, player["player_id"], position_id)
    if kind not in KINDS:
        raise DomainError(400, UNKNOWN_KIND)
    if colour not in games.COLOURS:
        raise DomainError(400, rooms.UNKNOWN_COLOUR)
    if kind != "friend" and level not in rooms.COMPUTER_LEVELS:
        raise DomainError(400, rooms.UNKNOWN_LEVEL)
    white_slot = "A" if colour == "white" else "B"
    ucis = row["moves"].split()
    if kind == "computer":
        room, _seat, token = rooms.create_computer_room(conn, now, level, white_slot)
        game = games.create_computer_game(conn, room.code, white_slot, now)
    else:
        room, _seat, token = rooms.create_room(conn, now)
        game = games.create_first_game(conn, room.code, now, white_slot)
    games.seed_moves(conn, game, ucis, now)
    if kind == "watch":
        rooms.set_mode(conn, room.code, rooms.get_seats(conn, room.code)["A"], rooms.MODE_COMPUTER, now, level)
    conn.execute("INSERT INTO room_origins (room_code, name, moves, autoplay) VALUES (?, ?, ?, ?)",
                 (room.code, row["name"], row["moves"], 1 if kind == "watch" else 0))
    players.attach(conn, player_token, room.code, token)
    return room.code, token


# --- rooms started from a position ------------------------------------------

def origin_of(conn: sqlite3.Connection, code: str) -> sqlite3.Row | None:
    return conn.execute("SELECT * FROM room_origins WHERE room_code = ?", (code,)).fetchone()


def autoplay_on(conn: sqlite3.Connection, code: str, room: rooms.Room | None = None) -> bool:
    """True while the computer may play seat A's side too (a watch room still in computer mode)."""
    origin = origin_of(conn, code)
    if origin is None or not origin["autoplay"]:
        return False
    return (room or rooms.get_room(conn, code)).mode == rooms.MODE_COMPUTER


def computer_slots(conn: sqlite3.Connection, code: str, room: rooms.Room, explicit: bool) -> frozenset[str]:
    """The seats the computer plays now: B in a computer room, plus A in a watch room when asked explicitly.

    While autoplay is on nothing is played without an explicit ask, so the
    viewer's page sets the pace (FR7.1).
    """
    if room.mode != rooms.MODE_COMPUTER:
        return frozenset()
    if autoplay_on(conn, code, room):
        return frozenset({"A", "B"}) if explicit else frozenset()
    return frozenset({"B"})


def origin_view(conn: sqlite3.Connection, code: str, room: rooms.Room) -> dict[str, object] | None:
    """The snapshot's ``origin``: ``{name, plies, autoplay, canReset}`` or None."""
    origin = origin_of(conn, code)
    if origin is None:
        return None
    return {"name": origin["name"], "plies": len(origin["moves"].split()) if origin["moves"] else 0,
            "autoplay": autoplay_on(conn, code, room), "canReset": room.mode != rooms.MODE_ONLINE}


def floor_of(conn: sqlite3.Connection, code: str) -> int:
    """FR5.4: the number of seeded plies takeback may not go below (0 for an ordinary room)."""
    origin = origin_of(conn, code)
    return len(origin["moves"].split()) if origin is not None and origin["moves"] else 0


def seed_new_game(conn: sqlite3.Connection, code: str, now: float) -> None:
    """Play again: a new game in a room started from a position starts from it again."""
    origin = origin_of(conn, code)
    if origin is None or not origin["moves"]:
        return
    game = games.current_game(conn, code)
    if not games.load_moves(conn, game.game_id):
        games.seed_moves(conn, game, origin["moves"].split(), now)


def reset_room(conn: sqlite3.Connection, code: str, version: int | None) -> games.Game:
    """FR5.2, FR7.5: back to the saved position (not in an online friend room)."""
    origin = origin_of(conn, code)
    if origin is None:
        raise DomainError(409, NO_ORIGIN)
    if rooms.get_room(conn, code).mode == rooms.MODE_ONLINE:
        raise DomainError(409, NO_RESET_ONLINE)
    return games.reset_to(conn, games.current_game(conn, code), floor_of(conn, code), version)


def take_over_side(conn: sqlite3.Connection, code: str, seat: rooms.Seat, colour: str) -> None:
    """FR7.3: seat A plays ``colour`` from now on; the computer keeps only the other side."""
    if colour not in games.COLOURS:
        raise DomainError(400, rooms.UNKNOWN_COLOUR)
    if seat.slot != "A":
        raise DomainError(403, rooms.CREATOR_ONLY)
    if not autoplay_on(conn, code):
        raise DomainError(409, NOT_WATCHING)
    game = games.current_game(conn, code)
    games.require_playing(game)
    if game.colour_of("A") != colour:
        rooms.switch_side(conn, code, seat, colour)
    conn.execute("UPDATE room_origins SET autoplay = 0 WHERE room_code = ?", (code,))
    games.bump_version(conn, games.current_game(conn, code))
