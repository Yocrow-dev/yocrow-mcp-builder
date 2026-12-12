# TypeScript template

Requires Node.js 24 or later.

```sh
npm install
npm start              # stdio
npm run start:http     # Streamable HTTP on 127.0.0.1:3000/mcp
npm run typecheck
OAUTH_ISSUER=... OAUTH_JWKS_URL=... MCP_RESOURCE_URL=... npm run start:http   # with OAuth
```

Tools live in `src/tools.ts`, OAuth in `src/auth.ts` and the API client in `src/api.ts`.

OAuth also needs `OAUTH_TOKEN_URL`, `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET` and `SAAS_API_AUDIENCE`, see `reference/auth.md`. `RATE_LIMIT_PER_MINUTE` sets the per-user limit, default 60.
