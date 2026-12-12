import { existsSync, statSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { apiPortFromEnv } from './apiPort';
import { APP_ROOT, dataDir, PACKAGED } from './appPaths';
import { writeCrashReportOnce } from './crashReport';
import { libraryDirFromEnv } from './libraryDestination';
import { readHeadCommit } from './updateCheck';
import { createWebuiHandler } from './webuiServer';

/**
 * `bun run app`: the Web UI in its own window, like a desktop app.
 * It starts the API server (restarting it if Bun crashes), serves the
 * built Web UI on 127.0.0.1:4321 and opens Edge or Chrome in app mode.
 * Closing the window stops everything.
 */

const ROOT = APP_ROOT;
const WEBUI_DIR = join(ROOT, 'webui');
/** Where .env and the rest of what the app writes live; see `dataDir`. */
const DATA_DIR = dataDir();
const DIST_DIR = join(WEBUI_DIR, 'dist');
export const WEBUI_PORT = 4321;
export const APP_URL = `http://127.0.0.1:${WEBUI_PORT}/`;

export function defaultLibraryDir(home = homedir()): string {
	return join(home, 'Music', 'sc-gate-dl');
}

/** Browsers that can open a page as an app window, most preferred first. */
export function appBrowserCandidates(
	platform: NodeJS.Platform = process.platform,
	env: Record<string, string | undefined> = process.env,
): string[] {
	if (platform === 'win32') {
		const programFiles = env.PROGRAMFILES ?? 'C:\\Program Files';
		const programFilesX86 =
			env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)';
		const localAppData = env.LOCALAPPDATA;
		return [
			`${programFilesX86}\\Microsoft\\Edge\\Application\\msedge.exe`,
			`${programFiles}\\Microsoft\\Edge\\Application\\msedge.exe`,
			`${programFiles}\\Google\\Chrome\\Application\\chrome.exe`,
			`${programFilesX86}\\Google\\Chrome\\Application\\chrome.exe`,
			...(localAppData
				? [`${localAppData}\\Google\\Chrome\\Application\\chrome.exe`]
				: []),
		];
	}
	if (platform === 'darwin') {
		return [
			'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
			'/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
			'/Applications/Chromium.app/Contents/MacOS/Chromium',
		];
	}
	return [
		'google-chrome',
		'google-chrome-stable',
		'chromium',
		'chromium-browser',
		'microsoft-edge',
	];
}

/** Window profile under %LOCALAPPDATA% (or ~/.local/share), apart from your own browser. */
export function windowProfileDir(
	platform: NodeJS.Platform = process.platform,
	env: Record<string, string | undefined> = process.env,
	home = homedir(),
): string {
	const base =
		platform === 'win32'
			? (env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'))
			: platform === 'darwin'
				? join(home, 'Library', 'Application Support')
				: (env.XDG_DATA_HOME ?? join(home, '.local', 'share'));
	return join(base, 'sc-gate-dl', 'window');
}

export function appWindowArgs(url: string, profileDir: string): string[] {
	return [
		`--app=${url}`,
		`--user-data-dir=${profileDir}`,
		'--no-first-run',
		'--no-default-browser-check',
		'--window-size=1280,900',
	];
}

/** Command that opens [url] in the default browser. */
export function openUrlCommand(
	url: string,
	platform: NodeJS.Platform = process.platform,
): string[] {
	if (platform === 'win32') return ['cmd', '/c', 'start', '""', url];
	if (platform === 'darwin') return ['open', url];
	return ['xdg-open', url];
}

/** Newest modification time of any file under [dir], in ms (0 when empty). */
async function newestMtime(dir: string): Promise<number> {
	let newest = 0;
	for (const entry of await readdir(dir, {
		recursive: true,
		withFileTypes: true,
	})) {
		if (!entry.isFile()) continue;
		const info = await stat(join(entry.parentPath, entry.name));
		newest = Math.max(newest, info.mtimeMs);
	}
	return newest;
}

/** True when the Web UI build is missing or older than its sources. */
export async function webuiBuildIsStale(
	webuiDir = WEBUI_DIR,
): Promise<boolean> {
	const index = join(webuiDir, 'dist', 'index.html');
	if (!existsSync(index)) return true;
	const built = statSync(index).mtimeMs;
	const sources = await Promise.all(
		['src', 'public'].map((name) => newestMtime(join(webuiDir, name))),
	);
	return Math.max(...sources) > built;
}

async function run(command: string[], cwd: string): Promise<void> {
	const child = Bun.spawn(command, {
		cwd,
		stdin: 'inherit',
		stdout: 'inherit',
		stderr: 'inherit',
	});
	if ((await child.exited) !== 0) {
		throw new Error(`"${command.join(' ')}" failed in ${cwd}`);
	}
}

async function ensureWebuiBuild(): Promise<void> {
	// The packaged app ships its Web UI already built.
	if (PACKAGED) return;
	if (!(await webuiBuildIsStale())) return;
	if (!existsSync(join(WEBUI_DIR, 'node_modules'))) {
		console.log('Installing Web UI packages (first run only)...');
		await run([process.execPath, 'install'], WEBUI_DIR);
	}
	console.log('Building the Web UI...');
	await run([process.execPath, 'run', 'build'], WEBUI_DIR);
}

type Capabilities = { desktop?: boolean };

async function fetchCapabilities(apiUrl: string): Promise<Capabilities | null> {
	try {
		const response = await fetch(`${apiUrl}/api/capabilities`, {
			signal: AbortSignal.timeout(1500),
		});
		return response.ok ? ((await response.json()) as Capabilities) : null;
	} catch {
		return null;
	}
}

async function waitForApi(
	apiUrl: string,
	isAlive: () => boolean,
	timeoutMs = 120_000,
): Promise<boolean> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline && isAlive()) {
		if (await fetchCapabilities(apiUrl)) return true;
		await Bun.sleep(400);
	}
	return false;
}

