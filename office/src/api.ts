import type {
  Dashboard, InstructionVersion, Relationship, StaffDetail, StaffMember, TrainingInput, TrainingSession,
  Agent, Approval, Catalog, ChatMsg, Connection, ConnectionInput, Draft, Health, Incident, Office, Playtest, Readiness, Report, Signal,
  TestResult, Ticket, TicketComment, TicketDetail, UsageSummary, User, WsEvent,
} from "./types";
import { beginRequest } from "./ui/pending";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Called when the server says "sign in" or "change your password first", so the app can show that screen. */
let onGate: (why: "signin" | "password") => void = () => undefined;
export const setGate = (fn: typeof onGate): void => void (onGate = fn);

// Sign-in is a session cookie the browser keeps and JavaScript cannot read (HttpOnly). Nothing secret is stored by this page.
async function call<T>(method: string, path: string, body?: unknown, quiet = false): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const done = beginRequest(method);
  try {
    return await send<T>(method, path, headers, body, quiet);
  } finally {
    done();
  }
}

async function send<T>(method: string, path: string, headers: Record<string, string>, body: unknown, quiet: boolean): Promise<T> {
  const res = await fetch(path, { method, headers, credentials: "same-origin", body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const j = await res.json();
      message = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail ?? j);
    } catch {
      /* keep statusText */
    }
    if (!quiet && res.status === 401) onGate("signin");
    if (!quiet && res.status === 403 && message === "password_change_required") onGate("password");
    throw new ApiError(res.status, message);
  }
  return (await res.json()) as T;
}

const enc = encodeURIComponent;

/** Send a file or recording as the raw request body (no size limit, streamed to disk by the server). */
async function upload<T>(path: string, data: Blob, filename: string): Promise<T> {
  const done = beginRequest("POST");
  try {
    return await sendFile<T>(path, data, filename);
  } finally {
    done();
  }
}

async function sendFile<T>(path: string, data: Blob, filename: string): Promise<T> {
  const res = await fetch(path, {
    method: "POST", credentials: "same-origin", body: data,
    headers: { "Content-Type": data.type || "application/octet-stream", "X-Filename": encodeURIComponent(filename).slice(0, 400) },
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const j = await res.json();
      message = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail ?? j);
    } catch {
      /* keep statusText */
    }
    if (res.status === 401) onGate("signin");
    throw new ApiError(res.status, message);
  }
  return (await res.json()) as T;
}

