# CLAUDE.md

@AGENTS.md

## Claude-specific

- **Session memory:** `CLAUDE.local.md` (git-ignored, loaded automatically) says where we left off. Read it first; rewrite its state sections at the end of every task and whenever the user says "stop here".
- The user does not use slash commands: run the end-of-task routine from AGENTS.md on your own.
- Personal preferences live in Claude's auto-memory (`MEMORY.md`); project facts belong in these files, not in memory.
- History or reasons behind past choices → `docs/internal/worklog.md` and `docs/decisions/`. Read them only when needed.
