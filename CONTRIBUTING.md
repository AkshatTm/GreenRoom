How to contribute changes, commit conventions, required checks, and bug reporting guidelines for Green Room.

# Contributing to Green Room

## Branching and commits

- Branch from `main` using descriptive branch names (for example, `feat/topic-filter` or `fix/review-seek`).
- Follow [Conventional Commits](https://www.conventionalcommits.org/):
  - `feat(scope): ...` for new features
  - `fix(scope): ...` for bug fixes
  - `docs(scope): ...` for documentation
  - `test(scope): ...` for tests
  - `chore(scope): ...` for tooling and releases

## Code standards

Read [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) before opening a pull request. Key project rules:

- **No comments in source files** (Rust, TypeScript, CSS, Python, PowerShell, NSIS, YAML). Keep names clear and functions small; put documentation in Markdown under `docs/`.
- **Rubric and thresholds live in `config/`** — never hardcode rubric text, anchors, techniques, or band numbers in code.
- **Design tokens only** — use `src/design/tokens.css` variables via Tailwind `@theme` classes; no raw hex colours or default Tailwind palettes in UI components. Add every new UI primitive to `/gallery`.
- **Browser capture APIs** (`getUserMedia`, `MediaRecorder`, `enumerateDevices`) only in `src/api/web*`, never in screens or components.
- **Never edit released SQLite migrations** (`MIGRATION_1_SQL` or `MIGRATION_2_SQL`). Add a new migration for schema changes.
- **Pin every new dependency** to an exact version.

## Required checks before opening a PR

Run all checks locally and ensure every command passes cleanly:

```powershell
npm run test
npm run typecheck
npm run lint
npm run build:web
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
Push-Location asr; uv run --group dev pytest tests; Pop-Location
```

If you touch `src-tauri/src/metrics/` or `src-tauri/src/scoring/`, also verify line coverage:

```powershell
cargo llvm-cov --manifest-path src-tauri/Cargo.toml --show-missing-lines
```

## Reporting bugs and requesting features

Use the issue templates under `.github/ISSUE_TEMPLATE/`:

- Include your Windows 11 build, GPU/driver version (`nvidia-smi`), Green Room version, and relevant excerpts from `%APPDATA%\com.akshattomar.greenroom\logs\app.log` and `asr.log`.
