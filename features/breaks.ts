import { randomUUID } from "node:crypto";
import type { GuildMember } from "discord.js";
import { Wait } from "../utils/async.js";
import type { Choice } from "../utils/choices.js";
import { FindChoices, ToChoice } from "../utils/choices.js";
import { DAY_MS } from "../utils/duration.js";
import { COLORS } from "../utils/embeds.js";
import { SafeError } from "../utils/errorText.js";
import { SplitList } from "../utils/format.js";
import { Download } from "../utils/http.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { AddDays, DateText, ParseDate, SwedenToUtc, SwedishMonth, UtcMidnight } from "../utils/swedenTime.js";
import { CITIES } from "./verify/options.js";

export type SchoolBreak = {
	id: string;
	name: string;
	start: string; // "2027-02-22"
	end: string | null; // the last day off, null when it isn't known yet (sommarlov)
	city: string | null; // null is every city
};

export const BREAK_COLOR = COLORS.sky;
const MAX_BREAKS = 30;
export const MAX_BREAK_NAME_LENGTH = 50;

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

const REFRESH_AFTER_MS = DAY_MS;
const DAYS_WHEN_END_UNKNOWN = 70;
const TERM_START_GAP_DAYS = 14;
const MIN_BREAKS_ON_PAGE = 3;

const staffStore = CreateJsonStore<Record<string, SchoolBreak[]>>("./cache/breaks.json", () => ({}));

type CityBreaks = { fetchedAt: number; breaks: SchoolBreak[]; version?: number };
// raise it when the parser changes, then every page is read again straight away
const PARSER_VERSION = 2;
const lbsStore = CreateJsonStore<Record<string, CityBreaks>>("./cache/lbsBreaks.json", () => ({}));

function DaysAfter(date: string, days: number): string {
	const parsed = ParseDate(date);
	return parsed ? DateText(AddDays(parsed, days)) : date;
}

function Midnight(date: string): number {
	const parsed = ParseDate(date);
	return (parsed && SwedenToUtc(parsed)) ?? 0;
}

export const BreakStart = (schoolBreak: SchoolBreak): number => Midnight(schoolBreak.start);

export const BreakEnd = ({ start, end }: SchoolBreak): number => Midnight(end ? DaysAfter(end, 1) : DaysAfter(start, DAYS_WHEN_END_UNKNOWN));

export function GetMemberCity(member: GuildMember): string | null {
	return CITIES.find((city) => city.roleId && member.roles.cache.has(city.roleId))?.key ?? null;
}

export async function GetUpcomingBreaks(guildId: string, city: string | null, now = Date.now()): Promise<SchoolBreak[]> {
	const added = ((await staffStore.Get())[guildId] ?? []).filter((schoolBreak) => !schoolBreak.city || schoolBreak.city === city);
	const replaced = new Set(added.filter((schoolBreak) => !!schoolBreak.city).map((schoolBreak) => schoolBreak.name.toLowerCase()));
	const fromLbs = (city ? ((await lbsStore.Get())[city]?.breaks ?? []) : []).filter((schoolBreak) => !replaced.has(schoolBreak.name.toLowerCase()));

	return [...added, ...fromLbs].filter((schoolBreak) => BreakEnd(schoolBreak) > now).sort((a, b) => BreakStart(a) - BreakStart(b));
}

export async function GetLbsFetchedAt(city: string): Promise<number | null> {
	return (await lbsStore.Get())[city]?.fetchedAt ?? null;
}

export async function AddBreak(guildId: string, name: string, start: string, end: string, city: string | null): Promise<SchoolBreak | Problem> {
	const firstDay = ParseDate(start);
	const lastDay = ParseDate(end);
	if (!firstDay || !lastDay) return "Write the dates like `2027-02-22`.";
	if (UtcMidnight(lastDay) < UtcMidnight(firstDay)) return "The break can't end before it starts.";

	const schoolBreak: SchoolBreak = { id: randomUUID().slice(0, 8), name: name.trim(), start: DateText(firstDay), end: DateText(lastDay), city };
	if (BreakEnd(schoolBreak) <= Date.now()) return "That break is already over.";

	const all = await staffStore.Get();
	const notEnded = (all[guildId] ?? []).filter((saved) => BreakEnd(saved) > Date.now());
	if (notEnded.length >= MAX_BREAKS) return `There can be at most ${MAX_BREAKS} breaks, remove one first.`;

	all[guildId] = [...notEnded, schoolBreak];
	await staffStore.Save();
	return schoolBreak;
}

export async function RemoveBreak(guildId: string, id: string): Promise<SchoolBreak | null> {
	const all = await staffStore.Get();
	const removed = all[guildId]?.find((schoolBreak) => schoolBreak.id === id);
	if (!removed) return null;

	all[guildId] = all[guildId].filter((schoolBreak) => schoolBreak.id !== id);
	await staffStore.Save();
	return removed;
}

export const CityName = (city: string | null): string => (city ? (CITIES.find((option) => option.key === city)?.label ?? city) : "every city");

