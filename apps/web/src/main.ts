type HealthState = "healthy" | "warning" | "critical";
type AppView = "dashboard" | "servers" | "containers" | "alerts" | "settings";
type QuickFilter = "all" | "vps" | "containers";
type ThemeMode = "neon" | "dark" | "auto";

type SummaryResponse = {
  overallStatus: HealthState;
  totals: {
    projects: number;
    services: number;
    critical: number;
    warnings: number;
  };
  message: string;
};

type VpsNode = {
  id: string;
  name: string;
  host: string;
  status: HealthState;
  runtimeTypes: string[];
  lastSeenAt: string;
};

type Service = {
  id: string;
  project: string;
  nodeId: string;
  displayName: string;
  runtime: "docker" | "systemd";
  status: HealthState;
  protected: boolean;
};

type DiscoveredContainer = {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  health: HealthState;
};

type ServerMetrics = {
  hostname: string;
  platform: string;
  uptimeSeconds: number;
  loadAverage: number[];
  totalMemoryMb: number;
  freeMemoryMb: number;
  cpuCount: number;
};

type AlertItem = {
  id: string;
  title: string;
  severity: "info" | "warning" | "critical";
  source: string;
  message: string;
  timestamp: string;
};

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
const AUTH_KEY = "watchify-auth";
const THEME_KEY = "watchify-theme";
const LOGIN_USER = (import.meta.env.VITE_LOGIN_USER ?? "admin").trim();
const LOGIN_PASSWORD = (import.meta.env.VITE_LOGIN_PASSWORD ?? "changeme").trim();

const app = document.querySelector<HTMLElement>("#app");
if (app === null) {
  throw new Error("App root element not found");
}
const appRoot: HTMLElement = app;

let summary: SummaryResponse | null = null;
let nodes: VpsNode[] = [];
let services: Service[] = [];
let containers: DiscoveredContainer[] = [];
let metrics: ServerMetrics | null = null;
let alerts: AlertItem[] = [];
let alertMode: "live" | "fallback" = "live";
let flashMessage = "";
let loginError = "";
let loadError = "";
let currentView: AppView = "dashboard";
let quickFilter: QuickFilter = "all";
let isLoadingData = false;
let isConnecting = false;
let isBootstrappingSelf = false;
let isDiscoveringContainers = false;
const savedTheme = localStorage.getItem(THEME_KEY);
let themeMode: ThemeMode = savedTheme === "dark" || savedTheme === "auto" ? savedTheme : "neon";

