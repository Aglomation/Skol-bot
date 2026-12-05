import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { CancelGiveaway, CanManageGiveaway, FindGiveaway, IsActive } from "../../../features/giveaway.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("cancel")
		.setDescription("Cancel a giveaway without a winner, its message is deleted")
		.addStringOption((option) =>
			option.setName("giveaway").setDescription("The giveaway to cancel").setAutocomplete(true).setRequired(true),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const giveaway = await FindGiveaway(interaction.guild.id, interaction.options.getString("giveaway", true));
	if (!giveaway || !IsActive(giveaway)) {
		await interaction.editReply(Fail("No running giveaway like that, pick one from the list."));
		return;
	}
	if (!(await CanManageGiveaway(interaction, giveaway, "cancel"))) return;
	await CancelGiveaway(interaction.client, giveaway);
	await interaction.editReply(Ok("🗑️ Giveaway cancelled."));
	await SendLog(interaction.client, interaction.guild.id, `${interaction.user.tag} cancelled the giveaway for **${giveaway.prize}**.`);
}
