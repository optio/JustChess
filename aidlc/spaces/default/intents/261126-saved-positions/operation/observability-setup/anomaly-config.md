# Anomaly Configuration: Saved Positions

No automated anomaly detection (none exists on this Vercel and GitHub setup). Two manual signals, reviewed monthly with the SLO:

- **Storage growth:** row count of `saved_positions` in the Neon console. There is no overall per-player limit (FR1.4), only 20 per game and the rate limits. Investigate if it grows far beyond the number of active players times a few dozen.
- **Engine load:** function duration of `best-line` and `computer-move` in Vercel. Watch mode asks for one move every 3 s plus one best line per position. If engine-busy refusals (409/503) rise after the release, widen `WATCH_DELAY_MS`.
