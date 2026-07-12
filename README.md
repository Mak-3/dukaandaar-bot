# Supermarket Ops Agent (Dukaan Assistant)

**Live bot:** [@dukaandaar_bot](https://t.me/dukaandaar_bot)

A conversational agent that runs an Indian kirana store end-to-end from Telegram — receive stock, cut GST bills, manage khata (credit), close the day, and generate PDF invoices and PPTX analysis decks on demand. The owner speaks in plain Hinglish, Hindi, or English; the model orchestrates tools; there is no web app, admin panel, or intent router.

```
Telegram → grammy → OpenAI Agents SDK → tools → services → SQLite
```

## Harness — OpenAI Agents SDK

We use the [OpenAI Agents SDK](https://openai.github.io/openai-agents-js/) (`@openai/agents`).

**Why this harness**

- **Built-in control loop** — `run(agent, input, { session, context, maxTurns })` implements observe → reason → act → feed tool results → continue without hand-rolling the loop or building a LangGraph-style command state machine.
- **`tool()` + Zod** — each capability is a typed function tool; the SDK handles schema validation and multi-tool chaining in one turn.
- **`Session` interface** — we implement `SqliteSession` so conversation history persists per chat across restarts; shop preferences live in a separate SQLite table and survive `/new`.
- **`RunContext`** — passes Telegram `chatId`, `updateId`, and document callbacks into every tool so billing and reports can send PDFs/PPTX inline.

Model: `gpt-4o-mini` (tool calling + vision for bill/product photos).

## Control loop

1. Owner sends a Telegram text message or photo.
2. Grammy forwards it to `runAgent()`; duplicate `update_id`s are skipped (`processed_updates` table).
3. `run()` loads session history from SQLite, injects a dynamic system prompt (shop profile from DB), and sends the new input to the model.
4. The model selects zero or more tools; each tool validates args, calls a service/repository, and returns `{ ok, message, data }`.
5. The SDK feeds results back; the model may chain more tools (up to 12 turns) or produce a final reply.
6. Session items are persisted; the bot replies (and may attach PDF/PPTX documents).

Business rules are **not** in the prompt — they run in services at the point data changes.

## Skill / tool design

23 tools across five domains. Tools are thin (validation + formatting); services enforce invariants.

| Domain | Tools | Responsibility |
|--------|-------|----------------|
| **Inventory** | `add_product`, `receive_stock`, `search_products`, `list_products`, `adjust_stock`, `low_stock_report` | Catalog, stock-in, queries, reorder alerts |
| **Billing** | `start_bill`, `add_bill_line`, `update_bill_line`, `remove_bill_line`, `show_draft_bill`, `finalize_bill`, `create_bill`, `get_bill_pdf`, `cancel_bill` | Multi-turn and one-shot bills, GST lines, PDF invoices |
| **Khata** | `sell_on_khata`, `add_khata_entry`, `get_khata_balance`, `list_outstanding_khata` | Credit sales (stock + bill + ledger), repayments, balances |
| **Reports** | `close_day`, `sales_report` | Daily close summary; PPTX deck with charts |
| **Preferences** | `set_preference`, `get_preferences` | Shop name, GSTIN, default payment/atta — durable across `/new` |

**Composition patterns the agent uses**

- **Multi-turn bill:** `start_bill` → `add_bill_line` (repeat) → `update_bill_line` / `remove_bill_line` → `finalize_bill`.
- **Simple sale:** `create_bill` in one shot.
- **Product on credit:** `sell_on_khata` (not plain `add_khata_entry`, which is for repayments or arbitrary adjustments).
- **Artifacts:** `finalize_bill` / `create_bill` auto-send PDF; `sales_report` sends PPTX.

Seeded catalog: Aashirvaad Atta, Tata Salt, Amul Butter, Fortune Oil, Maggi, Parle-G, Surf Excel, loose sugar/rice/dal — with HSN codes and GST slabs (0 / 5 / 12 / 18%).

## Hard parts — how we solved them

| Challenge | Solution |
|-----------|----------|
| **Grounding** | Prices, GST slabs, and stock come only from SQLite via tools. Missing SKUs return errors; the prompt forbids inventing catalog data. |
| **Oversell guard** | `finalizeDraft()` checks `product.stock >= quantity` inside a transaction before deducting. Billing 10 when 6 remain is refused at the tool layer. |
| **GST correctness** | Per-line slab in `resolveLine()` → `computeGst()` splits CGST/SGST for intra-state supply; odd-paise rounding handled so halves sum exactly. HSN and tax breakup appear on the PDF invoice. |
| **Multi-turn bills** | One draft bill per `chat_id`. Edits touch the draft only; stock decrements on `finalize_bill`, not on `add_bill_line`. |
| **Idempotency** | `processed_updates` dedupes Telegram `update_id` redelivery. `finalize_key` (unique per bill) makes finalize idempotent — a retried finalize returns the existing bill without double stock deduction. |
| **Concurrency** | SQLite WAL mode + `withTransaction()` wraps stock checks, deductions, and khata updates atomically. |
| **Guardrails** | Below-cost sales refused in `resolveLine()`. `adjust_stock` cannot drive quantity below zero. Bill cancel restocks items and reverses khata credit. |
| **PDF invoices** | `generateInvoicePdf()` (pdfkit) — shop header, HSN per line, CGST/SGST columns, tax summary, payment mode. |
| **PPTX deck** | `generateSalesPpt()` (pptxgenjs) — KPI tiles, payment-mode bar chart, top-products pie chart and table from real bill data. |
| **Memory** | Conversation in `agent_sessions` (cleared by `/new`). Preferences in `preferences` table — injected into the system prompt on every run, independent of chat context. |

Persistence: SQLite at `DATABASE_PATH` (production: `/data/database.sqlite` on a mounted volume). Generated PDFs/PPTX at `OUTPUT_DIR`.
