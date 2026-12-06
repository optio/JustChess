"""The computer takes over from a player who left (2026-12-06, GitHub issue #2).

Domain checks use justchess.rooms/games directly on SQLite; HTTP checks use the
fake UCI engine (tests/fakes/computer_api.py) or the core client without engine.
"""

from __future__ import annotations

import pytest

from justchess import DomainError, games, rooms
from justchess import db as db_module
from tests.fakes.computer_api import (computer_client, computer_clock, services_of, state,  # noqa: F401
                                      wait_idle, wait_plies)


def online_room(db, now, white_slot="A", moves=("e2e4", "e7e5")):
    """An online friend room with two people, the game playing with ``moves`` made; returns code and both tokens."""
    with db.transaction() as conn:
        room, _seat_a, token_a = rooms.create_room(conn, now)
        games.create_first_game(conn, room.code, now, white_slot=white_slot)
        joined = rooms.join_room(conn, room.code, None, now)
        game = games.current_game(conn, room.code)
        games.mark_playing(conn, game, now)
        game = games.current_game(conn, room.code)
        for uci in moves:
            slot = game.slot_of(games.replay_board(games.load_moves(conn, game.game_id)).turn)
            game = games.apply_move(conn, game, slot, uci, game.version, now)
        conn.execute("UPDATE rooms SET wins_a = 2, wins_b = 1 WHERE code = ?", (room.code,))
    return room.code, token_a, joined.token


def replace(db, code, token, now, level="club", abandoned=True):
    with db.transaction() as conn:
        seat = rooms.authorize_seat(conn, code, token)
        return rooms.replace_left_opponent(conn, code, seat, level, abandoned, now)


def current(db, code):
    with db.read() as conn:
        game = games.current_game(conn, code)
        return rooms.get_room(conn, code), game, rooms.get_seats(conn, code), len(games.load_moves(conn, game.game_id))


# --- data model (NFR5) ----------------------------------------------------------

def test_room_replacements_is_an_additive_runtime_table(db):
    assert db_module.SCHEMA_VERSION == 5, "no core schema change"
    assert "room_replacements" not in db_module.SCHEMA
    with db.read() as conn:
        columns = [row["name"] for row in conn.execute("PRAGMA table_info(room_replacements)")]
        version = conn.execute("SELECT version FROM schema_version").fetchone()[0]
    assert columns == ["room_code", "game_id", "player_id", "token_hash", "replaced_at"]
    assert version == 5


# --- rooms level (FR1.2, FR1.4, FR2.1, FR2.2, FR3.1, NFR1) --------------------------

def test_a_seat_a_replaces_an_abandoned_seat_b(db, clock):
    code, token_a, token_b = online_room(db, clock())
    _room, before, _seats, _plies = current(db, code)
    done = replace(db, code, token_a, clock())
    room, game, seats, plies = current(db, code)
    assert (done.swapped, done.replaced_slot) == (False, "B")
    assert (room.mode, room.computer_level, (room.wins_a, room.wins_b)) == ("computer", "club", (2, 1))
    assert seats["B"].is_computer and seats["B"].token_hash is None
    assert (game.counted, game.white_slot, plies, game.version) == (False, "A", 2, before.version + 1)
    with db.read() as conn:
        assert rooms.is_stand_in(conn, code)
        assert rooms.find_seat(conn, code, token_a).slot == "A"
        assert rooms.find_seat(conn, code, token_b) is None, "the old token matches no seat (NFR4)"
        assert rooms.replaced_match(conn, code, token_b) and not rooms.replaced_match(conn, code, token_a)


def test_b_seat_b_replaces_an_abandoned_seat_a_and_moves_to_seat_a(db, clock):
    code, token_a, token_b = online_room(db, clock(), white_slot="A")
    with db.transaction() as conn:  # slot-keyed rows: the leaver's go, the remaining player's follow them
        for slot, endpoint in (("A", "https://push.example/a"), ("B", "https://push.example/b")):
            conn.execute("INSERT INTO push_subscriptions (room_code, slot, endpoint, p256dh, auth, created_at) "
                         "VALUES (?, ?, ?, 'k', 'a', 0)", (code, slot, endpoint))
        conn.execute("UPDATE rooms SET rematch_requested_by = 'A', rematch_requested_at = 1 WHERE code = ?", (code,))
    done = replace(db, code, token_b, clock(), level="beginner")
    room, game, seats, plies = current(db, code)
    assert (done.swapped, done.replaced_slot) == (True, "A")
    assert (room.wins_a, room.wins_b, room.rematch_requested_by) == (1, 2, None), "the score follows each person"
    assert game.white_slot == "B" and game.colour_of("A") == "black", "the remaining player keeps black"
    assert seats["B"].is_computer and plies == 2 and game.counted is False
    with db.read() as conn:
        assert rooms.find_seat(conn, code, token_b).slot == "A"
        assert rooms.find_seat(conn, code, token_a) is None
        subscriptions = conn.execute("SELECT slot, endpoint FROM push_subscriptions WHERE room_code = ?", (code,)).fetchall()
    assert [tuple(row) for row in subscriptions] == [("A", "https://push.example/b")]


