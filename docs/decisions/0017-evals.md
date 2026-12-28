# 0017: Evals run the real review job on made-up pull requests

**Status:** accepted (2026-12-28)

**Decision:**
- `pnpm eval` runs `processPullRequest` in preview mode with GitHub and the database faked, on the test pull requests in `apps/worker/evals/cases`.
- One model per run (Gemini today), no fallback and no second opinion, so a score belongs to one model.
- A bug counts as caught only when a posted comment is in the right place **and** about the right thing. Other comments are listed for a person to judge.
- A call that failed is "not measured", never "missed".
- Counted apart from the catch rate: known gaps (things CodeSage can't see yet) and small problems in code that was already reviewed.
- Test code is made up, so it may go to free plans.

**Why:** Scoring what would be posted covers the prompt, the model and our filter together. An earlier comparison matched on line numbers only and credited a model with a bug it hadn't described.

**Consequences:**
- Answers are saved locally (`evals/.answers`, not in git) under everything that was sent. A filter change is measured for free; a prompt change asks again. `--fresh` ignores them.
- `evals/baseline/main.json` (Gemini alone) and `second-reviewer.json` hold the scores to beat and the answers behind them. They are replaced on purpose only, with `--save-baseline`. Provider details such as cookies and request ids are left out.
- `holdout-*` pull requests are left out while a prompt is tuned (`--tune`) and scored once at the end. Better on the known ones but not on these means the prompt was fitted to the test. Once looked at and used, write new ones.
- With 31 pull requests and 30 bugs, one bug moves the catch rate by 3 points: only large differences mean something.
- CI runs `pnpm eval:check`: it repeats the reviews from the stored answers, without AI requests or keys. It fails on fewer bugs caught, more unexpected comments or more old minor problems posted, and when something the AI is sent, or the default model, changed and wasn't measured again. It can't notice a provider changing a model, or a model set in `.env`.
- No AI judge.
