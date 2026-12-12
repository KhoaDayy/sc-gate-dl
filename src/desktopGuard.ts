/** Desktop-only API (history, settings, opening folders) is on with `SC_GATE_DL_DESKTOP=1`. */
export function desktopModeFromEnv(
	value = process.env.SC_GATE_DL_DESKTOP,
): boolean {
	const normalized = value?.trim().toLowerCase();
	return normalized === '1' || normalized === 'true';
}

const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** The desktop window's own pages; soundcloud.com userscripts are left out. */
const DESKTOP_ORIGINS = new Set([
	'http://localhost:4321',
	'http://127.0.0.1:4321',
	'http://localhost:3000',
	'http://127.0.0.1:3000',
]);

export function isLoopbackAddress(address: string | null | undefined): boolean {
	return Boolean(address && LOOPBACK_ADDRESSES.has(address));
}

/**
 * Desktop routes read history and open folders on this computer, so they
 * answer only this computer, and in a browser only the app's own pages.
 * Requests without an Origin header come from local non-browser tools.
 */
export function isDesktopRequestAllowed(
	origin: string | null,
	remoteAddress: string | null | undefined,
): boolean {
	return (
		isLoopbackAddress(remoteAddress) &&
		(origin === null || DESKTOP_ORIGINS.has(origin))
	);
}

/**
 * The bare file name inside the library folder, or null when [value] is not
 * one (a path, `..`, or empty), so a request cannot point outside the folder.
 */
export function libraryFileName(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const name = value.trim();
	if (!name || name === '.' || name === '..') return null;
	if (/[\\/]/.test(name) || name.includes('\0')) return null;
	return name;
}

/**
 * Command that shows [path] selected in the system file manager. On Windows
 * the arguments must be passed verbatim: Explorer only understands
 * `/select,"C:\a b.mp3"`, and quoting the whole argument opens Documents.
 */
export function revealFileCommand(
	path: string,
	platform: NodeJS.Platform = process.platform,
): string[] {
	if (platform === 'win32') return ['explorer.exe', `/select,"${path}"`];
	if (platform === 'darwin') return ['open', '-R', path];
	// Most Linux file managers cannot select a file; open its folder instead.
	return ['xdg-open', path.replace(/\/[^/]*$/, '') || '/'];
}
