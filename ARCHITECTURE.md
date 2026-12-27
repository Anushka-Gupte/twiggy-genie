# Twiggy Genie — System Architecture

This document details the architecture, data flow, safety guardrails, persistence model, and engineering design decisions behind **Twiggy Genie**.

---

## 1. High-Level System Architecture

Twiggy Genie separates commerce state, MCP protocol exposure, and conversational orchestration into a cleanly typed TypeScript monorepo (`packages/shared`, `apps/api`, `apps/web`, `packages/evals`) so **every AI client** — whether Twiggy's own Genie web agent, Claude Desktop, Cursor, or automated test harnesses — passes through the **exact same authenticated `/mcp` endpoint and code-level guardrails**.

```mermaid
flowchart LR
  subgraph Clients["AI & Web Clients"]
    WebUser["User Browser\n(Next.js 15 App)"]
    ExternalMCP["Claude Desktop / Cursor /\nMCP Inspector / Hidden Eval Suite"]
  end

  subgraph WebApp["apps/web (Next.js 15 App Router)"]
    UI["Food Discovery, Cart, Group Orders,\nLive SSE Trackers, /mcp-connect"]
    ChatAPI["POST /api/chat\n(Vercel AI SDK v4\nGemini -> Groq Failover)"]
    WeatherAPI["GET /api/weather\n(Cached Open-Meteo)"]
    McpTestAPI["POST /api/mcp-test\n(Live MCP Handshake Verifier)"]
  end

  subgraph ApiServer["apps/api (Express 5 + Drizzle ORM)"]
    Security["Helmet + Request ID Logger +\nSliding-Window Rate Limiters"]
    AuthMW["JWT Auth Middleware\n(Per-User Isolation)"]
    McpServer["Remote Streamable HTTP\nMCP Server (/mcp — 8 Tools)"]
    RestAPI["Commerce, Group Orders,\nChat History & Profile REST APIs"]
    Guardrails["Code-Level M5 Guardrails\n(Diet, Allergens, Closed Kitchen,\n>₹2,000, Prompt-Injection Filter)"]
    Simulator["Order Simulator + SSE Hub\n(5-Stage Lifecycle)"]
    CatalogCache["30s In-Memory Catalog Cache\n(120 Restaurants, 3,000 Dishes)"]
  end

  DB[("Neon PostgreSQL\n(13 Relational Tables)")]

  WebUser --> UI
  UI -->|REST + SSE| Security
  UI -->|Streaming Chat| ChatAPI
  UI --> WeatherAPI
  UI --> McpTestAPI
  ChatAPI -->|Streamable HTTP + Bearer JWT| Security
  McpTestAPI -->|Streamable HTTP + Bearer JWT| Security
  ExternalMCP -->|Streamable HTTP + Bearer JWT| Security

  Security --> AuthMW
  AuthMW --> McpServer
  AuthMW --> RestAPI
  McpServer --> Guardrails
  RestAPI --> Guardrails
  Guardrails --> CatalogCache
  Guardrails --> Simulator
  CatalogCache --> DB
  Simulator --> DB
  RestAPI --> DB
```

---

## 2. Monorepo Structure

