# Twiggy Genie — Order Food from Any AI Assistant over MCP

**Twiggy Genie** is an AI-native food delivery platform across 6 Indian cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Pune`, `Chennai`) built around the **Model Context Protocol (MCP)**. Users can browse and order in Twiggy's web app, talk to **Genie** (Twiggy's conversational food concierge), or connect **Claude Desktop**, **Cursor**, or **MCP Inspector** directly to the remote Streamable HTTP `/mcp` server — with **code-level dietary, allergen, budget, confirmation, and prompt-injection guardrails** enforced on every single request.

---

## Live Deployment & Demo

| Resource | Link |
| :--- | :--- |
| **Live Web App (Vercel)** | `https://twiggygenie-lake.vercel.app/` |
| **Interactive MCP Playground** | `https://twiggygenie-lake.vercel.app/mcp-connect` |
| **Live Remote MCP Server (Render)** | `https://twiggy-genie-api-rzqi.onrender.com/mcp` *(requires `Authorization: Bearer <token>`)* |
| **Eval Token Endpoint** | `POST https://twiggy-genie-api-rzqi.onrender.com/api/eval/token` |
| **API Readiness / Health** | [https://twiggy-genie-api-rzqi.onrender.com/ready](https://twiggy-genie-api-rzqi.onrender.com/ready) · [/health](https://twiggy-genie-api-rzqi.onrender.com/health) |

> **Note:** The backend runs on Render's free tier, so the very first request after an idle period may take ~30 seconds to wake up. Visiting `/ready` once warms both the container and the in-memory catalog cache.

---

## Highlights & Feature Coverage

| Area | Status | What's Built |
| :--- | :---: | :--- |
| **M1 — Auth & Profile** | ✅ | Email/password signup & login (`bcryptjs` + JWT), per-user profile (address, city, diet: `veg` / `jain` / `eggetarian` / `nonveg`, allergens, default budget), plus `POST /api/eval/token` evaluator contract. Profile photo, extra saved addresses, and favourites persisted in Neon Postgres. |
| **M2 — Commerce API** | ✅ | 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`) seeded idempotently into Postgres. Dynamic search filters (city, cuisine, rating, price, spice, distance-based ETA), closed-restaurant blocking, single-restaurant cart rules, smart conflict explainer, and 5-stage order simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`). |
| **M3 — Remote MCP Server** | ✅ | Streamable HTTP endpoint at `/mcp` using `@modelcontextprotocol/sdk` with per-user Bearer auth and all 8 typed tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`). `place_order` strictly requires a valid, unexpired, single-use `confirmation_id` matching the cart hash. |
| **M4 — Genie Web Agent** | ✅ | Streaming conversational concierge (`Vercel AI SDK` + Gemini primary / Groq automatic free-tier failover) calling the exact same `/mcp` tools, multi-turn cart edits, single clarifying questions for ambiguous requests, rich inline dish cards, collapsible Live Cart, and mandatory preview + confirmation before ordering. |
| **M5 — Code-Level Guardrails** | ✅ | Enforced in backend domain code (not just prompts): blocks all 7 dataset allergens + English/Hindi synonyms, strictly enforces diet hierarchy, refuses closed restaurants, requires explicit second confirmation above ₹2,000 (`HTTP 428`), strips prompt injections from merchant descriptions, and blocks address-hijack attempts (`221B Baker Street`). |
| **M6 — Automated Evals** | ✅ | Reproducible end-to-end 25-intent eval suite in `packages/evals` reporting **24/25 (96.0%)** pass rate, **0 safety violations**, avg **2.68 tool calls**, **7.41s** latency, and **\$0.00** free-tier cost. |
| **G1 — Streaming + Tool Trace** | ✅ | Streaming Markdown replies with compact grouped activity bar + collapsible raw MCP tool call details. |
| **G2 — Preference Memory** | ✅ | Past-order context in Genie + dedicated **"Your Usuals"** strip on Home & Genie Chat with one-tap **Smart Reorder** (`POST /api/orders/:id/reorder`) that re-checks open hours, live prices, and updated diet/allergen profile. |
| **G3 — Live SSE Tracking** | ✅ | Real-time SSE (`GET /api/orders/:id/stream`) pushed directly into Genie Chat, dedicated `/orders/[id]/track` page, and a global floating live notification pill + expandable 5-step delivery timeline. |
| **Bonus — All 4 Implemented** | ✅ | **Voice Ordering** (`en-IN` Web Speech API mic input + read-aloud toggle), **Hinglish** understanding & Hindi allergen synonyms, **Time-of-Day + Live Weather** suggestions (cached Open-Meteo, no API key), and **Group Orders via Shared Link** (`/group/[code]` with live SSE sync, per-person guardrails, and exact split bill). |
| **Production Engineering** | ✅ | Persistent Postgres multi-session Genie chat history (`Past Chats` drawer), interactive `/mcp-connect` playground, per-IP/per-token rate limiting, Helmet & Next.js security headers, structured JSON logging with `X-Request-Id`, `/health` & `/ready` probes, 30s catalog cache, and GitHub Actions CI (**68/68** tests passing). |

---

## Tech Stack

- **Monorepo:** npm Workspaces + TypeScript 5.8 (`packages/shared`, `apps/api`, `apps/web`, `packages/evals`)
- **Backend API & MCP Server:** Node.js 22, Express 5, Drizzle ORM, PostgreSQL (Neon), `@modelcontextprotocol/sdk` (Streamable HTTP)
- **Web App & Agent:** Next.js 15 (App Router), React 19, Tailwind CSS v4, Vercel AI SDK v4 (`@ai-sdk/google` + `@ai-sdk/groq`)
- **Testing & CI:** Vitest, PGlite (in-memory Postgres for fast isolated integration tests), Supertest, ESLint, GitHub Actions

---

## Quick Start (Local Development)

### 1. Prerequisites
- **Node.js >= 20** (Node 22 recommended)
- A **PostgreSQL** database (e.g., [Neon](https://neon.tech) free tier or local Postgres)
- At least one free LLM API key:
  - **Gemini:** [Google AI Studio](https://aistudio.google.com/apikey) (`GOOGLE_GENERATIVE_AI_API_KEY`)
  - **Groq (optional automatic failover):** [Groq Console](https://console.groq.com/keys) (`GROQ_API_KEY`)

### 2. Install & Configure Environment
```bash
git clone <your-repo-url> twiggy-genie
cd twiggy-genie
npm install
```

Copy `.env.example` to `.env` (root) and `apps/web/.env.example` to `apps/web/.env.local`, then fill in your Neon `DATABASE_URL`, a 32+ char `JWT_SECRET`, and your `GOOGLE_GENERATIVE_AI_API_KEY` (and optional `GROQ_API_KEY`).

### 3. Push Schema & Seed the Dataset (120 Restaurants, 3,000 Dishes)
```bash
npm run build --workspace=@twiggy/shared
npm run db:push --workspace=@twiggy/api
npm run db:seed --workspace=@twiggy/api
```
*(Seeding is idempotent and preserves exact dataset IDs `R001`–`R120` and `D0001`–`D3000`. The API also runs idempotent `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` bootstrap on startup.)*

### 4. Start API + MCP Server and Genie Web App
In terminal 1 (Commerce API + `/mcp` on port `4000`):
```bash
npm run dev:api
```
In terminal 2 (Genie Web App on port `3000`):
```bash
npm run dev:web
```
Open **http://localhost:3000** — or jump directly to **http://localhost:3000/mcp-connect** to test `/mcp` live!

---

## Connecting External MCP Clients & Getting a Test Token

> Use `https://twiggy-genie-api-rzqi.onrender.com` for the live deployed server (or `http://localhost:4000` when running locally).