const css = `
  :root {
    --bg: #04080f;
    --bg-soft: #0a111d;
    --panel: #0d1826;
    --panel-soft: #111f33;
    --text: #d7f9ff;
    --muted: #78a8b5;
    --accent: #18e0ff;
    --accent-soft: #0f5360;
    --ok: #58ffa8;
    --warn: #ffd35e;
    --critical: #ff5b8a;
    --line: #1d4854;
    --shadow: 0 0 0 1px rgba(24, 224, 255, 0.15), 0 0 26px rgba(15, 120, 145, 0.35);
    --mono: "JetBrains Mono", "Cascadia Code", "Consolas", monospace;
    --ui: "Orbitron", "Rajdhani", "Segoe UI", sans-serif;
    --glow-a: #00f0ff22;
    --glow-b: #66ffad1a;
    --grid-line: rgba(25, 223, 255, 0.06);
    --surface-1: #0d1c2e;
    --surface-2: #0b1726;
    --surface-3: #081421;
    --surface-4: #07111c;
    --surface-5: #0a1421;
    --surface-6: #09121e;
    --surface-7: #0d1d31;
    --surface-8: #081426;
    --field-bg: #071627;
    --field-border: #2a6b7b;
    --soft-border: #2e6f90;
    --soft-bg: rgba(13, 31, 52, 0.9);
    --label: #8cc9d4;
    --table-line: #1e3f53;
    --nav-active-border: #19dfff;
    --nav-active-bg: rgba(12, 69, 78, 0.8);
    --btn-primary-text: #041321;
  }

  body[data-theme="dark"] {
    --bg: #080a0f;
    --bg-soft: #0f131a;
    --panel: #151a22;
    --panel-soft: #1a202a;
    --text: #e8edf5;
    --muted: #9aa7bb;
    --accent: #86a8ff;
    --accent-soft: #374b7c;
    --ok: #63d4a1;
    --warn: #f2c66f;
    --critical: #e986a2;
    --line: #2a3446;
    --shadow: 0 0 0 1px rgba(134, 168, 255, 0.14), 0 10px 28px rgba(8, 12, 22, 0.55);
    --glow-a: #8da2ff18;
    --glow-b: #69a5ff12;
    --grid-line: rgba(126, 145, 188, 0.08);
    --surface-1: #1a202b;
    --surface-2: #171d27;
    --surface-3: #151b25;
    --surface-4: #121923;
    --surface-5: #1a2029;
    --surface-6: #161b24;
    --surface-7: #1e2532;
    --surface-8: #131a25;
    --field-bg: #121924;
    --field-border: #3a475d;
    --soft-border: #465372;
    --soft-bg: rgba(32, 40, 56, 0.85);
    --label: #bcc7d8;
    --table-line: #2a3345;
    --nav-active-border: #95adff;
    --nav-active-bg: rgba(70, 84, 118, 0.72);
    --btn-primary-text: #0d1526;
  }

  * { box-sizing: border-box; }

  body {
    margin: 0;
    min-height: 100vh;
    background:
      radial-gradient(900px 400px at -10% -20%, var(--glow-a), transparent),
      radial-gradient(900px 400px at 110% -10%, var(--glow-b), transparent),
      linear-gradient(var(--grid-line) 1px, transparent 1px),
      linear-gradient(90deg, var(--grid-line) 1px, transparent 1px),
      var(--bg);
    background-size: auto, auto, 24px 24px, 24px 24px, auto;
    color: var(--text);
    font-family: var(--ui);
    letter-spacing: 0.15px;
  }

  .login-wrap {
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: 20px;
  }

  .login-card {
    width: min(450px, 100%);
    background: linear-gradient(180deg, var(--surface-1), var(--surface-2));
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow: var(--shadow);
    padding: 22px;
    position: relative;
  }

  .login-card::before {
    content: "ACCESS NODE";
    position: absolute;
    top: -11px;
    left: 12px;
    font: 700 0.68rem var(--mono);
    color: #05141a;
    background: var(--accent);
    padding: 2px 7px;
    border-radius: 4px;
  }

  .layout {
    display: grid;
    grid-template-columns: 240px 1fr;
    min-height: 100vh;
  }

  .sidebar {
    background: linear-gradient(180deg, var(--surface-3), var(--surface-4) 65%);
    border-right: 1px solid var(--line);
    padding: 20px;
    display: flex;
    flex-direction: column;
    box-shadow: inset -1px 0 0 rgba(24, 224, 255, 0.18);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 700;
    font-family: var(--mono);
    text-transform: uppercase;
    font-size: 0.92rem;
  }

  .logo {
    width: 32px;
    height: 32px;
    border-radius: 6px;
    display: grid;
    place-items: center;
    background: linear-gradient(135deg, #7effff, #1fc6ff);
    color: #02131a;
    font-weight: 900;
    box-shadow: 0 0 16px rgba(25, 223, 255, 0.45);
  }

  .nav { margin-top: 24px; display: grid; gap: 8px; }

  .sidebar-footer {
    margin-top: auto;
    padding-top: 16px;
    border-top: 1px solid rgba(24, 224, 255, 0.2);
  }

  .nav-logout {
    width: 100%;
    border: 1px solid #2b9ab0;
    border-radius: 7px;
    background: rgba(13, 53, 65, 0.8);
    color: var(--text);
    padding: 10px 12px;
    font: 700 0.78rem var(--mono);
    text-transform: uppercase;
    cursor: pointer;
  }

  .nav-item {
    border: 1px solid transparent;
    border-radius: 7px;
    color: var(--muted);
    padding: 10px 12px;
    background: rgba(11, 24, 41, 0.5);
    font: inherit;
    font-family: var(--mono);
    text-transform: uppercase;
    font-size: 0.78rem;
    text-align: left;
    cursor: pointer;
  }

  .nav-item.active {
    color: var(--text);
    background: rgba(12, 69, 78, 0.8);
    border-color: #19dfff;
    box-shadow: inset 0 0 0 1px rgba(24, 224, 255, 0.25), 0 0 14px rgba(24, 224, 255, 0.25);
  }

  .content {
    padding: 16px;
    display: grid;
    gap: 14px;
    align-content: start;
    grid-auto-rows: min-content;
  }

  .mobile-nav {
    display: none;
    gap: 8px;
    overflow-x: auto;
    padding-bottom: 4px;
  }

  .mobile-logout {
    display: none;
  }

  .topbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    background: linear-gradient(180deg, var(--surface-5), var(--surface-6));
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 10px 12px;
    box-shadow: var(--shadow);
    position: relative;
  }

  .topbar::before {
    content: "OPS BUS";
    position: absolute;
    top: -10px;
    right: 10px;
    background: #1ae0ff;
    color: #041017;
    font: 700 0.65rem var(--mono);
    padding: 2px 7px;
    border-radius: 3px;
  }

  .btn {
    border: 1px solid transparent;
    border-radius: 7px;
    padding: 9px 12px;
    color: var(--text);
    font: inherit;
    font-family: var(--mono);
    font-weight: 600;
    text-transform: uppercase;
    font-size: 0.74rem;
    letter-spacing: 0.4px;
    cursor: pointer;
  }

  .btn:disabled { opacity: 0.7; cursor: not-allowed; }
  .btn.primary { background: linear-gradient(135deg, #00cbff, #0f82ff); color: var(--btn-primary-text); }
  .btn.soft { background: rgba(17, 74, 88, 0.8); border-color: #1ea6bb; }
  .btn.flat { background: rgba(13, 31, 52, 0.9); border-color: #2e6f90; }

  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .actions .btn { white-space: nowrap; }
  .theme-picker {
    width: 170px;
    padding: 8px 10px;
    text-transform: uppercase;
    font-size: 0.72rem;
    letter-spacing: 0.3px;
  }
  .grid {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    align-content: start;
    grid-auto-rows: min-content;
  }

  .panel {
    background: linear-gradient(180deg, var(--panel), var(--panel-soft));
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 14px;
    box-shadow: var(--shadow);
    position: relative;
    overflow: hidden;
  }

  .panel::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: repeating-linear-gradient(
      180deg,
      rgba(126, 255, 255, 0.02) 0px,
      rgba(126, 255, 255, 0.02) 1px,
      transparent 2px,
      transparent 4px
    );
  }

  .col-12 { grid-column: span 12; }
  .col-8 { grid-column: span 8; }
  .col-6 { grid-column: span 6; }
  .col-4 { grid-column: span 4; }

  .status-pill {
    display: inline-flex;
    padding: 6px 10px;
    border-radius: 999px;
    text-transform: uppercase;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.4px;
  }

  .status-healthy { background: #093723; color: #5bffb2; }
  .status-warning { background: #46360a; color: #ffd662; }
  .status-critical { background: #4a1125; color: #ff7fa8; }

  .kpis {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .kpi {
    border: 1px solid var(--line);
    border-radius: 7px;
    background: var(--surface-7);
    padding: 12px;
  }

  .kpi small { color: var(--muted); display: block; margin-bottom: 8px; }
  .kpi strong { font-size: 1.4rem; font-family: var(--mono); }

  .quick-filters { margin-top: 12px; display: flex; gap: 8px; flex-wrap: wrap; }
  .chart {
    margin-top: 12px;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: var(--surface-8);
    padding: 10px;
  }

  .chart svg { width: 100%; height: 140px; display: block; }
  .line { fill: none; stroke: #2be6ff; stroke-width: 3; filter: drop-shadow(0 0 6px rgba(43, 230, 255, 0.65)); }

  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; }
  th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--table-line); font-size: 0.88rem; }
  th { color: var(--muted); font-size: 0.78rem; text-transform: uppercase; font-family: var(--mono); }

  input, select {
    width: 100%;
    border: 1px solid var(--field-border);
    background: var(--field-bg);
    color: var(--text);
    border-radius: 7px;
    padding: 10px;
    font: inherit;
    font-family: var(--mono);
  }

  form { display: grid; gap: 10px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .field { display: grid; gap: 6px; }
  .field label { font-family: var(--mono); font-size: 0.8rem; color: var(--label); }
  .full { grid-column: 1 / -1; }
  .muted { color: var(--muted); font-size: 0.9rem; }

  .state-banner {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    border: 1px solid var(--soft-border);
    border-radius: 8px;
    background: var(--soft-bg);
    padding: 12px;
  }

  .state-banner.error {
    border-color: rgba(255, 91, 138, 0.75);
    background: rgba(74, 17, 37, 0.82);
    box-shadow: 0 0 20px rgba(255, 91, 138, 0.18);
  }

  .state-banner.loading {
    border-color: rgba(24, 224, 255, 0.55);
  }

  .state-copy {
    display: grid;
    gap: 4px;
  }

  .state-copy strong {
    font-family: var(--mono);
    font-size: 0.86rem;
    text-transform: uppercase;
  }

  .state-copy p {
    margin: 0;
    color: var(--muted);
    font-size: 0.9rem;
  }

  .state-banner.error .state-copy p {
    color: #ffc3d0;
  }

  .empty-state {
    display: grid;
    justify-items: start;
    gap: 8px;
    border: 1px dashed var(--soft-border);
    border-radius: 8px;
    background: rgba(9, 18, 30, 0.58);
    padding: 18px;
    margin-top: 12px;
  }

  .empty-state h3,
  .empty-state h4 {
    margin: 0;
  }

  .empty-state p {
    margin: 0;
    color: var(--muted);
    max-width: 680px;
  }

  .table-empty {
    padding: 18px 8px;
  }

  .spinner {
    width: 18px;
    height: 18px;
    flex: 0 0 auto;
    border: 2px solid rgba(24, 224, 255, 0.18);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.9s linear infinite;
    margin-top: 2px;
  }

  .skeleton-row {
    height: 14px;
    width: 100%;
    max-width: 360px;
    border-radius: 6px;
    background: linear-gradient(90deg, rgba(120, 168, 181, 0.12), rgba(24, 224, 255, 0.24), rgba(120, 168, 181, 0.12));
    background-size: 220% 100%;
    animation: shimmer 1.4s ease-in-out infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  @keyframes shimmer {
    0% { background-position: 120% 0; }
    100% { background-position: -120% 0; }
  }

  @media (max-width: 1100px) {
    .layout { grid-template-columns: 1fr; }
    .sidebar { display: none; }
    .mobile-nav { display: flex; }
    .mobile-logout { display: inline-flex; }
    .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .col-8, .col-6, .col-4 { grid-column: span 12; }
  }
`;

