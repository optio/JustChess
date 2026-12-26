"""Write tests/js/fixtures/local-rules.json: python-chess's answers for the on-device rules.

Pass-along without internet runs static/js/local/rules.js and blunder-check.js
instead of justchess/games.py and analysis.py. This script plays seeded random
games, plus a few written ones for the rare rules, and records what the server's
code says about them. tests/js/local-rules.test.mjs replays the file in Node and
tests/test_local_rules.py checks that it still matches the server's code.

    uv run --frozen python scripts/build_local_rules_fixture.py
"""

from __future__ import annotations

import json
import random
import sys
from pathlib import Path

import chess

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from justchess import analysis, games  # noqa: E402

TARGET = ROOT / "tests" / "js" / "fixtures" / "local-rules.json"
SEED = 20261226
RANDOM_GAMES = 24
JUDGED_GAMES = 8
JUDGED_EVERY = 16
NO_LIMIT_MS = 60_000  # the sweep must finish, so both sides give the same answer

SHUFFLE = ["g1f3", "g8f6", "f3g1", "f6g8"]
WRITTEN = {
    "fool's mate": ["f2f3", "e7e5", "g2g4", "d8h4"],
    "fivefold": SHUFFLE * 4,
    "stalemate": ["e2e3", "a7a5", "d1h5", "a8a6", "h5a5", "h7h5", "h2h4", "a6h6", "a5c7", "f7f6", "c7d7", "e8f7",
                  "d7b7", "d8d3", "b7b8", "d3h7", "b8c8", "f7g6", "c8e6"],
    "en passant and castling": ["e2e4", "a7a6", "e4e5", "d7d5", "e5d6", "g8f6", "g1f3", "g7g6", "f1e2", "f8g7",
                                "e1g1", "e8g8"],
    "promotion": ["h2h4", "g7g5", "h4g5", "h7h6", "g5h6", "g8f6", "h6h7", "f6g8", "h7g8q", "h8g8"],
}


def facts(board: chess.Board) -> dict[str, object]:
    end = games.automatic_end(board)
    claim = games.CLAIM_REASON_NAMES.get(games.claimable_draw(board))
    return {
        "fen": board.fen(),
        "check": board.is_check(),
        "legal": sorted(move.uci() for move in board.legal_moves),
        "end": [end.reason, end.result] if end else None,
        "claim": claim,
    }


def record(name: str, ucis: list[str], judge: bool) -> dict[str, object]:
    board = chess.Board()
    plies: list[dict[str, object]] = []
    judged: list[dict[str, object]] = []
    for ply, uci in enumerate(ucis):
        move = chess.Move.from_uci(uci)
        if judge and ply % JUDGED_EVERY == 4:
            for candidate in board.legal_moves:
                warning = analysis.analyse(board, candidate, budget_ms=NO_LIMIT_MS)
                if warning or candidate == move:
                    judged.append({"ply": ply, "uci": candidate.uci(), "warning": warning.to_dict() if warning else None})
        san, capture = board.san(move), games.capture_info(board, move)
        board.push(move)
        plies.append({"uci": uci, "san": san, "capture": list(capture) if capture[0] else None, **facts(board)})
    return {"name": name, "plies": plies, "judged": judged}


def random_line(rng: random.Random) -> list[str]:
    """A random game that prefers captures now and then, so sparse endgames come up too."""
    board, line = chess.Board(), []
    greedy = rng.random() < 0.6
    while games.automatic_end(board) is None and len(line) < 260:
        moves = list(board.legal_moves)
        captures = [move for move in moves if board.is_capture(move)]
        move = rng.choice(captures if greedy and captures and rng.random() < 0.7 else moves)
        line.append(move.uci())
        board.push(move)
    return line


def quiet_line(rng: random.Random) -> list[str]:
    """Only quiet knight moves until the 75-move rule ends the game."""
    board, line = chess.Board(), []
    while games.automatic_end(board) is None:
        knights = [move for move in board.legal_moves if not board.is_zeroing(move)
                   and board.piece_type_at(move.from_square) == chess.KNIGHT and not board.gives_check(move)]
        move = rng.choice(knights)
        line.append(move.uci())
        board.push(move)
    return line


def compact(game: dict[str, object], every: int) -> dict[str, object]:
    """Keep the position and the legal moves for some plies only (the file stays small)."""
    for index, ply in enumerate(game["plies"]):
        if index % every and index != len(game["plies"]) - 1:
            del ply["legal"], ply["fen"]
    return game


def build() -> dict[str, object]:
    rng = random.Random(SEED)
    recorded = [record(name, line, judge=True) for name, line in WRITTEN.items()]
    recorded.append(compact(record("75 moves", quiet_line(rng), judge=False), 12))
    recorded += [compact(record(f"random {index}", random_line(rng), judge=index < JUDGED_GAMES), 12)
                 for index in range(RANDOM_GAMES)]
    return {"games": recorded}


def render() -> str:
    return json.dumps(build(), separators=(",", ":")) + "\n"


if __name__ == "__main__":
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(render(), encoding="utf-8")
    print(f"Wrote {TARGET.relative_to(ROOT)} ({TARGET.stat().st_size // 1024} KB)")
