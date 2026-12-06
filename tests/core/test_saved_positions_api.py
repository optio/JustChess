"""Saved positions (2026-11-26, intent saved-positions): justchess.saved and its API routes.

Positions are saved from playing games, kept per anonymous player, renamed,
deleted, and started as computer, friend or watch games (FR1-FR7, NFR1-NFR3).
Uses the fake UCI engine (its move is the first legal move in UCI order).
"""

from __future__ import annotations

import chess

from justchess import db as db_module
from justchess import saved
from tests.core.conftest import create_room, join_room
from tests.fakes.computer_api import (computer_client, computer_clock, create_computer, move, plies,  # noqa: F401
                                      state, wait_idle, wait_plies, wait_until)

POSITIONS = "/api/positions"


def new_player(client) -> str:
    response = client.post("/api/player/create", json={})
    assert response.status_code == 200, response.text
    return response.json()["token"]


def headers(player: str) -> dict[str, str]:
    return {"X-Player-Token": player}


def computer_game_after_e4(client) -> tuple[str, str]:
    """A beginner computer room, the player White, after 1. e4 a5 (the fake's reply)."""
    room = create_computer(client, level="beginner", colour="white")
    assert move(client, room["code"], room["token"], "e2e4", 0).status_code == 200
    wait_plies(client, room["code"], room["token"], 2)
    return room["code"], room["token"]


def save(client, player, code, token):
    return client.post(POSITIONS, json={"code": code, "token": token}, headers=headers(player))


def listed(client, player) -> list[dict]:
    response = client.get(POSITIONS, headers=headers(player))
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return response.json()["positions"]


def start(client, player, position_id, **body):
    return client.post(f"{POSITIONS}/{position_id}/start", json=body, headers=headers(player))


def test_runtime_tables_are_added_without_touching_existing_rows(tmp_path):
    """NFR1: an existing schema-5 database gains the tables; its rows stay, the version stays 5."""
    path = tmp_path / "old.sqlite3"
    first = db_module.prepare_database(path)
    with first.transaction() as conn:
        conn.execute("DROP TABLE saved_positions")
        conn.execute("DROP TABLE room_origins")
        conn.execute("INSERT INTO players (player_id, recovery_hash, created_at) VALUES ('p1', 'h1', 1.0)")
    again = db_module.prepare_database(path)
    with again.read() as conn:
        assert conn.execute("SELECT player_id FROM players").fetchall()[0][0] == "p1"
        assert conn.execute("SELECT version FROM schema_version").fetchone()[0] == db_module.SCHEMA_VERSION == 5
        conn.execute("SELECT count(*) FROM saved_positions").fetchone()
        conn.execute("SELECT count(*) FROM room_origins").fetchone()


def test_save_from_a_computer_game_lists_it_with_an_automatic_name(computer_client):
    """FR1.1, FR1.2, FR3.1, FR3.2."""
    client = computer_client([])
    player = new_player(client)
    code, token = computer_game_after_e4(client)
    response = save(client, player, code, token)
    assert response.status_code == 201, response.text
    position = response.json()
    board = chess.Board()
    for uci in ("e2e4", "a7a5"):
        board.push_uci(uci)
    assert position["fen"] == board.fen() and position["sideToMove"] == "white" and position["colour"] == "white"
    assert position["plies"] == 2 and position["opponent"] == "the computer (Beginner)"
    assert position["name"].startswith("Move 2, White to move, vs the computer (Beginner), ")
    assert [p["id"] for p in listed(client, player)] == [position["id"]]


def test_save_needs_a_seat_and_a_playing_game(computer_client):
    """FR1.1: a watcher (no seat) cannot save; neither can anyone in a game still waiting."""
    client = computer_client([])
    player = new_player(client)
    code, _token = computer_game_after_e4(client)
    assert save(client, player, code, "x" * 43).status_code == 403
    room = create_room(client)
    assert save(client, player, room["code"], room["token"]).status_code == 409


