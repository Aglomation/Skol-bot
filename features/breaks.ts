import { randomUUID } from "node:crypto";
import axios from "axios";
import type { GuildMember } from "discord.js";
import { COLORS } from "../utils/embeds.js";
import { SafeError } from "../utils/errorText.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { SwedenToUtc } from "../utils/swedenTime.js";
import { CITIES } from "./verify/options.js";

/**
 * A school break, the dates are "YYYY-MM-DD" and both days are days off
 * end is null when the last day isn't known yet (sommarlov ends when the next school year starts)
 * city is a key of CITIES, null means every city
 */
export type SchoolBreak = { id: string; name: string; start: string; end: string | null; city: string | null };

export const BREAK_COLOR = COLORS.sky;
export const MAX_BREAKS = 30;
export const MAX_BREAK_NAME_LENGTH = 50;

// the breaks differ per school, LBS has a läsårstider page for each of them (the keys are the same as in CITIES)
// Kungsbacka isn't an LBS school, its breaks are added with /admin lov add
const LBS_SLUGS: Record<string, string> = {
	bor: "boras",
	got: "goteborg",
	hal: "halmstad",
	hel: "helsingborg",
	jon: "jonkoping",
	lin: "linkoping",
	lun: "lund",
	mal: "malmo",
	nyk: "nykoping",
	sthn: "stockholmnorra",
	sths: "stockholmsodra",
	tro: "trollhattan",
	vax: "vaxjo",
	ore: "orebro",
};

export const LasarstiderUrl = (city: string): string | null => (LBS_SLUGS[city] ? `https://lbs.se/${LBS_SLUGS[city]}/var-skola/lasarstider/` : null);

// how often the pages are read again, they change about twice a year
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;
// when sommarlov has no known end, it counts as over after this long
const UNKNOWN_END_DAYS = 70;
// a term start at most this many days after the end of a break ends the break (weekends, holidays and studiedagar between)
const TERM_START_GAP_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

// the breaks the staff added, per server
const store = CreateJsonStore<Record<string, SchoolBreak[]>>("./cache/breaks.json", () => ({}));
// the breaks read from lbs.se, per city
// version is the PARSER_VERSION they were read with, a newer parser reads the pages again straight away
type CityBreaks = { fetchedAt: number; breaks: SchoolBreak[]; version?: number };
const PARSER_VERSION = 2;
const lbsStore = CreateJsonStore<Record<string, CityBreaks>>("./cache/lbsBreaks.json", () => ({}));

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const SWEDISH_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Stockholm" });

/** Midnight in Sweden at the start of a "2027-02-22" date, null if it isn't a real date */
export function ParseBreakDate(text: string): number | null {
	const match = DATE_PATTERN.exec(text.trim());
	if (!match) return null;
	return SwedenToUtc(Number(match[1]), Number(match[2]), Number(match[3]), 0, 0);
}

/** The date some days after a "YYYY-MM-DD" date, in the same format */
function AddDays(date: string, days: number): string {
	const start = ParseBreakDate(date) ?? 0;
	// the extra 2 hours always land on the right day, also when the clocks change that night
	return SWEDISH_DATE.format(new Date(start + days * DAY_MS + 2 * 60 * 60 * 1000));
}

/** When the break starts, the first day at midnight */
export const BreakStart = (schoolBreak: SchoolBreak): number => ParseBreakDate(schoolBreak.start) ?? 0;

/** When school starts again, midnight after the last day. A break without a known end counts as over after a while */
export function BreakEnd(schoolBreak: SchoolBreak): number {
	if (!schoolBreak.end) return ParseBreakDate(AddDays(schoolBreak.start, UNKNOWN_END_DAYS)) ?? 0;
	return ParseBreakDate(AddDays(schoolBreak.end, 1)) ?? 0;
}

/** The city of a member from their city role, null if they have none */
export function GetMemberCity(member: GuildMember): string | null {
	return CITIES.find((city) => city.roleId && member.roles.cache.has(city.roleId))?.key ?? null;
}

/**
 * The breaks of a city that haven't ended yet, the next one first
 * A break the staff added for the city replaces the one from lbs.se with the same name
 */