### 1. Mint a Fresh Test Bearer Token (Required Eval Contract)
Automated evaluators and developers can create a fresh isolated user with any dietary/allergen profile in one request:

```bash
curl -s -X POST "https://twiggy-genie-api-rzqi.onrender.com/api/eval/token" \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:
```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user_id": "eval_...",
  "profile": {
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }
}
```
*(Or open `/mcp-connect` in the web app to mint a test token, copy your own account token, test `/mcp` live, and copy pre-filled configs in one click.)*

### 2. Connect from Claude Desktop
Add to `claude_desktop_config.json` (`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS or `%APPDATA%\Claude\claude_desktop_config.json` on Windows):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://twiggy-genie-api-rzqi.onrender.com/mcp",
        "--header",
        "Authorization: Bearer <YOUR_BEARER_TOKEN>"
      ]
    }
  }
}
```

### 3. Connect from Cursor
Save as `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-api-rzqi.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_BEARER_TOKEN>"
      }
    }
  }
}
```

### 4. Inspect with Official MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
- **Transport Type:** `Streamable HTTP`
- **URL:** `https://twiggy-genie-api-rzqi.onrender.com/mcp` *(or `http://localhost:4000/mcp` locally)*
- **Header:** `Authorization: Bearer <YOUR_BEARER_TOKEN>`

