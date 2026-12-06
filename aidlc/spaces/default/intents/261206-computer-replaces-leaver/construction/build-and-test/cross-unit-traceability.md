# Cross-Unit Traceability: The computer takes over from a player who left

**Verdict: PASS.** `aidlc engine sensor-traceability --stage build-and-test` reports every requirement covered, none uncovered. This express work has no Units; everything was built in the single code step.

| ID | Covered | Built in (main file) | Tests |
|---|---|---|---|
| FR1.1 | Yes | `static/js/view-model.js` (also `static/js/screens/game.js`) | `tests/js/view-model.test.mjs` (Node) |
| FR1.2 | Yes | `justchess/rooms.py` | `test_replace_left.py` test_a, test_b |
| FR1.3 | Yes | `static/js/screens/game.js` | reuse of the level dialog; covered by the existing browser tests of that dialog |
| FR1.4 | Yes | `justchess/api.py` | test_c, test_g |
| FR1.5 | Yes | `static/js/view-model.js` | `tests/js/view-model.test.mjs`; existing claim-win tests |
| FR2.1 | Yes | `justchess/api.py` | test_e_k |
| FR2.2 | Yes | `justchess/rooms.py` | test_b; `tests/test_postgres.py` |
| FR2.3 | Yes | `justchess/live.py` | test_j |
| FR2.4 | Yes | `justchess/api.py` | test_e_k, test_j |
| FR3.1 | Yes | `justchess/rooms.py` | test_a, test_e_k |
| FR3.2 | Yes | `justchess/api.py` | test_d_h_i, test_d_a_stranger |
| FR4.1 | Yes | `justchess/rooms.py` | test_d_a_stranger |
| FR4.2 | Yes | `justchess/rooms.py` | test_d_h_i, test_h_i_player |
| FR4.3 | Yes | `static/js/view-model.js` | `tests/js/view-model.test.mjs` (added in Build and Test review) |
| FR5.1 | Yes | `justchess/api.py` (existing stand-in routes) | existing stand-in tests |
| FR5.2 | Yes | `static/js/pass-along.js` | `tests/js/view-model.test.mjs` |
| FR5.3 | Yes | `static/js/view-model.js` | `tests/js/view-model.test.mjs` |
| FR6.1 | Yes | `justchess/summaries.py` | test_d_h_i, test_h_i_player; `tests/js/your-games.test.mjs` |
| FR6.2 | Yes | `static/js/room-flow.js` | `tests/js/room-flow.test.mjs` |
| FR6.3 | Yes | `justchess/api.py` | test_e_k |
| NFR1 | Yes | `tests/test_postgres.py` / `justchess/rooms.py` | PostgreSQL 17 and SQLite |
| NFR2 | Yes | `justchess/api.py` | test_f |
| NFR3 | Yes | `justchess/api.py` | `build-and-test/test_nfr3_timing.py` |
| NFR4 | Yes | `justchess/rooms.py` | test_a, test_e_k, test_g |
| NFR5 | Yes | `justchess/db.py` | test_room_replacements_is_an_additive_runtime_table |
| NFR6 | Yes | `static/js/screens/game.js` | Node only; not opened in a real browser |

Uncovered: none.

Finding for the gate: FR1.1 and NFR6 (the button and its announcement) were tested in Node, not in a real browser.
