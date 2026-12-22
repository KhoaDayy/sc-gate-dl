import { useRef, useState } from 'react';
import { after, cancel, clamp, S, settle, step } from './springs';
import { useMotion } from './useMotion';

/**
 * Copy button, after DesignBookmark's (MIT). Click: the copy icon shrinks and
 * turns away while a check pops in, the word rolls up to "Copied" and the
 * button's width springs to fit it, then it rolls back after 1.8 s.
 * Springs as in the original: roll 260/20, icon 420/18, width 300/24.
 */

type Props = {
	text: string;
	label?: string;
	copiedLabel?: string;
	/** Read by screen readers, such as "Copy the SoundCloud link". */
	ariaLabel?: string;
	/** Only the icon, with the label as its tooltip. */
	iconOnly?: boolean;
};

export function CopyButton({
	text,
	label = 'Copy',
	copiedLabel = 'Copied',
	ariaLabel,
	iconOnly = false,
}: Props) {
	const roll = useRef<HTMLSpanElement>(null);
	const words = useRef<HTMLSpanElement>(null);
	const iCopy = useRef<SVGSVGElement>(null);
	const iOk = useRef<SVGSVGElement>(null);
	const [copied, setCopied] = useState(false);
	const s = useRef({
		R: S(0, 260, 20),
		I: S(0, 420, 18),
		RW: S(0, 300, 24),
		timer: null as ReturnType<typeof after> | null,
	});

	const widths = () => {
		const [a, b] = words.current
			? ([...words.current.children] as HTMLElement[])
			: [];
		return [a?.offsetWidth ?? 0, b?.offsetWidth ?? 0] as const;
	};

	const poke = useMotion(
		(dt) => {
			const { R, I, RW } = s.current;
			if (!RW.x) RW.x = RW.t = widths()[0];
			for (const sp of [R, I, RW]) step(sp, dt);
		},
		() => {
			const { R, I, RW } = s.current;
			if (!roll.current || !words.current) return true;
			roll.current.style.width = `${RW.x.toFixed(2)}px`;
			words.current.style.transform = `translateY(${(-18 * R.x).toFixed(2)}px)`;
			const i = clamp(I.x, -0.2, 1.2);
			if (iCopy.current) {
				iCopy.current.style.opacity = clamp(1 - i * 1.6, 0, 1).toFixed(3);
				iCopy.current.style.transform = `scale(${(1 - 0.5 * clamp(i, 0, 1)).toFixed(3)}) rotate(${(-40 * clamp(i, 0, 1)).toFixed(1)}deg)`;
			}
			if (iOk.current) {
				iOk.current.style.opacity = clamp(i * 1.6 - 0.4, 0, 1).toFixed(3);
				iOk.current.style.transform = `scale(${(0.4 + 0.6 * i).toFixed(3)})`;
			}
			return [R, I, RW].map((sp) => settle(sp)).every(Boolean);
		},
	);

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			return;
		}
		const st = s.current;
		setCopied(true);
		st.R.t = 1;
		st.I.t = 1;
		st.RW.t = widths()[1];
		cancel(st.timer);
		st.timer = after(1.8, () => {
			setCopied(false);
			st.R.t = 0;
			st.I.t = 0;
			st.RW.t = widths()[0];
			poke();
		});
		poke();
	};

	return (
		<button
			type="button"
			className="copy"
			data-icon-only={iconOnly || undefined}
			title={iconOnly ? label : undefined}
			aria-label={copied ? copiedLabel : (ariaLabel ?? label)}
			onClick={() => void copy()}
		>
			<span className="copy-ic" aria-hidden="true">
				<svg aria-hidden="true" ref={iCopy} viewBox="0 0 24 24">
					<rect x="8.5" y="8.5" width="11" height="11" rx="3" />
					<path d="M15.5 8.5V7a2.5 2.5 0 0 0-2.5-2.5H7A2.5 2.5 0 0 0 4.5 7v6A2.5 2.5 0 0 0 7 15.5h1.5" />
				</svg>
				<svg
					aria-hidden="true"
					ref={iOk}
					className="copy-ok"
					viewBox="0 0 24 24"
				>
					<path d="M5 12.5l4.5 4.5L19 7.5" />
				</svg>
			</span>
			<span ref={roll} className="copy-roll" aria-hidden="true">
				<span ref={words} className="copy-words">
					<b>{label}</b>
					<b className="copy-done">{copiedLabel}</b>
				</span>
			</span>
		</button>
	);
}
