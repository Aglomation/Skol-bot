import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { BIRTHDAY_COLOR, GetNextBirthdays, GetSortedBirthdays, MonthName, SET_YOURS_FOOTER } from "../../../features/birthdays.js";
import { Info } from "../../../utils/embeds.js";
import { DiscordTime } from "../../../utils/format.js";
import { FetchMembers } from "../../../utils/memberUtils.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("next")
		.setDescription("Shows the next birthday")
		.setDescriptionLocalizations({
			"sv-SE": "Visar nästa födelsedag",
		});

export default async function next(interaction: GuildCommandInteraction) {
	await interaction.deferReply();

	const next = GetNextBirthdays(await GetSortedBirthdays(interaction.guild));
	if (!next) {
		await interaction.editReply(Info("No birthdays have been set yet."));
		return;
	}

	const members = await FetchMembers(interaction.guild, next.group.map((entry) => entry.user.discordId));
	const names = members.map((member) => member.displayName).join(", ");
	const embed = new EmbedBuilder()
		.setTitle(`🎉 Next birthday${next.group.length > 1 ? "s" : ""}: ${MonthName(next.month)} ${next.day}`)
		.setThumbnail(members[0]?.displayAvatarURL() ?? null)
		.setColor(BIRTHDAY_COLOR)
		.setFooter({ text: SET_YOURS_FOOTER })
		.setDescription(`**${names || "Someone"}** ${DiscordTime(next.at, "R")}`);

	await interaction.editReply({ embeds: [embed] });
}
