import { describe, expect, test } from 'bun:test';
import {
	desktopModeFromEnv,
	isDesktopRequestAllowed,
	isLoopbackAddress,
	libraryFileName,
	revealFileCommand,
} from './desktopGuard';

test('desktopModeFromEnv', () => {
	expect(desktopModeFromEnv(undefined)).toBe(false);
	expect(desktopModeFromEnv('0')).toBe(false);
	expect(desktopModeFromEnv('1')).toBe(true);
	expect(desktopModeFromEnv(' TRUE ')).toBe(true);
});

test('isLoopbackAddress', () => {
	expect(isLoopbackAddress('127.0.0.1')).toBe(true);
	expect(isLoopbackAddress('::1')).toBe(true);
	expect(isLoopbackAddress('::ffff:127.0.0.1')).toBe(true);
	expect(isLoopbackAddress('192.168.1.5')).toBe(false);
	expect(isLoopbackAddress(null)).toBe(false);
});

describe('isDesktopRequestAllowed', () => {
	test('allows the app window and local tools', () => {
		expect(isDesktopRequestAllowed('http://127.0.0.1:4321', '127.0.0.1')).toBe(
			true,
		);
		expect(isDesktopRequestAllowed(null, '::1')).toBe(true);
	});

	test('refuses other origins and other computers', () => {
		expect(isDesktopRequestAllowed('https://soundcloud.com', '127.0.0.1')).toBe(
			false,
		);
		expect(isDesktopRequestAllowed('http://evil.test', '127.0.0.1')).toBe(
			false,
		);
		expect(isDesktopRequestAllowed('http://localhost:4321', '10.0.0.2')).toBe(
			false,
		);
	});
});

test('libraryFileName', () => {
	expect(libraryFileName('Artist - Title.mp3')).toBe('Artist - Title.mp3');
	expect(libraryFileName('../secret')).toBeNull();
	expect(libraryFileName('a\\b.mp3')).toBeNull();
	expect(libraryFileName('..')).toBeNull();
	expect(libraryFileName('')).toBeNull();
	expect(libraryFileName(5)).toBeNull();
});

test('revealFileCommand', () => {
	expect(revealFileCommand('C:\\Music\\a.mp3', 'win32')).toEqual([
		'explorer.exe',
		'/select,"C:\\Music\\a.mp3"',
	]);
	expect(revealFileCommand('C:\\My Music\\A - B.mp3', 'win32')).toEqual([
		'explorer.exe',
		'/select,"C:\\My Music\\A - B.mp3"',
	]);
	expect(revealFileCommand('/m/a.mp3', 'darwin')).toEqual([
		'open',
		'-R',
		'/m/a.mp3',
	]);
	expect(revealFileCommand('/m/a.mp3', 'linux')).toEqual(['xdg-open', '/m']);
});