function isAuthenticated(): boolean {
  return localStorage.getItem(AUTH_KEY) === "yes";
}

function applyTheme(): void {
  const isSystemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolvedTheme = themeMode === "auto" ? (isSystemDark ? "dark" : "neon") : themeMode;
  document.body.setAttribute("data-theme", resolvedTheme);
}

function statusClass(state: HealthState): string {
  return `status-pill status-${state}`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

function renderStateBanner(): string {
  if (isLoadingData) {
    return `
      <div class="state-banner loading col-12" role="status" aria-live="polite">
        <div class="state-copy">
          <strong>Loading dashboard data</strong>
          <p>Fetching VPS, services, containers, metrics, and alerts.</p>
        </div>
        <div class="spinner" aria-hidden="true"></div>
      </div>
    `;
  }

  if (!loadError) {
    return "";
  }

  return `
    <div class="state-banner error col-12" role="alert">
      <div class="state-copy">
        <strong>Dashboard data is unavailable</strong>
        <p>${escapeHtml(loadError)}</p>
      </div>
      <button class="btn flat" id="retry-load-btn" type="button">Try Again</button>
    </div>
  `;
}

function renderEmptyState(title: string, message: string, actionLabel?: string, actionId?: string): string {
  return `
    <div class="empty-state">
      <h4>${escapeHtml(title)}</h4>
      <p>${escapeHtml(message)}</p>
      ${actionLabel && actionId ? `<button class="btn primary" id="${actionId}" type="button">${escapeHtml(actionLabel)}</button>` : ""}
    </div>
  `;
}

function renderLoadingRows(columns: number, rows = 3): string {
  return Array.from({ length: rows })
    .map(
      () => `<tr>${Array.from({ length: columns })
        .map(() => '<td><div class="skeleton-row"></div></td>')
        .join("")}</tr>`
    )
    .join("");
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json"
    },
    ...init
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed (${response.status})`);
  }

  return response.json() as Promise<T>;
}

async function loadAlerts(): Promise<void> {
  try {
    const data = await requestJson<{ items?: AlertItem[]; mode?: string }>("/v1/alerts");
    alerts = Array.isArray(data.items) ? data.items : [];
    alertMode = data.mode === "live" ? "live" : "fallback";
  } catch {
    try {
      const response = await fetch("/alerts.json", { cache: "no-store" });
      if (!response.ok) {
        alerts = [];
        alertMode = "fallback";
        return;
      }

      const data = (await response.json()) as { items?: AlertItem[] };
      alerts = Array.isArray(data.items) ? data.items : [];
      alertMode = "fallback";
    } catch {
      alerts = [];
      alertMode = "fallback";
    }
  }
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${days}d ${hours}h ${minutes}m`;
}

