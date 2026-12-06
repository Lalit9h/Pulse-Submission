export interface User {
  id: string;
  phone: string;
  balance: number; // integer rupees
}

export interface Listener {
  id: string;
  name: string;
  ratePerMinute: number;
}

export type CallEndReason = "user_hangup" | "zero_balance" | null;

export interface CallSession {
  id: string;
  userId: string;
  listenerId: string;
  listenerName: string;
  startedAtMs: number;
  billedMinutes: number;
  totalCharged: number;
  status: "active" | "ended";
  endReason: CallEndReason;
}

export interface OtpChallenge {
  phone: string;
  code: string;
  expiresAtMs: number;
}

export class PulseStore {
  usersByPhone = new Map<string, User>();
  usersById = new Map<string, User>();
  tokens = new Map<string, string>(); // token -> userId
  listeners = new Map<string, Listener>();
  otpByPhone = new Map<string, OtpChallenge>();
  calls = new Map<string, CallSession>();

  constructor() {
    this.seed();
  }

  seed(): void {
    this.usersByPhone.clear();
    this.usersById.clear();
    this.tokens.clear();
    this.listeners.clear();
    this.otpByPhone.clear();
    this.calls.clear();

    const caller: User = {
      id: "user_caller_1",
      phone: "+910000000001",
      balance: 0,
    };
    this.usersByPhone.set(caller.phone, caller);
    this.usersById.set(caller.id, caller);

    const asha: Listener = {
      id: "listener_asha",
      name: "Asha",
      ratePerMinute: 1,
    };
    this.listeners.set(asha.id, asha);
  }
}