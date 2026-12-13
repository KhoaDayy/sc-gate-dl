# Contributing to sc-gate-dl

Thanks for helping. Bug reports, fixes for gates that stopped working, and improvements to the app are all welcome.

This project is a fork of [D3SOX/sc-gate-dl](https://github.com/D3SOX/sc-gate-dl). If a fix is about how a gate site is handled and not about the desktop app, consider sending it to the original project as well, so both get it.

## Before you start

- **Bugs:** [open an issue](https://github.com/KhoaDayy/sc-gate-dl/issues/new/choose) with the bug form. Say which way you use sc-gate-dl (desktop app, CLI, Web UI or userscript), its version, and the SoundCloud link that fails.
- **Bigger changes:** open an issue first to talk about it, so your work fits where the project is going.
- **Security problems:** do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Set up

You need [Bun](https://bun.sh), [ffmpeg](https://ffmpeg.org) and [yt-dlp](https://github.com/yt-dlp/yt-dlp). [Installation](docs/installation.md) covers accounts and the `.env` file.

```sh
git clone https://github.com/KhoaDayy/sc-gate-dl
cd sc-gate-dl
bun install
bun run app       # the desktop app, from source
bun run webui     # the Web UI with live reload
bun start <link>  # the CLI
```

The Windows app's window lives in [`electron/`](electron), a separate npm project: `cd electron && npm ci && npm start` opens it against the source checkout.

## Checks

Run these before you open a pull request. CI runs the same on Linux and Windows.

```sh
bun run lint       # Biome: formatting and lint
bun run typecheck  # TypeScript, the server and the Web UI
bun run test       # unit tests
```

`bunx biome check --write .` fixes formatting. Tests that drive a real browser (`*.browser.test.ts`) or hit live sites (`*.live.test.ts`) are not part of `bun run test`; run them by name when you change that code.

## Style

- Formatting is Biome's: tabs, single quotes in TypeScript. Do not add another formatter.
- Keep the user's data private: no tokens, cookies or proxies in logs, API answers or the UI. Desktop routes stay behind `SC_GATE_DL_DESKTOP=1` and loopback.
- Interface text is plain and specific, without exclamation marks. [docs/desktop.md](docs/desktop.md) describes the app's look and motion.
- Add or update tests with the change, and update the docs when behavior changes.

## Pull requests

1. Branch from `master` and keep a pull request to one change.
2. Fill in the template: what changed, why, and how you checked it. For a change you can see, add a screenshot or a short recording.
3. The title becomes a line in the release notes, so write it for people using the app: "Line up History", not "fix css".
4. A maintainer labels it `bug`, `enhancement` or `documentation`, which puts it under Fixed, New or Docs in the release notes. `ignore-for-release` leaves it out.

## Releases

Maintainers publish releases from **Actions → Release**; [docs/releasing.md](docs/releasing.md) explains how. The notes of each release are on the [releases page](https://github.com/KhoaDayy/sc-gate-dl/releases) and in the app under Settings → Updates.

## License

By contributing, you agree that your contributions are licensed under the [GNU AGPL v3.0 or later](LICENSE), like the rest of the project.
