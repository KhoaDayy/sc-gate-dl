import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { after, clamp, S, settle, step } from './springs';
import { useMotion } from './useMotion';

/** Seconds between the old word's letters leaving. */
const OUT_STAGGER = 0.022;
/** Seconds a leaving letter takes to fade out of the line. */
const OUT_TIME = 0.12;

interface Word {
	id: number;
	text: string;
	out: boolean;
	letters: ReturnType<typeof S>[];
}

/**
 * A line whose last word rolls to the next one, letter by letter: the old
 * word's letters rise out one after another (.022 s apart), then the new
 * one's come up from below (.028 s apart), each on its own spring (420/26),
 * and the slot stretches to the new width (320/30). Turns every [every]
 * seconds. Rebuilt from DesignBookmark's Motion Studies "Word roll" (MIT).
 */
export function WordRoll({
	lead,
	words,
	every = 2.4,
}: {
	lead: string;
	words: string[];
	every?: number;
}) {
	const slot = useRef<HTMLSpanElement>(null);
	const wordEls = useRef(new Map<number, HTMLSpanElement>());
	const width = useRef(S(0, 320, 30));
	const nextId = useRef(0);
	const make = (text: string, shown: boolean): Word => ({
		id: nextId.current++,
		text,
		out: false,
		letters: [...text].map(() => S(shown ? 0 : 1, 420, 26)),
	});
	const [live, setLive] = useState<Word[]>(() => [make(words[0] ?? '', true)]);
	const liveRef = useRef(live);
	liveRef.current = live;
	const [index, setIndex] = useState(0);

	const poke = useMotion(
		(dt) => {
			step(width.current, dt);
			for (const w of liveRef.current) for (const l of w.letters) step(l, dt);
		},
		() => {
			if (slot.current)
				slot.current.style.width = `${width.current.x.toFixed(2)}px`;
			let still = settle(width.current, 0.1);
			for (const w of liveRef.current) {
				const el = wordEls.current.get(w.id);
				const chars = el ? [...el.children] : [];
				w.letters.forEach((l, k) => {
					const ch = chars[k] as HTMLElement | undefined;
					if (ch) {
						ch.style.transform = `translateY(${(l.x * 105).toFixed(2)}%)`;
						ch.style.opacity = clamp(1 - Math.abs(l.x) * 1.4, 0, 1).toFixed(3);
					}
					still = settle(l, 0.002) && still;
				});
			}
			return still;
		},
	);

	// Skips a turn while the window is hidden (animation frames stop there)
	// or while the last word is still leaving, so words never pile up.
	useEffect(() => {
		if (words.length < 2) return;
		const timer = setInterval(() => {
			if (document.hidden || liveRef.current.length > 1) return;
			setIndex((i) => (i + 1) % words.length);
		}, every * 1000);
		return () => clearInterval(timer);
	}, [words.length, every]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: rolls on a new index only.
	useLayoutEffect(() => {
		const text = words[index] ?? '';
		const current = liveRef.current;
		if (current[current.length - 1]?.text === text) return;
		// The new word waits until the old one's last letter has left the line,
		// so letters of two words never share it.
		let clear = 0;
		for (const w of current) {
			if (w.out) continue;
			clear = Math.max(clear, (w.letters.length - 1) * OUT_STAGGER + OUT_TIME);
			w.out = true;
			w.letters.forEach((l, k) => {
				after(k * OUT_STAGGER, () => {
					l.t = -1;
					poke();
				});
			});
			after(1, () => setLive((ws) => ws.filter((x) => x !== w)));
		}
		const w = make(text, false);
		w.letters.forEach((l, k) => {
			after(clear + k * 0.028, () => {
				l.t = 0;
				poke();
			});
		});
		setLive([...current, w]);
	}, [index]);

	// Measure the newest word once it is in the slot.
	useLayoutEffect(() => {
		const newest = live[live.length - 1];
		const el = newest && wordEls.current.get(newest.id);
		if (!el) return;
		const first = width.current.x === 0;
		width.current.t = el.offsetWidth;
		if (first) width.current.x = width.current.t;
		poke();
	}, [live, poke]);

	useEffect(() => {
		document.fonts?.ready.then(() => {
			const newest = liveRef.current[liveRef.current.length - 1];
			const el = newest && wordEls.current.get(newest.id);
			if (!el) return;
			width.current.t = el.offsetWidth;
			poke();
		});
	}, [poke]);

	return (
		<span className="wroll">
			<span className="visually-hidden">{`${lead} ${words[index] ?? ''}`}</span>
			<span className="wroll-lead" aria-hidden="true">
				{lead}
			</span>
			<span ref={slot} className="wroll-slot" aria-hidden="true">
				{live.map((w) => (
					<span
						key={w.id}
						ref={(el) => {
							if (el) wordEls.current.set(w.id, el);
							else wordEls.current.delete(w.id);
						}}
						className="wroll-word"
					>
						{[...w.text].map((ch, k) => (
							<span
								// biome-ignore lint/suspicious/noArrayIndexKey: letters of one word never move.
								key={k}
								className="wroll-ch"
								style={{
									transform: `translateY(${(w.letters[k]?.x ?? 0) * 105}%)`,
									opacity: clamp(
										1 - Math.abs(w.letters[k]?.x ?? 0) * 1.4,
										0,
										1,
									),
								}}
							>
								{ch}
							</span>
						))}
					</span>
				))}
			</span>
		</span>
	);
}
