import http from "node:http";
import os from "node:os";
import path from "node:path";
import { watch } from "node:fs";
import { promises as fs } from "node:fs";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";
import { WebSocketServer, WebSocket } from "ws";
import { Client as OscClient, Server as OscServer } from "node-osc";

import { p5GlobalPlugin } from "./vite-plugin-p5-global";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");

const HTTP_PORT = Number(process.env.HTTP_PORT ?? 8001);
const OSC_PORT = Number(process.env.OSC_PORT ?? 9000);
const OSC_HOST = process.env.OSC_HOST ?? "127.0.0.1";

/** OSC_LOG=0 hides OSC lines in this terminal. */
const OSC_LOG = process.env.OSC_LOG !== "0";

/** Skip a slow browser once this much unsent text is queued. Keeps /note from being dropped in normal use. */
const WS_BUFFER_LIMIT = 1024 * 1024;

const SKIP_DIRS = new Set(["node_modules", "dist", "server", "shared"]);
const PROJECT_CACHE_MS = 1000;

type BrowserOscMessage = {
  address: string;
  args: unknown[];
  host?: string;
  port?: number;
};

type ListenRequest = {
  type: "listen";
  host?: string;
  port: number;
};

const listenState = { host: OSC_HOST, port: OSC_PORT };

let projectCache: { at: number; names: string[] } | null = null;

type ConsoleLog = {
  type: "log";
  message: string;
};

function isBrowserOscMessage(value: unknown): value is BrowserOscMessage {
  if (!value || typeof value !== "object") return false;
  const message = value as Record<string, unknown>;
  if (typeof message.address !== "string" || !Array.isArray(message.args)) return false;
  if (message.host !== undefined && typeof message.host !== "string") return false;
  if (
    message.port !== undefined &&
    (typeof message.port !== "number" || !Number.isInteger(message.port))
  ) {
    return false;
  }
  return true;
}

function isListenRequest(value: unknown): value is ListenRequest {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (record.type !== "listen") return false;
  if (typeof record.port !== "number" || !Number.isInteger(record.port)) return false;
  if (record.port < 1 || record.port > 65535) return false;
  if (record.host !== undefined && typeof record.host !== "string") return false;
  return true;
}

function unwrapArg(arg: unknown): unknown {
  if (
    arg &&
    typeof arg === "object" &&
    Object.prototype.hasOwnProperty.call(arg, "value")
  ) {
    return (arg as { value: unknown }).value;
  }
  return arg;
}

/**
 * node-osc 11 emits a message as ["/address", ...args], not { address, args }.
 * Bundles arrive as { elements: [message, ...] }.
 */
function messageFromValues(message: unknown[]): BrowserOscMessage | null {
  if (typeof message[0] !== "string" || message[0].length === 0) return null;
  return {
    address: message[0],
    args: message.slice(1).map(unwrapArg),
  };
}

function normalizeOscMessage(message: unknown): BrowserOscMessage | null {
  if (Array.isArray(message)) return messageFromValues(message);

  if (!message || typeof message !== "object") return null;
  const record = message as { address?: unknown; args?: unknown };
  if (typeof record.address !== "string") return null;

  const args = Array.isArray(record.args) ? record.args.map(unwrapArg) : [];
  return { address: record.address, args };
}

function collectMessages(packet: unknown, into: BrowserOscMessage[]) {
  if (Array.isArray(packet)) {
    const message = messageFromValues(packet);
    if (message) into.push(message);
    return;
  }

  if (!packet || typeof packet !== "object") return;
  const elements = (packet as { elements?: unknown }).elements;
  if (!Array.isArray(elements)) return;

  for (const element of elements) collectMessages(element, into);
}

/** Folder name that cannot escape ROOT. Rejects "..", slashes and absolute paths. */
function safeProjectName(name: string): string | null {
  if (name.length === 0 || name === "." || name === "..") return null;
  if (name !== path.basename(name)) return null;

  const folder = path.resolve(ROOT, name);
  const relative = path.relative(ROOT, folder);
  // ".." and "..\.." escape ROOT. A folder named "..hidden" does not.
  if (
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    return null;
  }
  return name;
}

function udpDestination(message: BrowserOscMessage): { host: string; port: number } {
  const host =
    typeof message.host === "string" && message.host.trim().length > 0
      ? message.host.trim()
      : "127.0.0.1";
  const port =
    typeof message.port === "number" && message.port > 0 && message.port < 65536
      ? message.port
      : listenState.port;
  return { host, port };
}