function renderLogin(): string {
  return `
    <main class="login-wrap">
      <section class="login-card">
        <h2 style="margin:0;">Watchify Login</h2>
        <p class="muted">Only authorized access is allowed.</p>
        <form id="login-form" class="full" style="grid-template-columns:1fr; margin-top:12px;">
          <div class="field">
            <label for="username">Username</label>
            <input id="username" name="username" autocomplete="username" required />
          </div>
          <div class="field">
            <label for="password">Password</label>
            <input id="password" name="password" type="password" autocomplete="current-password" required />
          </div>
          <button class="btn primary" type="submit">Sign In</button>
        </form>
        <p class="muted" style="margin-top:10px; color:#ff9aa9;">${escapeHtml(loginError)}</p>
      </section>
    </main>
  `;
}

function renderDashboardView(): string {
  const totals = summary?.totals ?? { projects: 0, services: 0, critical: 0, warnings: 0 };
  const overall = summary?.overallStatus ?? "healthy";
  const healthyServices = services.filter((service) => service.status === "healthy").length;
  const hasAnyData = nodes.length > 0 || services.length > 0 || containers.length > 0 || summary !== null || metrics !== null;

  const vpsTable = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Name</th><th>Host</th><th>Runtime</th><th>Status</th><th>Last Seen</th></tr></thead>
        <tbody>
          ${
            isLoadingData
              ? renderLoadingRows(5, 2)
              : nodes.length === 0
              ? '<tr><td colspan="5" class="muted">No VPS found.</td></tr>'
              : nodes
                  .map(
                    (node) => `<tr>
                      <td>${escapeHtml(node.name)}</td>
                      <td>${escapeHtml(node.host)}</td>
                      <td>${escapeHtml(node.runtimeTypes.join(", "))}</td>
                      <td><span class="${statusClass(node.status)}">${node.status}</span></td>
                      <td>${escapeHtml(new Date(node.lastSeenAt).toLocaleString())}</td>
                    </tr>`
                  )
                  .join("")
          }
        </tbody>
      </table>
    </div>
  `;

  const containerTable = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Name</th><th>Image</th><th>State</th><th>Status</th><th>Health</th></tr></thead>
        <tbody>
          ${
            isLoadingData
              ? renderLoadingRows(5, 2)
              : containers.length === 0
              ? '<tr><td colspan="5" class="muted">No containers loaded yet.</td></tr>'
              : containers
                  .map(
                    (container) => `<tr>
                      <td>${escapeHtml(container.name)}</td>
                      <td>${escapeHtml(container.image)}</td>
                      <td>${escapeHtml(container.state)}</td>
                      <td>${escapeHtml(container.status)}</td>
                      <td><span class="${statusClass(container.health)}">${container.health}</span></td>
                    </tr>`
                  )
                  .join("")
          }
        </tbody>
      </table>
    </div>
  `;

  const filteredSection =
    quickFilter === "vps"
      ? `<article class="panel col-12"><h3 style="margin:0;">VPS Snapshot</h3>${vpsTable}</article>`
      : quickFilter === "containers"
        ? `<article class="panel col-12"><h3 style="margin:0;">Container Snapshot</h3>${containerTable}</article>`
        : `<article class="panel col-12"><h3 style="margin:0;">VPS Snapshot</h3>${vpsTable}</article>
           <article class="panel col-12"><h3 style="margin:0;">Container Snapshot</h3>${containerTable}</article>`;

  return `
    ${!isLoadingData && !loadError && !hasAnyData
      ? `<article class="panel col-12">
          ${renderEmptyState(
            "Start monitoring your first VPS",
            "Connect a remote host from Settings or use this VPS to populate the dashboard with live metrics, services, containers, and alerts.",
            "Use This VPS",
            "empty-bootstrap-btn"
          )}
        </article>`
      : ""}

    <article class="panel col-12">
      <h2 style="margin:0 0 6px;">Platform Status</h2>
      <span class="${statusClass(overall)}">${overall}</span>
      <p class="muted" style="margin:8px 0 0;">${escapeHtml(flashMessage || "Overview of VPS and container status.")}</p>

      <div class="quick-filters">
        <button class="btn ${quickFilter === "all" ? "primary" : "flat"}" data-filter="all">All</button>
        <button class="btn ${quickFilter === "vps" ? "primary" : "flat"}" data-filter="vps">VPS</button>
        <button class="btn ${quickFilter === "containers" ? "primary" : "flat"}" data-filter="containers">Containers</button>
      </div>

      <div class="chart">
        <svg viewBox="0 0 800 140" preserveAspectRatio="none" role="img" aria-label="status trend">
          <polyline class="line" points="0,72 88,84 176,64 264,78 352,68 440,90 528,72 616,80 704,66 800,74" />
        </svg>
      </div>
    </article>

    <section class="col-12 kpis">
      <div class="kpi"><small>Connected VPS</small><strong>${nodes.length}</strong></div>
      <div class="kpi"><small>Tracked Services</small><strong>${totals.services}</strong></div>
      <div class="kpi"><small>Healthy Services</small><strong>${healthyServices}</strong></div>
      <div class="kpi"><small>Running Containers</small><strong>${containers.length}</strong></div>
    </section>

    ${filteredSection}
  `;
}

