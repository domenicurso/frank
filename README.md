# Frank Botello

**Frank Botello** is a Discord bot with AI chat capabilities, moderation tools, and community management features.

## 🚀 Getting Started

### Prerequisites

- [Bun](https://bun.sh/) runtime (v1.0+)
- Discord Bot Token
- OpenRouter API Key (for AI features)

### Installation

1. **Clone the repository**

   ```bash
   gh repo clone domenicurso/frank
   cd frank
   ```

2. **Install dependencies**

   ```bash
   bun install
   ```

3. **Environment Setup**

   Create a `.env` file in the root directory:

   ```env
   DISCORD_TOKEN =
   OPENROUTER_API_KEY =
   FRANK_CHARACTER_MODEL = x-ai/grok-4.3
   FRANK_PROCESSOR_MODEL = openai/gpt-5.4-mini
   FRANK_DEBUG = false
   ```

4. **Deploy Commands**

   ```bash
   # Synchronize global commands and remove duplicate server registrations
   bun run deploy
   ```

5. **Start the Bot**
   ```bash
   # Runs the bot
   bun run start
   ```

## Configuration

Open `/frank` for a private Components V2 panel. Server managers can change conversation behavior, ambient cooldown, channel rules, timed ignores, follow-ups, and live diagnostics under the Debug tab. Traces can go to the conversation channel or a selected channel, with separate toggles for tool calls/results, raw output, model inputs, and decisions. Long payloads include a JSON attachment; credentials and image bytes are removed, and diagnostic messages are excluded from conversation context. Other members see only their own reminder notification preference. `/memory` opens a separate private memory browser for server managers. Choose a person or Frank, inspect their profile, browse active or forgotten entries, and add, correct, pin, unpin, forget, or restore memories. The Names control saves a preferred name and aliases against the Discord account, independently of profile summaries. Edits and profile refreshes commit together; every control rechecks the panel owner and Manage Server permission.

Commands synchronize automatically on startup. `bun run deploy` runs the same synchronization manually; the global registry is canonical, so old overlapping server commands are removed instead of being registered twice.

## Source layout

- `src/conversation/` ingests Discord activity, maintains chat context, and decides whether Frank should respond.
- `src/character/` builds model inputs and turns generated text or actions into a response plan.
- `src/delivery/` sends responses with typing pauses and interruption checks.
- `src/scheduling/` owns durable queue leases, conversation lanes, and turn execution.
- `src/memory/` extracts and retrieves participant profiles and Frank's own remembered views.
- `src/media/` prepares images and retrieves GIFs shared in the server.
- `src/initiative/` plans grounded follow-ups and enforces notification and timing limits.
- `src/configuration/` owns settings, ignores, and the private settings panel.
- `src/database/` owns database initialization and persisted events, runtime state, and memory records.
- `src/diagnostics/` owns persisted trace settings, redaction, and bounded Discord trace delivery.
- `src/runtime/` owns Discord command registration, error boundaries, model access, console diagnostics, and shutdown.
- `src/events/` and `src/commands/` are Discord entry points; `tests/` mirrors the source domains and keeps shared fixtures in `tests/fixtures/`.

Activity enters through Discord events, is saved, and becomes queued work in a lane for each person. Direct mentions and replies settle for a randomized 4–10 seconds; ambient messages settle for 10–20 seconds, with new messages from the same person restarting the wait. Ambient continuation eligibility lasts three minutes after Frank speaks, while the same speaker can continue an uninterrupted exchange for fifteen minutes. Obvious acknowledgements and replies to other people skip classification; classifier failures stay quiet, and unfinished turns wait for new messages instead of being assessed twice. A response snapshot marks that lane's sender and messages as the current turn; other speakers remain background. Only focus images and their reply parents are downloaded for vision. Generation runs sequentially, and delivery checks the latest room state before attaching a Discord reply to the original anchor when another person has spoken. New messages from the same person can replace their unfinished turn. The writer uses a separate persistent transcript rather than the scheduler’s bounded message window. Human messages and Frank’s actual sends are archived with IDs, timestamps, and reply relationships. At an estimated 12,000 total input tokens, older exchanges are checkpointed while recent conversation, queued concerns, checkpointed open threads, and their reply parents stay verbatim within the input budget. Ordinary history is capped at 48 messages; required pending exchanges take precedence. The estimate reserves room for instructions, tool schemas, dynamic memory, and current visuals; actual input and cached-token usage appear in debug traces. Compaction never deletes the archive, and `recall_conversation` searches original messages in the current channel. Edits and deletions invalidate affected checkpoints, and revision checks reject summaries built from stale data. Compaction processes at most about 12,000 estimated transcript tokens per request, with a separate 16,000-token input budget including the prior checkpoint and instructions. Backlogs drain incrementally, at most once per channel per minute after success. A persisted 15-minute reservation prevents failures, cancellations, and restarts from repeatedly billing the same compaction. If summarization fails, Frank receives a bounded recent context with an explicit gap while the archive remains intact for retrieval and retry. Compact summaries leave output room for both model reasoning and complete JSON. Only messages captured since this feature starts, plus messages supplied by the existing runtime snapshots, are available; it does not crawl the server’s entire Discord history. Transcript entries include Eastern timestamps and readable speakers; source IDs are reserved for checkpointing and current action targets; a queued turn explicitly identifies Frank replies sent after its sender spoke. Attention assessment excludes those later messages when deciding whom the original message addressed.

Background memory learning stores pending message versions in a durable inbox and runs after 20 arrivals or five minutes from the oldest pending arrival. Batches drain oldest first, including messages beyond the runtime window; unchanged processed versions are not analyzed again. Only messages captured into the inbox are eligible; refreshes and initiative delivery never backfill the runtime window. Edits arriving during learning stay pending, and deleted messages cannot be restored by stale runtime snapshots. Human and self-memory run in the same batch, which completes only after both learners succeed. Manual memory edits still apply immediately. A bounded three-step agent can inspect a person's stored evidence and propose grounded additions, corrections, or retirements, including facts about mentioned people. Every change cites human messages; pinned and forgotten topics resist automated overwrites. Profiles are rebuilt from evidence without a second model call, and retrieval includes mentioned people and temporary events. Frank's own sent statements feed separate self-memory learning. A compact people directory stays in context, including names of members absent from recent chat. Unambiguous saved aliases can ground third-person memories; new aliases require a cited introduction or explicit account/name link. Manually removed aliases stay blocked against relearning from old chat. The writer can call `recall_memory` for older evidence, using bounded keyword search ranked by relevance, pins, and recency; this is not semantic vector search. These are retrospective learners; images are not interpreted again for memory extraction.

The initiative worker assesses each new quiet conversation once. It can plan a social thought or callback five to sixty minutes ahead, or a future-event follow-up thirty minutes to one day ahead. At delivery, the writer checks whether the plan still fits the current room. Ordinary new chat does not automatically delete a plan, but active conversations, typing, quiet hours, ignores, and attempt limits still prevent interruption. Social initiatives never ping; requested reminders require an explicit notification request. Queue leases, memory checkpoints, and channel state persist across restarts; model and Discord failures are contained at job and interaction boundaries.

Add behavior in its owning domain and keep its tests under the matching `tests/` directory. Runtime contracts live beside the domain that owns them; shared model access and persistence stay behind their existing boundaries.

Requests keep instructions and tool definitions stable, then place the conversation checkpoint and chronological transcript before the changing clock, memory, GIF choices, and current visuals. A per-channel OpenRouter session ID encourages provider affinity; cache hits and discounts remain provider-dependent.

For a local run with persistent SQLite storage, set `FRANK_DB_PATH` to the database file and leave `DATABASE_URL` empty. Stop the hosted bot first so two processes do not handle the same Discord activity. `FRANK_DEBUG` controls console diagnostics; the Debug tab controls Discord traces independently.

## Checks

```bash
bun run typecheck
bun run test
bun run test:memory
```

---

_Built with ❤️ using Bun, TypeScript, and Discord.js_
