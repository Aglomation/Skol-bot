import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { CloseConfirmRow, CloseQuestion, SetCloseReason } from "../../../features/tickets.js";
import { Warn } from "../../../utils/embeds.js";
import { GetTicket } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("close")
		.setDescription("Close this ticket")
		.addStringOption((option) => option.setName("reason").setDescription("Shown in the ticket, the log and the DM to the owner").setMaxLength(300));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const ticket = await GetTicket(interaction);
	if (!ticket) return;

	const reason = interaction.options.getString("reason");
	SetCloseReason(interaction.user.id, ticket.id, reason);

	// the buttons are handled in assets/buttons/ticket.ts
	await interaction.editReply({
		...Warn(`${await CloseQuestion(interaction.guild.id)}${reason ? `\nReason: ${reason}` : ""}`),
		components: [CloseConfirmRow()],
	});
}