function renderServersView(): string {
  const hasMetrics = metrics !== null;
  return `
    <article class="panel col-12">
      <h2 style="margin:0 0 8px;">Server Monitoring</h2>
      <p class="muted">Full monitoring view of the VPS.</p>
      <div class="actions" style="margin-top:10px;">
        <button class="btn flat" data-server-action="restart">Restart VPS</button>
        <button class="btn flat" data-server-action="shutdown">Shutdown VPS</button>
      </div>
      <p class="muted" style="margin-top:8px;">These actions affect the full host and may briefly disconnect Watchify.</p>
      <section class="kpis" style="margin-top:10px;">
        <div class="kpi"><small>Hostname</small><strong style="font-size:1rem;">${escapeHtml(metrics?.hostname ?? "-")}</strong></div>
        <div class="kpi"><small>Platform</small><strong style="font-size:1rem;">${escapeHtml(metrics?.platform ?? "-")}</strong></div>
        <div class="kpi"><small>Uptime</small><strong style="font-size:1rem;">${escapeHtml(metrics ? formatUptime(metrics.uptimeSeconds) : "-")}</strong></div>
        <div class="kpi"><small>CPU Cores</small><strong>${metrics?.cpuCount ?? 0}</strong></div>
      </section>
      <section class="kpis" style="margin-top:10px;">
        <div class="kpi"><small>Total Memory (MB)</small><strong>${metrics?.totalMemoryMb ?? 0}</strong></div>
        <div class="kpi"><small>Free Memory (MB)</small><strong>${metrics?.freeMemoryMb ?? 0}</strong></div>
        <div class="kpi"><small>Load Avg (1m)</small><strong>${metrics?.loadAverage?.[0] ?? 0}</strong></div>
        <div class="kpi"><small>Load Avg (5m)</small><strong>${metrics?.loadAverage?.[1] ?? 0}</strong></div>
      </section>
      ${!isLoadingData && !loadError && !hasMetrics
        ? renderEmptyState(
          "Server metrics are not available yet",
          "Refresh the dashboard after connecting a VPS. If this is your local host, use setup to register it automatically.",
          "Use This VPS",
          "server-empty-bootstrap-btn"
        )
        : ""}
    </article>

    <article class="panel col-12">
      <h3 style="margin:0;">VPS Nodes</h3>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Host</th><th>Status</th><th>Last Seen</th></tr></thead>
          <tbody>
            ${
              isLoadingData
                ? renderLoadingRows(4, 2)
                : nodes.length === 0
                ? '<tr><td colspan="4" class="muted table-empty">No VPS node connected yet. Add one in Settings or use this VPS for local monitoring.</td></tr>'
                : nodes
                    .map(
                      (node) => `<tr>
                        <td>${escapeHtml(node.name)}</td>
                        <td>${escapeHtml(node.host)}</td>
                        <td><span class="${statusClass(node.status)}">${node.status}</span></td>
                        <td>${escapeHtml(new Date(node.lastSeenAt).toLocaleString())}</td>
                      </tr>`
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
    </article>
  `;
}

