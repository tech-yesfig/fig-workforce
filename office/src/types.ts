// Shapes returned by the workforce API (api/src/workforce/main.py).

export type Activity = "idle" | "working" | "thinking" | "tool" | "waiting_approval" | "blocked" | "error" | string;

export interface Appearance {
  skin: string;
  hair: string;
  hair_style: string;
  shirt: string;
  pants: string;
  accessory: string;
  /** Which chibi fruit the agent is drawn as (fig, apple, orange, ...). */
  fruit?: string;
}

export interface Agent {
  id: string;
  name: string;
  title: string;
  department: string;
  human_owner: string;
  stage: string;
  mission: string;
  model_alias: string;
  model: string;
  provider: string;
  external_model: boolean;
  autonomy_ceiling: string;
  delegates_to: string[];
  tools: string[];
  data_policy: { allow_external_llm: boolean; data_classes: string[]; note: string };
  limits: { daily_budget_usd: number; max_cost_per_run_usd: number; max_turns_per_run: number };
  appearance: Appearance;
  /** What this role is expected to do, in the role's own words. */
  responsibilities?: string[];
  enabled: boolean;
  activity: Activity;
  activity_detail: string;
  current_ticket_id: number | null;
  spent_24h_usd: number;
  /** Hiring model (absent on old fixed-agent offices). */
  position?: string;
  role?: "officer" | "reporter" | "worker";
  status?: StaffStatus;
  permanent?: boolean;
  plugins?: number[];
  instructions_version?: number;
  hired?: boolean;
}

export type StaffStatus = "hiring" | "employed" | "on_leave" | "terminated";

export interface Trigger {
  description: string;
  kind?: string[];
  type?: string[] | null;
  source?: string[] | null;
  where?: Record<string, string>;
  min_severity?: string;
  cron?: string;
  title?: string;
}

export interface StaffMember {
  id: string;
  name: string;
  position: string;
  context: string;
  status: StaffStatus;
  role: "officer" | "reporter" | "worker";
  permanent: boolean;
  jd_short: string;
  jd_long: string;
  jd_error: string;
  instructions_version: number;
  fruit: string;
  limits: { daily_budget_usd: number; max_cost_per_run_usd: number; max_turns_per_run: number };
  board: { x?: number; y?: number };
  hired_by: string;
  created_at: string | null;
  terminated_at: string | null;
  tools: string[];
  plugins: number[];
  triggers: Trigger[];
}

export interface InstructionVersion {
  version: number;
  summary: string;
  triggers: Trigger[];
  session_id: number | null;
  created_by: string;
  created_at: string | null;
  instructions?: string;
}

export interface Relationship {
  id: number;
  from_agent: string;
  to_agent: string;
  verb: string;
  behavior: "copy" | "handoff" | "approve";
  created_by: string;
  created_at: string | null;
}

export interface StaffDetail extends StaffMember {
  instructions: string;
  versions: InstructionVersion[];
  relationships: Relationship[];
  plugin_choices: { id: number; name: string; type: string; status: string; granted: boolean }[];
}

export interface TrainingInput {
  id: number;
  kind: "chat_admin" | "chat_agent" | "voice" | "text" | "file";
  text: string;
  chars: number;
  filename: string;
  bytes: number;
  status: "ok" | "pending" | "unsupported" | "stored" | "error";
  note: string;
  author: string;
  created_at: string | null;
}

export interface TrainingProposal {
  summary?: string;
  instructions?: string;
  triggers?: Trigger[];
  questions?: string[];
  notes?: string[];
  stale?: boolean;
}

export interface TrainingSession {
  id: number;
  agent_id: string;
  status: "open" | "synthesizing" | "proposed" | "confirmed" | "discarded";
  proposal: TrainingProposal;
  error: string;
  created_by: string;
  created_at: string | null;
  decided_at: string | null;
  inputs?: TrainingInput[];
}