export async function GetBreakChoices(guildId: string, typed: string): Promise<Choice[]> {
	const breaks = ((await staffStore.Get())[guildId] ?? []).filter((schoolBreak) => BreakEnd(schoolBreak) > Date.now());
	return FindChoices(
		breaks,
		typed,
		(schoolBreak) => schoolBreak.name,
		(schoolBreak) => ToChoice(`${schoolBreak.name}, ${CityName(schoolBreak.city)} (${schoolBreak.start} to ${schoolBreak.end})`, schoolBreak.id),
	);
}

// "26-30 oktober", "21 dec - 8 jan"
const RANGE = /(\d{1,2})\s*([a-zåäö]+)?\.?\s*[-–—]\s*(\d{1,2})\s*([a-zåäö]+)/i;
const SINGLE = /(\d{1,2})\s+([a-zåäö]+)/gi;
const TERM = /(höst|vår)termin\w*\s+(\d{4})/i;

function PageLines(html: string): string[] {
	const main = /<main[\s\S]*?<\/main>/i.exec(html)?.[0] ?? html;
	const text = main
		.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
		.replace(/<br\s*\/?>|<\/(p|li|h\d|div|tr|td)>/gi, "\n")
		.replace(/<[^>]+>/g, "")
		.replace(/&nbsp;/g, " ")
		.replace(/&#8211;|&ndash;/g, "-")
		.replace(/&amp;/g, "&");
	return SplitList(text);
}

// a page has "Vårterminen 2027" and under it lines like "Sportlov: v. 8 (22-26 februari)"
export function ParseLasarstider(html: string, city: string): SchoolBreak[] {
	const breaks: SchoolBreak[] = [];
	const endDates: string[] = [];
	const termStarts: string[] = [];
	let term: { autumn: boolean; year: number } | null = null;

	const ToDate = (day: number, month: number): string | null => {
		if (!term) return null;
		const year = term.autumn && month < 7 ? term.year + 1 : term.year;
		const date = DateText({ year, month, day });
		return ParseDate(date) && date;
	};
	const FindDates = (text: string): string[] =>
		[...text.matchAll(SINGLE)].flatMap((match) => {
			const month = SwedishMonth(match[2]);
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
		const value = /\(([^)]*)\)/.exec(line.slice(colon + 1))?.[1] ?? line.slice(colon + 1);

		if (/lov$/i.test(label)) {
			const range = RANGE.exec(value);
			if (!range) continue;
			const endMonth = SwedishMonth(range[4]);
			const startMonth = SwedishMonth(range[2] ?? "") ?? endMonth;
			if (!startMonth || !endMonth) continue;

			const start = ToDate(Number(range[1]), startMonth);
			const end = ToDate(Number(range[3]), endMonth);
			if (!start || !end || end < start) continue;

			const name = label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();
			breaks.push({ id: `lbs-${city}-${name.toLowerCase()}-${start}`, name, start, end, city });
		} else if (/skolavslutning/i.test(label)) {
			endDates.push(...FindDates(value));
		} else if (/terminstart/i.test(label)) {
			// the brackets have another date here, "11 januari (8 januari är studiedag)"
			termStarts.push(...FindDates(line.slice(colon + 1).replace(/\([^)]*\)/g, "")));
		}
	}

	// jullov on the pages often doesn't match when school starts (Växjö has "21 dec - 13 jan" but starts on the 8th), the term start is right
	for (const schoolBreak of breaks) {
		if (!schoolBreak.end) continue;
		const latest = DaysAfter(schoolBreak.end, TERM_START_GAP_DAYS);
		const termStart = termStarts.filter((date) => date > schoolBreak.start && date <= latest).sort()[0];
		if (termStart) schoolBreak.end = DaysAfter(termStart, -1);
	}

	// sommarlov isn't on the page
	if (endDates.length > 0) {
		const start = DaysAfter(endDates.sort().at(-1) as string, 1);
		breaks.push({ id: `lbs-${city}-sommarlov-${start}`, name: "Sommarlov", start, end: null, city });
	}

	return breaks;
}

export async function RefreshLbsBreaks(force = false): Promise<void> {
	const all = await lbsStore.Get();
	let changed = false;

	for (const city of Object.keys(LBS_SLUGS)) {
		if (!force && all[city]?.version === PARSER_VERSION && Date.now() - all[city].fetchedAt < REFRESH_AFTER_MS) continue;

		try {
			const response = await Download<string>(LasarstiderUrl(city) as string, { responseType: "text" });
			const breaks = ParseLasarstider(response.data, city);
			if (breaks.length < MIN_BREAKS_ON_PAGE) {
				console.error(`The läsårstider page of ${city} didn't look like expected, keeping the old breaks.`);
				continue;
			}

			all[city] = { fetchedAt: Date.now(), breaks, version: PARSER_VERSION };
			changed = true;
		} catch (error) {
			console.error(`Could not read the läsårstider of ${city}:`, SafeError(error));
		}

		await Wait(1000); // kinder to their site
	}

	if (changed) await lbsStore.Save();
}