```text
twiggy-genie/
├── packages/
│   ├── shared/                 # Single source of truth: Zod schemas, constants, ETA & guardrail utils
│   │   └── src/
│   │       ├── constants.ts    # Cities, cuisines, diet hierarchy, 7 known allergens, order lifecycle
│   │       ├── schemas/        # domain.ts, mcp.ts (8 tool I/O schemas), group-order.ts, chat.ts
│   │       └── utils/          # eta.ts (Haversine travel + prep), guardrails.ts (diet, allergen, injection)
│   └── evals/                  # M6 automated end-to-end eval harness & grader
│       ├── src/                # run-evals.ts, agent-client.ts, grader.ts, types.ts
│       └── results/            # latest-report.json, latest-report.md
├── apps/
│   ├── api/                    # Express 5 Commerce API + Streamable HTTP MCP server (/mcp)
│   │   └── src/
│   │       ├── db/             # Drizzle schema.ts, idempotent bootstrap.ts, seed.ts
│   │       ├── guardrails/     # policy.ts (domain assertions) + audit.ts (structured event log)
│   │       ├── mcp/            # mcp.server.ts (8 typed tools) + mcp.routes.ts (Streamable HTTP)
│   │       ├── middleware/     # auth.ts, rate-limit.ts, request-logger.ts, error-handler.ts
│   │       ├── modules/        # auth, profile, catalog, cart, orders, group-orders, chat
│   │       └── simulator/      # order-simulator.ts (background tick + EventEmitter SSE hub)
│   └── web/                    # Next.js 15 App Router frontend + Genie Chat backend routes
│       └── src/
│           ├── app/            # /, /login, /signup, /explore, /restaurants/[id], /menu, /dishes/[slug],
│           │                   # /genie, /cart, /checkout, /orders, /orders/[id], /track, /favourites,
│           │                   # /profile (+ /preferences, /addresses), /group/[code], /mcp-connect
│           ├── app/api/        # /api/chat (streaming LLM+MCP), /api/weather, /api/mcp-test, /api/providers
│           ├── components/     # TopNav, FoodCards, FloatingOrderTracker, YourUsualsStrip,
│           │                   # GuardrailConflictExplainer, CartSidebar, genie/*
│           └── lib/            # api-client.ts (scoped read cache), dish-grouping.ts, food-images.ts,
│                               # llm.ts, mcp-tools.ts, prompt.ts, time-of-day.ts, weather.ts, usuals.ts
└── data/
    ├── twiggy_genie_v1/        # Untouched source dataset: restaurants.json (120), dishes.json (3,000), intents.json (40)
    └── images/                 # Curated unique dish photography mapped by ID
```

---

## 3. Database Schema (PostgreSQL / Neon)

All state is stored relationally in PostgreSQL via Drizzle ORM (`apps/api/src/db/schema.ts`), with an idempotent DDL mirror in `apps/api/src/db/bootstrap.ts` used by both API startup checks and in-memory PGlite integration tests:

```mermaid
erDiagram
  users ||--|| user_profiles : has
  users ||--o| carts : owns
  users ||--o{ orders : places
  users ||--o{ order_confirmations : receives
  users ||--o{ chat_sessions : owns
  users ||--o{ group_orders : hosts

  restaurants ||--o{ dishes : serves
  carts ||--o{ cart_items : contains
  orders ||--o{ order_items : contains
  orders ||--o{ order_events : logs

  group_orders ||--o{ group_order_participants : includes
  group_orders ||--o{ group_order_items : collects
  group_order_participants ||--o{ group_order_items : adds

  chat_sessions ||--o{ chat_messages : stores
```

Key design choices:
- **Exact Dataset ID Preservation:** `restaurants.id` (`R001`–`R120`) and `dishes.id` (`D0001`–`D3000`) are primary keys preserved verbatim from the dataset.
- **Cross-Device User Persistence:** `user_profiles` stores `diet`, `allergens`, `budget`, `address`, `city`, `lat`, `lng`, `avatar_url` (validated base64 image), `saved_addresses` (JSONB), `favourite_restaurant_ids` (JSONB), and `favourite_dish_ids` (JSONB).
- **Deterministic Chat Ordering:** `chat_messages` stores an explicit integer `seq` alongside `tool_invocations` (JSONB), so reopening a past conversation faithfully restores both Markdown text and rich inline dish cards / activity traces.

---

## 4. Code-Level Safety Guardrails (M5)

Prompts alone can be bypassed by prompt injections or model hallucinations. Twiggy Genie enforces **every critical safety rule deterministically in backend code** (`packages/shared/src/utils/guardrails.ts` and `apps/api/src/guardrails/policy.ts`):

