/**
 * gatestatus core: a client for a Sealgate gateway's
 * Management API, rebuilt from the documented surface in
 * harness/fixtures/sealgate-tools-original.json.
 *
 * No data of the gateway lives on this machine. tools/list
 * is answered from the literal definitions below, which
 * reproduce the captured fixture word for word. The gateway
 * is configured entirely through the environment, as the
 * original documents:
 *
 *   SEALGATE_GATEWAY_URL — the gateway's Management API base
 *   SEALGATE_API_KEY     — the gateway API key
 *
 * When either variable is unset, both tools return the
 * documented configuration message as a normal result (not
 * an error) and no request is sent — the original's
 * documented behaviour. When both are set, each call is one
 * GET against the gateway (the Management API wire paths
 * are labelled reconstructions, as they were in the
 * original build, whose README does not publish them):
 *
 *   list_mcp_servers   -> GET <gateway>/v1/servers
 *   get_session_status -> GET <gateway>/v1/session/status
 *
 * with the key sent as `Authorization: Bearer <key>`. A
 * successful response body is returned verbatim as the
 * result's text content. Failures become an isError result
 * whose text begins with `gatestatus error:`.
 */
import type {
  FetchFn,
  FetchResponseLike,
  ForwardDeps,
  ToolArgs,
  ToolDef,
  ToolResult,
} from "./types.js";

export const VERSION = "0.1.0";

const DEFAULT_TIMEOUT_MS = 30000;

export const CONFIG_MESSAGE =
  "Sealgate gateway not configured: set SEALGATE_GATEWAY_URL and " +
  "SEALGATE_API_KEY to query your gateway's registered MCP servers " +
  "and session status.";

export const TOOL_DEFS: ToolDef[] = [
{
  "description": "List the MCP servers registered with the gateway.",
  "inputSchema": {
    "properties": {},
    "type": "object"
  },
  "name": "list_mcp_servers"
},
{
  "description": "Get the gateway's session status.",
  "inputSchema": {
    "properties": {},
    "type": "object"
  },
  "name": "get_session_status"
}
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

/** Whether `name` belongs to the captured surface. */
export function isKnownTool(name: string): boolean {
  return TOOL_NAMES.includes(name);
}

function errorResult(detail: string): ToolResult {
  return {
    content: [{ type: "text", text: `gatestatus error: ${detail}` }],
    isError: true,
  };
}

function textResult(text: string): ToolResult {
  return { content: [{ type: "text", text }] };
}

async function defaultFetch(
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<FetchResponseLike> {
  return fetch(url, init) as unknown as FetchResponseLike;
}

const PATHS: Record<string, string> = {
  list_mcp_servers: "/v1/servers",
  get_session_status: "/v1/session/status",
};

export class GatestatusClient {
  private readonly deps: ForwardDeps;

  constructor(deps: ForwardDeps = {}) {
    this.deps = deps;
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? defaultFetch;
  }

  private gatewayUrl(): string | null {
    if (this.deps.url && this.deps.url.trim() !== "") {
      return this.deps.url.trim().replace(/\/+$/, "");
    }
    const raw = (this.deps.env ?? process.env).SEALGATE_GATEWAY_URL;
    if (raw && raw.trim() !== "") return raw.trim().replace(/\/+$/, "");
    return null;
  }

  private apiKey(): string | null {
    const raw = (this.deps.env ?? process.env).SEALGATE_API_KEY;
    if (raw && raw.trim() !== "") return raw.trim();
    return null;
  }

  private timeoutMs(): number {
    if (typeof this.deps.timeoutMs === "number" && this.deps.timeoutMs > 0) {
      return this.deps.timeoutMs;
    }
    return DEFAULT_TIMEOUT_MS;
  }

  /** Run one tool call; see the header for the configuration contract. */
  async callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    void args;
    const path = PATHS[name];
    if (path === undefined) return errorResult(`unknown tool: ${name}`);

    const base = this.gatewayUrl();
    const key = this.apiKey();
    if (base === null || key === null) {
      // Documented behaviour: a configuration message, not an
      // error, and no request is sent.
      return textResult(CONFIG_MESSAGE);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());
    let res: FetchResponseLike;
    try {
      res = await this.fetchFn()(base + path, {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${key}`,
        },
        signal: controller.signal,
      });
    } catch (err) {
      return errorResult(
        `request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      clearTimeout(timer);
    }

    let text: string;
    try {
      text = await res.text();
    } catch {
      return errorResult("unreadable response body");
    }
    if (res.status < 200 || res.status >= 300) {
      let detail = `HTTP ${res.status}`;
      try {
        const parsed: unknown = JSON.parse(text);
        if (parsed !== null && typeof parsed === "object") {
          const msg =
            (parsed as { error?: unknown }).error ??
            (parsed as { message?: unknown }).message;
          if (typeof msg === "string" && msg !== "") detail += `: ${msg}`;
        }
      } catch {
        // Non-JSON error body: the status alone is the honest detail.
      }
      return errorResult(detail);
    }
    return textResult(text);
  }
}

/** Build a client; tests inject a fake fetch and env through deps. */
export function createClient(deps: ForwardDeps = {}): GatestatusClient {
  return new GatestatusClient(deps);
}

/** One-shot helper: a fresh client for a single call (the CLI path). */
export async function callTool(
  name: string,
  args: ToolArgs,
  deps: ForwardDeps = {},
): Promise<ToolResult> {
  return new GatestatusClient(deps).callTool(name, args);
}