export const staffApi = {
  list: (all = false) => call<{ staff: StaffMember[] }>("GET", `/api/staff${all ? "?include_terminated=true" : ""}`),
  get: (id: string) => call<StaffDetail>("GET", `/api/staff/${enc(id)}`),
  hire: (b: { name: string; position: string; context: string }) => call<StaffMember>("POST", "/api/staff/hire", b),
  retryJd: (id: string) => call<{ ok: boolean }>("POST", `/api/staff/${enc(id)}/job-description`),
  patch: (id: string, b: { name?: string; position?: string; limits?: Record<string, number>; board?: { x: number; y: number } }) =>
    call<StaffMember>("PATCH", `/api/staff/${enc(id)}`, b),
  status: (id: string, status: "on_leave" | "employed" | "terminated", confirm_name = "") =>
    call<StaffMember>("POST", `/api/staff/${enc(id)}/status`, { status, confirm_name }),
  setPlugins: (id: string, plugins: number[]) => call<{ ok: boolean }>("PUT", `/api/staff/${enc(id)}/plugins`, { plugins }),
  setAccess: (connId: number, agents: string[]) => call<Connection>("PUT", `/api/connections/${connId}/access`, { agents }),
  version: (id: string, v: number) => call<InstructionVersion>("GET", `/api/staff/${enc(id)}/instructions/${v}`),
  restore: (id: string, v: number) => call<InstructionVersion>("POST", `/api/staff/${enc(id)}/instructions/${v}/restore`),
  relationships: () => call<Relationship[]>("GET", "/api/relationships"),
  addLine: (b: { from_agent: string; to_agent: string; verb: string; behavior: string }) => call<Relationship>("POST", "/api/relationships", b),
  editLine: (id: number, b: { verb?: string; behavior?: string }) => call<Relationship>("PATCH", `/api/relationships/${id}`, b),
  removeLine: (id: number) => call<{ ok: boolean }>("DELETE", `/api/relationships/${id}`),
  dashboard: () => call<Dashboard>("GET", "/api/dashboard"),
  briefNow: () => call<{ ok: boolean; run_id: number }>("POST", "/api/dashboard/brief"),
  trainings: (id: string) => call<{ current: TrainingSession | null; history: TrainingSession[] }>("GET", `/api/staff/${enc(id)}/training`),
  startTraining: (id: string) => call<TrainingSession>("POST", `/api/staff/${enc(id)}/training`),
  training: (sid: number) => call<TrainingSession>("GET", `/api/training/${sid}`),
  trainText: (sid: number, text: string) => call<TrainingInput>("POST", `/api/training/${sid}/text`, { text }),
  trainChat: (sid: number, text: string) => call<{ messages: TrainingInput[] }>("POST", `/api/training/${sid}/chat`, { text }),
  trainVoice: (sid: number, audio: Blob) => upload<TrainingInput>(`/api/training/${sid}/voice`, audio, `voice-message.${audio.type.includes("mp4") ? "m4a" : "webm"}`),
  trainFile: (sid: number, file: File) => upload<TrainingInput>(`/api/training/${sid}/files`, file, file.name),
  removeInput: (sid: number, iid: number) => call<{ ok: boolean }>("DELETE", `/api/training/${sid}/inputs/${iid}`),
  synthesize: (sid: number) => call<TrainingSession>("POST", `/api/training/${sid}/synthesize`),
  confirm: (sid: number, edits: { instructions?: string } = {}) => call<InstructionVersion>("POST", `/api/training/${sid}/confirm`, edits),
  discard: (sid: number) => call<TrainingSession>("POST", `/api/training/${sid}/discard`),
};

