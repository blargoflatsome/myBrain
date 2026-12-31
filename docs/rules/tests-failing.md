# When a test fails or flakes

Adds to [tests.md](tests.md). Treat a failure as a bug report: every "flake" looked into so far was a real bug, often a race the full run's load exposes. Guessing and rerunning the full suite once cost 75 minutes; logging finds causes in minutes.

1. **Loop just that test** on one device, `--repeat-each=20`, and note how often it fails. Full suite only at the end.
2. **Compare with main:** stash or commit, switch, run the same loop, switch back. Use the same checkout, not a worktree.
3. **Log before changing code:** the state in question (what a list holds and when it arrived, which element has focus, whether an event was `defaultPrevented`). Change code only once the log shows the cause.
4. **Make the test hit the cause every run:** red before the fix, green after, then 40 repeats.
5. **Clean up:** undo each experiment before the next; remove debug logs and temporary tests. A comment names a cause only after a log proved it.

Common causes:
- A click handler reads a live list that hasn't arrived yet; read the row at that moment instead.
- A library cancels a key or event before the window hears it.
- A fixed wait in a test; wait for the result instead.
