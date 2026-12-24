import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { TYPE_INFO } from "../../../features/modHistory.js";
import { Fail } from "../../../utils/embeds.js";
import { DiscordTime, TimeAndLeft } from "../../../utils/format.js";
import { UserOption } from "../../../utils/options.js";
import { GetProfile } from "../../../utils/profileManager.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";
import { CaseOption, NoCaseText } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("case")
		.setDescription("See one case in full, with the whole reason")
		.addUserOption(UserOption("User the case is about"))
		.addIntegerOption(CaseOption);

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ModerateMembers))) return;

	const user = interaction.options.getUser("user", true);
	const caseNumber = interaction.options.getInteger("case", true);

	const profile = await GetProfile(user.id, interaction.guild.id);
	const action = profile?.moderation[caseNumber - 1];

	if (!action) {
		await interaction.editReply(Fail(NoCaseText(user, caseNumber)));
		return;
	}

	const info = TYPE_INFO[action.type];
	const embed = new EmbedBuilder()
		.setTitle(`Case #${caseNumber} • ${info.label}`)
		.setColor(info.color)
		.setDescription((action.reason || "No reason").slice(0, 4000))
		.addFields(
			{ name: "User", value: `<@${user.id}>`, inline: true },
			{ name: "Moderator", value: action.by ? `<@${action.by}>` : "Unknown", inline: true },
			{ name: "When", value: TimeAndLeft(action.at, "F"), inline: false },
		);

	if (action.until !== undefined) {
		embed.addFields({ name: action.until === null || action.until > Date.now() ? "Ends" : "Ended", value: action.until === null ? "Never" : DiscordTime(action.until, "F"), inline: true });
	}
	if (action.dm === false) embed.addFields({ name: "Direct message", value: "Could not be sent", inline: true });
	if (action.voided) {
		embed.addFields({ name: "Voided", value: `By <@${action.voided.by}> ${DiscordTime(action.voided.at, "R")}\n${action.voided.reason.slice(0, 900)}` });
	}

	await interaction.editReply({ embeds: [embed] });
}