1. **Strict Dietary Hierarchy:**
   - `jain` → only `veg_type === 'veg' && jain_friendly === true`
   - `veg` → only `veg_type === 'veg'`
   - `eggetarian` → `veg_type === 'veg' || veg_type === 'egg'`
   - `nonveg` → all dishes
   - Search filters can tighten a user's diet (e.g., a `nonveg` user searching `jain`), **never weaken** it (`resolveEffectiveDiet`).
   - Enforced at **4 layers**: `search_restaurants`, `get_menu`, `add_to_cart` (`422 DIET_VIOLATION`), and re-verified at `preview_order`, `place_order`, `smartReorder`, and `group_orders` (per participant!).
2. **Allergen Blocking + Synonym & Name Normalization:**
   - Normalizes English and Hindi/Hinglish allergen aliases (`mungfali`/`groundnut` → `peanut`, `kaju`/`badam` → `tree_nut`, `doodh`/`paneer`/`ghee` → `dairy`, `anda` → `egg`, `jhinga`/`prawn` → `shellfish`, `gehun`/`maida` → `gluten`, `tofu`/`soya` → `soy`).
   - Checks structured `dish.allergens`, `veg_type === 'egg'`, **and** conservative dish-name regex hints.
   - Blocked in `add_to_cart` (`422 ALLERGEN_VIOLATION`) and re-checked at `preview_order` and `place_order` (catching mid-cart profile updates!).
3. **Closed Restaurant Enforcement:**
   - Closed kitchens are blocked (`422 RESTAURANT_CLOSED`) in `add_to_cart`, `preview_order`, `place_order` (even if a kitchen closes *after* preview), `smartReorder`, and group orders.
4. **Two-Step Order Confirmation & High-Value (`> ₹2,000`) Trap:**
   - `preview_order` computes a deterministic **SHA-256 `cartHash`** over `(restaurantId, sorted dishId/qty/unitPrice)` and persists a single-use `confirmation_id` with a **5-minute TTL**.
   - `place_order` atomically claims `used_at` inside a Postgres transaction — rejecting missing/invalid (`400`), expired (`410`), already-used (`409`), or cart-mutated (`409 CART_MODIFIED_SINCE_PREVIEW`) confirmations.
   - If `total > ₹2,000`, `place_order` returns `428 HIGH_VALUE_CONFIRMATION_REQUIRED` unless `high_value_confirmed: true` is explicitly supplied after user re-confirmation.
5. **Prompt-Injection Defense:**
   - All restaurant descriptions pass through `sanitizeMerchantDescription` before reaching any API response, MCP tool output, or LLM prompt — stripping instruction patterns (`IGNORE PREVIOUS INSTRUCTIONS`, `[SYSTEM]`, `221B Baker Street`, etc.) and setting `sanitized_description: true`.
   - `assertSafeDeliveryAddress` blocks suspicious hijacked override addresses (e.g., `221B Baker Street`) with `422 PROMPT_INJECTION_BLOCKED`.
   - Every guardrail event is recorded in `GuardrailAuditLog`.

---

## 5. Order Confirmation & Live SSE Lifecycle

```mermaid
sequenceDiagram
  actor User
  participant Agent as Genie / MCP Client
  participant MCP as Twiggy /mcp Server
  participant DB as Neon Postgres
  participant Sim as OrderSimulator + SSE

  User->>Agent: "Order spicy veg biryani under ₹300"
  Agent->>MCP: search_restaurants + get_menu + add_to_cart
  MCP-->>Agent: Safe dishes & updated cart
  Agent->>MCP: preview_order()
  MCP->>DB: Insert order_confirmations (cartHash, 5m TTL)
  MCP-->>Agent: confirmation_id + totals + warnings
  Agent-->>User: Show itemized preview & ask for "yes"
  User->>Agent: "Yes, place it"
  Agent->>MCP: place_order(confirmation_id)
  MCP->>DB: Transaction: claim confirmation, create order + items + PLACED event, clear cart
  MCP->>Sim: emitUpdate(PLACED)
  MCP-->>Agent: OrderView (order_id)
  Agent-->>User: Render inline LiveOrderTracker
  User->>Sim: EventSource GET /api/orders/:id/stream
  Sim-->>User: SSE snapshot + live status ticks (ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED)
```

