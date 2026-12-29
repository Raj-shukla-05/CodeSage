# 0021: Reviews see related code from unchanged files, found by following imports

**Status:** accepted (2026-12-29)

**Decision:**
- A pull request review also shows the AI code from files the pull request does not change: who uses what it changes, and how the things its new lines use are written. At most 12,000 characters (about 3,000 tokens).
- The places are found with a code graph (Tree-sitter, imports, exports), not with similarity search. Names we can't trace through imports are left out.
- Nothing is stored. The repository is downloaded at the reviewed commit, read in memory in a separate thread without our keys, and thrown away. Secrets in what is shown are hidden first.
- Public repositories only for now; GitHub is asked each time.
- Comments still go on changed lines only.
- The extra text is added to the message only when there is related code. The main instructions stay as they are.

**Why:**
- "Who calls this?" has an exact answer. A search by similarity can only guess, and needs an index that goes out of date.
- On 10 new test pull requests, whose bugs can only be seen together with an unchanged file, Gemini caught 7 of 7 with related code and 0 of 7 without, with no unexpected comments either way. The bar set beforehand was 4 more bugs and at most 1 more unexpected comment.
- Reviews without related code send the same text as before, so the older scores stay valid without asking an AI again.

**Consequences:**
- JavaScript, TypeScript and Python only.
- Not covered: deleted functions that are still used (there is no added line to comment on), unchanged parts of changed files, methods called on objects whose class the file doesn't import.
- The quality gate can't check what a comment says about another file. The clean test pull requests watch for this.
- Repositories over 30 MB packed, 200 MB unpacked or 8,000 code files get a normal review, and the notes say so.
- Prompts are longer, so Groq's free plan (8K tokens a minute) skips the second reviewer more often.
- Private repositories need a new decision once Gemini is on the paid plan.
- Stored index, chat with the repository and a review agent are separate decisions; Qdrant or pgvector is still open.