function isConsoleLog(value: unknown): value is ConsoleLog {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return record.type === "log" && typeof record.message === "string";
}

function logOsc(message: BrowserOscMessage) {
  if (!OSC_LOG) return;
  console.log(`OSC ${message.address}`, message.args);
}

async function findProjects() {
  const now = Date.now();
  if (projectCache && now - projectCache.at < PROJECT_CACHE_MS) {
    return projectCache.names;
  }

  const entries = await fs.readdir(ROOT, { withFileTypes: true });
  const candidates = entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        !entry.name.startsWith(".") &&
        !SKIP_DIRS.has(entry.name) &&
        safeProjectName(entry.name) !== null
    )
    .map((entry) => entry.name);

  const found = await Promise.all(
    candidates.map(async (name) => {
      const folder = path.join(ROOT, name);
      try {
        await Promise.all([
          fs.access(path.join(folder, "index.html")),
          fs.access(path.join(folder, "main.ts")),
        ]);
        return name;
      } catch {
        return null;
      }
    })
  );

  const names = found.filter((name): name is string => name !== null).sort();
  projectCache = { at: now, names };
  return names;
}

function watchProjectFolders() {
  try {
    watch(ROOT, { persistent: false }, () => {
      projectCache = null;
    });
  } catch (error) {
    console.error("Projectmap wordt niet gevolgd:", error);
  }
}

const HOME_STYLE = `
    :root { color-scheme: light dark; --bg: #fafafa; --fg: #222; --muted: #777; --card: #fff; --border: #e3e3e3; --accent: #646cff; --code: #eee; }
    @media (prefers-color-scheme: dark) {
      :root { --bg: #1a1a1a; --fg: #eee; --muted: #999; --card: #242424; --border: #333; --code: #333; }
    }
    body { font-family: system-ui, sans-serif; max-width: 700px; margin: 40px auto; padding: 0 20px; background: var(--bg); color: var(--fg); }
    h1 { margin-bottom: 4px; }
    h1 small { font-size: 0.5em; font-weight: normal; color: var(--muted); }
    p { color: var(--muted); }
    ul { list-style: none; padding: 0; display: grid; gap: 8px; }
    a { display: flex; justify-content: space-between; padding: 10px 14px; background: var(--card); border: 1px solid var(--border); border-radius: 8px; color: inherit; text-decoration: none; transition: border-color 0.15s, transform 0.15s; }
    a:hover { border-color: var(--accent); transform: translateX(2px); }
    a span { color: var(--muted); }
    a:hover span { color: var(--accent); }
    code { background: var(--code); padding: 2px 5px; border-radius: 4px; }
    footer { margin-top: 24px; font-size: 0.9em; color: var(--muted); }
`;