export const api = {
  health: () => call<Health>("GET", "/api/health"),
  office: () => call<Office>("GET", "/api/office"),
  setEnabled: (id: string, on: boolean) => call<Agent>("POST", `/api/agents/${enc(id)}/${on ? "resume" : "pause"}`),
  chat: (id: string) => call<ChatMsg[]>("GET", `/api/agents/${enc(id)}/chat`),
  sendChat: (id: string, text: string, author = "") =>
    call<{ run_id: number }>("POST", `/api/agents/${enc(id)}/chat`, { text, author: author ? `human:${author}` : "human:dashboard" }),
  tickets: () => call<Ticket[]>("GET", "/api/tickets?limit=500"),
  createTicket: (t: { title: string; description: string; assignee?: string; priority: string; author?: string }) =>
    call<Ticket>("POST", "/api/tickets", t),
  /** "Report an issue": free text; the front desk picks who handles it. */
  intake: (text: string, priority: string, author: string) => call<Ticket>("POST", "/api/intake", { text, priority, author }),
  ticket: (id: number) => call<TicketDetail>("GET", `/api/tickets/${id}`),
  comment: (id: number, text: string, author: string, reopen = true) =>
    call<TicketComment>("POST", `/api/tickets/${id}/comments`, { text, author, reopen }),
  patchTicket: (id: number, patch: Partial<Pick<Ticket, "status" | "assignee" | "result">>) =>
    call<Ticket>("PATCH", `/api/tickets/${id}`, patch),
  approvals: (status = "pending") => call<Approval[]>("GET", `/api/approvals?status=${enc(status)}`),
  decide: (id: number, approve: boolean, note: string) =>
    call<Approval>("POST", `/api/approvals/${id}/decide`, { approve, note }),
  reports: () => call<Report[]>("GET", "/api/reports"),
  usage: (days = 1) => call<UsageSummary>("GET", `/api/usage?days=${days}`),

  // sign-in and people
  login: (email: string, password: string) => call<{ user: User }>("POST", "/api/auth/login", { email, password }, true),
  logout: () => call<{ ok: boolean }>("POST", "/api/auth/logout", undefined, true),
  me: () => call<{ user: User | null; mode: string }>("GET", "/api/auth/me"),
  changePassword: (current: string, next: string) => call<{ user: User }>("POST", "/api/auth/password", { current, new: next }, true),
  users: () => call<User[]>("GET", "/api/users"),
  addUser: (email: string, name: string) => call<{ user: User; temporary_password: string }>("POST", "/api/users", { email, name }),
  patchUser: (id: number, patch: { name?: string; disabled?: boolean }) => call<User>("PATCH", `/api/users/${id}`, patch),
  resetUser: (id: number) => call<{ user: User; temporary_password: string }>("POST", `/api/users/${id}/reset-password`),
  removeUser: (id: number) => call<{ ok: boolean }>("DELETE", `/api/users/${id}`),

  // connections: what the office is allowed to read
  catalog: () => call<Catalog>("GET", "/api/connections/catalog"),
  connections: () => call<Connection[]>("GET", "/api/connections"),
  addConnection: (c: ConnectionInput) => call<Connection>("POST", "/api/connections", c),
  saveConnection: (id: number, c: ConnectionInput) => call<Connection>("PUT", `/api/connections/${id}`, c),
  removeConnection: (id: number) => call<{ ok: boolean }>("DELETE", `/api/connections/${id}`),
  testConnection: (id: number) => call<TestResult>("POST", `/api/connections/${id}/test`),
  checkConnection: (id: number) => call<Connection>("POST", `/api/connections/${id}/check`),
  mute: (id: number, kind: string, hours: number) => call<Connection>("POST", `/api/connections/${id}/mute`, { kind, hours }),
  playtestNow: (id: number) => call<Ticket>("POST", `/api/connections/${id}/playtest`),
  playtests: (game: string) => call<Playtest[]>("GET", `/api/playtests?limit=8&game=${enc(game)}`),

  // signals: what came in, and what the office did about it
  signals: () => call<Signal[]>("GET", "/api/signals?limit=150"),
  incidents: () => call<Incident[]>("GET", "/api/incidents?status=open"),
  incident: (id: number, action: "acknowledge" | "resolve") => call<Incident>("POST", `/api/incidents/${id}/${action}`),
  readiness: () => call<Readiness[]>("GET", "/api/readiness"),

  // replies waiting for a person (the office never sends them)
  drafts: (status = "pending,approved") => call<Draft[]>("GET", `/api/drafts?status=${enc(status)}`),
  editDraft: (id: number, patch: { subject?: string; body?: string }) => call<Draft>("PATCH", `/api/drafts/${id}`, patch),
  decideDraft: (id: number, approve: boolean, note = "") => call<Draft>("POST", `/api/drafts/${id}/decide`, { approve, note }),
  draftSent: (id: number) => call<Draft>("POST", `/api/drafts/${id}/sent`),
};

/** Live event stream with automatic reconnect. Returns a function that closes it. */
export function connectEvents(onEvent: (e: WsEvent) => void, onStatus: (connected: boolean) => void): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let retry = 1000;
  const open = () => {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.onopen = () => {
      retry = 1000; // the session cookie travels with the handshake; nothing to send
      onStatus(true);
    };
    ws.onmessage = (m) => {
      try {
        onEvent(JSON.parse(m.data as string) as WsEvent);
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onclose = (ev) => {
      onStatus(false);
      if (ev.code === 4401) {
        closed = true; // signed out or the session ended: ask to sign in instead of retrying forever
        onGate("signin");
      }
      if (!closed) {
        setTimeout(open, retry);
        retry = Math.min(retry * 2, 15000);
      }
    };
  };
  open();
  return () => {
    closed = true;
    ws?.close();
  };
}
