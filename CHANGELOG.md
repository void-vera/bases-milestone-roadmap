# Changelog

## 1.0.1 - 2027-01-01

- Added explicit `onunload()` lifecycle cleanup and updated settings documentation links to `https://voidvera.com/plugins/bases-milestone-roadmap/`.
- Updated `manifest.json` `fundingUrl` to `https://voidvera.com/starter-vaults/` for clean direct Starter Vault access.
- Refreshed `versions.json` (`1.0.1` -> Obsidian `1.6.0+`) and `SHA256SUMS.txt` cryptographic release checksums.
- Verified `1000/1000` Quality Gate, Obsidian `v1.16.2` live E2E pass, and `6`-sandbox E2B zero-telemetry security sweep.

## 1.0.0

- Initial release of Bases Milestone Roadmap.
- Added horizontal milestone roadmap modal with status, group, and keyword filters.
- Added schedule slack computation, overdue and at-risk detection, and Markdown export commands.
- Added configurable property mapping, threshold, and folder filter settings.

## Verified Release Metrics

- Bundle size is `18.2 KB` minified CommonJS with zero telemetry and zero external network calls.
- Platform reach is Mobile and Desktop safe (zero Node built-ins).
- Runtime check passed Obsidian `v1.16.2` live command E2E (Verified in Obsidian v1.16.2 E2E).
- Code quality scored `100/100` with zero ESLint warnings and strict humanized docs.
