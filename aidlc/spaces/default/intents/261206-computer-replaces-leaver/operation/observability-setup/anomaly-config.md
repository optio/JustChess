# Anomaly Configuration: The computer takes over from a player who left

No automated anomaly detection (none exists on this Vercel and GitHub setup). Two manual signals, reviewed monthly with the SLO:

- **Use of the switch:** row count of `room_replacements` in the Neon console. It shows how often players use "Play the computer instead". Rows go away with their room through the daily cleanup, so steady growth beyond the number of active rooms means the cleanup is not removing them.
- **Engine load:** function duration of `computer-move` and `/replace-opponent` in Vercel. Each switch starts a computer game; if engine-busy refusals (503) rise after the release, look at the engine limits before anything else.
