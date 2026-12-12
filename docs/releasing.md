# Releasing

Releases are built and published by the **Release** workflow. Nothing has to be built or uploaded by hand.

## Publish a release

1. Merge what goes into the release to `master`.
2. Open **Actions → Release → Run workflow** on `master`.
3. Enter the version, like `0.2.1`, and run it.

The workflow then:

1. Checks the version: it must look like `0.2.1`, its tag must not exist yet, and it must be higher than the latest release. A lower or equal version is refused, because installed apps only offer an update when the release is newer than what they run.
2. Runs the same lint, typecheck and tests as CI, on Linux and Windows.
3. Builds the server and the Windows installer with that version, and starts both once.
4. Creates the `v0.2.1` release on the commit it built, with notes generated from the pull requests merged since the last release, and attaches `sc-gate-dl-Setup-0.2.1.exe` with `latest.yml` and the installer's `.blockmap`.

Installed apps read `latest.yml` from the newest release, download the installer in the background, and install it when they restart. The notes are what Settings → Updates shows as *What's new*, so write them for people using the app.

If any step fails, no release or tag is created: fix it and run the workflow again with the same version.

Tick **draft** to create the release as a draft, edit its notes, then publish it on GitHub. The installer is already attached, so publishing it does not build again. Installed apps do not see a draft until it is published.

## Release notes

The notes group pull requests by label: `enhancement` under New, `bug` under Fixed, `documentation` under Docs, `dependencies` under Dependencies, and everything else under Other changes. A pull request labelled `ignore-for-release` is left out. The groups are set in [`.github/release.yml`](../.github/release.yml).

## Other runs

- **Run workflow with no version** builds and tests the installer and keeps it as the run's artifact, without a release.
- **A release published by hand** on GitHub gets the installer built from its tag and attached.
- **A pull request** that touches the app, its build or the installer runs the **Package** workflow, which builds the installer and starts it once.