function renderContainersView(): string {
  return `
    <article class="panel col-12">
      <h2 style="margin:0 0 8px;">Container Monitoring and Control</h2>
      <p class="muted">Start, stop, and restart containers directly from this screen.</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Image</th><th>State</th><th>Health</th><th>Actions</th></tr></thead>
          <tbody>
            ${
              isLoadingData
                ? renderLoadingRows(5, 3)
                : containers.length === 0
                ? '<tr><td colspan="5" class="muted table-empty">No containers found yet. Discover containers after a VPS is connected, or start with this VPS.</td></tr>'
                : containers
                    .map(
                      (container) => `<tr>
                        <td>${escapeHtml(container.name)}</td>
                        <td>${escapeHtml(container.image)}</td>
                        <td>${escapeHtml(container.state)}</td>
                        <td><span class="${statusClass(container.health)}">${container.health}</span></td>
                        <td>
                          <button class="btn flat" data-container-action="start" data-container-id="${escapeHtml(container.id)}">Start</button>
                          <button class="btn flat" data-container-action="stop" data-container-id="${escapeHtml(container.id)}">Stop</button>
                          <button class="btn primary" data-container-action="restart" data-container-id="${escapeHtml(container.id)}">Restart</button>
                        </td>
                      </tr>`
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
      ${!isLoadingData && !loadError && containers.length === 0
        ? renderEmptyState(
          "No containers are being tracked",
          "Run discovery to sync Docker containers and their health status. If this is a fresh install, use this VPS first, then discover containers.",
          "Discover Containers",
          "empty-discover-btn"
        )
        : ""}
    </article>
  `;
}

function renderAlertsView(): string {
  const rows = isLoadingData
    ? renderLoadingRows(5, 3)
    : alerts.length
    ? alerts
        .map(
          (alert) => `<tr>
            <td>${escapeHtml(alert.title)}</td>
            <td><span class="status-pill status-${alert.severity === "info" ? "healthy" : alert.severity}">${escapeHtml(alert.severity)}</span></td>
            <td>${escapeHtml(alert.source)}</td>
            <td>${escapeHtml(alert.message)}</td>
            <td>${escapeHtml(new Date(alert.timestamp).toLocaleString())}</td>
          </tr>`
        )
        .join("")
    : `<tr><td colspan="5" class="muted table-empty">${
        alertMode === "live"
          ? "No active alerts. New warnings and critical events will appear here."
          : "No fallback alerts found. Live alerts are unavailable and the local alerts file is empty."
      }</td></tr>`;

  return `
    <article class="panel col-12">
      <h2 style="margin:0 0 8px;">Alerts</h2>
      <p class="muted">${
        alertMode === "live"
          ? "Live alerts generated from server metrics, containers, and tracked services."
          : "Fallback mode: showing local sample alerts from alerts.json because live API alerts are unavailable."
      }</p>
      ${alertMode === "fallback" && !isLoadingData
        ? `<div class="state-banner error" role="status" style="margin-top:10px;">
            <div class="state-copy">
              <strong>Live alerts are unavailable</strong>
              <p>Watchify is using local fallback alerts until the API responds again.</p>
            </div>
          </div>`
        : ""}
      <div class="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>Severity</th><th>Source</th><th>Message</th><th>Time</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </article>
  `;
}

function renderSettingsView(): string {
  return `
    <article class="panel col-12">
      <h2 style="margin:0 0 8px;">Settings</h2>
      <p class="muted">Connect remote VPS here and manage local access session. Theme mode is now available in the top bar for quick switching.</p>
      <form id="connect-form">
        <div class="field">
          <label for="name">VPS Name</label>
          <input id="name" name="name" required placeholder="Production VPS" />
        </div>
        <div class="field">
          <label for="host">Host / IP</label>
          <input id="host" name="host" required placeholder="203.0.113.10" />
        </div>
        <div class="field full">
          <label for="runtime">Runtime</label>
          <select id="runtime" name="runtime">
            <option value="docker">Docker</option>
            <option value="systemd">Systemd</option>
          </select>
        </div>
        <div class="field full">
          <button class="btn primary" type="submit" ${isConnecting ? "disabled" : ""}>${isConnecting ? "Connecting..." : "Connect VPS"}</button>
        </div>
      </form>
      ${!isLoadingData && !loadError && nodes.length === 0
        ? renderEmptyState(
          "First-time setup",
          "Connect a VPS by name and host, or register the machine running Watchify from the top bar.",
          "Use This VPS",
          "settings-empty-bootstrap-btn"
        )
        : ""}
    </article>
  `;
}

function renderMainViewContent(): string {
  if (currentView === "dashboard") {
    return renderDashboardView();
  }

  if (currentView === "servers") {
    return renderServersView();
  }

  if (currentView === "containers") {
    return renderContainersView();
  }

  if (currentView === "alerts") {
    return renderAlertsView();
  }

  return renderSettingsView();
}