@pytest.mark.parametrize("case", ["away", "finished", "computer", "level"])
def test_c_refused_and_nothing_changes(db, clock, case):
    code, token_a, _token_b = online_room(db, clock())
    abandoned, level = case != "away", "nonsense" if case == "level" else "club"
    if case == "finished":
        with db.transaction() as conn:
            games.resign(conn, games.current_game(conn, code), "B", clock())
    if case == "computer":
        replace(db, code, token_a, clock())
    before = current(db, code)
    with pytest.raises(DomainError) as err:
        replace(db, code, token_a, clock(), level=level, abandoned=abandoned)
    expected = {"away": (409, games.NOT_AWAY_LONG_ENOUGH), "finished": (409, games.GAME_OVER),
                "computer": (409, rooms.NOT_REPLACEABLE), "level": (400, rooms.UNKNOWN_LEVEL)}[case]
    assert (err.value.status, err.value.message) == expected
    assert current(db, code) == before


# --- HTTP and live (FR1.4, FR2.3, FR3.2, FR4.1-FR4.3, FR6.1, FR6.3, NFR2, NFR4) -------

def http_game(client, clock):
    """A friend room (creator white), the friend joined, 1. e4 e5 played, then both away past the claim-win limit."""
    room = client.post("/api/rooms").json()
    friend = client.post(f"/api/rooms/{room['code']}/join", json={"token": None}).json()
    version = 1
    for uci, token in (("e2e4", room["token"]), ("e7e5", friend["token"])):
        moved = client.post(f"/api/rooms/{room['code']}/moves", json={"token": token, "uci": uci, "version": version})
        assert moved.status_code == 200, moved.text
        version = moved.json()["version"]
    clock.advance(services_of(client).gameplay.abandon_after + 60)
    return room["code"], room["token"], friend["token"]


def replace_http(client, code, token, level="beginner"):
    return client.post(f"/api/rooms/{code}/replace-opponent", json={"token": token, "level": level})


def summary(client, code, token):
    answer = client.post("/api/rooms/summaries", json={"seats": [{"code": code, "token": token}]})
    assert answer.status_code == 200, answer.text
    return answer.json()["rooms"][0]


def outbox_rows_since(client, code, since):
    with services_of(client).db.read() as conn:
        return conn.execute("SELECT COUNT(*) FROM notification_outbox WHERE room_code = ? AND created_at >= ?",
                            (code, since)).fetchone()[0]


def test_e_k_the_route_switches_and_the_computer_plays_without_a_push(computer_client, computer_clock):
    client = computer_client(["--delay", "0.05"])
    code, token_a, token_b = http_game(client, computer_clock)
    switched_at = computer_clock()
    answer = replace_http(client, code, token_b)  # the friend (seat B, black) stays; seat A (white) left
    assert answer.status_code == 200, answer.text
    snap = answer.json()
    assert (snap["slot"], snap["colour"], snap["mode"], snap["standIn"], snap["replaced"]) == ("A", "black", "computer", True, True)
    assert (snap["counted"], snap["computerLevel"], snap["seats"]["B"]["presence"]) == (False, "beginner", "computer")
    after = wait_plies(client, code, token_b, 3)  # FR2.1: white's turn, so the computer moves at once
    assert after["turn"] == "black" and after["slot"] == "A" and after["legalMoves"]
    assert state(client, code, token_a)["slot"] is None, "the old seat-A token now watches (NFR4)"
    assert outbox_rows_since(client, code, switched_at) == 0, "no push for the switch (FR6.3)"


