import type { ActionRowBuilder, Guild } from "discord.js";
import { ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { Row } from "../utils/components.js";
import { DiscordTime } from "../utils/format.js";
import { GetDisplayName } from "../utils/memberUtils.js";
import { Clamp } from "../utils/numbers.js";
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

function BuildBirthdayLines(items: SortedBirthday[], guild: Guild, today: DateParts, next: NextBirthdays | null): string {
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
			const isNextUp = !!next && CompareDates(next, birthday) === 0;
			lines.push(`${dayText} · ${name}${hasYear ? ` \`${age}\`` : ""}${isNextUp ? " · next up" : ""}\n`);
		}
	});

	return lines.join("").trim();
}

function BuildNextBirthdayField(next: NextBirthdays | null, guild: Guild): { name: string; value: string } {
	if (!next) return { name: "Next birthday", value: "None coming up" };

	const names = next.group.map((entry) => NameOf(guild, entry.user.discordId));

	return {
		name: `Next birthday, ${DiscordTime(next.at, "R")}`,
		value: names.map((name) => `• ${name}`).join("\n"),
	};
}

// only the number in the id is read, "first" and "last" keep the ids unique
function BuildPageButtons(currentPage: number, pageCount: number): ActionRowBuilder<ButtonBuilder> {
	const onFirstPage = currentPage <= 1;
	const onLastPage = currentPage >= pageCount;

	return Row(
		new ButtonBuilder().setEmoji("⏮️").setStyle(ButtonStyle.Secondary).setCustomId(`${PAGE_BUTTON_ID}:0first`).setDisabled(onFirstPage),
		new ButtonBuilder().setEmoji("◀️").setStyle(ButtonStyle.Primary).setCustomId(`${PAGE_BUTTON_ID}:${currentPage - 1}`).setDisabled(onFirstPage),
		new ButtonBuilder().setEmoji("▶️").setStyle(ButtonStyle.Primary).setCustomId(`${PAGE_BUTTON_ID}:${currentPage + 1}`).setDisabled(onLastPage),
		new ButtonBuilder().setEmoji("⏭️").setStyle(ButtonStyle.Secondary).setCustomId(`${PAGE_BUTTON_ID}:${pageCount}last`).setDisabled(onLastPage),
	);
}

function PageOfNextBirthday(birthdays: SortedBirthday[], next: NextBirthdays | null): number {
	const index = next ? birthdays.findIndex(({ birthday }) => CompareDates(birthday, next) === 0) : -1;

	return index === -1 ? 1 : Math.floor(index / PAGE_SIZE) + 1;
}

export async function GenerateBirthdayPage(guild: Guild, page?: number) {
	const birthdays = await GetSortedBirthdays(guild);
	if (birthdays.length === 0) return null;

	const today = TodayInSweden();
	const next = GetNextBirthdays(birthdays, today);

	const pageCount = Math.ceil(birthdays.length / PAGE_SIZE) || 1;
	const currentPage = Clamp(page ?? PageOfNextBirthday(birthdays, next), 1, pageCount);
	const firstShown = (currentPage - 1) * PAGE_SIZE + 1;
	const lastShown = Math.min(currentPage * PAGE_SIZE, birthdays.length);

	const embed = new EmbedBuilder()
		.setTitle(`🎂 Birthdays · Page ${currentPage}/${pageCount}`)
		.setAuthor({ name: guild.name, iconURL: guild.iconURL() ?? undefined })
		.setColor(BIRTHDAY_COLOR)
		.setFooter({ text: `Showing ${firstShown}-${lastShown} of ${birthdays.length} ・ ${SET_YOURS_FOOTER}` })
		.setDescription(BuildBirthdayLines(birthdays.slice(firstShown - 1, lastShown), guild, today, next))
		.setFields([BuildNextBirthdayField(next, guild)]);

	return { embeds: [embed], components: [BuildPageButtons(currentPage, pageCount)] };
}