/** The commit a running server started from, or null when it does not say. */
async function runningCommit(apiUrl: string): Promise<string | null> {
	try {
		const response = await fetch(`${apiUrl}/api/version`, {
			signal: AbortSignal.timeout(5000),
		});
		const body = (await response.json()) as { commit?: unknown };
		return typeof body.commit === 'string' ? body.commit : null;
	} catch {
		return null;
	}
}

/** The server runs as a child: the same executable when packaged. */
function serverCommand(): string[] {
	return PACKAGED
		? [process.execPath, '--server']
		: [process.execPath, join(ROOT, 'src', 'server.ts')];
}

/** How to run the app again, as the user started it. */
const RUN_AGAIN = PACKAGED
	? 'open sc-gate-dl again'
	: 'run "bun run app" again';
const SET_UP = PACKAGED ? '"sc-gate-dl.exe cli"' : '"bun start"';

/**
 * Restart a crashed server, unless it never started (a setup problem) or it
 * keeps crashing: at most 5 restarts in 2 minutes.
 */
export function shouldRestart({
	everReady,
	ranMs,
	restarts,
	now = Date.now(),
}: {
	everReady: boolean;
	ranMs: number;
	restarts: readonly number[];
	now?: number;
}): boolean {
	if (!everReady && ranMs <= 15_000) return false;
	return restarts.filter((at) => now - at < 120_000).length < 5;
}

/** True when the running app started from another commit than this checkout. */
export function isOlderInstance(
	running: string | null,
	local: string | null,
): boolean {
	return Boolean(running && local && running !== local);
}

function portIsFree(port: number): boolean {
	try {
		Bun.serve({
			hostname: '127.0.0.1',
			port,
			fetch: () => new Response(),
		}).stop(true);
		return true;
	} catch {
		return false;
	}
}

/**
 * After asking an older app to close: its launcher either quits too, or (an
 * older launcher) starts its server again, which then runs the new code.
 */
async function waitForReplacement(
	apiUrl: string,
	commit: string,
	timeoutMs = 30_000,
): Promise<'restarted' | 'gone' | 'stuck'> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		const caps = await fetchCapabilities(apiUrl);
		if (caps?.desktop) {
			if ((await runningCommit(apiUrl)) === commit) return 'restarted';
		} else if (!caps && portIsFree(WEBUI_PORT)) {
			return 'gone';
		}
		await Bun.sleep(500);
	}
	return 'stuck';
}

