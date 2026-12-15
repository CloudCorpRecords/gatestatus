import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CONFIG_MESSAGE,
  createClient,
  isKnownTool,
  TOOL_DEFS,
  TOOL_NAMES,
  VERSION,
} from "../src/forward.js";
import type { FetchFn, ToolResult } from "../src/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(here, "..", "..", "..", "harness", "fixtures", "sealgate-tools-original.json");

function skipWithoutFixture(t: { skip: (msg?: string) => void }): boolean {
  if (!existsSync(FIXTURE)) {
    t.skip("parity fixture not present (in-tree repro)");
    return true;
  }
  return false;
}

interface RecordedCall {
  url: string;
  method?: string;
  headers: Record<string, string>;
}

function fakeFetch(responder: (call: RecordedCall) => { status: number; body: string }) {
  const calls: RecordedCall[] = [];
  const fetchFn: FetchFn = async (url, init) => {
    const call: RecordedCall = { url, method: init?.method, headers: init?.headers ?? {} };
    calls.push(call);
    const r = responder(call);
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: { get: () => null },
      text: async () => r.body,
    };
  };
  return { calls, fetchFn };
}

function firstText(result: ToolResult): string {
  const content = result.content as { type: string; text: string }[];
  return content[0].text;
}

const CONFIGURED = {
  SEALGATE_GATEWAY_URL: "https://gateway.example.test",
  SEALGATE_API_KEY: "gw-key-7",
};

describe("surface", () => {
  it("serves exactly the captured fixture tools, verbatim", (t) => {
    if (skipWithoutFixture(t)) return;
    const fixture = JSON.parse(readFileSync(FIXTURE, "utf8"));
    assert.deepEqual(TOOL_DEFS, fixture.tools);
  });

  it("knows its 2 tools and its version", () => {
    assert.deepEqual(TOOL_NAMES, ["list_mcp_servers", "get_session_status"]);
    assert.ok(isKnownTool("list_mcp_servers"));
    assert.ok(!isKnownTool("run_anything"));
    assert.equal(VERSION, "0.1.0");
  });
});

describe("unconfigured gateway (documented behaviour)", () => {
  it("returns the configuration message, not an error, and sends nothing when env is empty", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: "{}" }));
    const client = createClient({ fetchFn, env: {} });
    for (const name of TOOL_NAMES) {
      const result = await client.callTool(name, {});
      assert.equal(result.isError, undefined);
      assert.equal(firstText(result), CONFIG_MESSAGE);
    }
    assert.equal(calls.length, 0);
  });

  it("also returns the message when only one of the two variables is set", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: "{}" }));
    const urlOnly = createClient({
      fetchFn,
      env: { SEALGATE_GATEWAY_URL: "https://gateway.example.test" },
    });
    const keyOnly = createClient({ fetchFn, env: { SEALGATE_API_KEY: "gw-key-7" } });
    assert.equal(firstText(await urlOnly.callTool("list_mcp_servers", {})), CONFIG_MESSAGE);
    assert.equal(firstText(await keyOnly.callTool("get_session_status", {})), CONFIG_MESSAGE);
    assert.equal(calls.length, 0);
  });
});

describe("configured gateway", () => {
  it("list_mcp_servers GETs <gateway>/v1/servers with the Bearer key", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: '[{"name":"docs"}]' }));
    const client = createClient({ fetchFn, env: CONFIGURED });
    const result = await client.callTool("list_mcp_servers", {});
    assert.equal(result.isError, undefined);
    assert.equal(firstText(result), '[{"name":"docs"}]');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://gateway.example.test/v1/servers");
    assert.equal(calls[0].method, "GET");
    assert.equal(calls[0].headers["Authorization"], "Bearer gw-key-7");
  });

  it("get_session_status GETs <gateway>/v1/session/status", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: '{"sessions":3}' }));
    const client = createClient({ fetchFn, env: CONFIGURED });
    const result = await client.callTool("get_session_status", {});
    assert.equal(firstText(result), '{"sessions":3}');
    assert.equal(calls[0].url, "https://gateway.example.test/v1/session/status");
  });

  it("a non-2xx gateway response surfaces as gatestatus error with its message", async () => {
    const { fetchFn } = fakeFetch(() => ({ status: 403, body: '{"message":"key revoked"}' }));
    const client = createClient({ fetchFn, env: CONFIGURED });
    const result = await client.callTool("list_mcp_servers", {});
    assert.equal(result.isError, true);
    assert.match(firstText(result), /^gatestatus error: HTTP 403: key revoked$/);
  });

  it("a transport failure surfaces as gatestatus error, never a fabricated status", async () => {
    const fetchFn: FetchFn = async () => {
      throw new Error("connect ECONNREFUSED");
    };
    const client = createClient({ fetchFn, env: CONFIGURED });
    const result = await client.callTool("get_session_status", {});
    assert.equal(result.isError, true);
    assert.match(firstText(result), /request failed: connect ECONNREFUSED/);
  });
});
