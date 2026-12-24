import { Sum } from "./arrays.js";
import { JoinWithAnd } from "./format.js";

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

const LONGEST_MS = 100 * 365 * DAY_MS;

const UNIT_MS: Record<string, number> = {
	ms: 1,
	s: 1000,
	m: MINUTE_MS,
	h: HOUR_MS,
	d: DAY_MS,
	w: 7 * DAY_MS,
	mo: 30 * DAY_MS,
	y: 365 * DAY_MS,
};

/** "1d 2h 30m" or "inf" */
export function ParseDuration(input: string, { min = 0, max = Infinity }: { min?: number; max?: number } = {}): number | null {
	const cleaned = input.toLowerCase().replace(/[()\s]/g, "");
	if (!/^(?:inf|\d+(?:ms|s|m|h|d|w|mo|y))+$/.test(cleaned)) return null;
	if (cleaned.includes("inf")) return max === Infinity ? Infinity : null;

	const parts = [...cleaned.matchAll(/(\d+)(ms|mo|[smhdwy])/g)];
	const total = Sum(parts.map(([, count, unit]) => Number(count) * UNIT_MS[unit]));
	return total > 0 && total >= min && total <= Math.min(max, LONGEST_MS) ? total : null;
}

const DURATION_UNITS = [
	{ short: "y", one: "year", many: "years", ms: UNIT_MS.y },
	{ short: "mo", one: "month", many: "months", ms: UNIT_MS.mo },
	{ short: "d", one: "day", many: "days", ms: UNIT_MS.d },
	{ short: "h", one: "hour", many: "hours", ms: UNIT_MS.h },
	{ short: "m", one: "minute", many: "minutes", ms: UNIT_MS.m },
	{ short: "s", one: "second", many: "seconds", ms: UNIT_MS.s },
	{ short: "ms", one: "millisecond", many: "milliseconds", ms: UNIT_MS.ms },
];

export function FormatDuration(ms: number, style: "long" | "short" = "long"): string {
	if (ms === Infinity) return style === "long" ? "forever" : "inf";

	let left = Number.isFinite(ms) ? Math.max(0, Math.floor(ms)) : 0;
	const parts: string[] = [];
	for (const unit of DURATION_UNITS) {
		const count = Math.floor(left / unit.ms);
		if (count === 0) continue;

		left -= count * unit.ms;
		if (style === "short") parts.push(`${count}${unit.short}`);
		else parts.push(`${count} ${count === 1 ? unit.one : unit.many}`);
	}

	if (parts.length === 0) return style === "long" ? "0 seconds" : "0s";
	if (style === "short") return parts.join(" ");
	return JoinWithAnd(parts);
}

export function RoughDuration(ms: number): string {
	if (ms < MINUTE_MS) return "less than a minute";
	return FormatDuration(ms - (ms % MINUTE_MS), "short").split(" ").slice(0, 2).join(" ");
}