function renderHome(projects: readonly string[]) {
  const links = projects
    .map(
      (project) =>
        `<li><a href="/${encodeURIComponent(project)}/">${project}<span>&rarr;</span></a></li>`
    )
    .join("");

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>OSC + Vite projects</title>
  <style>${HOME_STYLE}</style>
</head>
<body>
  <h1>Projects <small>(${projects.length})</small></h1>
  <p>Each project contains <code>index.html</code> and <code>main.ts</code>.</p>
  <ul>${links || "<li>No projects found yet.</li>"}</ul>
  <footer>Max → JavaScript: <code>udpsend 127.0.0.1 ${listenState.port}</code><br>JavaScript → Max: <code>client.startClient("127.0.0.1", poort van udpreceive)</code></footer>
</body>
</html>`;
}

function sendHtml(res: http.ServerResponse, html: string) {
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(html);
}

async function main() {
  const httpServer = http.createServer();

  const vite = await createServer({
    root: ROOT,
    appType: "custom",
    plugins: [p5GlobalPlugin()],
    optimizeDeps: {
      include: ["p5", "p5.sound/dist/p5.sound.min.js"],
    },
    server: {
      middlewareMode: true,
      hmr: {
        server: httpServer,
      },
    },
  });

  // The browser-facing OSC WebSocket endpoint. `noServer` is required: with
  // `server` + `path`, ws aborts every other upgrade, including Vite's HMR socket.
  // perMessageDeflate is CPU-heavy for the small, frequent OSC frames sketches send.
  const webSocketServer = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 64 * 1024,
  });

  httpServer.on("upgrade", (req, socket, head) => {
    const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
    if (pathname !== "/osc") return;

    webSocketServer.handleUpgrade(req, socket, head, (ws) => {
      webSocketServer.emit("connection", ws, req);
    });
  });

  // Real UDP OSC server. A sketch can move this socket with startServer(ip, port).
  let oscServer: OscServer | null = null;

  function watchOscServer(server: OscServer) {
    server.on("message", (message: unknown) => {
      const normalized = normalizeOscMessage(message);
      if (!normalized) return;
      broadcast(normalized);
    });

    server.on("bundle", (bundle: unknown) => {
      const messages: BrowserOscMessage[] = [];
      collectMessages(bundle, messages);
      if (messages.length === 0) return;

      for (const message of messages) broadcast(message);
    });

    server.on("error", (error) => {
      console.error("OSC UDP server:", error);
    });
  }

  function openOscServer(host: string, port: number): Promise<OscServer> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const server = new OscServer(port, host, () => {
        if (settled) return;
        settled = true;
        resolve(server);
      });
      server.on("error", (error) => {
        if (settled) return;
        settled = true;
        void server.close()?.catch(() => {});
        reject(error);
      });
    });
  }

  async function listenOn(host: string, port: number) {
    if (oscServer && host === listenState.host && port === listenState.port) return;

    // Different port: bind the new socket first so the old one keeps receiving
    // until the new one is actually up.
    if (oscServer && port !== listenState.port) {
      const next = await openOscServer(host, port);
      const previous = oscServer;
      watchOscServer(next);
      oscServer = next;
      listenState.host = host;
      listenState.port = port;
      console.log(`OSC UDP server listening on ${host}:${port}`);
      try {
        await previous.close();
      } catch (error) {
        console.error("Oude OSC UDP server sluiten:", error);
      }
      return;
    }

    const previous = oscServer;
    const previousHost = listenState.host;
    const previousPort = listenState.port;
    if (previous) {
      await previous.close();
      oscServer = null;
    }

    try {
      const next = await openOscServer(host, port);
      watchOscServer(next);
      oscServer = next;
      listenState.host = host;
      listenState.port = port;
      console.log(`OSC UDP server listening on ${host}:${port}`);
    } catch (error) {
      try {
        const restored = await openOscServer(previousHost, previousPort);
        watchOscServer(restored);
        oscServer = restored;
        listenState.host = previousHost;
        listenState.port = previousPort;
        console.error(
          `OSC listen ${host}:${port} mislukt, blijf op ${previousHost}:${previousPort}`
        );
      } catch (restoreError) {
        console.error("OSC UDP server kon niet herstellen:", restoreError);
      }
      throw error;
    }
  }

  // Sketches can call startServer at the same time. Keep rebinds in one queue.
  let listenQueue: Promise<unknown> = Promise.resolve();

  function requestListen(host: string, port: number) {
    const task = listenQueue.then(() => listenOn(host, port));
    listenQueue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  // One UDP client per destination. 9000 loops back into this process
  // (example_client → example_server). Any other port is Max [udpreceive].
  const udpClients = new Map<string, OscClient>();
  const sendQueues = new Map<string, Promise<void>>();

  function udpClientFor(host: string, port: number) {
    const key = `${host}:${port}`;
    let client = udpClients.get(key);
    if (!client) {
      client = new OscClient(host, port);
      client.on("error", (error) => {
        console.error(`OSC send ${key}:`, error);
      });
      udpClients.set(key, client);
    }
    return client;
  }

  function enqueueSend(host: string, port: number, address: string, args: unknown[]) {
    const key = `${host}:${port}`;
    const client = udpClientFor(host, port);
    const previous = sendQueues.get(key) ?? Promise.resolve();
    // One chain per destination keeps /x then /y in order. UDP itself does not.
    const next = previous
      .catch(() => undefined)
      .then(() => client.send(address, ...(args as unknown[])));

    const settled = next.then(
      () => {
        if (sendQueues.get(key) === settled) sendQueues.delete(key);
      },
      (error: unknown) => {
        console.error(`OSC send ${key}:`, error);
        if (sendQueues.get(key) === settled) sendQueues.delete(key);
      }
    );

    sendQueues.set(key, settled);
  }

  function broadcast(message: BrowserOscMessage) {
    logOsc(message);
    if (webSocketServer.clients.size === 0) return;

    const payload = JSON.stringify({
      address: message.address,
      args: message.args,
    });

    for (const socket of webSocketServer.clients) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (socket.bufferedAmount > WS_BUFFER_LIMIT) continue;
      socket.send(payload);
    }
  }

  webSocketServer.on("connection", (socket) => {
    console.log("Browser OSC client connected.");

    socket.on("error", (error) => {
      console.error("Browser OSC socket:", error);
    });

    socket.on("message", (raw) => {
      let data: unknown;
      try {
        data = JSON.parse(raw.toString());
      } catch (error) {
        console.error("Browser OSC message error:", error);
        return;
      }

      if (isConsoleLog(data)) {
        console.log(data.message);
        return;
      }

      if (isListenRequest(data)) {
        const host = data.host?.trim() || "127.0.0.1";
        void requestListen(host, data.port).then(
          () => {
            if (socket.readyState !== WebSocket.OPEN) return;
            socket.send(JSON.stringify({
              type: "listen",
              ok: true,
              host: listenState.host,
              port: listenState.port,
            }));
          },
          (error: unknown) => {
            if (socket.readyState !== WebSocket.OPEN) return;
            const message = error instanceof Error ? error.message : String(error);
            socket.send(JSON.stringify({
              type: "listen",
              ok: false,
              error: message,
            }));
          }
        );
        return;
      }

      if (!isBrowserOscMessage(data)) {
        console.warn("Ignoring invalid browser OSC message:", data);
        return;
      }

      const { host, port } = udpDestination(data);
      enqueueSend(host, port, data.address, data.args);
    });

    socket.on("close", () => {
      console.log("Browser OSC client disconnected.");
    });
  });

  await listenOn(OSC_HOST, OSC_PORT);
  watchProjectFolders();

  // Project directory at "/".
  httpServer.on("request", async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const pathname = url.pathname;

      if (pathname === "/" || pathname === "/index.html") {
        const projects = await findProjects();
        sendHtml(res, renderHome(projects));
        return;
      }

      // Serve project index.html through Vite so HMR / transforms work.
      const projectMatch = pathname.match(/^\/([^/]+)\/(?:index\.html)?$/);
      if (projectMatch) {
        const project = safeProjectName(decodeURIComponent(projectMatch[1]));
        if (project) {
          const htmlPath = path.join(ROOT, project, "index.html");

          try {
            const template = await fs.readFile(htmlPath, "utf-8");
            const html = await vite.transformIndexHtml(`/${project}/`, template);
            sendHtml(res, html);
            return;
          } catch {
            // Fall through to Vite middleware / 404.
          }
        }
      }
    } catch (error) {
      console.error("Request error:", error);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end("Internal server error");
      }
      return;
    }

    vite.middlewares(req, res, () => {
      if (!res.headersSent) {
        res.statusCode = 404;
        res.end("Not found");
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE") {
        reject(
          new Error(
            `Poort ${HTTP_PORT} is al in gebruik. Stop het andere proces (Ctrl+C in die terminal) of kies een andere poort: HTTP_PORT=8002 npm run dev`
          )
        );
        return;
      }
      reject(error);
    });

    httpServer.listen(HTTP_PORT, "0.0.0.0", () => resolve());
  });

  console.log("");
  console.log(`Vite:      http://localhost:${HTTP_PORT}/`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === "IPv4" && !net.internal) {
        console.log(`Telefoon:  http://${net.address}:${HTTP_PORT}/`);
      }
    }
  }
  console.log(`OSC UDP:   ${listenState.host}:${listenState.port}`);
  console.log(`OSC WS:    ws://localhost:${HTTP_PORT}/osc`);
  console.log(`Max → JS:  udpsend 127.0.0.1 ${listenState.port}`);
  console.log(`JS → Max:  client.startClient("127.0.0.1", <udpreceive poort>)`);
  console.log(
    OSC_LOG
      ? "OSC-log:   aan, elk bericht (OSC_LOG=0 zet het uit)"
      : "OSC-log:   uit (OSC_LOG=1 zet het aan)"
  );
  console.log("");
  console.log("Press Ctrl+C to stop.");

  let stopping = false;

  const shutdown = async () => {
    if (stopping) {
      process.exit(1);
      return;
    }
    stopping = true;
    console.log("\nStopping...");

    const force = setTimeout(() => process.exit(1), 2000);
    try {
      await vite.close();
      await oscServer?.close();
      await Promise.all([...udpClients.values()].map((client) => client.close()));
    } catch (error) {
      console.error(error);
    }
    clearTimeout(force);

    for (const socket of webSocketServer.clients) socket.close();
    webSocketServer.close();
    httpServer.close();
    process.exit(0);
  };

  process.once("SIGINT", () => {
    void shutdown();
  });
  process.once("SIGTERM", () => {
    void shutdown();
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
