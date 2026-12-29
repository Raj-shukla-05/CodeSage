# 0024: Reviews search for names a pull request takes away; no review agent for now

**Status:** accepted (2026-12-29)

**Decision:**
- When a pull request removes a name or key (an event, setting, status, database column, function), CodeSage searches the whole repository for it by exact spelling and shows the AI where it is still used. The same for a changed method that is called on an object of unknown class.
- Settings, SQL and other text files count too, not only JavaScript, TypeScript and Python.
- Names in more than 4 other files are left out, as are plain words, calls to other functions and tests. At most 8 places and 5,000 characters, on top of the related code of ADR 0021.
- The AI gets a separate instruction to check first whether it is the same thing. It is only sent when something was found.
- No LangGraph review agent (F3) for now.

**Why:**
- 10 test pull requests whose bug can only be seen in a file that imports don't lead to: 0 caught before, 7 with the search (practice 5 of 6, kept aside 2 of 4). No comment on 7 clean ones.
- It costs no extra AI request and under a second.
- The rule was set beforehand: an agent only if 4 or more of the 10 were still missed. Only 3 were. An agent would add up to 3 requests to every review for those.
- In this repository's own history the search finds something in 4 of 47 commits, so most prompts stay the same.

**Consequences:**
- Still missed: code that breaks a habit of the rest of the repository (showing deleted rows), limits kept in two places with nothing in common (nginx), and common words such as `total`.
- The test pull requests are ours, and few. The real catch rate is unknown.
- A deleted file is not searched for yet.
- Look at an agent again when real pull requests show bugs that this search can't reach.