export interface DashboardAgent {
  id: string;
  name: string;
  position: string;
  status: StaffStatus;
  role: string;
  fruit: string;
  permanent: boolean;
  activity: Activity;
  current_ticket_id: number | null;
  open: number;
  blocked: number;
  review: number;
  done_7d: number;
  spend_7d_usd: number;
}

export interface Dashboard {
  generated_at: string;
  kpis: {
    open: number; in_progress: number; waiting_on_people: number; in_review: number; blocked: number;
    done_today: number; done_7d: number; spend_today_usd: number; spend_7d_usd: number;
  };
  by_status: Record<string, number>;
  flow: { day: string; opened: number; done: number }[];
  agents: DashboardAgent[];
  attention: { kind: string; title: string; who: string; since: string | null; detail: string; ticket_id?: number; approval_id?: number; agent_id?: string; connection_id?: number }[];
  outputs: { ticket_id: number; title: string; status: string; who: string; agent_id: string; at: string | null; result: string; relation: string | null }[];
  briefing: { id: number; body_md: string; created_at: string | null } | null;
  briefing_running: boolean;
  /** When the Reporter writes the team briefing: local times every day in `timezone`, and the next one (UTC). */
  briefing_schedule: { times: string[]; timezone: string; next_at: string | null };
}

export interface Department {
  id: string;
  label: string;
  color: string;
}

export interface Office {
  company_name: string;
  dispatcher: string | null;
  departments: Department[];
  agents: Agent[];
  /** Hired staff only: agent ids whose hiring failed, and whose training waits for the admin to confirm. */
  alerts?: { hiring_errors: string[]; training_to_confirm: string[] };
}

export type TicketStatus =
  | "triage"
  | "needs_info"
  | "todo"
  | "doing"
  | "awaiting_approval"
  | "review"
  | "blocked"
  | "done"
  | "cancelled";

