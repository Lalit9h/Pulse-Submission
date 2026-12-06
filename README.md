# Pulse

Pulse is a paid audio-call mobile and backend engineering prototype consisting of a **Kotlin / Jetpack Compose** Android client (`android/`) and a **Node.js / TypeScript** backend service (`backend/`) supporting OTP authentication, wallet top-ups, per-minute call billing, and heartbeat-driven session tracking.

## Project Structure

```text
Pulse-Submission/
├── README.md
├── backend/                 # Node.js / TypeScript REST API & billing engine
│   ├── src/
│   ├── package.json
│   ├── package-lock.json
│   └── tsconfig.json
└── android/                 # Kotlin / Jetpack Compose Android app
    ├── app/
    ├── gradle/
    ├── build.gradle.kts
    └── settings.gradle.kts
```

## Architecture Overview

* **Backend Service (`backend/`):**
  * Built with Node.js and TypeScript (`tsx src/server.ts`) listening on `http://0.0.0.0:4000`.
  * Seeds a default caller (`+910000000001` with `₹0` balance) and a seeded listener (`Asha`).
  * Logs mock OTP codes (`123456`) to stdout, handles wallet top-ups, tracks active call heartbeats, enforces idempotent per-minute billing (`₹1 / started minute`), and auto-terminates calls at `₹0`.
  * Includes unit tests (`src/billing.test.ts`) powered by Vitest.
* **Android Client (`android/`):**
  * Built with Kotlin and Jetpack Compose (`MainActivity.kt`, `PulseApp.kt`), verified on `Medium Phone API 37.0`.
  * Connects to `http://127.0.0.1:4000` over an ADB reverse tunnel (`adb reverse tcp:4000 tcp:4000`).
  * Implements OTP login, wallet balance refresh and top-up (`+₹5`), call initiation with **Asha**, elapsed timer display, and automatic call-end feedback when balance reaches `₹0`.

## Prerequisites

* **Backend:** Node.js (v18+) and npm
* **Android:** Android Studio with Android SDK (`platform-tools` for `adb`) and an Android Emulator

## Running Locally

### 1. Install & Start the Backend Server

Open a terminal inside `backend/`, install dependencies, and start the server:

```bash
cd backend
npm install
npm run dev
```

Expected console output:

```text
Pulse backend listening on [http://0.0.0.0:4000](http://0.0.0.0:4000)
Seeded caller: +910000000001 (₹0) | Seeded listener: Asha
```

### 2. Forward Emulator Port 4000 via ADB

With your Android emulator running, forward TCP port `4000` from the emulator to your host machine:

```bash
adb reverse tcp:4000 tcp:4000
```

*(On Windows PowerShell, if `adb` is not on your PATH: `& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse tcp:4000 tcp:4000`)*

### 3. Launch the Android App

1. Open the `android/` folder in **Android Studio**.
2. Verify `MainActivity.kt` configures `PulseApp(baseUrl = "http://127.0.0.1:4000")`.
3. Run the `app` configuration on your Android emulator.

## Verification & Automated Tests

### End-to-End Emulator Flow
1. Request an OTP for `+910000000001` and log in using `123456`.
2. Confirm the initial wallet balance is `₹0`, then tap **Top Up +₹5**.
3. Tap **Call Asha** and confirm per-minute billing (`₹1 / started minute`) deducts funds until the balance reaches `₹0`, automatically ending the call with `"Call ended — wallet balance reached ₹0."`

### Backend Unit Tests

Run the Vitest suite inside `backend/`:

```bash
cd backend
npx vitest run
```

Covered scenarios in `src/billing.test.ts`:
1. Double heartbeat in the same minute results in only one charge.
2. Call auto-ends at zero balance with no extra debit.