function findAppBrowser(): string | null {
	for (const candidate of appBrowserCandidates()) {
		if (candidate.includes('/') || candidate.includes('\\')) {
			if (existsSync(candidate)) return candidate;
		} else {
			const found = Bun.which(candidate);
			if (found) return found;
		}
	}
	return null;
}

/**
 * Opens the app window. With [apiUrl], this launcher owns the app and waits
 * until its windows are closed (never, without Edge or Chrome); without, it
 * returns once the window is up.
 */
async function openWindow(apiUrl?: string): Promise<void> {
	const browser = findAppBrowser();
	if (!browser) {
		console.log(
			'Edge or Chrome was not found, so the app opens in your default browser.',
		);
		console.log('Press Ctrl+C here to quit.');
		Bun.spawn(openUrlCommand(APP_URL), { stdout: 'ignore', stderr: 'ignore' });
		await new Promise(() => {});
		return;
	}
	const opened = Date.now();
	const window = Bun.spawn(
		[browser, ...appWindowArgs(APP_URL, windowProfileDir())],
		{ stdout: 'ignore', stderr: 'ignore' },
	);
	await window.exited;
	if (!apiUrl || Date.now() - opened > HANDOFF_MS) return;
	// An app window was already open, so Edge or Chrome put the new one in
	// that browser and returned at once. Follow the windows through the
	// queue requests they make instead.
	console.log('Close every sc-gate-dl window, or press Ctrl+C here, to quit.');
	await waitForWindowsClosed(apiUrl);
}

/** How soon after opening a window its browser returning means a hand-off. */
const HANDOFF_MS = 5000;

/**
 * Resolves once no app window asked for the queue for [quietSeconds]. A
 * hidden window asks at least once a minute, even with timers throttled.
 */
export async function waitForWindowsClosed(
	apiUrl: string,
	quietSeconds = 150,
	readAge: () => Promise<number | null> = () => pageSeenAge(apiUrl),
	sleep: (ms: number) => Promise<unknown> = Bun.sleep,
): Promise<void> {
	for (;;) {
		await sleep(5000);
		const age = await readAge();
		if (age !== null && age > quietSeconds) return;
	}
}

async function pageSeenAge(apiUrl: string): Promise<number | null> {
	try {
		const response = await fetch(`${apiUrl}/api/page-seen`, {
			signal: AbortSignal.timeout(3000),
		});
		const body = (await response.json()) as { secondsAgo?: unknown };
		return typeof body.secondsAgo === 'number' ? body.secondsAgo : null;
	} catch {
		return null;
	}
}

async function stopServer(
	apiUrl: string,
	server: ReturnType<typeof Bun.spawn> | null,
) {
	if (!server || server.exitCode !== null) return;
	try {
		await fetch(`${apiUrl}/api/shutdown`, {
			method: 'POST',
			signal: AbortSignal.timeout(2000),
		});
	} catch {
		// Already gone, or not answering: kill it below.
	}
	const exited = await Promise.race([
		server.exited.then(() => true),
		Bun.sleep(15_000).then(() => false),
	]);
	if (!exited) server.kill();
}

/**
 * How a host (the installed app's own window) learns the app is up: one
 * line on stdout with the page to load.
 */
export const HOST_READY = 'SC_GATE_DL_READY';

/** Resolves when stdin ends: the host closed it, or the host is gone. */
async function hostClosed(): Promise<void> {
	try {
		for await (const _ of Bun.stdin.stream()) {
			// Nothing to read; only the end matters.
		}
	} catch {
		// A broken pipe means the host is gone too.
	}
}

/**
 * Starts the server and the Web UI. Without `host`, opens the app window and
 * quits when it closes; with it, opens no window, prints `HOST_READY` once up
 * and quits when stdin closes.
 */
