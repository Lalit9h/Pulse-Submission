# NOTES

## Key Design Decisions

* **Server as Source of Truth for Billing:** All wallet balance updates, per-minute charges (`₹1` per started minute), heartbeat deduplication, and zero-balance call terminations are computed on the backend rather than trusting the Android client.
* **Idempotent Per-Minute Heartbeat Billing:** Calls are billed per started minute (`₹1` per minute; e.g., a 61-second call bills `₹2`), and repeated heartbeats within the same minute window do not trigger duplicate charges. When the balance reaches `₹0`, the server marks the call ended with no further debit.
* **In-Memory State for Fast Local Verification:** An in-memory store is used to seed caller `+910000000001` (starting at `₹0`), listener `Asha`, and mock OTP `123456` without external database setup overhead, paired with Vitest unit tests (`src/billing.test.ts`).
* **Local Emulator Networking via ADB Reverse:** Rather than hardcoding host machine LAN IPs or changing firewall rules on every network change, the Android client targets `http://127.0.0.1:4000` over `adb reverse tcp:4000 tcp:4000`.
* **Double-Tap Protection on Call Start:** The client guards the call initiation action so rapid double-taps cannot spawn duplicate active call sessions.

## One Thing the AI Got Wrong That I Fixed by Hand

* **What went wrong:** *(Replace or refine with your exact fix)* Early suggestions assumed a single project folder or default emulator host address (`10.0.2.2` / direct host paths) rather than keeping the backend and Android Studio project cleanly separated and forwarding port `4000` via `adb reverse tcp:4000 tcp:4000` against `http://127.0.0.1:4000`.
* **How I fixed it by hand:** I verified the backend and Android project paths directly, configured `adb reverse tcp:4000 tcp:4000` with `http://127.0.0.1:4000`, and tested the full OTP login, `₹5` top-up, heartbeat billing, and auto-end at `₹0` flow end-to-end before packaging the submission.
