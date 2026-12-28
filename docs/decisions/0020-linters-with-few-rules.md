# 0020: Linters with a few rules of our own choice, no Semgrep

**Status:** accepted (2026-12-29)

**Decision:**
- Pull request reviews check changed Python files with Ruff and JS/TS files with ESLint, using about ten rules for real bugs: names never imported or defined (Python), shell commands put together from variables, `eval`, unsafe YAML loading, switched-off certificate checks, hooks not called on every render, missing hook dependencies.
- The whole file is read, but only lines the pull request adds are reported. Files in tests and docs get no security hits.
- They run in the worker, in a thread without our keys that is stopped after 30 seconds, at the same time as the AI. Secrets are hidden first. Code stays on our machine, so private repositories are included.
- The repository's own linter settings are never used: they can contain code. Comments that switch a rule off for a line do count.
- When the AI and a linter report the same problem, the linter's comment stays: it is worded the same every time, so later pushes don't repeat it.
- No Semgrep or Opengrep for now.

**Why:**
- Semgrep's rules may not be used in a competing product or SaaS. The rules of the free fork Opengrep have a clause against selling and are archived. With rules of our own, Semgrep would add a 160 MB program and little else.
- Ruff runs as WebAssembly and ESLint as plain JavaScript, so Smart App Control on Windows doesn't block them.
- Most linter rules are noise: one ESLint security rule gave 100 warnings in 530 files. Every rule here was tried on real code first. Unsafe `pickle` loading was left out: 30 hits, nearly all fine.

**Consequences:**
- Finds the missing import that the AI can't see when the top of the file isn't in the diff.
- An import that a pull request removes, while the lines using it stay the same, is not reported: those lines aren't new.
- A linter's comment has no one-click fix, even when the AI's comment about the same problem had one.
- Undefined names are skipped in Python files that create names while running (`globals()`, `exec`).
- Not covered: Go, undefined names in JS/TS, pasted code.
- Ruff's WebAssembly version is marked experimental: its version is pinned, and the tests must pass before it is updated.
- A new rule needs a run on real code and a test before it goes into `lintRules.ts`.
