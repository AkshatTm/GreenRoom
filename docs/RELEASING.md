Step-by-step release process: version bumps, installer build, checksums, offline smoke test, and GitHub Release publishing.

# Releasing Green Room

## 1. Version bump checklist

Confirm the exact semantic version (for example `4.0.0`) matches across every file:
- `package.json` (`"version"`)
- `src-tauri/Cargo.toml` (`version`)
- `src-tauri/tauri.conf.json` (`"version"`)
- `asr/pyproject.toml` (`version`)
- `src-tauri/installer.nsi` (`DisplayVersion`)
- `scripts/build-installer.ps1` (`GreenRoom_<ver>_x64-setup.exe` and `SHA256SUMS.txt`)
- `README.md` and `docs/TROUBLESHOOTING.md` (installer file name)
- `CHANGELOG.md` (new version heading with date)

## 2. Run all verification checks

```powershell
npm run test
npm run typecheck
npm run lint
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
Push-Location asr; uv run --group dev pytest tests; Pop-Location
cargo llvm-cov --manifest-path src-tauri/Cargo.toml --show-missing-lines
```

## 3. Build the Windows installer and checksums

```powershell
npm run build:installer
```

`scripts/build-installer.ps1` runs:
1. `scripts/fetch-sidecars.ps1` (verifies SHA-256 hashes of `ffmpeg` 9.1 and `uv` 0.12.7).
2. `npm run build` (bundles `dist/`).
3. `cargo build --release --features tauri/custom-protocol --manifest-path src-tauri/Cargo.toml` (embeds `dist/` inside `greenroom.exe`).
4. `makensis.exe` on `src-tauri/installer.nsi` to create `dist/release/GreenRoom_<ver>_x64-setup.exe`.
5. Computes SHA-256 and writes `dist/release/SHA256SUMS.txt`.

## 4. Local no-dev-server smoke test

Before tagging:
1. Confirm nothing is listening on port `1420` (`Get-NetTCPConnection -LocalPort 1420 -ErrorAction SilentlyContinue`).
2. Run `dist/release/GreenRoom_<ver>_x64-setup.exe` and install to `%LOCALAPPDATA%\GreenRoom`.
3. Launch Green Room from the Start menu or `%LOCALAPPDATA%\GreenRoom\GreenRoom.exe`.
4. Confirm the embedded UI loads cleanly (not a blank screen or connection error), verify Settings → About displays the new version, and confirm camera preview works.

## 5. Tag and publish GitHub Release

Wait for the GitHub Actions CI run on `main` to go green, then tag and publish:

```powershell
git tag -a v4.0.0 -m "Release v4.0.0"
git push origin v4.0.0
gh release create v4.0.0 `
  dist/release/GreenRoom_4.0.0_x64-setup.exe `
  dist/release/SHA256SUMS.txt `
  --title "Green Room v4.0.0" `
  --notes-file release-notes.md
```

## 6. Deploy the website

The browser edition is a static build: `npm run build:web` writes `dist/`, and `vercel.json` holds the build command, the single-page rewrite and the security headers. Build and check it before you deploy, and test one real recording on the live URL afterwards. Details are in [WEB.md](WEB.md).

`npm run build:web` and `npm run build:installer` both write to `dist/`, so run them one after the other.
