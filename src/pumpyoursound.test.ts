import { describe, expect, test } from 'bun:test';
import {
	findFileLinkInText,
	findMediafireDirectUrl,
	MediafirePageError,
	mediafirePageCandidates,
	PUMPYOURSOUND_BLOCKED_URLS,
	pumpyoursoundFastPages,
	pumpyoursoundMarkCompleteSelector,
	resolvePumpyoursoundFileLink,
} from './pumpyoursound';

describe('pumpyoursoundFastPages', () => {
	test('is on unless SC_GATE_DL_PYS_FAST turns it off', () => {
		expect(pumpyoursoundFastPages({})).toBeTrue();
		expect(pumpyoursoundFastPages({ SC_GATE_DL_PYS_FAST: 'true' })).toBeTrue();
		for (const off of ['false', '0', 'no', 'OFF', ' false ']) {
			expect(pumpyoursoundFastPages({ SC_GATE_DL_PYS_FAST: off })).toBeFalse();
		}
	});

	test('never blocks the scripts the gate steps need', () => {
		for (const needed of [
			'*.js',
			'*.css',
			'*cookiebot*',
			'*soundcloud*',
			'*spotify*',
			'*facebook*',
		]) {
			expect(PUMPYOURSOUND_BLOCKED_URLS).not.toContain(needed);
		}
		expect(
			PUMPYOURSOUND_BLOCKED_URLS.some((pattern) => /js|css|json/.test(pattern)),
		).toBeFalse();
	});
});

describe('pumpyoursoundMarkCompleteSelector', () => {
	const select = (kind: string, slot: string | null) =>
		pumpyoursoundMarkCompleteSelector({ kind, slot, done: false });

	test('tells the Facebook like and share steps apart by their list item', () => {
		expect(select('facebook', 'facebook_follow')).toContain(
			':not([href*="type=share"])',
		);
		expect(select('facebook', 'facebook_follow')).toContain(
			'/auth/facebook-like/',
		);
		expect(select('facebook', 'facebook_share')).toContain(
			'[href*="type=share"]',
		);
	});

	test('maps the other honor-system steps by kind', () => {
		expect(select('instagram', 'instagram_follow')).toContain(
			'/auth/instagram-follow/',
		);
		expect(select('youtube', null)).toContain('/auth/youtube-follow/');
	});

	test('has no control for unknown or unplaced steps', () => {
		expect(select('facebook', null)).toBeNull();
		expect(select('twitter', 'twitter_follow')).toBeNull();
		expect(select('facebook', 'constructor')).toBeNull();
	});
});