function renderApp(): void {
  applyTheme();

  if (!isAuthenticated()) {
    appRoot.innerHTML = `<style>${css}</style>${renderLogin()}`;
    const loginForm = document.querySelector("#login-form") as HTMLFormElement | null;
    loginForm?.addEventListener("submit", (event) => {
      void onLoginSubmit(event as SubmitEvent);
    });
    return;
  }

  const navItems = [
    { key: "dashboard", label: "Dashboard" },
    { key: "servers", label: "Servers" },
    { key: "containers", label: "Containers" },
    { key: "alerts", label: "Alerts" },
    { key: "settings", label: "Settings" }
  ] as const;

  const navHtml = navItems
    .map(
      (item) =>
        `<button class="nav-item ${currentView === item.key ? "active" : ""}" data-view="${item.key}">${item.label}</button>`
    )
    .join("");

  appRoot.innerHTML = `
    <style>${css}</style>
    <main class="layout">
      <aside class="sidebar">
        <div class="brand"><div class="logo">W</div> Watchify</div>
        <div class="nav">${navHtml}</div>
        <div class="sidebar-footer">
          <button class="nav-logout" id="logout-btn">Log Out</button>
        </div>
      </aside>

      <section class="content">
        <div class="mobile-nav">${navHtml}<button class="btn soft mobile-logout" id="logout-mobile-btn">Log Out</button></div>

        <div class="topbar">
          <div>
            <strong>${currentView.charAt(0).toUpperCase() + currentView.slice(1)}</strong>
            <div class="muted">${escapeHtml(flashMessage || "Live VPS and container operations.")}</div>
          </div>
          <div class="actions">
            <select class="theme-picker" id="theme-quick" aria-label="Theme mode">
              <option value="neon" ${themeMode === "neon" ? "selected" : ""}>Neon</option>
              <option value="dark" ${themeMode === "dark" ? "selected" : ""}>Dark</option>
              <option value="auto" ${themeMode === "auto" ? "selected" : ""}>Auto</option>
            </select>
            <button class="btn soft" id="refresh-btn">Refresh</button>
            <button class="btn soft" id="bootstrap-btn" ${isBootstrappingSelf ? "disabled" : ""}>${isBootstrappingSelf ? "Setting up..." : "Use This VPS"}</button>
            <button class="btn primary" id="discover-btn" ${isDiscoveringContainers ? "disabled" : ""}>${isDiscoveringContainers ? "Discovering..." : "Discover Containers"}</button>
          </div>
        </div>

        <section class="grid">
          ${renderStateBanner()}
          ${renderMainViewContent()}
        </section>
      </section>
    </main>
  `;

  document.querySelectorAll("[data-view]").forEach((item) => {
    item.addEventListener("click", () => {
      const view = (item as HTMLElement).getAttribute("data-view") as AppView | null;
      if (!view) {
        return;
      }
      currentView = view;
      renderApp();
    });
  });

  document.querySelectorAll("[data-filter]").forEach((item) => {
    item.addEventListener("click", () => {
      const filter = (item as HTMLElement).getAttribute("data-filter") as QuickFilter | null;
      if (!filter) {
        return;
      }
      quickFilter = filter;
      renderApp();
    });
  });

  document.querySelector("#refresh-btn")?.addEventListener("click", () => {
    void loadData("Dashboard refreshed.");
  });

  document.querySelector("#retry-load-btn")?.addEventListener("click", () => {
    void loadData("Retrying dashboard load...");
  });

  document.querySelector("#bootstrap-btn")?.addEventListener("click", () => {
    void bootstrapSelfNode();
  });

  document.querySelector("#empty-bootstrap-btn")?.addEventListener("click", () => {
    void bootstrapSelfNode();
  });

  document.querySelector("#server-empty-bootstrap-btn")?.addEventListener("click", () => {
    void bootstrapSelfNode();
  });

  document.querySelector("#settings-empty-bootstrap-btn")?.addEventListener("click", () => {
    void bootstrapSelfNode();
  });

  document.querySelector("#discover-btn")?.addEventListener("click", () => {
    void discoverAndSyncContainers();
  });

  document.querySelector("#empty-discover-btn")?.addEventListener("click", () => {
    void discoverAndSyncContainers();
  });

  const connectForm = document.querySelector("#connect-form") as HTMLFormElement | null;
  connectForm?.addEventListener("submit", (event) => {
    void onConnectSubmit(event as SubmitEvent);
  });

  const themeSelect = document.querySelector("#theme-quick") as HTMLSelectElement | null;
  themeSelect?.addEventListener("change", () => {
    const mode =
      themeSelect.value === "dark" || themeSelect.value === "auto" ? (themeSelect.value as ThemeMode) : "neon";
    themeMode = mode;
    localStorage.setItem(THEME_KEY, mode);
    renderApp();
  });

  document.querySelector("#logout-btn")?.addEventListener("click", () => {
    localStorage.removeItem(AUTH_KEY);
    flashMessage = "Logged out.";
    renderApp();
  });

  document.querySelector("#logout-mobile-btn")?.addEventListener("click", () => {
    localStorage.removeItem(AUTH_KEY);
    flashMessage = "Logged out.";
    renderApp();
  });

  document.querySelectorAll("[data-container-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = button as HTMLElement;
      const action = target.getAttribute("data-container-action");
      const containerId = target.getAttribute("data-container-id");
      if (!action || !containerId) {
        return;
      }

      void runContainerAction(containerId, action);
    });
  });

  document.querySelectorAll("[data-server-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const action = (button as HTMLElement).getAttribute("data-server-action");
      if (action !== "restart" && action !== "shutdown") {
        return;
      }

      void runServerAction(action);
    });
  });
}

