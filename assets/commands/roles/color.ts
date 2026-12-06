import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { BuildColorPicker, GetColorRoles, GetCurrentColor } from "../../../features/colorRoles.js";
import { Fail, Warn } from "../../../utils/embeds.js";
import { IsVerified } from "../../../utils/permissions.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("color").setDescription("Change your color");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const member = interaction.member as GuildMember;
	if (!(await IsVerified(member))) {
		await interaction.editReply(Fail("Du måste verifiera dig först, tryck på verify-knappen."));
		return;
	}

	const colors = GetColorRoles(interaction.guild);
	if (!colors) {
		await interaction.editReply(Warn("Det finns inga färgroller ännu."));
		return;
	}

	await interaction.editReply(BuildColorPicker(colors, GetCurrentColor(member, colors)));
}