describe('resolvePumpyoursoundFileLink', () => {
	// Text export of the Google Doc that gate 239012 hands out, and the
	// download link from its MediaFire page.
	const doc =
		'﻿Link tải Công Viên Lãm Làng:\r\nhttps://www.mediafire.com/file/72uyml1ix55smgr/Cong_Vien_Lam_Lang_%2528JUONGB_x_J.BAE%2529.mp3/file\r\n\r\nNgoài ra … nhắn trực tiếp mình sẽ add vào group nha ✌🏻https://www.mediafire.com/file/72uyml1ix55smgr/other/file';
	const mediafire =
		'<a class="input popsok" aria-label="Download file" href="https://download1514.mediafire.com/abc/72uyml1ix55smgr/Cong+Vien+Lam+Lang+%28JUONGB+x+J.BAE%29.mp3" id="downloadButton">';
	const pages: Record<string, string> = {
		'https://docs.google.com/document/d/1ojjwBhvx3-r2ngKibiMEtDOlTJyi43SsjVy0pdfL1xA/export?format=txt':
			doc,
		'https://www.mediafire.com/file/72uyml1ix55smgr/Cong_Vien_Lam_Lang_%2528JUONGB_x_J.BAE%2529.mp3/file':
			mediafire,
	};
	const read = async (url: string) => {
		const page = pages[url];
		if (page === undefined) throw new Error(`unexpected fetch ${url}`);
		return page;
	};

	test('follows a Google Doc to the MediaFire file', async () => {
		expect(
			await resolvePumpyoursoundFileLink(
				'https://docs.google.com/document/d/1ojjwBhvx3-r2ngKibiMEtDOlTJyi43SsjVy0pdfL1xA/edit?usp=drivesdk',
				read,
			),
		).toBe(
			'https://download1514.mediafire.com/abc/72uyml1ix55smgr/Cong+Vien+Lam+Lang+%28JUONGB+x+J.BAE%29.mp3',
		);
	});

	test('leaves other links alone', async () => {
		for (const url of [
			'https://www.dropbox.com/s/abc/track.wav?dl=0',
			'https://linapary.bandcamp.com/album/latina',
		]) {
			expect(await resolvePumpyoursoundFileLink(url, read)).toBe(url);
		}
	});

	test('fails clearly when the doc has no file link', async () => {
		await expect(
			resolvePumpyoursoundFileLink(
				'https://docs.google.com/document/d/empty/edit',
				async () => 'Thanks for downloading! https://instagram.com/artist',
			),
		).rejects.toThrow('Google Doc without a file link');
	});

	// Gate 240088: the link in the download form has a retyped name part, and
	// MediaFire answers it with 404.
	const retyped =
		'https://www.mediafire.com/file/cftbb966129rei2/TAY+TRAI+CHI+TRANG+2025+-+HUNG+BEA+x+MC+DIOR+REMIX.mp3/file';
	const direct =
		'https://download2391.mediafire.com/xyz/cftbb966129rei2/TAY+TRAI+CHI+TRANG+2025.mp3';

	test('retries a MediaFire page by its key when the full link is a 404', async () => {
		const asked: string[] = [];
		const link = await resolvePumpyoursoundFileLink(retyped, async (url) => {
			asked.push(url);
			if (url === retyped) throw new Error(`Fetching ${url} failed (404)`);
			return `<a id="downloadButton" href="${direct}">Download</a>`;
		});
		expect(link).toBe(direct);
		expect(asked).toEqual([
			retyped,
			'https://www.mediafire.com/file/cftbb966129rei2',
		]);
	});

	test('hands a MediaFire page nobody could read to the browser fallback', async () => {
		const failure = resolvePumpyoursoundFileLink(retyped, async (url) => {
			throw new Error(`Fetching ${url} failed (404)`);
		});
		await expect(failure).rejects.toBeInstanceOf(MediafirePageError);
		await expect(failure).rejects.toMatchObject({ pageUrl: retyped });
		await expect(failure).rejects.toThrow(
			'(Fetching https://www.mediafire.com/?cftbb966129rei2 failed (404))',
		);
	});

	test('lists the MediaFire page, then the key alone', () => {
		expect(mediafirePageCandidates(retyped)).toEqual([
			retyped,
			'https://www.mediafire.com/file/cftbb966129rei2',
			'https://www.mediafire.com/?cftbb966129rei2',
		]);
		expect(
			mediafirePageCandidates('https://www.mediafire.com/file/cftbb966129rei2'),
		).toEqual([
			'https://www.mediafire.com/file/cftbb966129rei2',
			'https://www.mediafire.com/?cftbb966129rei2',
		]);
	});

	test('decodes the scrambled MediaFire button of newer pages', () => {
		const scrambled = Buffer.from(direct).toString('base64');
		expect(
			findMediafireDirectUrl(
				`<a id="downloadButton" href="javascript:void(0)" data-scrambled-url="${scrambled}">`,
			),
		).toBe(direct);
	});

	test('finds file links in free text', () => {
		expect(
			findFileLinkInText('see https://example.com/page and ok'),
		).toBeNull();
		expect(
			findFileLinkInText('file: https://cdn.example.com/a/track.mp3).'),
		).toBe('https://cdn.example.com/a/track.mp3');
		expect(findMediafireDirectUrl('<p>no button</p>')).toBeNull();
	});
});
