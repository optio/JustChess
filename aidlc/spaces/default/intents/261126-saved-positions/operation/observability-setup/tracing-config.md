# Tracing Configuration: Saved Positions

No tracing is added. JustChess is a single FastAPI function on Vercel with no service-to-service calls, and the earlier observability decision kept tracing out (record 261115-compact-player-footer/operation/observability-setup/tracing-config.md). For a slow request, the Vercel request ID in the function logs (and `vercel curl --trace` on a Preview) is the way in.