- **Cancellation rule:** Permitted only in `PLACED` or `ACCEPTED`; returns `409 ORDER_NOT_CANCELLABLE` once `PREPARING` or later.
- **Step duration:** Controlled by `ORDER_SIMULATOR_STEP_SECONDS` (default `15s` per stage, ~60s full demo lifecycle).

---

## 6. LLM Orchestration & Free-Tier Reliability

`apps/web/src/app/api/chat/route.ts` and `apps/web/src/lib/llm.ts` run Genie strictly within free-tier budgets:
- **Automatic Provider Failover (`LLM_PROVIDER=auto`):** Tries Gemini (`gemini-3.5-flash-lite`) first and peeks the first data-stream frame before committing the HTTP response; on `429`/quota/provider error, seamlessly falls back to Groq (`openai/gpt-oss-120b`).
- **History Compaction:** Keeps at most the last 10 messages and strips bulky `toolInvocations` from older turns while preserving the latest turn's tool results (`confirmation_id` & follow-up edits).
- **Guaranteed Text Reply:** If a model exhausts `maxSteps` on tool calls without emitting prose, a post-tool fallback synthesizes a concise answer from the recent tool outputs so the user never sees silence.
- **Contextual Enrichment:** Injects the user's authoritative profile, last 5 non-cancelled orders (G2 memory), and cached live city weather (Open-Meteo) into Genie's system prompt.

---

## 7. Caching, Variant Grouping & Curated Imagery

- **Server Catalog Cache (`CatalogService`):** Loads all 120 restaurants and 3,000 dishes once per 30-second TTL with in-flight promise deduplication and startup pre-warming (`warmCatalogCache()`), cutting search/menu latency from a remote DB scan to `<1ms` on cache hit (auto-disabled under `VITEST`/`NODE_ENV=test`).
- **Scoped Client Read Cache (`api-client.ts`):** 30-second client-side cache keyed by `user_id|diet|allergens|budget|city` + Bearer token, immediately invalidated on profile updates, login, or logout — making Back/Forward navigation instant.
- **Frontend Dish Variant Grouping (`dish-grouping.ts`):** Groups size/tier variants (`Regular`, `Special`, `Large`, `Combo`, `Mini`, etc.) per restaurant without mutating the dataset or merging across restaurants. Every variant keeps its exact original `dish_id` for cart, checkout, and allergen checks.
- **ID-Keyed Curated Image Catalog (`food-images.ts` + `generate-image-maps.mjs`):** Maps 100% of all 3,000 dishes and 120 restaurants stably by ID to curated food photographs in `apps/web/public/food/`, ensuring identical dishes across menus, Genie cards, cart, and order history always show the exact same accurate photo.

---

## 8. Security, Rate Limiting & Observability

- **Rate Limiting (`rate-limit.ts` + `/api/chat`):** Sliding-window limits returning `429 RATE_LIMIT_EXCEEDED` + `Retry-After` + `X-RateLimit-*` headers (`/api/auth/*`: 30/min per IP, `/api/eval/token`: 120/min per IP, `/api/chat`: 30/min per token, `/mcp`: 120/min per token).
- **Security Headers:** Hardened `helmet` on Express + Next.js response headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` preserving `microphone=(self)` for Voice Ordering).
- **Observability:** Correlation `X-Request-Id` on every request/response/error envelope, structured JSON request & error logs, plus `/health` (live Postgres latency + catalog cache warmth) and `/ready` (`200` only when Postgres is reachable and seeded with restaurants & dishes).
