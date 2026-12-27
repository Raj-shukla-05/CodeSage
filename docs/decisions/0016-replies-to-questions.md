# 0016 — `/codesage` answers questions, and does nothing else

**Status:** accepted (2026-12-27); adds an exception to 0013

**Decision:**
- People ask with `/codesage <question>` in a pull request comment. Not `@codesage`: that name belongs to a real GitHub user.
- Answers are a separate switch per repository, **off by default**, for owners and admins. They are posted without approval, also in preview mode: switching them on is the approval.
- Only people who can push to the repository get an answer. GitHub is asked every time. Bots and edited comments are ignored.
- Limits: 5 questions a minute per person, 30 answers a day per repository.
- The AI gets no tools and sees only that pull request. Its answer is cleaned: no mentions, links, images, HTML, hidden markers, bot commands or one-click suggestions.

**Why:** Comments can carry instructions for the AI. With no tools and cleaned text, the worst outcome is a wrong sentence.

**Consequences:**
- There are no commands (re-review, resolve, change settings). A command would have to be matched by code, never decided by the AI.
- Every answer is logged in `ai_call` with task `chat`.
