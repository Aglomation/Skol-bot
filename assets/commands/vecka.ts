import type { ChatInputCommandInteraction } from "discord.js";
import { EmbedBuilder, SlashCommandBuilder } from "discord.js";
import { DAY_MS } from "../../utils/duration.js";
import { COLORS, Fail } from "../../utils/embeds.js";
import type { TimeStyle } from "../../utils/format.js";
import { DiscordTime } from "../../utils/format.js";
import { Respond } from "../../utils/respond.js";
import type { DateParts } from "../../utils/swedenTime.js";
import { AddDays, ParseDate, SwedenToUtc, TodayInSweden, UtcMidnight } from "../../utils/swedenTime.js";

type Holiday = { name: string; date: DateParts };

// 1 is Monday and 7 is Sunday
const Weekday = (date: DateParts): number => new Date(UtcMidnight(date)).getUTCDay() || 7;

const FirstWeekdayFrom = (from: DateParts, weekday: number): DateParts => AddDays(from, (weekday - Weekday(from) + 7) % 7);

function GetIsoWeek(date: DateParts): number {
	// a week belongs to the year its Thursday is in
	const thursday = AddDays(date, 4 - Weekday(date));
	const daysBefore = (UtcMidnight(thursday) - UtcMidnight({ year: thursday.year, month: 1, day: 1 })) / DAY_MS;
	return Math.floor(daysBefore / 7) + 1;
}

const GetWeekRange = (date: DateParts): { start: DateParts; end: DateParts } => ({
	start: AddDays(date, 1 - Weekday(date)),
	end: AddDays(date, 7 - Weekday(date)),
});

// Meeus/Jones/Butcher algorithm. I stole this entire thing from google no idea how it works
function GetEaster(year: number): DateParts {
	const a = year % 19;
	const b = Math.floor(year / 100);
	const c = year % 100;
	const d = Math.floor(b / 4);
	const e = b % 4;
	const f = Math.floor((b + 8) / 25);
	const g = Math.floor((b - f + 1) / 3);
	const h = (19 * a + b - d - g + 15) % 30;
	const i = Math.floor(c / 4);
	const k = c % 4;
	const l = (32 + 2 * e + 2 * i - h - k) % 7;
	const m = Math.floor((a + 11 * h + 22 * l) / 451);
	const month = Math.floor((h + l - 7 * m + 114) / 31);
	const day = ((h + l - 7 * m + 114) % 31) + 1;
	return { year, month, day };
}

function GetHolidays(year: number): Holiday[] {
	const easter = GetEaster(year);
	const On = (month: number, day: number): DateParts => ({ year, month, day });

	return [
		{ name: "Nyårsdagen", date: On(1, 1) },
		{ name: "Trettondedag jul", date: On(1, 6) },
		{ name: "Långfredagen", date: AddDays(easter, -2) },
		{ name: "Påskdagen", date: easter },
		{ name: "Annandag påsk", date: AddDays(easter, 1) },
		{ name: "Första maj", date: On(5, 1) },
		{ name: "Kristi himmelsfärdsdag", date: AddDays(easter, 39) },
		{ name: "Pingstdagen", date: AddDays(easter, 49) },
		{ name: "Sveriges nationaldag", date: On(6, 6) },
		{ name: "Midsommarafton", date: FirstWeekdayFrom(On(6, 19), 5) },
		{ name: "Midsommardagen", date: FirstWeekdayFrom(On(6, 20), 6) },
		{ name: "Alla helgons dag", date: FirstWeekdayFrom(On(10, 31), 6) },
		{ name: "Julafton", date: On(12, 24) },
		{ name: "Juldagen", date: On(12, 25) },
		{ name: "Annandag jul", date: On(12, 26) },
		{ name: "Nyårsafton", date: On(12, 31) },
	].sort((a, b) => UtcMidnight(a.date) - UtcMidnight(b.date));
}

const GetHolidayOn = (date: DateParts): string | null =>
	GetHolidays(date.year).find((holiday) => UtcMidnight(holiday.date) === UtcMidnight(date))?.name ?? null;

const GetNextDayOff = (after: DateParts): Holiday | null =>
	[...GetHolidays(after.year), ...GetHolidays(after.year + 1)].find(({ date }) => UtcMidnight(date) > UtcMidnight(after) && Weekday(date) <= 5) ?? null;

const TimeOn = (date: DateParts, hour: number, style: TimeStyle) => DiscordTime(SwedenToUtc(date, hour) ?? 0, style);
// at noon it is the same day in most of the world
const Day = (date: DateParts) => TimeOn(date, 12, "D");

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("week")
		.setDescription("Shows the week number and the next day off")
		.addStringOption((option) =>
			option.setName("date").setDescription("A date to look up (YYYY-MM-DD), default is today"),
		),

	async execute(interaction: ChatInputCommandInteraction) {
		const input = interaction.options.getString("date");
		const date = input ? ParseDate(input) : TodayInSweden();
		if (!date) {
			await Respond(interaction, Fail("Use **YYYY-MM-DD**, like 2026-12-24."));
			return;
		}

		const { start, end } = GetWeekRange(date);
		const holiday = GetHolidayOn(date);
		const next = GetNextDayOff(date);

		const lines = [`${Day(start)} to ${Day(end)}`];
		if (holiday) lines.push(`${input ? "That day is" : "Today is"} **${holiday}**`);
		if (next) lines.push(`Next day off: **${next.name}**, ${Day(next.date)} (${TimeOn(next.date, 0, "R")})`);

		const embed = new EmbedBuilder()
			.setTitle(`📅 Week ${GetIsoWeek(date)}`)
			.setColor(COLORS.info)
			.setDescription(lines.join("\n"))
			.setFooter({ text: "Public holidays only, use /lov for school breaks" });

		await interaction.reply({ embeds: [embed] });
	},
};

export default command;
