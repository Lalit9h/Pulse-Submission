import crypto from "node:crypto";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import { PulseStore, CallSession } from "./store.js";
import { RATE_PER_MINUTE, settleCallBilling } from "./billing.js";

interface AuthedRequest extends Request {
  userId?: string;
}

export function createApp(store = new PulseStore(), clock: () => number = () => Date.now()) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
    const authHeader = req.header("Authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const userId = store.tokens.get(token);
    if (!userId) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    req.userId = userId;
    next();
  }

  app.post("/auth/otp/request", (req: Request, res: Response) => {
    const phone = typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
    if (!phone) {
      res.status(400).json({ error: "phone is required" });
      return;
    }

    let user = store.usersByPhone.get(phone);
    if (!user) {
      user = {
        id: `user_${crypto.randomUUID().slice(0, 8)}`,
        phone,
        balance: 0,
      };
      store.usersByPhone.set(phone, user);
      store.usersById.set(user.id, user);
    }

    const code = "123456";
    const expiresAtMs = clock() + 5 * 60 * 1000;
    store.otpByPhone.set(phone, { phone, code, expiresAtMs });

    console.log(`[MOCK SMS] OTP for ${phone}: ${code}`);
    res.json({
      message: "OTP sent (mock)",
      expires_in_seconds: 300,
      dev_otp: code,
    });
  });

  app.post("/auth/otp/verify", (req: Request, res: Response) => {
    const phone = typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";

    const challenge = store.otpByPhone.get(phone);
    if (!challenge || challenge.expiresAtMs < clock() || challenge.code !== code) {
      res.status(400).json({ error: "Invalid or expired OTP" });
      return;
    }

    store.otpByPhone.delete(phone);
    const user = store.usersByPhone.get(phone)!;
    const token = `tok_${crypto.randomUUID()}`;
    store.tokens.set(token, user.id);

    res.json({
      token,
      user: {
        id: user.id,
        phone: user.phone,
        balance: user.balance,
      },
    });
  });

  app.get("/wallet", requireAuth, (req: AuthedRequest, res: Response) => {
    const user = store.usersById.get(req.userId!)!;
    const listeners = Array.from(store.listeners.values()).map((l) => ({
      id: l.id,
      name: l.name,
      rate_per_minute: l.ratePerMinute,
    }));
    res.json({
      balance: user.balance,
      currency: "INR",
      listeners,
    });
  });

  app.post("/wallet/topups", requireAuth, (req: AuthedRequest, res: Response) => {
    const amount = Number(req.body?.amount);
    if (!Number.isInteger(amount) || amount <= 0) {
      res.status(400).json({ error: "amount must be a positive integer (₹)" });
      return;
    }

    const user = store.usersById.get(req.userId!)!;
    user.balance += amount;

    res.json({
      balance: user.balance,
      credited: amount,
    });
  });

  app.post("/calls", requireAuth, (req: AuthedRequest, res: Response) => {
    const listenerId =
      typeof req.body?.listener_id === "string" && req.body.listener_id.trim()
        ? req.body.listener_id.trim()
        : "listener_asha";

    const listener = store.listeners.get(listenerId);
    if (!listener) {
      res.status(404).json({ error: "Listener not found" });
      return;
    }

    const user = store.usersById.get(req.userId!)!;
    if (user.balance < RATE_PER_MINUTE) {
      res.status(402).json({
        error: "Insufficient balance to start call",
        balance: user.balance,
      });
      return;
    }

    user.balance -= RATE_PER_MINUTE;

    const call: CallSession = {
      id: `call_${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      listenerId: listener.id,
      listenerName: listener.name,
      startedAtMs: clock(),
      billedMinutes: 1,
      totalCharged: RATE_PER_MINUTE,
      status: "active",
      endReason: null,
    };
    store.calls.set(call.id, call);

    res.status(201).json({
      call_id: call.id,
      listener_name: call.listenerName,
      status: call.status,
      elapsed_seconds: 0,
      billed_minutes: call.billedMinutes,
      balance: user.balance,
      end_reason: call.endReason,
    });
  });

  app.post("/calls/:id/heartbeat", requireAuth, (req: AuthedRequest, res: Response) => {
    const call = store.calls.get(req.params.id);
    if (!call || call.userId !== req.userId) {
      res.status(404).json({ error: "Call not found" });
      return;
    }

    const user = store.usersById.get(req.userId!)!;
    const billing = settleCallBilling(call, user, clock());

    res.json({
      call_id: call.id,
      listener_name: call.listenerName,
      status: billing.status,
      elapsed_seconds: billing.elapsedSeconds,
      billed_minutes: billing.billedMinutes,
      balance: billing.balance,
      end_reason: billing.endReason,
    });
  });

  app.post("/calls/:id/end", requireAuth, (req: AuthedRequest, res: Response) => {
    const call = store.calls.get(req.params.id);
    if (!call || call.userId !== req.userId) {
      res.status(404).json({ error: "Call not found" });
      return;
    }

    const user = store.usersById.get(req.userId!)!;
    const billing = settleCallBilling(call, user, clock());

    if (call.status === "active") {
      call.status = "ended";
      call.endReason = "user_hangup";
    }

    res.json({
      call_id: call.id,
      listener_name: call.listenerName,
      status: call.status,
      elapsed_seconds: billing.elapsedSeconds,
      billed_minutes: billing.billedMinutes,
      balance: user.balance,
      end_reason: call.endReason,
    });
  });

  return app;
}