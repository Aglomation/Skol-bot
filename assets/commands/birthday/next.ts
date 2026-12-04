import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { BIRTHDAY_COLOR, GetNextBirthdays, GetSortedBirthdays, NumToMonth, SET_YOURS_FOOTER } from "../../../features/birthdays.js";
import { Info } from "../../../utils/embeds.js";
import { GetDisplayName } from "../../../utils/memberUtils.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("next")
		.setDescription("Shows the next birthday")
		.setDescriptionLocalizations({
			"sv-SE": "Visar nästa födelsedag",
		});

export default async function next(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;
	await interaction.deferReply({});
	const formattedList = await GetSortedBirthdays(interaction.guild);

	if (!formattedList || formattedList.length === 0) {
		await interaction.editReply(Info("No birthdays have been set yet."));
		return;
	}

	// Finds the next upcoming birthday, if none are upcoming get the first one next year
	const nextBirthdays = GetNextBirthdays(formattedList);
	if (!nextBirthdays) {
		await interaction.editReply(Info("No birthdays have been set yet."));
		return;
	}

	const { group, month, day, timestamp } = nextBirthdays;
	const shared = group.length > 1;

	// the names come from the cache
	await interaction.guild.members.fetch({ user: group.map((entry) => entry.user.discordId) }).catch(() => null);

	const displayNames = group
		.map((entry) => GetDisplayName(interaction.guild, entry.user.discordId))
		.filter((name): name is string => Boolean(name));

	const firstMemberId = group[0]?.user.discordId;
	const embed = new EmbedBuilder()
		.setTitle(`🎉 Next birthday${shared ? "s" : ""}: ${NumToMonth(month)} ${day}`)
		.setThumbnail(
			firstMemberId
				? interaction.guild.members.cache.get(firstMemberId)?.displayAvatarURL() || null
				: null,
		)
		.setColor(BIRTHDAY_COLOR)
		.setFooter({ text: SET_YOURS_FOOTER })
		.setDescription(`**${shared ? displayNames.join(", ") : (displayNames[0] ?? "Someone")}** <t:${timestamp}:R>`);

	await interaction.editReply({
		embeds: [embed],
		allowedMentions: { users: [] },
	});
}
