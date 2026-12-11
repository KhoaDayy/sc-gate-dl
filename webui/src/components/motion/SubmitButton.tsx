import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { after, cancel, clamp, S, settle, step } from './springs';
import { useMotion } from './useMotion';

/**
 * Loading to success, after DesignBookmark's (MIT). The label drops away and
 * the pill closes into a circle with a spinner; when the work is done the
 * circle opens into a green pill, the check draws itself and the done label
 * rises in, then it goes back. Springs as in the original: width 300/22,
 * label 400/30, spinner 300/28, done 220/20, green 200/30, check 120/20.
 * A failed task opens straight back to the label.
 */

type Props = {
	children: ReactNode;
	doneLabel: string;
	/** The work. Resolve for the success state, reject to go back. */
	onRun: () => Promise<unknown>;
	disabled?: boolean;
	type?: 'button' | 'submit';
	/** How long the done state stays, in seconds. */
	holdSeconds?: number;
};

const H = 44; // control height; the circle is H wide

export function SubmitButton({
	children,
	doneLabel,
	onRun,
	disabled = false,
	type = 'button',
	holdSeconds = 1.6,
}: Props) {
	const btn = useRef<HTMLButtonElement>(null);
	const txt = useRef<HTMLSpanElement>(null);
	const spin = useRef<HTMLSpanElement>(null);
	const done = useRef<HTMLSpanElement>(null);
	const tick = useRef<SVGPathElement>(null);
	const measureIdle = useRef<HTMLSpanElement>(null);
	const measureDone = useRef<HTMLSpanElement>(null);
	const [state, setState] = useState<'idle' | 'load' | 'done'>('idle');
	const s = useRef({
		W: S(0, 300, 22),
		T: S(1, 400, 30),
		P: S(0, 300, 28),
		D: S(0, 220, 20),
		G: S(0, 200, 30),
		K: S(0, 120, 20),
		rot: 0,
		spinning: false,
		timers: [] as ReturnType<typeof after>[],
	});
	const LEN = 22;

	// Hidden copies of each label, so their width is known before they show.
	const measure = (el: HTMLElement | null) =>
		el ? Math.ceil(el.offsetWidth) + 40 : 120;

	const poke = useMotion(
		(dt) => {
			const st = s.current;
			if (st.spinning || st.P.x > 0.01) st.rot += dt * 360 * 1.4;
			for (const sp of [st.W, st.T, st.P, st.D, st.G, st.K]) step(sp, dt);
		},
		() => {
			const st = s.current;
			const el = btn.current;
			if (!el) return true;
			if (st.W.x > 0) el.style.width = `${st.W.x.toFixed(2)}px`;
			const g = clamp(st.G.x, 0, 1);
			el.style.background =
				g > 0.01
					? `color-mix(in srgb, var(--success) ${(g * 100).toFixed(1)}%, var(--accent))`
					: '';
			if (txt.current) {
				txt.current.style.opacity = clamp(st.T.x, 0, 1).toFixed(3);
				txt.current.style.transform = `translateY(${((1 - st.T.x) * 14).toFixed(2)}px)`;
			}
			if (spin.current) {
				spin.current.style.opacity = clamp(st.P.x, 0, 1).toFixed(3);
				spin.current.style.transform = `rotate(${st.rot % 360}deg) scale(${(0.6 + 0.4 * clamp(st.P.x, 0, 1.2)).toFixed(3)})`;
			}
			if (done.current) {
				done.current.style.opacity = clamp(st.D.x, 0, 1).toFixed(3);
				done.current.style.transform = `translateY(${((1 - st.D.x) * 12).toFixed(2)}px)`;
			}
			if (tick.current) {
				tick.current.style.strokeDashoffset = (
					LEN *
					(1 - clamp(st.K.x, 0, 1))
				).toFixed(2);
			}
			const rest = [st.W, st.T, st.P, st.D, st.G, st.K]
				.map((sp) => settle(sp))
				.every(Boolean);
			return rest && !st.spinning;
		},
	);

	// The idle width follows the label.
	useLayoutEffect(() => {
		if (state !== 'idle') return;
		const st = s.current;
		st.W.t = measure(measureIdle.current);
		if (st.W.x === 0) st.W.x = st.W.t;
		poke();
	});

	const later = (sec: number, fn: () => void) => {
		const st = s.current;
		const t = after(sec, () => {
			st.timers = st.timers.filter((x) => x !== t);
			fn();
			poke();
		});
		st.timers.push(t);
	};

	const backToIdle = () => {
		const st = s.current;
		st.spinning = false;
		st.D.t = 0;
		st.G.t = 0;
		st.K.t = 0;
		st.P.t = 0;
		st.W.t = measure(measureIdle.current);
		setState('idle');
		later(0.12, () => {
			st.T.t = 1;
		});
	};

	const run = async () => {
		if (state !== 'idle' || disabled) return;
		const st = s.current;
		for (const t of st.timers) cancel(t);
		st.timers = [];
		setState('load');
		st.spinning = true;
		st.T.t = 0;
		st.W.t = H;
		st.P.t = 1;
		poke();
		const started = performance.now();
		let ok = true;
		try {
			await onRun();
		} catch {
			ok = false;
		}
		// Let the circle land before it opens again.
		const wait = Math.max(0, 0.45 - (performance.now() - started) / 1000);
		later(wait, () => {
			if (!ok) {
				backToIdle();
				return;
			}
			st.spinning = false;
			setState('done');
			st.P.t = 0;
			st.W.t = measure(measureDone.current);
			st.G.t = 1;
			st.D.t = 1;
			later(0.15, () => {
				st.K.t = 1;
			});
			later(holdSeconds, backToIdle);
		});
	};

	return (
		<button
			ref={btn}
			type={type}
			className="submit"
			disabled={disabled && state === 'idle'}
			aria-busy={state === 'load' || undefined}
			onClick={(e) => {
				if (type === 'submit') e.preventDefault();
				void run();
			}}
		>
			<span ref={txt} className="submit-txt">
				{children}
			</span>
			<span ref={spin} className="submit-spin" aria-hidden="true" />
			<span ref={done} className="submit-done" aria-hidden={state !== 'done'}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path
						ref={tick}
						d="M5 12.5l4.5 4.5L19 7.5"
						style={{ strokeDasharray: LEN, strokeDashoffset: LEN }}
					/>
				</svg>
				<b>{doneLabel}</b>
			</span>
			<span ref={measureIdle} className="submit-measure" aria-hidden="true">
				{children}
			</span>
			<span ref={measureDone} className="submit-measure" aria-hidden="true">
				<span className="submit-measure-icon" />
				{doneLabel}
			</span>
			<span className="visually-hidden" aria-live="polite">
				{state === 'load' ? 'Working' : state === 'done' ? doneLabel : ''}
			</span>
		</button>
	);
}
