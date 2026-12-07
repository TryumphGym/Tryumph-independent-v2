# Member privacy boundary inventory

This inventory addresses member profile privacy and revocable consent. The checked-in test uses synthetic accounts only; no hosted member information is accessed.

| Data class | Default boundary | Explicit sharing |
| --- | --- | --- |
| Profile weight, legacy goal/history, health-related preferences, notes, wallet projection | Owner-only profiles row (0000) | Curated, scoped coaching reads only |
| Personal and multiple fitness goals | Owner-only tables (0079, 0095) | Individually selected coaching scope (0165); separately authored partner summary (0149) |
| Workout history | Owner-only log (0079) | Individual coaching permission (0086); no underlying log access for friends |
| Weight, measurements, private journal entries | Owner-only journal (0093) | Independent coaching scopes (0097, 0165); no core-health scope |
| Core observations | Owner-only (0100, 0131) | Not shared; clinical and policy review remain open |
| Private progress photos | Private bucket, server-only access (0096) | Individual exact-object-version grant to eligible active trainer (0176); reauthorization, audit and revocation |
| Photo notes and measurements | Service-only owner-scoped access (0175) | No trainer access |
| Email address | Auth account, not a field in the public profile or friend discovery projection | No social or coaching sharing |
| Payment records | Service-only checkout state (0023); owner-only profile wallet projection | No social or coaching sharing |
| Biography | Private by default, explicit friend permission (0124) | Revocable friend disclosure |
| Trybe affiliation | Private by default per public member Trybe (0169) | Explicit friend disclosure; restricted affiliations never projected |
| Earned achievements | Private awards and selected audience permission (0155) | Revocable member sharing |
| Calendar and partner goal summary | Private calendar and deliberately authored summary (0087, 0149) | Explicit reciprocal partner scope, removed when relationship ends or blocked |
| Friend discovery | Opt-in listing only (0147, 0178) | Username, display name, selected general interest and optional boolean connection signals; no private preferences |

Existing coaching scopes and individual photo grants are withdrawn on block; the relationship-end workflow revokes sharing. Existing social visibility permissions have their own audience checks. The photo-sharing gate remains disabled; this inventory does not claim hosted media acceptance or external privacy compliance. No provider contract, deletion fulfillment, or full data export is certified by this inventory.
