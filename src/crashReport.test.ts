import { describe, expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	readCrashReport,
	takeCrashReport,
	writeCrashReport,
	writeCrashReportOnce,
} from './crashReport';

const file = () =>
	join(mkdtempSync(join(tmpdir(), 'sc-gate-dl-crash-')), 'c.json');

describe('crash report', () => {
	test('is told once', () => {
		const path = file();
		writeCrashReport(
			new Error('Target closed'),
			path,
			new Date('2026-12-01T10:00:00Z'),
		);
		expect(takeCrashReport(path)).toEqual({
			message: 'Target closed',
			at: '2026-12-01T10:00:00.000Z',
		});
		expect(takeCrashReport(path)).toBeNull();
	});

	test('the first reason wins over the launcher noticing the exit', () => {
		const path = file();
		writeCrashReportOnce(new Error('Target closed'), path);
		writeCrashReportOnce('The server stopped (exit code 1)', path);
		expect(readCrashReport(path)?.message).toBe('Target closed');
	});

	test('no file means no report', () => {
		expect(takeCrashReport(file())).toBeNull();
	});
});
