export type SwedenParts = {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	weekday: number;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const FORMAT = new Intl.DateTimeFormat("en-US", {
	timeZone: "Europe/Stockholm",
	hourCycle: "h23",
	weekday: "short",
	year: "numeric",
	month: "numeric",
	day: "numeric",
	hour: "numeric",
	minute: "numeric",
});

/**
 * The date and time in Sweden at that moment, weekday 0 is Sunday
 */
export function GetSwedenParts(timestamp: number): SwedenParts {
	const parts = FORMAT.formatToParts(new Date(timestamp));
	const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";

	return {
		year: Number(get("year")),
		month: Number(get("month")),
		day: Number(get("day")),
		hour: Number(get("hour")) % 24,
		minute: Number(get("minute")),
		weekday: WEEKDAYS.indexOf(get("weekday")),
	};
}

// how far Swedish time is ahead of UTC at that moment, in ms
function OffsetAt(timestamp: number): number {
	const parts = GetSwedenParts(timestamp);
	const wholeMinute = timestamp - (timestamp % 60000);
	return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - wholeMinute;
}

/**
 * The UTC time of a date and time in Sweden
 * The offset is looked up twice so a date on the other side of a DST switch still gets the right one
 * @returns null if that time doesn't exist in Sweden (the hour skipped when the clocks go forward)
 */
export function SwedenToUtc(year: number, month: number, day: number, hour: number, minute: number): number | null {
	const wanted = Date.UTC(year, month - 1, day, hour, minute);
	const first = wanted - OffsetAt(wanted);
	const result = wanted - OffsetAt(first);

	const check = GetSwedenParts(result);
	const matches = check.year === year && check.month === month && check.day === day && check.hour === hour && check.minute === minute;
	return matches ? result : null;
}

// ---- Reading a time someone typed, for /remind at and /deadline ----

// Swedish and English, short and long, weekday 0 is Sunday like GetSwedenParts
const WEEKDAY_WORDS: Record<string, number> = {
	söndag: 0, sön: 0, sunday: 0, sun: 0,
	måndag: 1, mån: 1, monday: 1, mon: 1,
	tisdag: 2, tis: 2, tuesday: 2, tue: 2,
	onsdag: 3, ons: 3, wednesday: 3, wed: 3,
	torsdag: 4, tor: 4, thursday: 4, thu: 4,
	fredag: 5, fre: 5, friday: 5, fri: 5,
	lördag: 6, lör: 6, saturday: 6, sat: 6,
};
const TODAY_WORDS = ["idag", "i dag", "today"];
const TOMORROW_WORDS = ["imorgon", "i morgon", "imorn", "tomorrow"];

type DateParts = { year: number; month: number; day: number };

/** The date some days later, months and years roll over by themselves */
function AddDays(date: DateParts, days: number): DateParts {
	const moved = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
	return { year: moved.getUTCFullYear(), month: moved.getUTCMonth() + 1, day: moved.getUTCDate() };
}

/**
 * Reads a date and time in Swedish time, like "14:30", "imorgon 8:00", "fredag 15:00", "24/12 18:00" or "2026-12-24"
 * A time alone that has passed today is tomorrow, a weekday is the next one, a date without a year is the next time it comes
 * @param defaultTime Used when only a date is written
 * @returns The time in ms, null if it can't be read or doesn't exist (31/2, or the hour skipped when the clocks change)
 */
export function ParseSwedenTime(text: string, defaultTime: { hour: number; minute: number }, now = Date.now()): number | null {
	let rest = text.trim().toLowerCase().replace(/\s+/g, " ");
	const today = GetSwedenParts(now);

	// the time is last, "kl" in front of it is fine
	let time: { hour: number; minute: number } | null = null;
	const timeMatch = rest.match(/(?:^| )(?:kl\.? ?)?(\d{1,2})[:.](\d{2})$/);
	if (timeMatch) {
		time = { hour: Number(timeMatch[1]), minute: Number(timeMatch[2]) };
		if (time.hour > 23 || time.minute > 59) return null;
		rest = rest.slice(0, timeMatch.index).trim();
	}

	const At = (date: DateParts, at = time ?? defaultTime) => SwedenToUtc(date.year, date.month, date.day, at.hour, at.minute);
	const iso = rest.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
	const dayMonth = rest.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);

	if (rest === "") {
		if (!time) return null;
		// a time that already passed today means tomorrow
		const result = At(today);
		return result !== null && result <= now ? At(AddDays(today, 1)) : result;
	}
	if (TODAY_WORDS.includes(rest)) return At(today);
	if (TOMORROW_WORDS.includes(rest)) return At(AddDays(today, 1));
	if (rest in WEEKDAY_WORDS) {
		const date = AddDays(today, (WEEKDAY_WORDS[rest] - today.weekday + 7) % 7);
		const result = At(date);
		// today's weekday after the time has passed is next week
		return result !== null && result <= now ? At(AddDays(date, 7)) : result;
	}
	if (iso) return At({ year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) });
	if (dayMonth) {
		const date = { year: dayMonth[3] ? Number(dayMonth[3]) : today.year, month: Number(dayMonth[2]), day: Number(dayMonth[1]) };
		const result = At(date);
		// without a year it is the next 24/12, not the one that passed
		return !dayMonth[3] && result !== null && result <= now ? At({ ...date, year: date.year + 1 }) : result;
	}
	return null;
}
