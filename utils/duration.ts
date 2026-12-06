// anything longer than this is a typo, and numbers this big stop being exact
const MAX_DURATION_MS = 100 * 365 * 24 * 60 * 60 * 1000;

// how long each unit ParseDuration reads is, FormatDuration uses the same lengths
const UNIT_MS: Record<string, number> = {
	ms: 1,
	s: 1000,
	m: 60 * 1000,
	h: 60 * 60 * 1000,
	d: 24 * 60 * 60 * 1000,
	w: 7 * 24 * 60 * 60 * 1000,
	mo: 30 * 24 * 60 * 60 * 1000,
	y: 365 * 24 * 60 * 60 * 1000,
	inf: Infinity,
};

/**
 * Converts a string like "1d 2h 30m" into milliseconds.
 * @param input The input string to convert
 * @returns Number of milliseconds (Infinity for inf) or null if invalid or longer than 100 years
 */
export function ParseDuration(input: string): number | null {
	if (!input || input === "0") return null;

	// phones write Inf or 1H, the units are the same in any case
	const cleaned = String(input).toLowerCase().replace(/[()\s]/g, "");

	const validFormat = /^(?:inf|\d+(?:ms|s|m|h|d|w|mo|y))+$/.test(cleaned);
	if (!validFormat) return null;

	const re = /(\d*)(inf|y|mo|ms|d|h|m|s|w)/g;

	let totalMs = 0;
	let match: RegExpExecArray | null;

	match = re.exec(cleaned);
	while (match !== null) {
		const unit = match[2];
		if (unit === "inf") return Infinity;

		const value = match[1] ? parseInt(match[1], 10) : 1;

		if (!Number.isNaN(value) && UNIT_MS[unit]) {
			totalMs += value * UNIT_MS[unit];
		}
		match = re.exec(cleaned);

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
 * @param style "long" gives "1 year, 2 months and 3 days", "short" gives "1y 2mo 3d" that ParseDuration can read again (not 0, it means no duration there)
 */
export function FormatDuration(ms: number, style: "long" | "short" = "long"): string {
	if (ms === Infinity) return style === "long" ? "forever" : "inf";

	// NaN and -Infinity would loop into "NaN years", they count as nothing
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
	return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