export async function main({ host = false } = {}): Promise<void> {
	process.chdir(DATA_DIR);
	process.env.SC_GATE_DL_DESKTOP = '1';
	if (!libraryDirFromEnv()) {
		process.env.SC_GATE_DL_LIBRARY_DIR = defaultLibraryDir();
	}
	const apiPort = apiPortFromEnv();
	const apiUrl = `http://127.0.0.1:${apiPort}`;

	const running = await fetchCapabilities(apiUrl);
	if (running?.desktop) {
		const [theirs, ours] = await Promise.all([
			runningCommit(apiUrl),
			readHeadCommit(ROOT),
		]);
		if (host && !isOlderInstance(theirs, ours)) {
			// Another copy already serves the app: show that one.
			console.log(`${HOST_READY} ${APP_URL}`);
			await hostClosed();
			return;
		}
		if (!ours || !isOlderInstance(theirs, ours)) {
			console.log('sc-gate-dl is already running; opening another window.');
			await openWindow();
			return;
		}
		console.log(
			'An older version of sc-gate-dl is running. Closing it to open this one...',
		);
		await ensureWebuiBuild();
		try {
			await fetch(`${apiUrl}/api/shutdown`, {
				method: 'POST',
				signal: AbortSignal.timeout(2000),
			});
		} catch {
			// Closing already, or not answering: wait and see below.
		}
		const result = await waitForReplacement(apiUrl, ours);
		if (result === 'restarted') {
			console.log('sc-gate-dl is updated; opening a window.');
			await openWindow();
			return;
		}
		if (result === 'stuck') {
			console.error(
				`The older sc-gate-dl did not close. Close its window and the terminal it runs in, then ${RUN_AGAIN}.`,
			);
			process.exit(1);
		}
	}
	if (running && !running.desktop) {
		console.error(
			`Another sc-gate-dl server (not the app) is using port ${apiPort}. Stop it, or set SC_GATE_DL_PORT, then ${RUN_AGAIN}.`,
		);
		process.exit(1);
	}

	await ensureWebuiBuild();

	let webui: ReturnType<typeof Bun.serve>;
	try {
		webui = Bun.serve({
			hostname: '127.0.0.1',
			port: WEBUI_PORT,
			fetch: createWebuiHandler(DIST_DIR),
		});
	} catch {
		console.error(
			`Port ${WEBUI_PORT} is in use (is "bun run serve" or "bun run webui" running?). Stop it and run "bun run app" again.`,
		);
		process.exit(1);
	}

	let quitting = false;
	let server: ReturnType<typeof Bun.spawn> | null = null;
	let everReady = false;
	const restarts: number[] = [];
	const startServer = () => {
		server = Bun.spawn(serverCommand(), {
			cwd: DATA_DIR,
			env: process.env,
			stdin: 'ignore',
			stdout: 'inherit',
			stderr: 'inherit',
		});
		const started = Date.now();
		void server.exited.then((code) => {
			if (quitting) return;
			// A clean exit was asked for (a newer app replacing this one): quit too.
			if (code === 0) {
				void quit();
				return;
			}
			// Restart after a crash, but not when it cannot start at all (config).
			if (shouldRestart({ everReady, ranMs: Date.now() - started, restarts })) {
				restarts.push(Date.now());
				writeCrashReportOnce(
					`The server stopped unexpectedly (exit code ${code}).`,
					join(DATA_DIR, '.last-crash.json'),
				);
				console.error(
					`The server stopped (exit code ${code}); restarting it...`,
				);
				startServer();
			} else if (everReady) {
				console.error(
					`The server keeps stopping (exit code ${code}). Check the messages above, then ${RUN_AGAIN}.`,
				);
			}
		});
	};
	startServer();

	console.log('Starting sc-gate-dl...');
	const ready = await waitForApi(apiUrl, () => server?.exitCode === null);
	everReady = ready;
	if (!ready) {
		console.error(
			`The server did not start. Check the messages above; if setup is missing, run ${SET_UP} once to set up, then ${RUN_AGAIN}.`,
		);
		webui.stop(true);
		process.exit(1);
	}

	const quit = async () => {
		if (quitting) return;
		quitting = true;
		console.log('Closing sc-gate-dl...');
		await stopServer(apiUrl, server);
		webui.stop(true);
		process.exit(0);
	};
	process.on('SIGINT', () => void quit());
	process.on('SIGTERM', () => void quit());

	if (host) {
		console.log(`${HOST_READY} ${APP_URL}`);
		await hostClosed();
		await quit();
		return;
	}
	console.log(`sc-gate-dl is open (${APP_URL}). Close the window to quit.`);
	await openWindow(apiUrl);
	await quit();
}

if (import.meta.main && !PACKAGED) {
	await main({ host: process.argv.includes('--host') });
}
