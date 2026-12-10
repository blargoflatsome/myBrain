# Progress

Current state only. Update at the end of every session; move merged work to [docs/PROGRESS_ARCHIVE.md](docs/PROGRESS_ARCHIVE.md). Build order: [SPEC §11](docs/SPEC.md#11-suggested-build-order).

## Next step
- Try the TV launcher on the TV (`tv-launcher/README.md`): the frame isn't refused, pairing survives a restart, the night screen stays on overnight, a phone reads the QR code, the dashboard fits one screen (needs a page of at least 1800×1000) and the calendar stretches to the bottom. Nothing else is planned (SPEC §10; dropped ideas in DECISIONS 2026-11-25).

## Open
- **Hand setup to confirm done:** `app_owner` set on dev and prod; `VITE_CLAUDE_CLIENT_ID` on Netlify (prod's id for production, dev's for Deploy Previews); Supabase Auth › OAuth Server on prod (path `/oauth/consent`, dynamic registration off, asymmetric JWT keys) with Claude registered (public client, redirect `https://claude.ai/api/mcp/auth_callback`).
- **Questions:** which fields `update_item` changes (DECISIONS 2026-12-02); whether friends can use the TV app (SPEC §12).
- **Ideas from the connector architecture review:** tasks and other kinds through change modules, one lookup for names (two open tasks of one name pick one at random), one definition per tool.
- **Watch:** `celebrations.spec.ts` (back to the Routines page) failed once in a full run and passed alone.

## Rules without a test yet
- Web Push delivery end to end: checked by hand after deploy (SQL checks cover who is due and what is recorded).
