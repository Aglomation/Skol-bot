import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { CloseConfirmRow, CloseQuestion } from "../../../features/tickets.js";
import { Warn } from "../../../utils/embeds.js";
import { GetTicket } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("close")
		.setDescription("Close this ticket");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const ticket = await GetTicket(interaction);
	if (!ticket) return;

	// the buttons are handled in assets/buttons/ticket.ts
	await interaction.editReply({
		...Warn(await CloseQuestion(interaction.guild.id)),
		components: [CloseConfirmRow()],
	});
}
