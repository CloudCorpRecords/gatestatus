# gatestatus

List the MCP servers registered with your Sealgate gateway and
read its session status.

`gatestatus` is a clean-room rebuild of the Sealgate gateway MCP
server (`sealgate-mcp` by Edison-Watch). It serves the captured
2-tool surface locally:

| Tool | Request |
|---|---|
| `list_mcp_servers` | `GET <gateway>/v1/servers` |
| `get_session_status` | `GET <gateway>/v1/session/status` |

The Management API wire paths are labelled reconstructions (the
original's README documents the tools and the environment
contract, not the paths), as they were in the original build.

## Configuration

The gateway is configured entirely through the environment:

- `SEALGATE_GATEWAY_URL` — your gateway's Management API base URL.
- `SEALGATE_API_KEY` — your gateway API key, sent as
  `Authorization: Bearer <key>`.

When either variable is unset, both tools return a configuration
message — a normal result, not an error — explaining what to set,
and no request is sent. That is the original's documented
behaviour. A successful gateway response body is returned
verbatim as the result's text; failures are reported as an error
result whose text starts with `gatestatus error:`.

## Usage

```
npx @reneturcios/gatestatus mcp            # stdio MCP server
npx @reneturcios/gatestatus list_mcp_servers '{}'
npx @reneturcios/gatestatus --version
```

Exit codes: `0` when the call succeeds, `1` when the result is an
error, and `2` for usage problems such as an unknown subcommand
or a malformed JSON argument.
