import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { BIRTHDAY_COLOR, GetSortedBirthdays, HasBirthYear, IsBirthdayOn, SET_YOURS_FOOTER } from "../../../features/birthdays.js";
import { Info } from "../../../utils/embeds.js";
import { FetchMembers, GetDisplayName } from "../../../utils/memberUtils.js";
import { TodayInSweden } from "../../../utils/swedenTime.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("today")
		.setDescription("Shows who has a birthday today")
		.setDescriptionLocalizations({
			"sv-SE": "Visar vem som fyller år idag",
		});

export default async function today(interaction: GuildCommandInteraction) {
	await interaction.deferReply();

	const date = TodayInSweden();
	const matches = (await GetSortedBirthdays(interaction.guild)).filter(({ birthday }) => IsBirthdayOn(birthday, date));

	// GetDisplayName only looks in the cache
	await FetchMembers(interaction.guild, matches.map(({ user }) => user.discordId));
	const lines = matches.flatMap(({ user, birthday }) => {
		const name = GetDisplayName(interaction.guild, user.discordId);
		return name ? `**${name}**${HasBirthYear(birthday) ? ` turns ${date.year - birthday.year}` : ""}` : [];
	});

	if (lines.length === 0) {
		await interaction.editReply(Info("Nobody has a birthday today."));
		return;
	}

	const embed = new EmbedBuilder()
		.setTitle("🎉 Birthdays today")
		.setColor(BIRTHDAY_COLOR)
		.setDescription(lines.join("\n"))
		.setFooter({ text: SET_YOURS_FOOTER });

	await interaction.editReply({ embeds: [embed] });
}
