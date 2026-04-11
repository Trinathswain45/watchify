import express from "express";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const app = express();
const port = Number(process.env.PORT ?? 8081);
const execFileAsync = promisify(execFile);

app.use(express.json());
app.use((_, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  next();
});

type HealthState = "healthy" | "warning" | "critical";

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

type ActionLog = {
  id: string;
  action: "restart";
  serviceId: string;
  requestedBy: string;
  requestedAt: string;
  result: "success" | "failed";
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

type EndpointDoc = {
  method: "GET" | "POST";
  path: string;
  section: string;
  description: string;
};

const nodes: VpsNode[] = [];
const services: Service[] = [];
const actionLogs: ActionLog[] = [];

const endpointDocs: EndpointDoc[] = [
  { method: "GET", path: "/health", section: "System", description: "API health check" },
  { method: "GET", path: "/docs", section: "System", description: "HTML docs page for endpoints" },
  { method: "GET", path: "/v1/endpoints", section: "System", description: "JSON endpoint catalog" },
  { method: "GET", path: "/v1/summary", section: "Overview", description: "Platform summary totals" },
  { method: "GET", path: "/v1/alerts", section: "Overview", description: "Live alerts generated from metrics and runtime state" },
  { method: "GET", path: "/v1/server/metrics", section: "Servers", description: "VPS metrics snapshot" },
  { method: "POST", path: "/v1/server/restart", section: "Servers", description: "Queue host restart (requires confirmation phrase)" },
  { method: "POST", path: "/v1/server/shutdown", section: "Servers", description: "Queue host shutdown (requires confirmation phrase)" },
  { method: "GET", path: "/v1/vps", section: "Servers", description: "List connected VPS nodes" },
  { method: "POST", path: "/v1/vps/connect", section: "Servers", description: "Connect a remote VPS node" },
  { method: "POST", path: "/v1/vps/bootstrap-self", section: "Servers", description: "Register this VPS as localhost" },
  { method: "GET", path: "/v1/discovery/docker", section: "Containers", description: "Raw docker discovery" },
  { method: "POST", path: "/v1/discovery/docker/sync", section: "Containers", description: "Sync discovered containers into services" },
  { method: "GET", path: "/v1/containers", section: "Containers", description: "List containers with health" },
  { method: "POST", path: "/v1/containers/:id/start", section: "Containers", description: "Start container" },
  { method: "POST", path: "/v1/containers/:id/stop", section: "Containers", description: "Stop container" },
  { method: "POST", path: "/v1/containers/:id/restart", section: "Containers", description: "Restart container" },
  { method: "GET", path: "/v1/services", section: "Services", description: "List tracked services" },
  { method: "POST", path: "/v1/services", section: "Services", description: "Create service entry" },
  { method: "POST", path: "/v1/services/:id/restart", section: "Services", description: "Restart tracked service" },
  { method: "GET", path: "/v1/audit", section: "Audit", description: "List action logs" }
];

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function deriveHealthFromContainerState(state: string, status: string): HealthState {
  const normalizedState = state.toLowerCase();
  const normalizedStatus = status.toLowerCase();

  if (normalizedState === "running" && normalizedStatus.includes("healthy")) {
    return "healthy";
  }

  if (normalizedState === "running") {
    return "healthy";
  }

  if (normalizedState === "restarting" || normalizedStatus.includes("restarting")) {
    return "warning";
  }

  return "critical";
}

async function discoverDockerContainers(): Promise<DiscoveredContainer[]> {
  const { stdout } = await execFileAsync("docker", [
    "ps",
    "-a",
    "--format",
    "{{.ID}}|{{.Names}}|{{.Image}}|{{.State}}|{{.Status}}"
  ]);

  const lines = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return lines.map((line) => {
    const [id = "", name = "", image = "", state = "", status = ""] = line.split("|");
    return {
      id,
      name,
      image,
      state,
      status,
      health: deriveHealthFromContainerState(state, status)
    };
  });
}

function upsertServiceFromContainer(nodeId: string, container: DiscoveredContainer): void {
  const existing = services.find((service) => service.id === `docker-${container.id}`);
  const nextStatus = container.health;

  if (existing) {
    existing.displayName = container.name;
    existing.status = nextStatus;
    return;
  }

  const protectedServiceNames = ["vanidesk-caddy", "vanidesk-postgres"];

  services.push({
    id: `docker-${container.id}`,
    project: container.name.startsWith("vanidesk-") ? "vanidesk" : "infrastructure",
    nodeId,
    displayName: container.name,
    runtime: "docker",
    status: nextStatus,
    protected: protectedServiceNames.includes(container.name)
  });
}

function createNode(name: string, host: string, runtimeTypes: string[]): VpsNode {
  return {
    id: `node-${Date.now()}`,
    name,
    host,
    status: "healthy",
    runtimeTypes: runtimeTypes.length > 0 ? runtimeTypes : ["docker"],
    lastSeenAt: new Date().toISOString()
  };
}

function getContainerServerMetrics(): ServerMetrics {
  const toMb = (bytes: number) => Math.round(bytes / (1024 * 1024));

  return {
    hostname: os.hostname(),
    platform: `${os.platform()} ${os.release()}`,
    uptimeSeconds: Math.round(os.uptime()),
    loadAverage: os.loadavg().map((value) => Number(value.toFixed(2))),
    totalMemoryMb: toMb(os.totalmem()),
    freeMemoryMb: toMb(os.freemem()),
    cpuCount: os.cpus().length
  };
}

async function getServerMetrics(): Promise<ServerMetrics> {
  const fallbackMetrics = getContainerServerMetrics();

  try {
    const { stdout } = await execFileAsync("docker", [
      "run",
      "--rm",
      "--privileged",
      "--pid=host",
      "--uts=host",
      "--net=host",
      "alpine:3.20",
      "sh",
      "-lc",
      "echo HOSTNAME=$(cat /etc/hostname); " +
        "echo UPTIME=$(cut -d' ' -f1 /proc/uptime); " +
        "echo LOADAVG=$(cut -d' ' -f1-3 /proc/loadavg); " +
        "echo MEMTOTAL_KB=$(awk '/MemTotal:/ {print $2}' /proc/meminfo); " +
        "echo MEMAVAILABLE_KB=$(awk '/MemAvailable:/ {print $2}' /proc/meminfo); " +
        "echo CPUCOUNT=$(nproc); " +
        "echo KERNEL=$(uname -s)\ $(uname -r)"
    ]);

    const values = new Map<string, string>();
    stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && line.includes("="))
      .forEach((line) => {
        const [key, ...rest] = line.split("=");
        if (key) {
          values.set(key, rest.join("=").trim());
        }
      });

    const memTotalKb = Number(values.get("MEMTOTAL_KB") ?? "0");
    const memAvailableKb = Number(values.get("MEMAVAILABLE_KB") ?? "0");
    const uptimeSeconds = Math.round(Number(values.get("UPTIME") ?? "0"));
    const loadAverage = (values.get("LOADAVG") ?? "0 0 0")
      .split(" ")
      .filter((value) => value.length > 0)
      .slice(0, 3)
      .map((value) => Number(Number(value).toFixed(2)));
    const cpuCount = Number(values.get("CPUCOUNT") ?? "0");

    return {
      hostname: values.get("HOSTNAME") || fallbackMetrics.hostname,
      platform: values.get("KERNEL") || fallbackMetrics.platform,
      uptimeSeconds: Number.isFinite(uptimeSeconds) && uptimeSeconds > 0 ? uptimeSeconds : fallbackMetrics.uptimeSeconds,
      loadAverage: loadAverage.length === 3 && loadAverage.every((value) => Number.isFinite(value)) ? loadAverage : fallbackMetrics.loadAverage,
      totalMemoryMb: memTotalKb > 0 ? Math.round(memTotalKb / 1024) : fallbackMetrics.totalMemoryMb,
      freeMemoryMb: memAvailableKb > 0 ? Math.round(memAvailableKb / 1024) : fallbackMetrics.freeMemoryMb,
      cpuCount: Number.isFinite(cpuCount) && cpuCount > 0 ? cpuCount : fallbackMetrics.cpuCount
    };
  } catch {
    return fallbackMetrics;
  }
}

