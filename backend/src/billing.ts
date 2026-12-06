import { CallSession, User } from "./store.js";

export const RATE_PER_MINUTE = 1;

export interface BillingResult {
  elapsedSeconds: number;
  billedMinutes: number;
  balance: number;
  status: CallSession["status"];
  endReason: CallSession["endReason"];
}

export function settleCallBilling(
  call: CallSession,
  user: User,
  nowMs: number
): BillingResult {
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - call.startedAtMs) / 1000));

  if (call.status === "ended") {
    return {
      elapsedSeconds,
      billedMinutes: call.billedMinutes,
      balance: user.balance,
      status: call.status,
      endReason: call.endReason,
    };
  }

  // Minute 1 starts at 0s, minute 2 starts at 60s, minute 3 at 120s, etc.
  const targetMinutes = Math.floor(elapsedSeconds / 60) + 1;

  while (call.billedMinutes < targetMinutes) {
    if (user.balance < RATE_PER_MINUTE) {
      call.status = "ended";
      call.endReason = "zero_balance";
      break;
    }

    user.balance -= RATE_PER_MINUTE;
    call.billedMinutes += 1;
    call.totalCharged += RATE_PER_MINUTE;

    if (user.balance === 0) {
      call.status = "ended";
      call.endReason = "zero_balance";
      break;
    }
  }

  return {
    elapsedSeconds,
    billedMinutes: call.billedMinutes,
    balance: user.balance,
    status: call.status,
    endReason: call.endReason,
  };
}