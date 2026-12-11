import { useEffect, useRef } from 'react';
import { after, cancel, clamp, S, type Spring, settle, step } from './springs';
import { useMotion } from './useMotion';

interface Dot {
	f: Spring;
	c: Spring;
	p: Spring;
	on: Spring;
	timer: ReturnType<typeof after> | null;
}

/**
 * A line of steps. The line fills to the current step on a spring, a finished
 * step turns into a check that draws itself, and the current one pops up.
 * Rebuilt from DesignBookmark's Motion Studies "Step progress" (MIT) with its
 * springs: line 160/22, fill 260/24, check 140/20, pop 500/14, current
 * 300/26.
 *
 * [current] is the index of the step in progress; `steps.length` marks every
 * step done.
 */
export function StepProgress({
	steps,
	current,
	label = 'Progress',
}: {
	steps: string[];
	current: number;
	label?: string;
}) {
	const n = steps.length;
	const bar = useRef<HTMLSpanElement>(null);
	const dotEls = useRef<(HTMLSpanElement | null)[]>([]);
	const st = useRef<{ L: Spring; dots: Dot[]; cur: number }>({
		L: S(0, 160, 22),
		dots: [],
		cur: -1,
	});
	if (st.current.dots.length !== n) {
		st.current.dots = steps.map(() => ({
			f: S(0, 260, 24),
			c: S(0, 140, 20),
			p: S(1, 500, 14),
			on: S(0, 300, 26),
			timer: null,
		}));
		st.current.cur = -1;
	}

	const poke = useMotion(
		(dt) => {
			const s = st.current;
			step(s.L, dt);
			for (const d of s.dots) {
				step(d.f, dt);
				step(d.c, dt);
				step(d.p, dt);
				step(d.on, dt);
			}
		},
		() => {
			const s = st.current;
			if (bar.current)
				bar.current.style.width = `${(clamp(s.L.x, 0, 1) * 100).toFixed(3)}%`;
			let rest = settle(s.L, 0.001);
			s.dots.forEach((d, i) => {
				const el = dotEls.current[i];
				if (el) {
					const f = clamp(d.f.x, 0, 1);
					const o = clamp(d.on.x, 0, 1);
					el.style.setProperty('--stp-done', `${(f * 100).toFixed(1)}%`);
					el.style.setProperty('--stp-on', `${(o * 100).toFixed(1)}%`);
					el.classList.toggle('is-on', o > 0.5);
					el.style.setProperty('--stp-num', (1 - f).toFixed(3));
					el.style.setProperty(
						'--stp-check',
						(22 * (1 - clamp(d.c.x, 0, 1))).toFixed(2),
					);
					el.style.transform = `scale(${d.p.x.toFixed(4)})`;
				}
				rest =
					[d.f, d.c, d.p, d.on].map((sp) => settle(sp, 0.001)).every(Boolean) &&
					rest;
			});
			return rest;
		},
	);

	useEffect(() => {
		const s = st.current;
		const i = clamp(current, 0, n);
		if (i === s.cur || n === 0) return;
		const first = s.cur === -1;
		s.cur = i;
		s.L.t = n > 1 ? Math.min(i, n - 1) / (n - 1) : 1;
		s.dots.forEach((d, k) => {
			const done = k < i;
			d.f.t = done ? 1 : 0;
			d.on.t = k === i ? 1 : 0;
			cancel(d.timer);
			d.timer = null;
			if (!done) d.c.t = 0;
			else if (first) {
				d.c.t = 1;
			} else
				d.timer = after(0.12, () => {
					d.c.t = 1;
					poke();
				});
			if (first) {
				d.f.x = d.f.t;
				d.on.x = d.on.t;
				d.c.x = d.c.t;
			}
		});
		if (first) s.L.x = s.L.t;
		else {
			const pop = s.dots[Math.min(i, n - 1)];
			if (pop) {
				pop.p.x = 0.7;
				pop.p.v = 6;
			}
		}
		poke();
	}, [current, n, poke]);

	return (
		<div className="stp">
			<ol className="stp-track" aria-label={label}>
				<span className="stp-bar" ref={bar} aria-hidden="true" />
				{steps.map((name, i) => {
					const left = `${n > 1 ? (i / (n - 1)) * 100 : 50}%`;
					const state = i < current ? 'done' : i === current ? 'current' : '';
					return (
						<li
							key={name}
							className="stp-step"
							style={{ left }}
							aria-current={i === current ? 'step' : undefined}
						>
							<span
								className="stp-dot"
								ref={(el) => {
									dotEls.current[i] = el;
								}}
								aria-hidden="true"
							>
								<b>{i + 1}</b>
								<svg aria-hidden="true" viewBox="0 0 24 24">
									<path d="M5 12.5l4.5 4.5L19 7.5" />
								</svg>
							</span>
							<span
								className={`stp-name${i <= current ? ' is-on' : ''}`}
								data-state={state || undefined}
							>
								{name}
								{state === 'done' && (
									<span className="visually-hidden">, done</span>
								)}
							</span>
						</li>
					);
				})}
			</ol>
		</div>
	);
}
