const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const YEAR_MS = 365 * DAY_MS;

// anything longer than this is a typo, and numbers this big stop being exact
const MAX_DURATION_MS = 100 * YEAR_MS;

const UNIT_MS: Record<string, number> = {
	ms: 1,
	s: SECOND_MS,
	m: MINUTE_MS,
	h: HOUR_MS,
	d: DAY_MS,
	w: 7 * DAY_MS,
	mo: 30 * DAY_MS,
	y: YEAR_MS,
};

/**
 * Converts a string like "1d 2h 30m" into milliseconds.
 * @param input The input string to convert
 * @returns Number of milliseconds (Infinity for inf) or null if invalid or longer than 100 years
 */
export function ParseDuration(input: string): number | null {
	if (!input || input === "0") return null;

	const cleaned = String(input).replace(/[()\s]/g, "");

	const validFormat = /^(?:inf|\d+(?:ms|s|m|h|d|w|mo|y))+$/.test(cleaned);
	if (!validFormat) return null;

	let totalMs = 0;
	for (const match of cleaned.matchAll(/(\d*)(inf|y|mo|ms|d|h|m|s|w)/g)) {
		const unit = match[2];
		if (unit === "inf") return Infinity;

		const value = match[1] ? parseInt(match[1], 10) : 1;
		if (!Number.isNaN(value) && UNIT_MS[unit]) totalMs += value * UNIT_MS[unit];
	}

	if (totalMs > MAX_DURATION_MS) return null;

	return totalMs ? totalMs : null;
}

// biggest first, the same lengths ParseDuration reads (a month is 30 days, a year 365), weeks are left out
const DURATION_UNITS = [
	{ short: "y", one: "year", many: "years", ms: UNIT_MS.y },
	{ short: "mo", one: "month", many: "months", ms: UNIT_MS.mo },
	{ short: "d", one: "day", many: "days", ms: UNIT_MS.d },
	{ short: "h", one: "hour", many: "hours", ms: UNIT_MS.h },
	{ short: "m", one: "minute", many: "minutes", ms: UNIT_MS.m },
	{ short: "s", one: "second", many: "seconds", ms: UNIT_MS.s },
	{ short: "ms", one: "millisecond", many: "milliseconds", ms: UNIT_MS.ms },
];

/**
 * Converts milliseconds into text, the opposite of ParseDuration
 * @param style "long" gives "1 year, 2 months and 3 days", "short" gives "1y 2mo 3d" that ParseDuration can read again
 */
export function FormatDuration(ms: number, style: "long" | "short" = "long"): string {
	if (ms === Infinity) return style === "long" ? "forever" : "inf";

	let left = Math.max(0, Math.floor(ms));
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
	return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

/**
 * Converts a month number (1-12) to its corresponding month name. Overflow rolls over (13 -> January)
 * @param input The input month number (1-12)
 * @returns The corresponding month name or "Unknown" if invalid
 */
export function NumToMonth(input: number): string {
	return MONTHS[(((input - 1) % 12) + 12) % 12] ?? "Unknown";
}
