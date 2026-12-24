import type { Guild } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { GetPage } from "../utils/arrays.js";
import { PageButtons } from "../utils/components.js";
import { DiscordTime } from "../utils/format.js";
import { GetDisplayName } from "../utils/memberUtils.js";
import type { DateParts } from "../utils/swedenTime.js";
import { TodayInSweden } from "../utils/swedenTime.js";
import type { NextBirthdays, SortedBirthday } from "./birthdays.js";
import { AgeToday, BIRTHDAY_COLOR, CompareDates, GetNextBirthdays, GetSortedBirthdays, HasBirthYear, MonthName, SET_YOURS_FOOTER } from "./birthdays.js";

const PAGE_SIZE = 25;
const PAGE_BUTTON_ID = "birthdaychangepage";

const NameOf = (guild: Guild, userId: string): string => GetDisplayName(guild, userId) ?? `<@${userId}>`;

function OrdinalSuffix(day: number): string {
	if (day >= 11 && day <= 13) return "th";

	return ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th";
}

function BuildBirthdayLines(items: SortedBirthday[], guild: Guild, today: DateParts, next: NextBirthdays): string {
	const todayMarker = `-# ${today.day}${OrdinalSuffix(today.day)}, today\n`;
	const lines: string[] = [];
	let markerPlaced = false;
	let lastMonth: number | null = null;

	items.forEach(({ user, birthday }, index) => {
		const previous = items[index - 1]?.birthday;
		const isAfterToday = CompareDates(birthday, today) > 0;
		const previousWasEarlierThisMonth = !!previous && previous.month === today.month && CompareDates(previous, today) <= 0;

		if (!markerPlaced && previousWasEarlierThisMonth && isAfterToday) {
			lines.push(todayMarker);
			markerPlaced = true;
		}

		if (lastMonth !== birthday.month) {
			lines.push(`### ${MonthName(birthday.month)}\n`);
			lastMonth = birthday.month;

			if (!markerPlaced && birthday.month === today.month && isAfterToday) {
				lines.push(todayMarker);
				markerPlaced = true;
			}
		}

		const isToday = CompareDates(birthday, today) === 0;
		if (isToday && !markerPlaced) {
			lines.push(todayMarker);
			markerPlaced = true;
		}

		const name = NameOf(guild, user.discordId);
		const dayText = `**${birthday.day}${OrdinalSuffix(birthday.day)}**`;
		const hasYear = HasBirthYear(birthday);
		const age = AgeToday(birthday, today);

		if (isToday) {
			lines.push(`${dayText} · **${name}** ${hasYear ? `turns ${age} today 🎂` : "🎂"}\n`);
		} else {
			const isNextUp = CompareDates(next, birthday) === 0;
			lines.push(`${dayText} · ${name}${hasYear ? ` \`${age}\`` : ""}${isNextUp ? " · next up" : ""}\n`);
		}
	});

	return lines.join("").trim();
}

function BuildNextBirthdayField(next: NextBirthdays, guild: Guild): { name: string; value: string } {
	const names = next.group.map((entry) => NameOf(guild, entry.user.discordId));

	return {
		name: `Next birthday, ${DiscordTime(next.at, "R")}`,
		value: names.map((name) => `• ${name}`).join("\n"),
	};
}

const PageOfNextBirthday = (birthdays: SortedBirthday[], next: NextBirthdays): number =>
	Math.floor(birthdays.findIndex(({ birthday }) => CompareDates(birthday, next) === 0) / PAGE_SIZE) + 1;

export async function GenerateBirthdayPage(guild: Guild, wantedPage?: number) {
	const birthdays = await GetSortedBirthdays(guild);
	const today = TodayInSweden();
	const next = GetNextBirthdays(birthdays, today);
	if (!next) return null;

	const { shown, start, page, pageCount } = GetPage(birthdays, wantedPage ?? PageOfNextBirthday(birthdays, next), PAGE_SIZE);

	const embed = new EmbedBuilder()
		.setTitle(`🎂 Birthdays · Page ${page}/${pageCount}`)
		.setAuthor({ name: guild.name, iconURL: guild.iconURL() ?? undefined })
		.setColor(BIRTHDAY_COLOR)
		.setFooter({ text: `Showing ${start + 1}-${start + shown.length} of ${birthdays.length} ・ ${SET_YOURS_FOOTER}` })
		.setDescription(BuildBirthdayLines(shown, guild, today, next))
		.setFields([BuildNextBirthdayField(next, guild)]);

	return { embeds: [embed], components: [PageButtons(PAGE_BUTTON_ID, page, pageCount)] };
}
