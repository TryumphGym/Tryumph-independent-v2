# Shared LiveKit attendance test

Use the existing Tryumph Gym LiveKit project `p_trudr7mfbzi` for the attendance-only QA test. Keep its production key, webhook destinations, billing plan and configuration intact. The new QA key is independently revocable but is a project credential, so store it only in the QA Worker.

1. In the existing LiveKit project, create a new API key named **Tryumph QA attendance**. In Cloudflare, add its key, secret and the project WebSocket URL to **Workers & Pages → tryumph-qa → Settings → Variables and Secrets** as `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` and `LIVEKIT_URL`. Use a secret binding for the key and secret. Keep the values out of chat and GitHub.
2. Add a webhook destination at `https://tryumph-qa.mackenzie-anne-ryan.workers.dev/api/public/webhooks/livekit` with the QA signing key. Select `participant_joined` if the dashboard offers event selection. Existing destinations stay in place.
3. In separate sessions, join `/qa-attendance` as the existing synthetic member A and trainer B. Disconnect both after attendance is verified. Keep the test brief and within the existing credit allowance.

QA issues join-only tokens for the fixed room `tryumph-qa-nrnivekaxbmkkpvyuwyp-attendance`. The signed webhook discards all other rooms and all non-attendance events before reading provider presence or touching the database. Migration `0082` adds a service-only attendance ledger with one row per test participant. Membership checkout, automatic transfers, and Stripe recovery stay disabled. The QA attendance deployment pauses scheduled maintenance to prevent payment processing and room cleanup from using shared project credentials. Recording and imports are disabled.

Signed delivery from LiveKit and the expected two QA ledger rows are pending until the QA credentials and destination are installed. This test uses no media publishing, recording, transfers, or payments. Stop if expected QA usage would exceed the available credits.