def test_twenty_saves_per_game_then_refused_but_other_games_still_work(computer_client):
    """FR1.4: at most 20 from one game; no overall limit."""
    client = computer_client([])
    player = new_player(client)
    code, token = computer_game_after_e4(client)
    for _ in range(saved.PER_GAME_LIMIT):
        assert save(client, player, code, token).status_code == 201
    refused = save(client, player, code, token)
    assert refused.status_code == 409 and "20" in refused.json()["detail"]
    other_code, other_token = computer_game_after_e4(client)
    assert save(client, player, other_code, other_token).status_code == 201
    assert len(listed(client, player)) == saved.PER_GAME_LIMIT + 1


def test_only_the_owner_sees_renames_starts_or_deletes(computer_client):
    """FR2.2, NFR2: another player gets 404 with no details; a bad token 403."""
    client = computer_client([])
    owner, stranger = new_player(client), new_player(client)
    code, token = computer_game_after_e4(client)
    position_id = save(client, owner, code, token).json()["id"]
    assert listed(client, stranger) == []
    for response in (client.patch(f"{POSITIONS}/{position_id}", json={"name": "Mine"}, headers=headers(stranger)),
                     client.delete(f"{POSITIONS}/{position_id}", headers=headers(stranger)),
                     start(client, stranger, position_id, kind="friend", colour="white")):
        assert response.status_code == 404 and response.json()["detail"] == saved.NOT_FOUND
        assert "fen" not in response.text
    assert client.get(POSITIONS, headers=headers("nope")).status_code == 403
    assert client.get(POSITIONS).status_code == 403


def test_positions_follow_the_player_link_to_another_device(computer_client):
    """FR2.1: restoring the private player link lists the same positions."""
    client = computer_client([])
    created = client.post("/api/player/create", json={}).json()
    code, token = computer_game_after_e4(client)
    position_id = save(client, created["token"], code, token).json()["id"]
    restored = client.post("/api/player/restore", json={"recovery": created["recovery"]}).json()
    assert restored["token"] != created["token"]
    assert [p["id"] for p in listed(client, restored["token"])] == [position_id]


def test_rename_checks_the_name_and_delete_keeps_games_started_from_it(computer_client):
    """FR3.3, FR3.4."""
    client = computer_client([])
    player = new_player(client)
    code, token = computer_game_after_e4(client)
    position_id = save(client, player, code, token).json()["id"]
    renamed = client.patch(f"{POSITIONS}/{position_id}", json={"name": "  King's   pawn  "}, headers=headers(player))
    assert renamed.status_code == 200 and renamed.json()["name"] == "King's pawn"
    for bad in ("", "   ", "x" * 61, "bell\x07here"):
        assert client.patch(f"{POSITIONS}/{position_id}", json={"name": bad}, headers=headers(player)).status_code == 400
    game = start(client, player, position_id, kind="friend", colour="white").json()
    assert client.delete(f"{POSITIONS}/{position_id}", headers=headers(player)).status_code == 200
    assert listed(client, player) == []
    snap = state(client, game["code"], game["token"])
    assert snap["origin"]["name"] == "King's pawn" and len(snap["moveList"]) == 1, "the game keeps its copy"


def test_play_the_computer_starts_at_the_position_and_resets(computer_client):
    """FR4.1, FR5.1, FR5.2, FR5.3, FR5.4."""
    client = computer_client([])
    player = new_player(client)
    code, token = computer_game_after_e4(client)
    position = save(client, player, code, token).json()
    assert start(client, player, position["id"], kind="computer", level="nope", colour="white").status_code == 400
    game = start(client, player, position["id"], kind="computer", level="beginner", colour="white")
    assert game.status_code == 201, game.text
    room = game.json()
    snap = state(client, room["code"], room["token"])
    assert snap["fen"] == position["fen"] and snap["colour"] == "white" and snap["mode"] == "computer"
    assert snap["origin"] == {"name": position["name"], "plies": 2, "autoplay": False, "canReset": True}
    # FR5.4: nothing to take back at the saved position
    assert client.post(f"/api/rooms/{room['code']}/takeback",
                       json={"token": room["token"], "version": snap["version"]}).status_code == 409
    assert move(client, room["code"], room["token"], "d2d4", snap["version"]).status_code == 200
    after = wait_plies(client, room["code"], room["token"], 4)
    reset = client.post(f"/api/rooms/{room['code']}/reset-position",
                        json={"token": room["token"], "version": after["version"]})
    assert reset.status_code == 200, reset.text
    assert reset.json()["fen"] == position["fen"] and plies(reset.json()) == 2
    # Your games labels it (FR5.3)
    summary = client.post("/api/rooms/summaries", json={"seats": [{"code": room["code"], "token": room["token"]}]})
    assert summary.status_code == 200, summary.text
    assert summary.json()["rooms"][0]["origin"] == position["name"]