export async function GetUpcomingBreaks(guildId: string, city: string | null, now = Date.now()): Promise<SchoolBreak[]> {
	const added = ((await store.Get())[guildId] ?? []).filter((schoolBreak) => !schoolBreak.city || schoolBreak.city === city);
	const replaced = new Set(added.filter((schoolBreak) => !!schoolBreak.city).map((schoolBreak) => schoolBreak.name.toLowerCase()));
	const fromLbs = (city ? ((await lbsStore.Get())[city]?.breaks ?? []) : []).filter((schoolBreak) => !replaced.has(schoolBreak.name.toLowerCase()));

	return [...added, ...fromLbs].filter((schoolBreak) => BreakEnd(schoolBreak) > now).sort((a, b) => BreakStart(a) - BreakStart(b));
}

/** When the breaks of a city were last read from lbs.se, null if never */
export async function GetLbsFetchedAt(city: string): Promise<number | null> {
	return (await lbsStore.Get())[city]?.fetchedAt ?? null;
}

/**
 * Adds a break, the dates are "YYYY-MM-DD" and both days are part of the break
 * @returns The break, or why it couldn't be added
 */
export async function AddBreak(guildId: string, name: string, start: string, end: string, city: string | null): Promise<SchoolBreak | string> {
	const startsAt = ParseBreakDate(start);
	const lastDay = ParseBreakDate(end);
	if (startsAt === null || lastDay === null) return "Write the dates like `2027-02-22`.";
	if (lastDay < startsAt) return "The break can't end before it starts.";

	const schoolBreak: SchoolBreak = { id: randomUUID().slice(0, 8), name: name.trim(), start: start.trim(), end: end.trim(), city };
	if (BreakEnd(schoolBreak) <= Date.now()) return "That break is already over.";

	const all = await store.Get();
	// ended breaks are cleaned out here, nobody needs them anymore
	const kept = (all[guildId] ?? []).filter((saved) => BreakEnd(saved) > Date.now());
	if (kept.length >= MAX_BREAKS) return `There can be at most ${MAX_BREAKS} breaks, remove one first.`;

	all[guildId] = [...kept, schoolBreak];
	await store.Save();
	return schoolBreak;
}

/** @returns The removed break, null if there was none with that id */
export async function RemoveBreak(guildId: string, id: string): Promise<SchoolBreak | null> {
	const all = await store.Get();
	const removed = all[guildId]?.find((schoolBreak) => schoolBreak.id === id);
	if (!removed) return null;

	all[guildId] = all[guildId].filter((schoolBreak) => schoolBreak.id !== id);
	await store.Save();
	return removed;
}

/** "Göteborg" for a city key, "every city" for null */
export const CityName = (city: string | null): string => (city ? (CITIES.find((option) => option.key === city)?.label ?? city) : "every city");

/** The autocomplete list for /admin lov remove, only the added ones (the ones from lbs.se can't be removed) */
export async function GetBreakChoices(guildId: string, typed: string): Promise<{ name: string; value: string }[]> {
	const search = typed.toLowerCase();
	return ((await store.Get())[guildId] ?? [])
		.filter((schoolBreak) => BreakEnd(schoolBreak) > Date.now() && schoolBreak.name.toLowerCase().includes(search))
		.slice(0, 25)
		.map((schoolBreak) => ({ name: `${schoolBreak.name}, ${CityName(schoolBreak.city)} (${schoolBreak.start} to ${schoolBreak.end})`, value: schoolBreak.id }));
}

// ---- Reading the läsårstider pages ----

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
// "26-30 oktober", "22 - 25 mars", "30 mars - 2 april", "21 dec - 8 jan"
const RANGE = /(\d{1,2})\s*([a-zåäö]+)?\.?\s*[-–—]\s*(\d{1,2})\s*([a-zåäö]+)/i;
const SINGLE = /(\d{1,2})\s+([a-zåäö]+)/gi;
const TERM = /(höst|vår)termin\w*\s+(\d{4})/i;

const MonthOf = (word: string | undefined): number | null => {
	const index = word ? MONTHS.indexOf(word.slice(0, 3).toLowerCase()) : -1;
	return index < 0 ? null : index + 1;
};

/** The page as lines of text, only the main part */
function PageLines(html: string): string[] {
	const main = /<main[\s\S]*?<\/main>/i.exec(html)?.[0] ?? html;
	const text = main
		.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
		.replace(/<br\s*\/?>|<\/(p|li|h\d|div|tr|td)>/gi, "\n")
		.replace(/<[^>]+>/g, "")
		.replace(/&nbsp;/g, " ")
		.replace(/&#8211;|&ndash;/g, "-")
		.replace(/&amp;/g, "&");
	return text
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);
}

/**
 * Reads the breaks from the text of a läsårstider page, like "Sportlov: v. 8 (22-26 februari)" under "Vårterminen 2027"
 * Sommarlov isn't on the page, it starts the day after the last skolavslutning
 * @returns The breaks, empty if the page didn't look like expected
 */
