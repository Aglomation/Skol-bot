import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { OpenTicket } from "../../../features/tickets.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { GetTicket } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("open")
		.setDescription("Open this ticket again (staff only)");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const ticket = await GetTicket(interaction, true, true);
	if (!ticket) return;

	const error = await OpenTicket(ticket, interaction.user);
	await interaction.editReply(error ? Fail(error) : Ok("🔓 Ticket opened."));
}