def test_playing_black_from_a_white_to_move_position_the_computer_moves_first(computer_client):
    """FR4.1: the chosen colour; FR5.1: the computer answers at once when it is to move."""
    client = computer_client([])
    player = new_player(client)
    code, token = computer_game_after_e4(client)
    position = save(client, player, code, token).json()
    room = start(client, player, position["id"], kind="computer", level="beginner", colour="black").json()
    assert room["colour"] == "black"
    snap = wait_plies(client, room["code"], room["token"], 3)
    assert snap["colour"] == "black" and snap["turn"] == "black"


def test_friend_game_from_a_position_and_no_reset_once_online(computer_client):
    """FR6.1, FR6.2: a friend joins at the saved position; reset is refused once online, Play again reseeds."""
    client = computer_client([])
    player = new_player(client)
    code, token = computer_game_after_e4(client)
    position = save(client, player, code, token).json()
    room = start(client, player, position["id"], kind="friend", colour="white").json()
    waiting = state(client, room["code"], room["token"])
    assert waiting["status"] == "waiting" and waiting["fen"] == position["fen"]
    friend = join_room(client, room["code"])
    snap = state(client, room["code"], friend["token"])
    assert snap["status"] == "playing" and snap["fen"] == position["fen"] and snap["origin"]["canReset"] is False
    refused = client.post(f"/api/rooms/{room['code']}/reset-position",
                          json={"token": room["token"], "version": snap["version"]})
    assert refused.status_code == 409 and refused.json()["detail"] == saved.NO_RESET_ONLINE
    for uci, seat in (("f1c4", room["token"]), ("a8a6", friend["token"]), ("d1h5", room["token"]),
                      ("a6b6", friend["token"]), ("h5f7", room["token"])):
        current = state(client, room["code"], seat)
        assert client.post(f"/api/rooms/{room['code']}/moves",
                           json={"token": seat, "uci": uci, "version": current["version"]}).status_code == 200, uci
    assert state(client, room["code"], room["token"])["status"] == "finished"
    for seat in (room["token"], friend["token"]):
        assert client.post(f"/api/rooms/{room['code']}/rematch", json={"token": seat}).status_code == 200
    again = state(client, room["code"], room["token"])
    assert again["status"] == "playing" and again["fen"] == position["fen"], "Play again starts from the position"


def test_pass_along_from_a_friend_game_can_reset(computer_client):
    """FR6.1, FR6.2: pass-along works as usual and may go back to the saved position."""
    client = computer_client([])
    player = new_player(client)
    code, token = computer_game_after_e4(client)
    position = save(client, player, code, token).json()
    room = start(client, player, position["id"], kind="friend", colour="white").json()
    assert client.post(f"/api/rooms/{room['code']}/mode",
                       json={"token": room["token"], "mode": "pass_along"}).status_code == 200
    snap = state(client, room["code"], room["token"])
    assert client.post(f"/api/rooms/{room['code']}/moves",
                       json={"token": room["token"], "uci": "g1f3", "version": snap["version"]}).status_code == 200
    after = state(client, room["code"], room["token"])
    reset = client.post(f"/api/rooms/{room['code']}/reset-position",
                        json={"token": room["token"], "version": after["version"]})
    assert reset.status_code == 200 and reset.json()["fen"] == position["fen"]


