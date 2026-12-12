import { dirname, resolve } from 'node:path';

/** Set by `bun run build:app` (tools/buildApp.ts) with `--define`. */
declare const SC_GATE_DL_BUILD_COMMIT: string | undefined;

/**
 * True inside the packaged app (`sc-gate-dl.exe`), where the source lives in
 * Bun's embedded file system rather than on disk.
 */
export function isPackaged(dir = import.meta.dir): boolean {
	return dir.includes('$bunfs') || dir.includes('~BUN');
}

export const PACKAGED = isPackaged();

/**
 * The folder the app works from: the checkout when run from source, the
 * folder holding the executable when packaged (`.env`, `webui/dist` and the
 * browser profile live next to it).
 */
export const APP_ROOT = PACKAGED
	? dirname(process.execPath)
	: resolve(import.meta.dir, '..');

/**
 * Where the app keeps what it writes (`.env`, browser-data, logins, the crash
 * report). The installed app sets `SC_GATE_DL_DATA_DIR` to a folder under
 * AppData, since its install folder is not the user's to write; otherwise it
 * is `APP_ROOT`.
 */
export function dataDir(
	env: Record<string, string | undefined> = process.env,
	root: string = APP_ROOT,
): string {
	const dir = env.SC_GATE_DL_DATA_DIR?.trim();
	return dir ? resolve(dir) : root;
}

/** The commit the packaged app was built from; null when run from source. */
export const BUILD_COMMIT: string | null =
	typeof SC_GATE_DL_BUILD_COMMIT === 'string' ? SC_GATE_DL_BUILD_COMMIT : null;

/** Set by `bun run build:app` from `SC_GATE_DL_VERSION`, the release tag. */
declare const SC_GATE_DL_BUILD_VERSION: string | undefined;

/** The release the packaged app was built for, such as v0.1.1; else null. */
export const BUILD_VERSION: string | null =
	typeof SC_GATE_DL_BUILD_VERSION === 'string' && SC_GATE_DL_BUILD_VERSION
		? SC_GATE_DL_BUILD_VERSION
		: null;