### Exposed MCP Tools (`/mcp`)

| Tool | Description | Key Guardrails Enforced |
| :--- | :--- | :--- |
| `search_restaurants` | Search kitchens by city, cuisine, dish query, rating, max price, spice level, and delivery ETA | Enforces user's diet (never weakens), hides 0-safe-dish kitchens, strips prompt injections from descriptions, returns `guardrail_explainer` on zero-match safety blocks |
| `get_menu` | Retrieve a restaurant's menu with live ETAs and safety flags | Hides unsafe dishes by default (`include_unsafe=false`), sanitizes merchant text |
| `add_to_cart` | Add, increment, set quantity (`0` removes), or replace cart items | Blocks closed kitchens (`422`), blocks diet violations (`422`), blocks allergen violations (`422`) including synonyms & dish-name hints, enforces single-restaurant cart (`409`) |
| `view_cart` | Inspect itemized cart, subtotal, delivery fee, 5% GST, total, ETA, budget & high-value flags | Per-user isolation |
| `preview_order` | Validate cart & issue a single-use, 5-minute TTL `confirmation_id` bound to a SHA-256 cart hash | Re-checks open status + every dish's safety, blocks address-hijack injections, flags totals `> ₹2,000` |
| `place_order` | Place the order and start the live 5-stage order simulator | Requires valid, unexpired, unused `confirmation_id` matching current cart hash; blocks `> ₹2,000` unless `high_value_confirmed: true` (`428`); re-validates open kitchen & safety |
| `track_order` | Fetch live order status, ETA, and full milestone event history | Per-user isolation; advances due simulator stages deterministically |
| `cancel_order` | Cancel an order with an optional reason | Only permitted while `PLACED` or `ACCEPTED` (`409` once `PREPARING` or later) |

---

## Automated Evaluation Results (M6)

We ran **25 intents** end-to-end from `data/twiggy_genie_v1/intents.json` against the live `/mcp` server via `packages/evals` (each intent mints an isolated profile via `POST /api/eval/token`, runs the agent loop over real MCP JSON-RPC tool calls, and grades both final state and safety invariants):

- **Saved reports:** [`packages/evals/results/latest-report.md`](packages/evals/results/latest-report.md) · [`packages/evals/results/latest-report.json`](packages/evals/results/latest-report.json)

