import { expect, test } from 'bun:test';
import { parseChecksums, pickFfmpegBuild } from './fetchTools';

test('checksum files are read as name → sha256', () => {
	const sum = 'a'.repeat(64);
	const sums = parseChecksums(
		`${sum}  yt-dlp.exe\r\n${'B'.repeat(64)} *yt-dlp\n\n`,
	);
	expect(sums.get('yt-dlp.exe')).toBe(sum);
	expect(sums.get('yt-dlp')).toBe('b'.repeat(64));
});

test('the newest release series of the LGPL shared Windows build is picked', () => {
	expect(
		pickFfmpegBuild([
			'ffmpeg-master-latest-win64-lgpl-shared.zip',
			'ffmpeg-n8.1-latest-win64-lgpl-shared-8.1.zip',
			'ffmpeg-n10.0-latest-win64-gpl-shared-10.0.zip',
			'ffmpeg-n9.1-latest-win64-lgpl-shared-9.1.zip',
			'ffmpeg-n9.1-latest-win64-lgpl-9.1.zip',
			'ffmpeg-n9.1-latest-linux64-lgpl-shared-9.1.tar.xz',
		]),
	).toBe('ffmpeg-n9.1-latest-win64-lgpl-shared-9.1.zip');
	expect(() =>
		pickFfmpegBuild(['ffmpeg-master-latest-win64-gpl.zip']),
	).toThrow();
});
