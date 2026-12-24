import type { SlashCommandSubcommandBuilder } from "discord.js";
import { OpenTicket } from "../../../features/tickets/close.js";
import { OkUnless } from "../../../utils/embeds.js";
import { StartTicketCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("open")
		.setDescription("Open this ticket again (staff only)");

export default async function command(interaction: GuildCommandInteraction) {
	const ticket = await StartTicketCommand(interaction, { staffOnly: true, allowClosed: true });
	if (!ticket) return;

	const problem = await OpenTicket(ticket, interaction.user);
	await interaction.editReply(OkUnless(problem, "Ticket opened."));
}
