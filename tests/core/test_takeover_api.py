"""A watcher asks to play in an online room and a seated player answers (2026-11-23 follow-up): justchess.api.

The answer names who the watcher replaces: ``opponent`` (the answerer's
opponent), ``switch`` (the opponent's seat, colours of the game under way swap)
or ``watch`` (the answerer's own seat; the answerer watches).
"""

from __future__ import annotations

import pytest

from tests.core.conftest import create_room, join_room, move

ASK = "/api/rooms/{code}/takeover-request"
ANSWER = "/api/rooms/{code}/join-request/answer"
STATUS = "/api/rooms/{code}/join-request/status"


def state(client, code, token=None):
    headers = {"X-Seat-Token": token} if token else {}
    response = client.get(f"/api/rooms/{code}", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def online_room(client) -> tuple[str, dict[str, str]]:
    """A friend room with two players and 1. e4 played; returns the code and each slot's token."""
    room = create_room(client)
    code = room["code"]
    joined = join_room(client, code)
    tokens = {"A": room["token"], "B": joined["token"]}
    snap = state(client, code, tokens["A"])
    white = "A" if snap["colour"] == "white" else "B"
    assert move(client, code, tokens[white], "e2e4", snap["version"]).status_code == 200
    return code, tokens


def ask(client, code) -> str:
    response = client.post(ASK.format(code=code), json={})
    assert response.status_code == 202, response.text
    body = response.json()
    assert body["requestPending"] is True and body["colour"] is None
    return body["requestToken"]


def colours(client, code, token):
    snap = state(client, code, token)
    return snap["slot"], snap["colour"]


@pytest.mark.parametrize("answerer", ["A", "B"])
def test_opponent_the_watcher_replaces_the_answerers_opponent(make_client, answerer):
    client = make_client()
    code, tokens = online_room(client)
    other = "B" if answerer == "A" else "A"
    opponent_colour = state(client, code, tokens[other])["colour"]
    request_token = ask(client, code)
    assert state(client, code, tokens[answerer])["joinRequest"] is not None, "either seat sees the request"
    assert state(client, code)["joinRequest"] is None, "a watcher never does"

    answer = client.post(ANSWER.format(code=code), json={"token": tokens[answerer], "accept": True, "choice": "opponent"})
    assert answer.status_code == 200, answer.text
    assert (answer.json()["slot"], answer.json()["joinRequest"]) == (answerer, None)
    status = client.post(STATUS.format(code=code), json={"requestToken": request_token}).json()
    assert (status["status"], status["slot"]) == ("accepted", other)
    assert colours(client, code, request_token) == (other, opponent_colour)
    assert state(client, code, tokens[other])["slot"] is None, "the replaced player only watches"
    assert len(state(client, code, request_token)["moveList"]) == 1, "the game goes on from the same position"


def test_switch_the_watcher_takes_my_colour_and_i_take_the_opponents(make_client):
    client = make_client()
    code, tokens = online_room(client)
    snap = state(client, code, tokens["A"])
    mine, theirs = snap["colour"], ("black" if snap["colour"] == "white" else "white")
    request_token = ask(client, code)
    answer = client.post(ANSWER.format(code=code), json={"token": tokens["A"], "accept": True, "choice": "switch"})
    assert answer.status_code == 200, answer.text
    assert (answer.json()["slot"], answer.json()["colour"]) == ("A", theirs)
    assert colours(client, code, request_token) == ("B", mine)
    assert state(client, code, tokens["B"])["slot"] is None
    after = state(client, code, request_token)
    mover = request_token if after["turn"] == after["colour"] else tokens["A"]
    assert move(client, code, mover, "e7e5", after["version"]).status_code == 200, "Black moves on"


def test_watch_the_watcher_takes_my_seat_and_i_watch(make_client):
    client = make_client()
    code, tokens = online_room(client)
    mine = state(client, code, tokens["B"])["colour"]
    request_token = ask(client, code)
    answer = client.post(ANSWER.format(code=code), json={"token": tokens["B"], "accept": True, "choice": "watch"})
    assert answer.status_code == 200, answer.text
    assert answer.json()["slot"] is None, "the answer is the watcher's snapshot"
    assert colours(client, code, request_token) == ("B", mine)
    assert state(client, code, tokens["B"])["slot"] is None
    assert colours(client, code, tokens["A"])[0] == "A", "the opponent keeps their seat"


def test_decline_and_refusals(make_client):
    client = make_client()
    code, tokens = online_room(client)
    seated = client.post(ASK.format(code=code), json={"requestToken": tokens["A"]})
    assert (seated.status_code, seated.json()["detail"]) == (409, "You already play in this game")

    request_token = ask(client, code)
    busy = client.post(ASK.format(code=code), json={})
    assert (busy.status_code, busy.json()["error"]) == (409, "busy")
    again = client.post(ASK.format(code=code), json={"requestToken": request_token})
    assert again.status_code == 202 and again.json()["requestToken"] == request_token, "the same request comes back"

    no_choice = client.post(ANSWER.format(code=code), json={"token": tokens["A"], "accept": True})
    assert no_choice.status_code == 400
    wrong = client.post(ANSWER.format(code=code), json={"token": tokens["A"], "accept": True, "choice": "both"})
    assert wrong.status_code == 400
    assert client.post(ANSWER.format(code=code), json={"token": "not-a-seat", "accept": False}).status_code == 403

    declined = client.post(ANSWER.format(code=code), json={"token": tokens["B"], "accept": False})
    assert declined.status_code == 200 and declined.json()["slot"] == "B"
    assert client.post(STATUS.format(code=code), json={"requestToken": request_token}).json()["status"] == "declined"
    assert colours(client, code, tokens["A"])[0] == "A" and colours(client, code, tokens["B"])[0] == "B"
    recent = client.post(ASK.format(code=code), json={})
    assert (recent.status_code, recent.json()["error"]) == (409, "declined_recently")


def test_only_an_online_room_with_two_people(make_client):
    client = make_client()
    waiting = create_room(client)
    refused = client.post(ASK.format(code=waiting["code"]), json={})
    assert (refused.status_code, refused.json()["detail"]) == (409, "You can only ask to play while two people play this game")
    assert client.post(ASK.format(code="ZZZZZZ"), json={}).status_code == 404
