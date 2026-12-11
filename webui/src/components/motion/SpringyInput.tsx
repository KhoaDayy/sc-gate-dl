import { ArrowRight, Check } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { after, S, SPRINGS, step, tune } from './springs';
import { useMotion } from './useMotion';

/**
 * Springy input, after DesignBookmark's (MIT). The real <input> stays in
 * place (typing, selection, paste, accessibility) but its text is
 * transparent; a mirror layer draws one span per character. New characters
 * land with a bounce, deleted ones float away, and the caret springs between
 * positions (700/32), stretching with its speed. Submit: a bad value shakes
 * the letters in a wave (700/10); a good one sends them up and the field
 * morphs into a green pill (300/20) while the work runs.
 */

type Props = {
	label: string;
	/** An error message for a bad value, or null when it can be sent. */
	validate: (value: string) => string | null;
	/** The work; the pill stays while it runs. A thrown error shows under the field. */
	onSubmit: (value: string) => Promise<void> | void;
	/** Text in the pill while [onSubmit] runs. */
	busyText: string;
	submitLabel: string;
	size?: 'md' | 'sm';
};

export function SpringyInput({
	label,
	validate,
	onSubmit,
	busyText,
	submitLabel,
	size = 'md',
}: Props) {
	const id = useId();
	const field = useRef<HTMLFormElement>(null);
	const input = useRef<HTMLInputElement>(null);
	const layer = useRef<HTMLDivElement>(null);
	const caret = useRef<HTMLSpanElement>(null);
	const flabel = useRef<HTMLLabelElement>(null);
	const pill = useRef<HTMLSpanElement>(null);
	const [help, setHelp] = useState('');
	const [error, setError] = useState(false);
	const [ok, setOk] = useState(false);
	const [empty, setEmpty] = useState(true);
	const st = useRef({
		C: S(0, ...SPRINGS.inputCaret),
		LB: S(0, 420, 26),
		W: S(0, ...SPRINGS.inputMorph),
		shake: S(0, 700, 10),
		spans: [] as HTMLSpanElement[],
		prev: '',
		scroll: 0,
		lastMove: 0,
		focused: false,
		busy: false,
	});

	const sync = () => {
		const s = st.current;
		const el = input.current;
		const host = layer.current;
		if (!el || !host) return;
		const next = el.value;
		const prev = s.prev;
		if (next === prev) return;
		let a = 0;
		while (a < prev.length && a < next.length && prev[a] === next[a]) a++;
		let b = 0;
		while (
			b < prev.length - a &&
			b < next.length - a &&
			prev[prev.length - 1 - b] === next[next.length - 1 - b]
		)
			b++;
		// Removed characters float away from where they were.
		for (const sp of s.spans.splice(a, prev.length - a - b)) {
			const left = sp.offsetLeft;
			sp.classList.remove('in', 'nope');
			sp.style.left = `${left}px`;
			sp.classList.add('out');
			setTimeout(() => sp.remove(), 360);
		}
		// Inserted characters land one after another (a paste becomes a wave).
		const ref = s.spans[a] ?? null;
		const fresh = [...next.slice(a, next.length - b)].map((ch, i) => {
			const sp = document.createElement('span');
			sp.className = 'sin-ch in';
			sp.textContent = ch;
			sp.style.setProperty('--d', `${Math.min(i, 30) * 18}ms`);
			host.insertBefore(sp, ref);
			return sp;
		});
		s.spans.splice(a, 0, ...fresh);
		s.prev = next;
		s.lastMove = performance.now();
		setError(false);
		setHelp('');
		setEmpty(!next);
		poke();
	};

	const caretTarget = () => {
		const s = st.current;
		const i = input.current?.selectionEnd ?? s.spans.length;
		if (!s.spans.length) return 0;
		const at = s.spans[i];
		if (at) return at.offsetLeft;
		const lastSpan = s.spans[s.spans.length - 1];
		return lastSpan ? lastSpan.offsetLeft + lastSpan.offsetWidth : 0;
	};

	const poke = useMotion(
		(dt) => {
			const s = st.current;
			s.C.t = caretTarget();
			s.LB.t = s.focused || input.current?.value ? 1 : 0;
			step(s.C, dt);
			step(s.LB, dt);
			step(s.W, dt);
			step(s.shake, dt);
		},
		() => {
			const s = st.current;
			const host = layer.current;
			const el = input.current;
			if (!host || !el || !field.current) return true;
			// Keep the caret in view when the text is wider than the box.
			const box = host.parentElement?.clientWidth ?? 0;
			const want = Math.max(0, s.C.t - box + 6);
			s.scroll += (want - s.scroll) * 0.25;
			if (Math.abs(want - s.scroll) < 0.3) s.scroll = want;
			host.style.transform = `translateX(${-s.scroll}px)`;
			el.scrollLeft = s.scroll;

			const speed = Math.abs(s.C.v);
			const stretch = Math.min(speed / 80, 7);
			if (caret.current) {
				caret.current.style.width = `${2 + stretch}px`;
				caret.current.style.transform = `translateX(${s.C.x - s.scroll - (s.C.v > 0 ? stretch : 0)}px)`;
				const idle = performance.now() - s.lastMove > 550 && speed < 5;
				caret.current.style.opacity = s.focused && !s.busy ? '1' : '0';
				caret.current.classList.toggle('blink', s.focused && idle);
			}
			const f = s.LB.x;
			if (flabel.current) {
				flabel.current.style.transform = `translateY(${-13 * f}px) scale(${1 - 0.3 * f})`;
			}
			field.current.style.width = s.W.x > 1 ? `${s.W.x}px` : '';
			field.current.style.transform = `translateX(${s.shake.x}px)`;
			const moving =
				Math.abs(s.C.x - s.C.t) > 0.05 ||
				Math.abs(s.C.v) > 0.05 ||
				Math.abs(s.LB.x - s.LB.t) > 1e-3 ||
				Math.abs(s.W.x - s.W.t) > 0.05 ||
				Math.abs(s.W.v) > 0.05 ||
				Math.abs(s.shake.x) > 0.05 ||
				Math.abs(s.shake.v) > 0.05 ||
				Math.abs(want - s.scroll) > 0;
			// The caret blinks by CSS; the loop only needs to run while focused and typing.
			return !moving && performance.now() - s.lastMove > 600;
		},
	);

	useEffect(() => {
		const el = input.current;
		if (!el) return;
		const moved = () => {
			st.current.lastMove = performance.now();
			poke();
		};
		const events = ['keydown', 'keyup', 'click', 'select'] as const;
		for (const ev of events) el.addEventListener(ev, moved);
		return () => {
			for (const ev of events) el.removeEventListener(ev, moved);
		};
	}, [poke]);

	const reset = () => {
		const s = st.current;
		setOk(false);
		tune(s.W, SPRINGS.inputMorph[0] * 0.8, SPRINGS.inputMorph[1]);
		s.W.t = field.current?.parentElement?.clientWidth ?? s.W.t;
		after(0.6, () => {
			s.W.x = s.W.t = 0;
			s.W.v = 0;
			poke();
		});
		if (input.current) input.current.value = '';
		s.prev = '';
		for (const sp of s.spans) sp.remove();
		s.spans = [];
		setEmpty(true);
		s.busy = false;
		poke();
	};

	const submit = (e: React.FormEvent) => {
		e.preventDefault();
		const s = st.current;
		if (s.busy || !input.current) return;
		const value = input.current.value.trim();
		const problem = value
			? validate(value)
			: `Paste ${label.toLowerCase()} first`;
		if (problem) {
			s.spans.forEach((sp, i) => {
				sp.classList.remove('in', 'nope');
				void sp.offsetWidth;
				sp.style.setProperty('--d', `${i * 14}ms`);
				sp.classList.add('nope');
			});
			setError(true);
			setHelp(problem);
			s.shake.v += 420;
			input.current.focus();
			poke();
			return;
		}
		s.busy = true;
		s.spans.forEach((sp, i) => {
			sp.classList.remove('in', 'nope');
			void sp.offsetWidth;
			sp.style.setProperty('--d', `${i * 16}ms`);
			sp.classList.add('fly');
		});
		const work = Promise.resolve().then(() => onSubmit(value));
		after(0.25 + s.spans.length * 0.016, () => {
			const full = field.current?.parentElement?.clientWidth ?? 0;
			s.W.x = full;
			s.W.v = 0;
			tune(s.W, ...SPRINGS.inputMorph);
			s.W.t = Math.min(full, (pill.current?.offsetWidth ?? 180) + 48);
			setOk(true);
			input.current?.blur();
			poke();
		});
		const startedAt = performance.now();
		work
			.catch((err: unknown) => {
				setError(true);
				setHelp(err instanceof Error ? err.message : 'That did not work');
			})
			.finally(() => {
				const held = (performance.now() - startedAt) / 1000;
				after(Math.max(0.8, 1.2 - held), reset);
			});
		poke();
	};

	const helpId = `${id}-help`;
	return (
		<div className={`sin-wrap sin-${size}`}>
			<form
				ref={field}
				className="sin"
				data-focus={undefined}
				data-err={error || undefined}
				data-ok={ok || undefined}
				noValidate
				onSubmit={submit}
			>
				<label ref={flabel} className="sin-label" htmlFor={id}>
					{label}
				</label>
				<div className="sin-box">
					<div className="sin-layer">
						<div ref={layer} className="sin-layer-in" />
					</div>
					<input
						ref={input}
						id={id}
						className="sin-input"
						type="url"
						inputMode="url"
						autoComplete="off"
						spellCheck={false}
						aria-describedby={helpId}
						aria-invalid={error || undefined}
						onInput={sync}
						onFocus={() => {
							st.current.focused = true;
							field.current?.setAttribute('data-focus', '');
							poke();
						}}
						onBlur={() => {
							st.current.focused = false;
							field.current?.removeAttribute('data-focus');
							poke();
						}}
					/>
					<span ref={caret} className="sin-caret" />
				</div>
				<button
					className="sin-go"
					data-idle={empty || undefined}
					type="submit"
					aria-label={submitLabel}
					title={submitLabel}
				>
					<ArrowRight aria-hidden="true" />
				</button>
				<div className="sin-done" aria-hidden={!ok}>
					<span ref={pill} className="sin-done-in">
						<Check aria-hidden="true" />
						{busyText}
					</span>
				</div>
			</form>
			<p
				className="sin-help"
				id={helpId}
				data-err={error || undefined}
				aria-live="polite"
			>
				{help}
			</p>
		</div>
	);
}