function buildLiveAlerts(metrics: ServerMetrics, containers: DiscoveredContainer[]): AlertItem[] {
  const nowIso = new Date().toISOString();
  const items: AlertItem[] = [];

  const criticalServices = services.filter((service) => service.status === "critical");
  const warningServices = services.filter((service) => service.status === "warning");
  if (criticalServices.length > 0) {
    items.push({
      id: `svc-critical-${criticalServices.length}`,
      title: "Critical Service State",
      severity: "critical",
      source: "watchify-services",
      message: `${criticalServices.length} tracked service(s) are in critical state.`,
      timestamp: nowIso
    });
  } else if (warningServices.length > 0) {
    items.push({
      id: `svc-warning-${warningServices.length}`,
      title: "Service Warning State",
      severity: "warning",
      source: "watchify-services",
      message: `${warningServices.length} tracked service(s) are in warning state.`,
      timestamp: nowIso
    });
  }

  const unhealthyContainers = containers.filter((container) => container.health === "critical");
  const restartingContainers = containers.filter(
    (container) => container.state.toLowerCase() === "restarting" || container.status.toLowerCase().includes("restarting")
  );

  if (unhealthyContainers.length > 0) {
    items.push({
      id: `containers-critical-${unhealthyContainers.length}`,
      title: "Containers Down",
      severity: "critical",
      source: "docker-runtime",
      message: `${unhealthyContainers.length} container(s) are not running healthy.`,
      timestamp: nowIso
    });
  }

  if (restartingContainers.length > 0) {
    items.push({
      id: `containers-restarting-${restartingContainers.length}`,
      title: "Container Restart Loop Detected",
      severity: "warning",
      source: "docker-runtime",
      message: `${restartingContainers.length} container(s) are restarting.`,
      timestamp: nowIso
    });
  }

  const usedMemoryPercent = Math.round(((metrics.totalMemoryMb - metrics.freeMemoryMb) / Math.max(metrics.totalMemoryMb, 1)) * 100);
  if (usedMemoryPercent >= 95) {
    items.push({
      id: "memory-critical",
      title: "High Memory Usage",
      severity: "critical",
      source: metrics.hostname,
      message: `Memory usage is ${usedMemoryPercent}%.`,
      timestamp: nowIso
    });
  } else if (usedMemoryPercent >= 85) {
    items.push({
      id: "memory-warning",
      title: "Elevated Memory Usage",
      severity: "warning",
      source: metrics.hostname,
      message: `Memory usage is ${usedMemoryPercent}%.`,
      timestamp: nowIso
    });
  }

  const loadPerCore = Number((metrics.loadAverage[0] / Math.max(metrics.cpuCount, 1)).toFixed(2));
  if (loadPerCore >= 1.5) {
    items.push({
      id: "cpu-load-critical",
      title: "High CPU Load",
      severity: "critical",
      source: metrics.hostname,
      message: `1m load/core is ${loadPerCore}.`,
      timestamp: nowIso
    });
  } else if (loadPerCore >= 1) {
    items.push({
      id: "cpu-load-warning",
      title: "Elevated CPU Load",
      severity: "warning",
      source: metrics.hostname,
      message: `1m load/core is ${loadPerCore}.`,
      timestamp: nowIso
    });
  }

  if (nodes.length === 0) {
    items.push({
      id: "nodes-empty",
      title: "No VPS Nodes Connected",
      severity: "warning",
      source: "watchify",
      message: "No VPS nodes are connected yet. Use 'Use This VPS' or connect a remote VPS.",
      timestamp: nowIso
    });
  }

  if (items.length === 0) {
    items.push({
      id: "all-clear",
      title: "All Clear",
      severity: "info",
      source: "watchify",
      message: "No active alerts right now.",
      timestamp: nowIso
    });
  }

  return items;
}

