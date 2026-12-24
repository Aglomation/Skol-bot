import { DAY_MS } from "./duration.js";

export type DateParts = { year: number; month: number; day: number };
export type ClockTime = { hour: number; minute: number };
type SwedenParts = DateParts & ClockTime & { weekday: number };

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

export const TodayInSweden = (): DateParts => GetSwedenParts(Date.now());

function MsAheadOfUtc(timestamp: number): number {
	const parts = GetSwedenParts(timestamp);
	const wholeMinute = timestamp - (timestamp % 60000);
	return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - wholeMinute;
}

export function SwedenToUtc({ year, month, day }: DateParts, hour = 0, minute = 0): number | null {
	const wanted = Date.UTC(year, month - 1, day, hour, minute);
	const first = wanted - MsAheadOfUtc(wanted);
	// looked up again, the first one can be from the other side of a DST switch
	const result = wanted - MsAheadOfUtc(first);

	// a time that doesn't exist (31/2, or the hour skipped in spring) comes back as another one
	const check = GetSwedenParts(result);
	const matches = check.year === year && check.month === month && check.day === day && check.hour === hour && check.minute === minute;
	return matches ? result : null;
}

const TwoDigits = (number: number) => String(number).padStart(2, "0");

export const DateText = ({ year, month, day }: DateParts): string => `${year}-${TwoDigits(month)}-${TwoDigits(day)}`;

export const SwedenDate = (timestamp: number): string => DateText(GetSwedenParts(timestamp));

export const UtcMidnight = ({ year, month, day }: DateParts): number => Date.UTC(year, month - 1, day);

export function AddDays(date: DateParts, days: number): DateParts {
	const moved = new Date(UtcMidnight(date) + days * DAY_MS);
	return { year: moved.getUTCFullYear(), month: moved.getUTCMonth() + 1, day: moved.getUTCDate() };
}

/** "2026-12-24" or "20261224", null if the date doesn't exist (like the 31st of February) */
export function ParseDate(text: string): DateParts | null {
	const parts = text.trim().match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
	if (!parts) return null;

	const [year, month, day] = parts.slice(1).map(Number);
	const date = { year, month, day };
	return DateText(AddDays(date, 0)) === DateText(date) ? date : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

export function SwedishMonth(name: string): number | null {
	const index = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
	return index === -1 ? null : index + 1;
}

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

/** "14:30", "imorgon 8:00", "fredag kl 15:00", "24/12 18:00" or "2026-12-24" */
export function ParseSwedenTime(text: string, defaultTime: ClockTime | null, now = Date.now()): number | null {
	let rest = text.trim().toLowerCase().replace(/\s+/g, " ");
	const today = GetSwedenParts(now);

	let time: ClockTime | null = null;
	const timeMatch = rest.match(/(?:^| )(?:kl\.? ?)?(\d{1,2})[:.](\d{2})$/);
	if (timeMatch) {
		time = { hour: Number(timeMatch[1]), minute: Number(timeMatch[2]) };
		if (time.hour > 23 || time.minute > 59) return null;
		rest = rest.slice(0, timeMatch.index).trim();
	}

	const clock = time ?? defaultTime;
	if (!clock) return null;

	const At = (date: DateParts) => SwedenToUtc(date, clock.hour, clock.minute);
	const iso = rest.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
	const dayMonth = rest.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);

	if (rest === "") {
		if (!time) return null;
		const result = At(today);
		return result !== null && result > now ? result : At(AddDays(today, 1));
	}
	if (TODAY_WORDS.includes(rest)) return At(today);
	if (TOMORROW_WORDS.includes(rest)) return At(AddDays(today, 1));
	if (Object.hasOwn(WEEKDAY_WORDS, rest)) {
		const date = AddDays(today, (WEEKDAY_WORDS[rest] - today.weekday + 7) % 7);
		const result = At(date);
		return result !== null && result <= now ? At(AddDays(date, 7)) : result;
	}
	if (iso) return At({ year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) });
	if (dayMonth) {
		const date = { year: dayMonth[3] ? Number(dayMonth[3]) : today.year, month: Number(dayMonth[2]), day: Number(dayMonth[1]) };
		const result = At(date);
		return !dayMonth[3] && result !== null && result <= now ? At({ ...date, year: date.year + 1 }) : result;
	}
	return null;
}
