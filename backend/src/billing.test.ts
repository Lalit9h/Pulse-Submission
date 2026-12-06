import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";
import { PulseStore } from "./store.js";

async function loginAndTopUp(
  app: ReturnType<typeof createApp>,
  phone: string,
  topUpAmount: number
): Promise<string> {
  const otpRes = await request(app).post("/auth/otp/request").send({ phone });
  const verifyRes = await request(app).post("/auth/otp/verify").send({
    phone,
    code: otpRes.body.dev_otp,
  });
  const token: string = verifyRes.body.token;

  if (topUpAmount > 0) {
    await request(app)
      .post("/wallet/topups")
      .set("Authorization", `Bearer ${token}`)
      .send({ amount: topUpAmount });
  }

  return token;
}

describe("Pulse per-minute call billing", () => {
  it("1. double heartbeat in the same minute results in only one charge", async () => {
    const store = new PulseStore();
    let nowMs = 1_700_000_000_000;
    const app = createApp(store, () => nowMs);

    // Top up ₹5 -> start call debits ₹1 on connect -> balance is ₹4, billed_minutes = 1
    const token = await loginAndTopUp(app, "+910000000001", 5);
    const startRes = await request(app)
      .post("/calls")
      .set("Authorization", `Bearer ${token}`)
      .send({ listener_id: "listener_asha" });

    expect(startRes.status).toBe(201);
    expect(startRes.body.balance).toBe(4);
    expect(startRes.body.billed_minutes).toBe(1);

    const callId = startRes.body.call_id;

    // First heartbeat at +15s (still minute 1)
    nowMs += 15_000;
    const hb1 = await request(app)
      .post(`/calls/${callId}/heartbeat`)
      .set("Authorization", `Bearer ${token}`);
    expect(hb1.body.balance).toBe(4);
    expect(hb1.body.billed_minutes).toBe(1);

    // Second heartbeat at +30s (still minute 1)
    nowMs += 15_000;
    const hb2 = await request(app)
      .post(`/calls/${callId}/heartbeat`)
      .set("Authorization", `Bearer ${token}`);
    expect(hb2.body.balance).toBe(4);
    expect(hb2.body.billed_minutes).toBe(1);
    expect(hb2.body.status).toBe("active");
  });

  it("2. call auto-ends at zero balance with no extra debit", async () => {
    const store = new PulseStore();
    let nowMs = 1_700_000_000_000;
    const app = createApp(store, () => nowMs);

    // Top up ₹2 -> start call debits ₹1 on connect -> balance is ₹1
    const token = await loginAndTopUp(app, "+910000000001", 2);
    const startRes = await request(app)
      .post("/calls")
      .set("Authorization", `Bearer ${token}`)
      .send({ listener_id: "listener_asha" });

    expect(startRes.body.balance).toBe(1);
    const callId = startRes.body.call_id;

    // Advance to 61s -> minute 2 starts -> charges remaining ₹1 -> balance becomes ₹0 and auto-ends
    nowMs += 61_000;
    const hbAt61s = await request(app)
      .post(`/calls/${callId}/heartbeat`)
      .set("Authorization", `Bearer ${token}`);

    expect(hbAt61s.body.balance).toBe(0);
    expect(hbAt61s.body.billed_minutes).toBe(2);
    expect(hbAt61s.body.status).toBe("ended");
    expect(hbAt61s.body.end_reason).toBe("zero_balance");

    // Advance further and send another heartbeat -> balance remains ₹0 with no extra debit
    nowMs += 60_000;
    const hbAfterEnd = await request(app)
      .post(`/calls/${callId}/heartbeat`)
      .set("Authorization", `Bearer ${token}`);

    expect(hbAfterEnd.body.balance).toBe(0);
    expect(hbAfterEnd.body.billed_minutes).toBe(2);
    expect(hbAfterEnd.body.status).toBe("ended");
  });
});