async function queueHostPowerAction(action: "restart" | "shutdown"): Promise<void> {
  const hostCommand =
    action === "restart"
      ? "shutdown -r +1 'Watchify requested reboot' || reboot"
      : "shutdown -h +1 'Watchify requested shutdown' || poweroff";

  await execFileAsync("docker", [
    "run",
    "--rm",
    "--privileged",
    "--pid=host",
    "--net=host",
    "alpine:3.20",
    "nsenter",
    "-t",
    "1",
    "-m",
    "-u",
    "-n",
    "-i",
    "sh",
    "-lc",
    hostCommand
  ]);
}

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "watchify-api",
    timestamp: new Date().toISOString()
  });
});

app.get("/v1/endpoints", (_req, res) => {
  res.json({ items: endpointDocs });
});

app.get("/docs", (_req, res) => {
  const rows = endpointDocs
    .map(
      (doc) =>
        `<tr>
          <td>${escapeHtml(doc.section)}</td>
          <td><span class="method ${doc.method === "GET" ? "get" : "post"}">${doc.method}</span></td>
          <td>${escapeHtml(doc.path)}</td>
          <td>${escapeHtml(doc.description)}</td>
        </tr>`
    )
    .join("");

  res.type("html").send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Watchify API Docs</title>
    <style>
      body { margin: 0; font-family: Segoe UI, sans-serif; background: #0f1220; color: #eef2ff; }
      main { max-width: 1080px; margin: 24px auto; padding: 0 16px; }
      .card { background: #1d233d; border: 1px solid #31395f; border-radius: 12px; padding: 16px; }
      h1 { margin: 0 0 8px; }
      p { color: #aab2cf; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; }
      th, td { border-bottom: 1px solid #31395f; text-align: left; padding: 10px 8px; }
      th { color: #9aa3c3; text-transform: uppercase; font-size: 0.78rem; letter-spacing: 0.4px; }
      .method { display: inline-block; border-radius: 999px; padding: 2px 8px; font-size: 0.75rem; font-weight: 700; }
      .method.get { background: #123f2e; color: #7ef0b5; }
      .method.post { background: #203f73; color: #8fc2ff; }
      .hint { margin-top: 10px; font-size: 0.9rem; color: #9aa3c3; }
      code { color: #8fc2ff; }
    </style>
  </head>
  <body>
    <main>
      <section class="card">
        <h1>Watchify API Endpoints</h1>
        <p>Use this page for quick endpoint lookup and Stream Deck action mapping.</p>
        <table>
          <thead>
            <tr><th>Section</th><th>Method</th><th>Path</th><th>Description</th></tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
        <div class="hint">Machine-readable endpoint catalog: <code>/v1/endpoints</code></div>
      </section>
    </main>
  </body>
</html>`);
});

app.get("/v1/summary", (_req, res) => {
  const critical = services.filter((service) => service.status === "critical").length;
  const warnings = services.filter((service) => service.status === "warning").length;
  const overallStatus: HealthState = critical > 0 ? "critical" : warnings > 0 ? "warning" : "healthy";

  res.json({
    overallStatus,
    totals: {
      projects: new Set(services.map((service) => service.project)).size,
      services: services.length,
      critical,
      warnings
    },
    message: "Sprint 1 monitoring summary"
  });
});

app.get("/v1/alerts", async (_req, res) => {
  try {
    const [metrics, containers] = await Promise.all([getServerMetrics(), discoverDockerContainers()]);
    const items = buildLiveAlerts(metrics, containers);
    res.json({
      mode: "live",
      generatedAt: new Date().toISOString(),
      items
    });
  } catch (error) {
    res.status(500).json({
      error: "failed to build live alerts",
      detail: String(error)
    });
  }
});

app.get("/v1/server/metrics", async (_req, res) => {
  try {
    res.json(await getServerMetrics());
  } catch (error) {
    res.status(500).json({
      error: "failed to read server metrics",
      detail: String(error)
    });
  }
});

app.post("/v1/server/restart", async (req, res) => {
  const body = req.body as { confirmPhrase?: string };
  if (body.confirmPhrase !== "RESTART_VPS") {
    res.status(400).json({
      error: "invalid confirmation phrase",
      required: "RESTART_VPS"
    });
    return;
  }

  try {
    await queueHostPowerAction("restart");
    res.status(202).json({
      result: "accepted",
      action: "restart",
      message: "Host restart requested. VPS should reboot shortly."
    });
  } catch (error) {
    res.status(500).json({
      error: "failed to queue host restart",
      detail: String(error)
    });
  }
});

app.post("/v1/server/shutdown", async (req, res) => {
  const body = req.body as { confirmPhrase?: string };
  if (body.confirmPhrase !== "SHUTDOWN_VPS") {
    res.status(400).json({
      error: "invalid confirmation phrase",
      required: "SHUTDOWN_VPS"
    });
    return;
  }

  try {
    await queueHostPowerAction("shutdown");
    res.status(202).json({
      result: "accepted",
      action: "shutdown",
      message: "Host shutdown requested. VPS should power off shortly."
    });
  } catch (error) {
    res.status(500).json({
      error: "failed to queue host shutdown",
      detail: String(error)
    });
  }
});

app.get("/v1/vps", (_req, res) => {
  res.json({ items: nodes });
});

app.post("/v1/vps/connect", (req, res) => {
  const { name, host, runtimeTypes } = req.body as {
    name?: string;
    host?: string;
    runtimeTypes?: string[];
  };

  if (!name || !host) {
    res.status(400).json({ error: "name and host are required" });
    return;
  }

  const node = createNode(name, host, runtimeTypes ?? ["docker"]);

  nodes.push(node);
  res.status(201).json(node);
});

app.post("/v1/vps/bootstrap-self", async (_req, res) => {
  const existing = nodes.find((node) => node.host === "localhost");
  if (existing) {
    res.json(existing);
    return;
  }

  const metrics = await getServerMetrics();
  const node = createNode(`This VPS (${metrics.hostname})`, "localhost", ["docker"]);
  nodes.push(node);
  res.status(201).json(node);
});

app.get("/v1/discovery/docker", async (_req, res) => {
  try {
    const items = await discoverDockerContainers();
    res.json({ items });
  } catch (error) {
    res.status(500).json({
      error: "docker discovery failed",
      detail: String(error)
    });
  }
});

app.get("/v1/containers", async (_req, res) => {
  try {
    const items = await discoverDockerContainers();
    res.json({ items });
  } catch (error) {
    res.status(500).json({
      error: "container listing failed",
      detail: String(error)
    });
  }
});

app.post("/v1/containers/:id/:action", async (req, res) => {
  const { id, action } = req.params as { id?: string; action?: string };
  const allowedActions = new Set(["start", "stop", "restart"]);

  if (!id || !action || !allowedActions.has(action)) {
    res.status(400).json({ error: "invalid container action request" });
    return;
  }

  try {
    await execFileAsync("docker", [action, id]);
    const items = await discoverDockerContainers();
    res.json({
      result: "success",
      action,
      containerId: id,
      items
    });
  } catch (error) {
    res.status(500).json({
      error: "container action failed",
      detail: String(error)
    });
  }
});

app.post("/v1/discovery/docker/sync", async (req, res) => {
  const body = req.body as { nodeId?: string };
  const fallbackNode = nodes.find((node) => node.host === "localhost");
  let nodeId = body.nodeId ?? fallbackNode?.id;

  if (!nodeId) {
    const metrics = await getServerMetrics();
    const node = createNode(`This VPS (${metrics.hostname})`, "localhost", ["docker"]);
    nodes.push(node);
    nodeId = node.id;
  }

  const nodeExists = nodes.some((node) => node.id === nodeId);
  if (!nodeExists) {
    res.status(404).json({ error: "node not found" });
    return;
  }

  const resolvedNodeId = nodeId;

  try {
    const containers = await discoverDockerContainers();
    containers.forEach((container) => upsertServiceFromContainer(resolvedNodeId, container));

    res.json({
      synced: containers.length,
      items: containers
    });
  } catch (error) {
    res.status(500).json({
      error: "docker sync failed",
      detail: String(error)
    });
  }
});

app.get("/v1/services", (_req, res) => {
  res.json({ items: services });
});

app.post("/v1/services", (req, res) => {
  const { project, nodeId, displayName, runtime, protected: isProtected } = req.body as {
    project?: string;
    nodeId?: string;
    displayName?: string;
    runtime?: "docker" | "systemd";
    protected?: boolean;
  };

  if (!project || !nodeId || !displayName || !runtime) {
    res.status(400).json({ error: "project, nodeId, displayName and runtime are required" });
    return;
  }

  const nodeExists = nodes.some((node) => node.id === nodeId);
  if (!nodeExists) {
    res.status(404).json({ error: "node not found" });
    return;
  }

  const service: Service = {
    id: `svc-${Date.now()}`,
    project,
    nodeId,
    displayName,
    runtime,
    status: "healthy",
    protected: Boolean(isProtected)
  };

  services.push(service);
  res.status(201).json(service);
});

app.post("/v1/services/:id/restart", (req, res) => {
  const service = services.find((item) => item.id === req.params.id);
  if (!service) {
    res.status(404).json({ error: "service not found" });
    return;
  }

  const requestedBy = "admin";

  if (service.protected && requestedBy !== "admin") {
    res.status(403).json({ error: "protected service restart requires admin" });
    return;
  }

  service.status = "healthy";

  const log: ActionLog = {
    id: `act-${Date.now()}`,
    action: "restart",
    serviceId: service.id,
    requestedBy,
    requestedAt: new Date().toISOString(),
    result: "success"
  };

  actionLogs.push(log);
  res.json({ result: "success", log });
});

app.get("/v1/audit", (_req, res) => {
  res.json({ items: actionLogs });
});

app.listen(port, () => {
  console.log(`Dashboard API running on port ${port}`);
});
