import type { ChatInputCommandInteraction, Guild, SlashCommandSubcommandBuilder } from "discord.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	MessageFlags,
} from "discord.js";
import type { BirthdayDate, NextBirthdays, SortedBirthday } from "../../../utils/birthdayUtils.js";
import { BIRTHDAY_COLOR, GetNextBirthdays, GetSortedBirthdays, HasBirthYear, TodayInSweden } from "../../../utils/birthdayUtils.js";
import { GetDisplayName } from "../../../utils/memberUtils.js";
import { NumToMonth } from "../../../utils/stringConvert.js";
import { Fail, Warn } from "../../../utils/embeds.js";
import { AgeOn, SET_YOURS_FOOTER } from "./shared.js";

const PAGE_SIZE = 25;

// the buttons are handled in assets/buttons/birthdaychangepage.ts
const PAGE_BUTTON_ID = "birthdaychangepage";

type MonthDay = { month: number; day: number };

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
		.setName("list")
		.setDescription("Shows all birthdays")
		.setDescriptionLocalizations({
			"sv-SE": "Visar alla födelsedagar",
		});

const OrdinalSuffix = (day: number) => {
	if (day >= 11 && day <= 13) return "th";
	switch (day % 10) {
		case 1: return "st";
		case 2: return "nd";
		case 3: return "rd";
		default: return "th";
	}
};

const CompareDates = (a: MonthDay, b: MonthDay) => (a.month !== b.month ? a.month - b.month : a.day - b.day);

/**
 * The lines of one page, with a month header when the month changes and a marker where today is
 */
function BuildPageLines(guild: Guild, pageItems: SortedBirthday[], today: BirthdayDate, next: NextBirthdays | null): string[] {
	const lines: string[] = [];
	const todayLine = `-# ▫️ ${today.day}${OrdinalSuffix(today.day)} Today's date \n`;
	let hasInsertedToday = false;
	let lastMonth: number | null = null;

	for (let i = 0; i < pageItems.length; i++) {
		const { user, birthday } = pageItems[i];
		if (!birthday) continue;

		// today falls between the last birthday and this one in the same month
		const prevBirthday = i > 0 ? pageItems[i - 1].birthday : null;
		if (
			!hasInsertedToday &&
			prevBirthday &&
			prevBirthday.month === today.month &&
			CompareDates(prevBirthday, today) <= 0 &&
			CompareDates(today, birthday) < 0
		) {
			lines.push(todayLine);
			hasInsertedToday = true;
		}

		if (lastMonth !== birthday.month) {
			lines.push(`### __**${NumToMonth(birthday.month)}**__\n`);
			lastMonth = birthday.month;

			// today is before the first birthday of the month
			if (!hasInsertedToday && today.month === birthday.month && CompareDates(today, birthday) < 0) {
				lines.push(todayLine);
				hasInsertedToday = true;
			}
		}

		const isToday = birthday.month === today.month && birthday.day === today.day;
		if (isToday && !hasInsertedToday) {
			lines.push(todayLine);
			hasInsertedToday = true;
		}

		const hasYear = HasBirthYear(birthday);
		const age = AgeOn(birthday, today);
		const name = GetDisplayName(guild, user.discordId);
		const date = `**${birthday.day}${OrdinalSuffix(birthday.day)}**`;

		if (isToday) {
			lines.push(`▫️ ${date} - **${name}** ${hasYear ? `(Turns ${age} today! 🎂)` : "🎂"}\n`);
		} else {
			const isNextUp = !!next && next.month === birthday.month && next.day === birthday.day;
			lines.push(`▫️ ${date} - ${name}${hasYear ? ` \`${age}\`` : ""}${isNextUp ? " - Next Up!" : ""}\n`);
		}
	}

	return lines;
}

function PageButton(emoji: string, style: ButtonStyle, target: string, disabled: boolean): ButtonBuilder {
	return new ButtonBuilder()
		.setEmoji(emoji)
		.setStyle(style)
		.setCustomId(`${PAGE_BUTTON_ID}:${target}`)
		.setDisabled(disabled);
}

export const GenerateBirthdayPage = async (
	page: number,
	guild: Guild | null,
): Promise<{
	embeds: EmbedBuilder[];
	components: ActionRowBuilder<ButtonBuilder>[];
} | null> => {
	if (!guild) return null;
	const sortedList = await GetSortedBirthdays(guild);
	if (!sortedList || sortedList.length === 0) return null;

	const maxPage = Math.ceil(sortedList.length / PAGE_SIZE) || 1;
	const currentPage = Math.max(1, Math.min(page, maxPage));
	const pageItems = sortedList.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

	const today = TodayInSweden();
	const next = GetNextBirthdays(sortedList, today);
	const lines = BuildPageLines(guild, pageItems, today, next);

	let nextBirthdayValue = "No upcoming birthdays";
	if (next) {
		nextBirthdayValue = next.group
			.map((entry) => GetDisplayName(guild, entry.user.discordId))
			.filter((name): name is string => Boolean(name))
			.map((name) => `• ${name}`)
			.join("\n");
	}

	const embed = new EmbedBuilder()
		.setTitle(`🎂 Birthdays | Page ${currentPage}/${maxPage}`)
		.setAuthor({ name: guild.name || "", iconURL: guild.iconURL() || undefined })
		.setColor(BIRTHDAY_COLOR)
		.setFooter({
			text: `Showing ${(currentPage - 1) * PAGE_SIZE + 1}-${Math.min(currentPage * PAGE_SIZE, sortedList.length)} of ${sortedList.length} ・ ${SET_YOURS_FOOTER}`,
		})
		.setDescription(lines.join("").trim())
		.setFields([
			{
				name: next ? `🎉 Next up (<t:${next.timestamp}:R>)` : "🎉 Next up",
				value: nextBirthdayValue,
			},
		]);

	// first and last have their own ids, two buttons can't share one
	const isFirst = currentPage <= 1;
	const isLast = currentPage >= maxPage;
	const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
		PageButton("⏮️", ButtonStyle.Secondary, "0first", isFirst),
		PageButton("◀️", ButtonStyle.Primary, `${currentPage - 1}`, isFirst),
		PageButton("▶️", ButtonStyle.Primary, `${currentPage + 1}`, isLast),
		PageButton("⏭️", ButtonStyle.Secondary, `${maxPage}last`, isLast),
	);

	return {
		embeds: [embed],
		components: [row],
	};
};

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!interaction.guild) {
		return interaction.editReply(Fail("This only works in a server."));
	}

	const sortedList = await GetSortedBirthdays(interaction.guild);
	if (!sortedList || sortedList.length === 0) {
		return interaction.editReply(Warn("No birthdays have been set yet."));
	}

	// open on the page with the next upcoming birthday
	const next = GetNextBirthdays(sortedList, TodayInSweden());
	const nextIndex = next
		? sortedList.findIndex((item) => item.birthday?.month === next.month && item.birthday?.day === next.day)
		: -1;
	const targetPage = nextIndex === -1 ? 1 : Math.floor(nextIndex / PAGE_SIZE) + 1;

	const pageData = await GenerateBirthdayPage(targetPage, interaction.guild);
	if (!pageData) {
		return interaction.editReply(Warn("No birthdays have been set yet."));
	}

	await interaction.editReply(pageData);
}