def test_d_h_i_the_friend_who_left_takes_the_side_back_and_the_game_stays_uncounted(computer_client, computer_clock):
    client = computer_client(["--delay", "0.05"])
    code, token_a, token_b = http_game(client, computer_clock)
    assert replace_http(client, code, token_b).status_code == 200
    wait_plies(client, code, token_b, 3)
    away = summary(client, code, token_a)  # FR6.1: their device still lists the game
    assert (away["found"], away["computerPlaysForYou"], away["colour"], away["yourTurn"]) == (True, True, "white", False)
    back = client.post(f"/api/rooms/{code}/join", json={"token": token_a})
    assert back.status_code == 200, back.text
    joined = back.json()
    assert (joined["slot"], joined["colour"], joined.get("welcomeBack")) == ("B", "white", True)
    assert joined["token"] != token_a
    wait_idle(client)
    mine = state(client, code, token_b)
    assert (mine["mode"], mine["standIn"], mine["replaced"], mine["counted"]) == ("online", False, False, False)
    assert summary(client, code, token_a) == {"code": code, "found": False}, "once the side is taken"
    stranger = client.post(f"/api/rooms/{code}/join", json={"token": None})
    assert stranger.status_code == 409, "the room is full again"


def test_h_i_the_player_who_left_sees_the_game_on_every_device_and_gets_their_seat_linked(computer_client, computer_clock):
    client = computer_client(["--delay", "0.05"])
    room = client.post("/api/rooms").json()
    code = room["code"]
    player = client.post("/api/player/create", json={}).json()
    headers = {"X-Player-Token": player["token"]}
    assert client.post("/api/player/seats", json={"code": code, "token": room["token"]}, headers=headers).status_code == 200
    friend = client.post(f"/api/rooms/{code}/join", json={"token": None}).json()
    computer_clock.advance(services_of(client).gameplay.abandon_after + 60)
    assert replace_http(client, code, friend["token"]).status_code == 200
    wait_idle(client)
    listed = {seat["code"]: seat for seat in client.post("/api/player/profile", json={}, headers=headers).json()["seats"]}
    assert (listed[code]["slot"], listed[code]["kind"]) == ("B", "friend")
    assert summary(client, code, player["token"])["computerPlaysForYou"] is True
    back = client.post(f"/api/rooms/{code}/join", json={"token": player["token"]}).json()
    assert (back["slot"], back.get("welcomeBack")) == ("B", True)
    listed = client.post("/api/player/profile", json={}, headers=headers).json()["seats"]
    assert [(seat["code"], seat["slot"]) for seat in listed] == [(code, "B")], "the new seat belongs to the player"


def test_d_a_stranger_takes_the_computer_seat_without_a_welcome(computer_client, computer_clock):
    client = computer_client(["--delay", "0.05"])
    code, _token_a, token_b = http_game(client, computer_clock)
    assert replace_http(client, code, token_b).status_code == 200
    wait_plies(client, code, token_b, 3)
    joined = client.post(f"/api/rooms/{code}/join", json={"token": None}).json()
    assert joined["slot"] == "B" and "welcomeBack" not in joined
    wait_idle(client)
    assert state(client, code, token_b)["counted"] is False


def test_f_503_while_the_engine_is_unavailable_leaves_the_room_online(make_client, clock):
    client = make_client()  # the core fixture runs without any engine
    code, token_a, _token_b = http_game(client, clock)
    answer = replace_http(client, code, token_a)
    assert (answer.status_code, answer.json()["detail"]) == (503, "The computer is not available right now")
    snap = state(client, code, token_a)
    assert (snap["mode"], snap["counted"], snap["seats"]["B"]["presence"]) == ("online", True, "abandoned")


def test_g_403_without_a_seat_and_409_while_the_opponent_is_only_away(make_client, clock):
    client = make_client()
    room = client.post("/api/rooms").json()
    client.post(f"/api/rooms/{room['code']}/join", json={"token": None})
    assert replace_http(client, room["code"], "forged-token").status_code == 403
    clock.advance(3600)
    early = replace_http(client, room["code"], room["token"])
    assert (early.status_code, early.json()["detail"]) == (409, "Your opponent hasn't been away long enough")
    assert early.json()["snapshot"]["mode"] == "online"


def test_j_a_socket_of_seat_b_follows_the_player_to_seat_a(computer_client, computer_clock):
    client = computer_client(["--delay", "0.05"])
    code, _token_a, token_b = http_game(client, computer_clock)
    with client.websocket_connect(f"/ws/{code}") as ws:
        ws.send_json({"type": "hello", "token": token_b, "visible": True})
        assert ws.receive_json()["slot"] == "B"
        assert replace_http(client, code, token_b).status_code == 200
        seen = []
        for _ in range(10):
            message = ws.receive_json()
            seen.append(message["type"])
            if message["type"] == "state" and message["mode"] == "computer":
                break
        assert "seat-moved" not in seen
        assert (message["slot"], message["colour"]) == ("A", "black")
        assert [conn.slot for conn in services_of(client).hub.connections(code)] == ["A"]
