# kotoburst: project rules

- **Commits:** every commit is a meaningful unit, and its subject line reads well in `git log --oneline` (Conventional Commits style, imperative, under ~70 characters). Keep bodies out unless the *why* is non-obvious, and then keep them to a couple of lines. No file lists, no changelog-style bodies. The attribution trailer line stays.
- **Layering:** `src/core/**` must not import Svelte or touch `document`/`window`.
- **Tests first:** every behaviour change starts with a failing test.
- **No publishing:** never deploy or push anywhere without the owner saying so.
