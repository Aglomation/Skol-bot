import type { SlashCommandSubcommandBuilder } from "discord.js";
import { AskToClose } from "../../../features/tickets/close.js";
import { StartTicketCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("close")
		.setDescription("Close this ticket")
		.addStringOption((option) => option.setName("reason").setDescription("Shown in the ticket, the log and the DM to the owner").setMaxLength(300));

export default async function command(interaction: GuildCommandInteraction) {
	if (await StartTicketCommand(interaction)) await AskToClose(interaction, interaction.options.getString("reason"));
}
