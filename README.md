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

Open `/frank` for a private Components V2 panel. Server managers can change conversation behavior, ambient cooldown, channel rules, timed ignores, and follow-ups. Other members see only their own reminder notification preference. `/memory` opens a separate private memory browser for server managers. Choose a person or Frank, inspect their profile, browse active or forgotten entries, and add, correct, pin, unpin, forget, or restore memories. Edits and profile refreshes commit together; every control rechecks the panel owner and Manage Server permission.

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
- `src/runtime/` owns Discord command registration, error boundaries, model access, diagnostics, and shutdown.
- `src/events/` and `src/commands/` are Discord entry points; `tests/` mirrors the source domains and keeps shared fixtures in `tests/fixtures/`.

Activity enters through Discord events, is saved, and becomes queued turn work. The worker builds a snapshot with relevant memories, asks the character model for a response, and hands it to delivery. New activity can invalidate unfinished delivery. Actual sent messages feed background memory learning. Queue leases and channel state persist across restarts; model and Discord failures are contained at the job and interaction boundaries.

Add behavior in its owning domain and keep its tests under the matching `tests/` directory. Runtime contracts live beside the domain that owns them; shared model access and persistence stay behind their existing boundaries.

## Checks

```bash
bun run typecheck
bun run test
bun run test:memory
```

---

_Built with ❤️ using Bun, TypeScript, and Discord.js_
