## Summary
Describe what changed and why.

## Checks
- [ ] `npm run test`
- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `cargo test --manifest-path src-tauri/Cargo.toml`
- [ ] `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`
- [ ] `Push-Location asr; uv run --group dev pytest tests; Pop-Location`
- [ ] No comments added in source files (Rust, TypeScript, CSS, Python, PowerShell, NSIS, YAML)
- [ ] UI changes use design tokens only and were verified at 1280×800 and 1100×720