async function loadData(message = ""): Promise<void> {
  isLoadingData = true;
  loadError = "";
  if (message) {
    flashMessage = message;
  }
  renderApp();

  try {
    const [summaryResponse, nodeResponse, serviceResponse, metricResponse] = await Promise.all([
      requestJson<SummaryResponse>("/v1/summary"),
      requestJson<{ items: VpsNode[] }>("/v1/vps"),
      requestJson<{ items: Service[] }>("/v1/services"),
      requestJson<ServerMetrics>("/v1/server/metrics")
    ]);

    summary = summaryResponse;
    nodes = nodeResponse.items;
    services = serviceResponse.items;
    metrics = metricResponse;

    try {
      const discovery = await requestJson<{ items: DiscoveredContainer[] }>("/v1/containers");
      containers = discovery.items;
    } catch {
      containers = [];
    }

    await loadAlerts();
    flashMessage = message || flashMessage;
  } catch (error) {
    loadError = normalizeError(error);
    flashMessage = "Unable to load dashboard data.";
  } finally {
    isLoadingData = false;
  }

  renderApp();
}

async function onLoginSubmit(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const data = new FormData(form);
  const username = String(data.get("username") ?? "").trim();
  const password = String(data.get("password") ?? "").trim();

  if (username === LOGIN_USER && password === LOGIN_PASSWORD) {
    localStorage.setItem(AUTH_KEY, "yes");
    loginError = "";
    flashMessage = "Logged in successfully.";
    await loadData();
    return;
  }

  loginError = "Invalid credentials.";
  renderApp();
}

async function onConnectSubmit(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const formData = new FormData(form);

  const name = String(formData.get("name") ?? "").trim();
  const host = String(formData.get("host") ?? "").trim();
  const runtime = String(formData.get("runtime") ?? "docker").trim();

  if (!name || !host) {
    flashMessage = "VPS name and host are required.";
    renderApp();
    return;
  }

  isConnecting = true;
  flashMessage = "Connecting VPS...";
  renderApp();

  try {
    await requestJson<VpsNode>("/v1/vps/connect", {
      method: "POST",
      body: JSON.stringify({ name, host, runtimeTypes: [runtime] })
    });

    form.reset();
    loadError = "";
    await loadData("VPS connected successfully.");
  } catch (error) {
    flashMessage = `Connection failed: ${normalizeError(error)}`;
    renderApp();
  } finally {
    isConnecting = false;
    renderApp();
  }
}

async function bootstrapSelfNode(): Promise<void> {
  isBootstrappingSelf = true;
  flashMessage = "Setting up this VPS...";
  renderApp();

  try {
    await requestJson<VpsNode>("/v1/vps/bootstrap-self", { method: "POST" });
    loadError = "";
    await discoverAndSyncContainers(true);
  } catch (error) {
    flashMessage = `Setup failed: ${normalizeError(error)}`;
    renderApp();
  } finally {
    isBootstrappingSelf = false;
    renderApp();
  }
}

async function discoverAndSyncContainers(quiet = false): Promise<void> {
  isDiscoveringContainers = true;
  if (!quiet) {
    flashMessage = "Discovering containers and syncing health...";
    renderApp();
  }

  try {
    const localhostNode = nodes.find((node) => node.host === "localhost");
    await requestJson<{ synced: number }>("/v1/discovery/docker/sync", {
      method: "POST",
      body: JSON.stringify({ nodeId: localhostNode?.id })
    });

    await loadData("Container discovery completed.");
  } catch (error) {
    flashMessage = `Container discovery failed: ${normalizeError(error)}`;
    renderApp();
  } finally {
    isDiscoveringContainers = false;
    renderApp();
  }
}

async function runContainerAction(containerId: string, action: string): Promise<void> {
  flashMessage = `Running ${action} on container ${containerId.slice(0, 12)}...`;
  renderApp();

  try {
    await requestJson(`/v1/containers/${encodeURIComponent(containerId)}/${encodeURIComponent(action)}`, {
      method: "POST"
    });
    await loadData(`Container ${action} completed.`);
  } catch (error) {
    flashMessage = `Container action failed: ${normalizeError(error)}`;
    renderApp();
  }
}

async function runServerAction(action: "restart" | "shutdown"): Promise<void> {
  const isRestart = action === "restart";
  const confirmText = isRestart ? "RESTART_VPS" : "SHUTDOWN_VPS";
  const actionLabel = isRestart ? "restart" : "shutdown";

  const proceed = window.confirm(
    `This will ${actionLabel} the full VPS host. Watchify may disconnect temporarily. Continue?`
  );

  if (!proceed) {
    return;
  }

  const typed = window.prompt(`Type ${confirmText} to confirm VPS ${actionLabel}.`, "");
  if ((typed ?? "").trim() !== confirmText) {
    flashMessage = `VPS ${actionLabel} cancelled. Confirmation phrase did not match.`;
    renderApp();
    return;
  }

  flashMessage = `Requesting VPS ${actionLabel}...`;
  renderApp();

  try {
    await requestJson(`/v1/server/${action}`, {
      method: "POST",
      body: JSON.stringify({ confirmPhrase: confirmText })
    });

    flashMessage = `VPS ${actionLabel} requested successfully.`;
    renderApp();
  } catch (error) {
    flashMessage = `VPS ${actionLabel} failed: ${normalizeError(error)}`;
    renderApp();
  }
}

void (async () => {
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  mediaQuery.addEventListener("change", () => {
    if (themeMode === "auto") {
      applyTheme();
    }
  });

  if (isAuthenticated()) {
    await loadData();
  } else {
    renderApp();
  }
})();