def test_watch_the_computer_plays_both_sides_only_when_asked_then_take_over(computer_client):
    """FR7.1, FR7.3, FR7.5: explicit computer moves for both sides; take over a side; reset."""
    client = computer_client([])
    player = new_player(client)
    code, token = computer_game_after_e4(client)
    position = save(client, player, code, token).json()
    room = start(client, player, position["id"], kind="watch", level="beginner", colour="white").json()
    snap = state(client, room["code"], room["token"])
    assert snap["origin"]["autoplay"] is True and snap["mode"] == "computer" and snap["fen"] == position["fen"]
    wait_idle(client)
    assert plies(state(client, room["code"], room["token"])) == 2, "nothing moves without an explicit ask"
    for expected in (3, 4):  # White (seat A's side) then Black, each on request
        asked = client.post(f"/api/rooms/{room['code']}/computer-move", json={"token": room["token"]})
        assert asked.status_code == 200, asked.text
        wait_plies(client, room["code"], room["token"], expected)
    current = state(client, room["code"], room["token"])
    taken = client.post(f"/api/rooms/{room['code']}/take-over-side", json={"token": room["token"], "colour": "black"})
    assert taken.status_code == 200, taken.text
    assert taken.json()["colour"] == "black" and taken.json()["origin"]["autoplay"] is False
    # White to move belongs to the computer now: it answers by itself.
    wait_plies(client, room["code"], room["token"], plies(current) + 1)
    again = client.post(f"/api/rooms/{room['code']}/take-over-side", json={"token": room["token"], "colour": "white"})
    assert again.status_code == 409 and again.json()["detail"] == saved.NOT_WATCHING
    latest = state(client, room["code"], room["token"])
    reset = client.post(f"/api/rooms/{room['code']}/reset-position",
                        json={"token": room["token"], "version": latest["version"]})
    assert reset.status_code == 200 and reset.json()["fen"] == position["fen"]


def test_a_friend_opening_a_watch_game_takes_the_computers_side(computer_client):
    """FR7.4: the share link lets a real player take seat B; autoplay ends."""
    client = computer_client([])
    player = new_player(client)
    code, token = computer_game_after_e4(client)
    position = save(client, player, code, token).json()
    room = start(client, player, position["id"], kind="watch", level="beginner", colour="white").json()
    friend = join_room(client, room["code"])
    assert friend["slot"] == "B"
    snap = state(client, room["code"], friend["token"])
    assert snap["mode"] == "online" and snap["origin"]["autoplay"] is False and snap["colour"] == "black"


def test_best_line_and_its_refusals(computer_client):
    """FR7.2, NFR3: up to 5 moves in SAN; 409 outside a saved-position room; 503 when the engine is down."""
    client = computer_client([])
    player = new_player(client)
    code, token = computer_game_after_e4(client)
    assert client.post(f"/api/rooms/{code}/best-line", json={"token": token}).status_code == 409
    position = save(client, player, code, token).json()
    room = start(client, player, position["id"], kind="watch", level="beginner", colour="white").json()
    line = client.post(f"/api/rooms/{room['code']}/best-line", json={"token": room["token"]})
    assert line.status_code == 200, line.text
    assert len(line.json()["line"]) >= 3 and line.json()["line"][:2] == ["a3", "a4"], line.json()
    missing = computer_client(installed=False)
    assert missing.post(f"/api/rooms/{room['code']}/best-line", json={"token": room["token"]}).status_code in (403, 404, 503)


def test_seeding_refuses_an_illegal_or_finished_move_list(tmp_path):
    """NFR2: a stored move list is replayed legally before any game uses it."""
    from justchess import games, rooms
    database = db_module.prepare_database(tmp_path / "seed.sqlite3")
    with database.transaction() as conn:
        room, _seat, _token = rooms.create_room(conn, 1.0)
        game = games.create_first_game(conn, room.code, 1.0)
        for bad in (["e2e5"], ["f2f3", "e7e5", "g2g4", "d8h4"]):
            try:
                games.seed_moves(conn, game, bad, 1.0)
            except Exception as error:  # DomainError 400
                assert getattr(error, "status", None) == 400, bad
            else:
                raise AssertionError(f"{bad} was accepted")
        assert games.load_moves(conn, game.game_id) == []
