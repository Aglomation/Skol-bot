import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { CancelGiveaway, CanManageGiveaway, FindGiveaway, IsActive } from "../../../features/giveaway.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { SendRoutineLog } from "../../../utils/logChannel.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("cancel")
		.setDescription("Cancel a giveaway and delete its message")
		.addStringOption((option) =>
			option.setName("giveaway").setDescription("The giveaway to cancel").setAutocomplete(true).setRequired(true),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const giveaway = await FindGiveaway(interaction.guild.id, interaction.options.getString("giveaway", true));
	if (!giveaway || !IsActive(giveaway)) {
		await interaction.editReply(Fail("Giveaway not found. Pick a running one from the list."));
		return;
	}
	if (!(await CanManageGiveaway(interaction, giveaway, "cancel"))) return;
	await CancelGiveaway(interaction.client, giveaway);
	await interaction.editReply(Ok("Giveaway cancelled."));
	await SendRoutineLog(interaction.client, interaction.guild.id, `${interaction.user.tag} cancelled the giveaway for **${giveaway.prize}**.`);
}
