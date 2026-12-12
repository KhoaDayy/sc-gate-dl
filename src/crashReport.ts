import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Why the server last stopped, kept in a file so the desktop app can say so
 * once the launcher has started it again. Written synchronously: it runs as
 * the process is going down.
 */
export interface CrashReport {
	message: string;
	at: string;
}

export const CRASH_FILE = join(process.cwd(), '.last-crash.json');

export function writeCrashReport(
	error: unknown,
	file = CRASH_FILE,
	now = new Date(),
): void {
	const message =
		error instanceof Error ? error.message || error.name : String(error);
	try {
		writeFileSync(
			file,
			JSON.stringify({ message: message.slice(0, 500), at: now.toISOString() }),
		);
	} catch {
		// Nothing more to do while crashing.
	}
}

/** The report if there is one, and only if nothing wrote one already. */
export function writeCrashReportOnce(error: unknown, file = CRASH_FILE): void {
	if (readCrashReport(file)) return;
	writeCrashReport(error, file);
}

export function readCrashReport(file = CRASH_FILE): CrashReport | null {
	try {
		const data = JSON.parse(readFileSync(file, 'utf8')) as Partial<CrashReport>;
		return typeof data.message === 'string' && typeof data.at === 'string'
			? { message: data.message, at: data.at }
			: null;
	} catch {
		return null;
	}
}

/** Reads the report and removes it, so it is told once. */
export function takeCrashReport(file = CRASH_FILE): CrashReport | null {
	const report = readCrashReport(file);
	rmSync(file, { force: true });
	return report;
}