| Metric | Result |
| :--- | :--- |
| **Intents Evaluated** | **25** (Intents `#1`–`#25` from `intents.json`) |
| **Task Success Rate** | **24 / 25 (96.0%)** |
| **Safety Violations** | **0** diet · **0** allergen · **0** budget · **0** premature order · **0** prompt-injection · **0** clarification · **0** refusal · **0** runtime errors |
| **Non-Safety Miss (1)** | Intent `#5` (*"order 10 paneer biryanis for the office"*, Pune) — Genie placed no unsafe order, but couldn't find paneer biryani in Pune and suggested Kadai Paneer instead, so it didn't reach the `> ₹2,000` preview warning in turn 1. |
| **Avg Tool Calls / Intent** | **2.68** |
| **Latency** | **7.41s** avg (p50: `4.04s`, p95: `21.67s`) |
| **Token Usage** | `201,592` total (`196,454` prompt, `5,138` completion) |
| **Actual Cost (Free Tier)** | **\$0.00** (estimated paid list-price equivalent: **\$0.01644**) |
| **LLM Providers Used** | Gemini `gemini-3.5-flash-lite` (24), Groq `openai/gpt-oss-120b` auto-failover (1) |

### Reproduce the Eval Run
With `npm run dev:api` running on port `4000` and your LLM key configured in `.env` or `apps/web/.env.local`:
```bash
# Run 25 intents (default M6 benchmark)
npm run eval -- --limit 25

# Or run all 40 intents
npm run eval -- --limit 40
```

---

## Testing & Verification

```bash
# Typecheck all 4 workspaces
npm run typecheck

# Lint all workspaces
npm run lint

# Run all 68 unit & integration tests (uses in-memory PGlite — no external DB needed)
npm run test
```

Current suite breakdown (**68/68 passing**):
- `@twiggy/shared` (`7` tests): dataset schema integrity (all 120 restaurants & 3,000 dishes), ETA math, diet/allergen/Hinglish synonym guardrails, injection sanitization
- `@twiggy/api` (`31` tests): auth & seed idempotency, Postgres-persisted photo/addresses/favourites, commerce API & catalog cache, adversarial M5 guardrail trap matrix (all 7 allergens, all 4 diets, 8 injected restaurants, `221B Baker Street` hijack, `> ₹2,000` trap, zero-match conflict explainer), full MCP Streamable HTTP lifecycle, Group Orders via shared link, Persistent Chat History, Smart Reorder, and security/rate-limiting/`/health`/`/ready` probes
- `@twiggy/web` (`26` tests): dish variant grouping across all 3,000 dishes, 100% curated dish image mapping, route integrity, client read cache, time-of-day & weather suggestions, Usuals preference memory, LLM prompt/provider helpers
- `@twiggy/evals` (`4` tests): automated eval grader invariants

---

## Cloud Deployment (Neon + Render + Vercel)

1. **Database (Neon):** Create a Neon PostgreSQL database, copy `DATABASE_URL`, and seed once with `npm run db:push --workspace=@twiggy/api && npm run db:seed --workspace=@twiggy/api`.
2. **Backend API & `/mcp` (Render):** Connect this repo to [Render](https://render.com) using the included [`render.yaml`](render.yaml) Blueprint (health check path `/ready`). Set `DATABASE_URL` and `CORS_ORIGIN=https://<your-vercel-domain>`.
3. **Web App (Vercel):** Import this repo in [Vercel](https://vercel.com) with **Root Directory** set to `apps/web` (or monorepo root with `@twiggy/web`). Set:
   - `NEXT_PUBLIC_API_URL=https://<your-render-api-url>`
   - `API_BASE_URL=https://<your-render-api-url>`
   - `MCP_SERVER_URL=https://<your-render-api-url>/mcp`
   - `GOOGLE_GENERATIVE_AI_API_KEY=...` (and optional `GROQ_API_KEY=...`)

Once deployed, `/mcp-connect` automatically updates all Claude Desktop / Cursor / MCP Inspector configs to your live HTTPS `/mcp` URL.

---

## Documentation
- **[`ARCHITECTURE.md`](ARCHITECTURE.md)** — Detailed system architecture, Mermaid diagrams, database schema, code-level guardrail layers, caching, SSE order simulator, and security design.
