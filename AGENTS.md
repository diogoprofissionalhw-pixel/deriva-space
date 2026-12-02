<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

# DERIVA (project rules)

- The game lives in `src/game/` as framework-free TypeScript + Three.js; do not convert it to React — the game loop owns rendering, input and HUD every frame.
- `src/routes/index.tsx` only mounts it: `src/game/main` is dynamic-imported in `useEffect` because Three.js and the game touch `window`/`document` and must never run during SSR.
- Game CSS stays in `src/game/ui/style.css` (imported by `src/game/main.ts`); do not move it into Tailwind.
- 3D models and the opening video are Lovable Assets pointers in `src/assets/*.asset.json`; keep binaries out of the repo.
- Co-op uses Lovable Cloud Realtime broadcast: the route sets `window.DERIVA_SUPABASE` to the Cloud client before starting the game (no tables needed). The old WebSocket relay was dropped since the app has no long-running server.
- Game saves and character look stay in browser localStorage by design (no accounts in the game).
- tsconfig relaxes noUncheckedIndexedAccess, noPropertyAccessFromIndexSignature, exactOptionalPropertyTypes and noImplicitOverride: the imported game code was written under plain `strict`.