export interface Ticket {
  id: number;
  title: string;
  description: string;
  status: TicketStatus;
  priority: string;
  assignee: string;
  created_by: string;
  parent_id: number | null;
  result: string | null;
  source: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface TicketComment {
  id: number;
  ticket_id: number;
  author: string;
  kind: "note" | "question" | "routing" | "reply" | string;
  text: string;
  created_at: string | null;
}

export interface TicketDetail extends Ticket {
  comments: TicketComment[];
  children: Ticket[];
}

export interface Approval {
  id: number;
  run_id: number;
  agent_id: string;
  tool_name: string;
  tool_input: Record<string, unknown>;
  tier: string;
  reason: string;
  tainted_context: boolean;
  status: "pending" | "approved" | "rejected";
  decided_by: string | null;
  decision_note: string | null;
  created_at: string | null;
  decided_at: string | null;
}

export interface Report {
  id: number;
  agent_id: string;
  kind: string;
  title: string;
  body_md: string;
  created_at: string;
}

export interface ChatMsg {
  id?: number;
  role: string;
  author?: string;
  text: string;
  created_at?: string;
}

export interface Health {
  ok: boolean;
  agents: number;
  default_model: string;
  force_model: string;
  kill_switch: boolean;
  /** True when the office is behind a sign-in. */
  sign_in?: boolean;
}

export interface UsageSummary {
  days: number;
  total_cost_usd: number;
  items: { agent_id: string; model: string; calls: number; cost_usd: number; avg_latency_ms: number }[];
}

export interface WsEvent {
  type: string;
  ts: string;
  [key: string]: unknown;
}

// ---------------------------------------------------------------- sign-in

export interface User {
  id: number;
  email: string;
  name: string;
  disabled: boolean;
  must_change_password: boolean;
  created_by: string;
  created_at: string | null;
  last_login_at: string | null;
}

// ---------------------------------------------------------------- connections (read-only inputs to the office)

export interface FieldSpec {
  key: string;
  label: string;
  kind: "text" | "url" | "number" | "bool" | "list" | "textarea";
  required: boolean;
  default: unknown;
  help: string;
  placeholder: string;
}

export interface ConnectorType {
  id: string;
  label: string;
  category: string;
  summary: string;
  /** What the office notices, in plain words. */
  watches: string;
  /** Exactly what access is used. */
  reads: string;
  ready: boolean;
  polled: boolean;
  fields: FieldSpec[];
  secret_label: string;
  secret_help: string;
  secret_required: boolean;
  default_interval: number;
  min_interval: number;
  used_by: string[];
  signals: string[];
  untrusted_content: boolean;
}

export interface Catalog {
  ready: ConnectorType[];
  planned: ConnectorType[];
  can_store_secrets: boolean;
  code_roots: string[];
  private_targets: boolean;
}

export interface Connection {
  id: number;
  type: string;
  type_label: string;
  name: string;
  config: Record<string, unknown>;
  /** "none", "stored" or "env:NAME". The credential itself never reaches the browser. */
  secret: string;
  enabled: boolean;
  interval_seconds: number;
  agents: string[];
  trusted: boolean;
  sensitive: boolean;
  status: "new" | "ok" | "degraded" | "error" | "paused" | string;
  status_detail: string;
  failures: number;
  snapshot: Record<string, unknown>;
  mutes: Record<string, number>;
  last_polled_at: string | null;
  next_poll_at: string | null;
  created_by: string;
  created_at: string | null;
  /** Only in the answer to creating a webhook: shown once. */
  signing_secret?: string;
  deleted?: boolean;
}

export interface ConnectionInput {
  type: string;
  name: string;
  config: Record<string, unknown>;
  secret?: string | null;
  enabled: boolean;
  interval_seconds: number | null;
  agents: string[];
  trusted: boolean;
  sensitive: boolean;
}

export interface TestResult {
  ok: boolean;
  detail: string;
  signals: number;
  snapshot?: Record<string, unknown>;
}

export type Severity = "info" | "notice" | "warning" | "critical";

export interface Signal {
  id: number;
  connection_id: number | null;
  source: string;
  kind: string;
  severity: Severity;
  title: string;
  summary: string;
  url: string;
  status: "new" | "handled" | "noted" | "held" | "muted" | "suppressed" | string;
  untrusted: boolean;
  reaction: { steps?: string[]; rule?: string; ticket_id?: number; incident_id?: number; assignee?: string; error?: string };
  ticket_id: number | null;
  incident_key: string;
  occurred_at: string | null;
  created_at: string | null;
}

export interface Incident {
  id: number;
  key: string;
  title: string;
  severity: Severity;
  status: "open" | "resolved";
  ticket_id: number | null;
  count: number;
  opened_at: string | null;
  last_seen_at: string | null;
  resolved_at: string | null;
  acknowledged_by: string;
}

/** A reply an agent wrote. The office never sends it: a person approves, sends it themselves, then marks it sent. */
export interface Draft {
  id: number;
  kind: string;
  agent_id: string;
  signal_id: number | null;
  ticket_id: number | null;
  to: string;
  subject: string;
  body: string;
  notes: string;
  tainted: boolean;
  status: "pending" | "approved" | "rejected" | "sent";
  decided_by: string;
  decision_note: string;
  created_at: string | null;
  decided_at: string | null;
}

export interface Need {
  what: string;
  why: string;
}

export interface Readiness {
  agent_id: string;
  name: string;
  ready: boolean;
  missing: Need[];
  would_help: Need[];
  connected: Need[];
  connections: { name: string; type: string; status: string }[];
}

export interface Finding {
  kind: string;
  severity: string;
  what: string;
  where: string;
  count: number;
  steps_before: string[];
  screenshot: string;
}

export interface Playtest {
  id: number;
  agent_id: string;
  game: string;
  url: string;
  mode: string;
  persona: string;
  seed: number;
  seconds: number;
  status: "running" | "finished" | "failed" | string;
  summary: {
    findings?: Finding[];
    screenshots?: string[];
    performance?: { fps_median?: number | null; fps_low?: number | null };
    load?: { page_load_ms?: number; downloaded_mb?: number };
    coverage?: { distinct_screens?: number };
    error?: string;
  };
  replay_of: number | null;
  ticket_id: number | null;
  created_at: string | null;
}
