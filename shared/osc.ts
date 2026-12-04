export type OscMessage = {
  address: string;
  args: unknown[];
  host?: string;
  port?: number;
};

export type OscMessageHandler = (message: OscMessage) => void;

export type OscListenStatus = {
  type: "listen";
  ok: boolean;
  host?: string;
  port?: number;
  error?: string;
};

function isListenStatus(value: OscMessage | OscListenStatus): value is OscListenStatus {
  return "type" in value && value.type === "listen";
}

/**
 * Browser side of the OSC bridge. UDP is not available in the page, so this
 * speaks JSON over the WebSocket at `/osc`. The dev server turns that into
 * real OSC/UDP.
 */
export class OscBrowserClient {
  private socket: WebSocket | null = null;
  private connecting: Promise<void> | null = null;
  private handlers = new Set<OscMessageHandler>();
  private queue: string[] = [];
  private targetHost: string | undefined;
  private targetPort: number | undefined;
  private listenHandler: ((status: OscListenStatus) => void) | null = null;

  /** Where send() should deliver UDP. Omit both to use the server's current listen port. */
  setTarget(host: string, port: number) {
    this.targetHost = host;
    this.targetPort = port;
  }

  onListen(handler: (status: OscListenStatus) => void) {
    this.listenHandler = handler;
  }

  connect(): Promise<void> {
    if (this.socket?.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    if (this.connecting) return this.connecting;

    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const url = `${protocol}://${window.location.host}/osc`;

    this.connecting = new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      this.socket = socket;

      socket.addEventListener(
        "open",
        () => {
          const queued = this.queue.splice(0);
          for (const payload of queued) socket.send(payload);
          resolve();
        },
        { once: true }
      );

      socket.addEventListener(
        "error",
        () => {
          if (this.socket === socket) this.socket = null;
          this.connecting = null;
          reject(new Error("Could not connect to OSC WebSocket"));
        },
        { once: true }
      );

      socket.addEventListener("close", () => {
        if (this.socket === socket) {
          this.socket = null;
          this.connecting = null;
        }
      });

      socket.addEventListener("message", (event) => {
        try {
          const data = JSON.parse(event.data) as OscMessage | OscListenStatus;
          if (isListenStatus(data)) {
            this.listenHandler?.(data);
            return;
          }

          for (const handler of this.handlers) {
            handler(data);
          }
        } catch (error) {
          console.error("Invalid OSC bridge message:", error);
        }
      });
    });

    return this.connecting;
  }

  onMessage(handler: OscMessageHandler) {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  send(address: string, ...args: unknown[]) {
    const message: OscMessage = { address, args };
    if (this.targetHost) message.host = this.targetHost;
    if (this.targetPort != null) message.port = this.targetPort;
    this.enqueue(JSON.stringify(message));
  }

  /** Ask the dev server to bind its UDP socket to this host and port. */
  requestListen(host: string, port: number) {
    this.enqueue(JSON.stringify({ type: "listen", host, port }));
  }

  /** Same text as the browser console, also printed by the dev server. */
  report(text: string) {
    this.enqueue(JSON.stringify({ type: "log", message: text }));
  }

  private enqueue(payload: string) {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(payload);
      return;
    }

    this.queue.push(payload);
    void this.connect().catch((error) => {
      console.error(error);
    });
  }

  close() {
    this.socket?.close();
    this.socket = null;
    this.connecting = null;
  }
}

/** Syllabus aliases. On this machine Max and the browser share 127.0.0.1. */
function resolveOscHost(host: string): string {
  const name = host.trim().toLowerCase();
  if (
    name === "localhost" ||
    name === "localhost-windows" ||
    name === "127.0.0.1"
  ) {
    return "127.0.0.1";
  }
  return host.trim();
}

/**
 * One OSC argument stays a number (or string). Several arguments arrive as an
 * array, matching the syllabus: `/x` → value, `/note pitch amp length` → [pitch, amp, length].
 */
function oscValue(args: unknown[]): unknown {
  if (args.length <= 1) return args[0];
  return args;
}

/**
 * Receives OSC. `startServer(9000)` listens on 127.0.0.1:9000.
 * `startServer("127.0.0.1", 9010)` binds that IP and port instead.
 * Max sends with [udpsend] to the same IP and port.
 */
export class Server {
  private client = new OscBrowserClient();
  private started = false;

  constructor() {
    this.client.onListen((status) => {
      if (status.ok) {
        console.log(`OSC-server luistert op ${status.host}:${status.port}`);
        return;
      }
      console.error("OSC-server kon niet luisteren:", status.error);
    });
  }

  startServer(port?: number): void;
  startServer(host: string, port: number): void;
  startServer(hostOrPort: string | number = 9000, port?: number): void {
    const host = typeof hostOrPort === "string" ? resolveOscHost(hostOrPort) : "127.0.0.1";
    const listenPort = typeof hostOrPort === "number" ? hostOrPort : (port ?? 9000);

    if (!Number.isInteger(listenPort) || listenPort < 1 || listenPort > 65535) {
      console.error("Ongeldige OSC-poort:", listenPort);
      return;
    }

    this.started = true;
    void this.client.connect()
      .then(() => this.client.requestListen(host, listenPort))
      .catch((error) => {
        console.error("OSC-server kon niet verbinden:", error);
      });
  }

  getMessage(handler: (address: string, value: unknown) => void): void {
    if (!this.started) this.startServer();
    this.client.onMessage(({ address, args }) => {
      handler(address, oscValue(args));
    });
  }

  /** Browser console and the npm terminal. */
  log( ...messages: unknown[]): void {
    writeLog(this.client, messages);
  }
}

/**
 * Sends OSC. `startClient("127.0.0.1", poort)` is the port Max listens on
 * with [udpreceive], not 9000 (that port is the bridge itself).
 */
export class Client {
  private client = new OscBrowserClient();
  private started = false;

  constructor() {
    // The sketch variable lives in the module, so the browser console cannot
    // see it. Keep the instance on window for client.log(...) in DevTools.
    (globalThis as any).client = this;
  }

  startClient(host: string, port: number): void {
    this.client.setTarget(resolveOscHost(host), port);
    this.started = true;
    void this.client.connect().catch((error) => {
      console.error("OSC-client kon niet verbinden:", error);
    });
  }

  /** Same as startClient. The syllabus prose uses this name. */
  createClient(host: string, port: number): void {
    this.startClient(host, port);
  }

  sendMessage(address: string, ...values: unknown[]): void {
    if (!this.started) {
      console.warn('Roep eerst client.startClient("127.0.0.1", poort) aan.');
    }

    const args =
      values.length === 1 && Array.isArray(values[0]) ? values[0] : values;
    this.client.send(address, ...args);
  }

  /** Browser console and the npm terminal. Sketches call client.log(message). */
  log(address: string, ...messages: unknown[]): void {
    writeLog(this.client, messages);
  }
}

function writeLog(bridge: OscBrowserClient, messages: unknown[]) {
  const text = messages
    .map((part) => (typeof part === "string" ? part : JSON.stringify(part)))
    .join(" ");
  globalThis.console.log(text);
  bridge.report(text);
}
