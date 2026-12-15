# BUILD REPORT — gatestatus

Clean-room rebuild of `sealgate-mcp` (Edison-Watch/sealgate-mcp),
the Sealgate gateway's MCP status surface. Hand-built for Publish
Wave 42 (the original Batch 7 build tree was deleted by the
2026-11-27 storage cleanup; this tree was rebuilt from the
surviving build record and parity fixture). Package:
`@reneturcios/gatestatus` 0.1.0, registry name
`io.github.CloudCorpRecords/gatestatus`.

## Surface built

Kept captured surface: **2 tools** (the fixture authority —
`harness/fixtures/sealgate-tools-original.json`): list_mcp_servers,
get_session_status, neither taking parameters. Served literals are
the fixture's objects verbatim; tools are registered via the MCP
SDK low-level Server API.

## Behaviour (the documented contract)

The gateway is configured entirely through the environment —
SEALGATE_GATEWAY_URL + SEALGATE_API_KEY. When either is unset,
both tools return the documented configuration message as a
normal (non-error) result and no request is sent. When both are
set, each call is one GET with the key as a Bearer header:

- list_mcp_servers → GET <gateway>/v1/servers
- get_session_status → GET <gateway>/v1/session/status

The Management API wire paths are labelled reconstructions — the
original README documents the tools and the env contract but does
not publish the paths; the original build's paths were
reconstructions on the same basis. Successful bodies pass through
verbatim; failures render as `gatestatus error:` isError results.

## Hold history

One of the eight Batch 7 builds deferred on tree shape (tests
under `tests/` plural); rebuilt in the standard factory shape per
REGATE-DECISIONS-2026-12-15.md §8.