export function ParseLasarstider(html: string, city: string): SchoolBreak[] {
	const breaks: SchoolBreak[] = [];
	const endDates: string[] = [];
	const termStarts: string[] = [];
	let term: { autumn: boolean; year: number } | null = null;

	// the autumn term holds dates in january of the next year (the end of jullov)
	const ToDate = (day: number, month: number): string | null => {
		if (!term) return null;
		const year = term.autumn && month < 7 ? term.year + 1 : term.year;
		const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
		return ParseBreakDate(date) === null ? null : date;
	};
	// every "8 januari" in a text, as dates
	const Dates = (text: string): string[] =>
		[...text.matchAll(SINGLE)].flatMap((match) => {
			const month = MonthOf(match[2]);
			const date = month ? ToDate(Number(match[1]), month) : null;
			return date ? [date] : [];
		});

	for (const line of PageLines(html)) {
		const termMatch = TERM.exec(line);
		if (termMatch) {
			term = { autumn: termMatch[1].toLowerCase() === "höst", year: Number(termMatch[2]) };
			continue;
		}

		const colon = line.indexOf(":");
		if (colon < 0 || !term) continue;
		const label = line.slice(0, colon).trim();
		// "v.44 (26-30 oktober)", the dates are in the brackets when there are any
		const value = /\(([^)]*)\)/.exec(line.slice(colon + 1))?.[1] ?? line.slice(colon + 1);

		if (/lov$/i.test(label)) {
			const range = RANGE.exec(value);
			if (!range) continue;
			const endMonth = MonthOf(range[4]);
			const startMonth = MonthOf(range[2]) ?? endMonth;
			if (!startMonth || !endMonth) continue;

			const start = ToDate(Number(range[1]), startMonth);
			const end = ToDate(Number(range[3]), endMonth);
			if (!start || !end || end < start) continue;

			const name = label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();
			breaks.push({ id: `lbs-${city}-${name.toLowerCase()}-${start}`, name, start, end, city });
		} else if (/skolavslutning/i.test(label)) {
			endDates.push(...Dates(value));
		} else if (/terminstart/i.test(label)) {
			// "11 januari (8 januari är studiedag)", the date in the brackets isn't the start here
			termStarts.push(...Dates(line.slice(colon + 1).replace(/\([^)]*\)/g, "")));
		}
	}

	// the jullov dates on the pages don't match when school starts: Växjö has "21 dec - 13 jan" but starts on the 8th,
	// Göteborg has "21 dec - 5 jan" and starts on the 8th (the days between are a holiday and a studiedag)
	// so a break that ends close to a term start ends the day before it, that is when the students are back
	for (const schoolBreak of breaks) {
		if (!schoolBreak.end) continue;
		const latest = AddDays(schoolBreak.end, TERM_START_GAP_DAYS);
		const termStart = termStarts.filter((date) => date > schoolBreak.start && date <= latest).sort()[0];
		if (termStart) schoolBreak.end = AddDays(termStart, -1);
	}

	if (endDates.length > 0) {
		const start = AddDays(endDates.sort().at(-1) as string, 1);
		breaks.push({ id: `lbs-${city}-sommarlov-${start}`, name: "Sommarlov", start, end: null, city });
	}

	return breaks;
}

/**
 * Reads the läsårstider pages again, at most once a day per city
 * A page that can't be read or doesn't look right keeps the breaks from before, an empty list would be worse
 */
export async function RefreshLbsBreaks(force = false): Promise<void> {
	const all = await lbsStore.Get();
	let changed = false;

	for (const city of Object.keys(LBS_SLUGS)) {
		if (!force && all[city]?.version === PARSER_VERSION && Date.now() - all[city].fetchedAt < REFRESH_AFTER_MS) continue;

		try {
			const response = await axios.get<string>(LasarstiderUrl(city) as string, { timeout: 15000, responseType: "text" });
			const breaks = ParseLasarstider(response.data, city);
			// a real page has at least höstlov, jullov, sportlov and påsklov
			if (breaks.length < 3) {
				console.error(`The läsårstider page of ${city} didn't look like expected, keeping the old breaks.`);
				continue;
			}

			all[city] = { fetchedAt: Date.now(), breaks, version: PARSER_VERSION };
			changed = true;
		} catch (error) {
			console.error(`Could not read the läsårstider of ${city}:`, SafeError(error));
		}

		// no need to hurry, a second between the pages is kinder to their site
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}

	if (changed) await lbsStore.Save();
}
