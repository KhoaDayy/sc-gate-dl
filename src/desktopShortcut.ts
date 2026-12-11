import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * `bun run app:shortcut`: a "sc-gate-dl" shortcut on the Windows desktop
 * that runs `bun run app` in this folder.
 */

/** PowerShell string literal: single quotes, with inner quotes doubled. */
export function psQuote(value: string): string {
	return `'${value.replaceAll("'", "''")}'`;
}

export interface ShortcutOptions {
	shortcutPath: string;
	bunPath: string;
	workingDir: string;
	iconPath: string | null;
}

export function shortcutScript(options: ShortcutOptions): string {
	return [
		'$shell = New-Object -ComObject WScript.Shell',
		`$link = $shell.CreateShortcut(${psQuote(options.shortcutPath)})`,
		`$link.TargetPath = ${psQuote(options.bunPath)}`,
		"$link.Arguments = 'run app'",
		`$link.WorkingDirectory = ${psQuote(options.workingDir)}`,
		"$link.Description = 'sc-gate-dl desktop app'",
		// Minimized: the console shows only the server log; the app is its own window.
		'$link.WindowStyle = 7',
		...(options.iconPath
			? [`$link.IconLocation = ${psQuote(options.iconPath)}`]
			: []),
		'$link.Save()',
	].join('\n');
}

async function desktopFolder(): Promise<string> {
	// The Desktop can be moved (OneDrive); ask Windows where it is.
	const child = Bun.spawn(
		[
			'powershell',
			'-NoProfile',
			'-Command',
			"[Environment]::GetFolderPath('Desktop')",
		],
		{ stdout: 'pipe', stderr: 'ignore' },
	);
	const folder = (await new Response(child.stdout).text()).trim();
	await child.exited;
	return folder || join(homedir(), 'Desktop');
}

if (import.meta.main) {
	if (process.platform !== 'win32') {
		console.error('The shortcut is for Windows. Run "bun run app" instead.');
		process.exit(1);
	}
	const root = resolve(import.meta.dir, '..');
	const icon = join(root, 'webui', 'public', 'favicon.ico');
	const shortcutPath = join(await desktopFolder(), 'sc-gate-dl.lnk');
	const child = Bun.spawn(
		[
			'powershell',
			'-NoProfile',
			'-Command',
			shortcutScript({
				shortcutPath,
				bunPath: process.execPath,
				workingDir: root,
				iconPath: existsSync(icon) ? icon : null,
			}),
		],
		{ stdout: 'inherit', stderr: 'inherit' },
	);
	if ((await child.exited) !== 0) {
		console.error('Could not create the shortcut.');
		process.exit(1);
	}
	console.log(`Created ${shortcutPath}. Double-click it to open sc-gate-dl.`);
}
