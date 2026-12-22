import { ArrowUp } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { ScrambleText } from './ScrambleText';
import { clamp, S, settle, step } from './springs';
import { useMotion } from './useMotion';

const LINE = 24;
const MAX = LINE * 5;
const STATUS = 30;

/**
 * One rounded field with a round send button. The field grows with its text
 * on a spring (420/34), the arrow turns into a spinning ring while it works
 * (520/30), and a status line opens above the text (380/30) and decodes each
 * new message. Enter sends, Shift+Enter starts a new line. Rebuilt from
 * DesignBookmark's Motion Studies "Prompt box" (MIT).
 */
export function PromptBox({
	id,
	label,
	placeholder,
	value,
	onChange,
	onSubmit,
	ready,
	busy,
	status,
	tone,
	sendLabel,
}: {
	id: string;
	label: string;
	placeholder: string;
	value: string;
	onChange: (value: string) => void;
	onSubmit: () => void;
	ready: boolean;
	busy: boolean;
	status: string | null;
	tone?: 'done' | 'error';
	sendLabel: string;
}) {
	const field = useRef<HTMLTextAreaElement>(null);
	// The line keeps its last words while it closes.
	const said = useRef(status);
	if (status) said.current = status;
	const statusEl = useRef<HTMLDivElement>(null);
	const arrow = useRef<HTMLElement>(null);
	const ring = useRef<HTMLElement>(null);
	const st = useRef({
		H: S(LINE, 420, 34),
		SH: S(0, 380, 30),
		M: S(0, 520, 30),
	});

	const poke = useMotion(
		(dt) => {
			const { H, SH, M } = st.current;
			step(H, dt);
			step(SH, dt);
			step(M, dt);
		},
		() => {
			const { H, SH, M } = st.current;
			if (field.current) field.current.style.height = `${H.x.toFixed(2)}px`;
			if (statusEl.current) {
				statusEl.current.style.height = `${(Math.max(0, SH.x) * STATUS).toFixed(2)}px`;
				statusEl.current.style.opacity = clamp(SH.x, 0, 1).toFixed(3);
			}
			const m = clamp(M.x, 0, 1.2);
			if (arrow.current)
				arrow.current.style.transform = `scale(${Math.max(0, 1 - m).toFixed(3)}) rotate(${(m * 90).toFixed(1)}deg)`;
			if (ring.current)
				ring.current.style.transform = `scale(${Math.max(0, m).toFixed(3)})`;
			return settle(H, 0.05) && settle(SH) && settle(M);
		},
	);

	// Grow with the text.
	// biome-ignore lint/correctness/useExhaustiveDependencies: measures on each new value.
	useLayoutEffect(() => {
		const el = field.current;
		if (!el) return;
		const H = st.current.H;
		el.style.height = 'auto';
		// An empty field is one line, even where its placeholder wraps.
		H.t = value ? clamp(el.scrollHeight, LINE, MAX) : LINE;
		el.style.height = `${H.x}px`;
		el.style.overflowY = el.scrollHeight > MAX ? 'auto' : 'hidden';
		poke();
	}, [value]);

	useLayoutEffect(() => {
		st.current.SH.t = status ? 1 : 0;
		st.current.M.t = busy ? 1 : 0;
		poke();
	}, [status, busy, poke]);

	return (
		<form
			className="pbox"
			data-busy={busy || undefined}
			onSubmit={(event) => {
				event.preventDefault();
				if (ready && !busy) onSubmit();
			}}
		>
			<div
				ref={statusEl}
				className="pbox-status"
				data-tone={tone}
				aria-live="polite"
			>
				<span className="pbox-mark" aria-hidden="true" />
				{said.current && <ScrambleText text={said.current} />}
			</div>
			<div className="pbox-row">
				<label className="visually-hidden" htmlFor={id}>
					{label}
				</label>
				<textarea
					ref={field}
					id={id}
					rows={1}
					className="pbox-field"
					placeholder={placeholder}
					value={value}
					spellCheck={false}
					onChange={(event) => onChange(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter' && !event.shiftKey) {
							event.preventDefault();
							event.currentTarget.form?.requestSubmit();
						}
					}}
				/>
				<button
					type="submit"
					className="pbox-send"
					data-ready={ready || busy || undefined}
					disabled={!ready || busy}
					aria-label={busy ? 'Working' : sendLabel}
					title={busy ? 'Working' : sendLabel}
				>
					<i ref={arrow}>
						<ArrowUp aria-hidden="true" />
					</i>
					<i ref={ring} className="pbox-ring" style={{ transform: 'scale(0)' }}>
						<span />
					</i>
				</button>
			</div>
		</form>
	);
}
