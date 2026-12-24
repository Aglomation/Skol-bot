import type { SlashCommandSubcommandBuilder } from "discord.js";
import { Slug } from "../../../features/tickets/ticket.js";
import { OkUnless } from "../../../utils/embeds.js";
import { RenameChannel } from "../../../utils/renameLimit.js";
import { StartTicketCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("rename")
		.setDescription("Rename this ticket (staff only)")
		.addStringOption((option) => option.setName("name").setDescription("The new name").setMinLength(1).setMaxLength(50).setRequired(true));

export default async function command(interaction: GuildCommandInteraction) {
	// not for the owner, discord only allows 2 renames per 10 minutes
	const ticket = await StartTicketCommand(interaction, { staffOnly: true });
	if (!ticket) return;

	const name = `ticket-${Slug(interaction.options.getString("name", true))}`;
	const problem = await RenameChannel(ticket, name, `Renamed by ${interaction.user.username}`);
	await interaction.editReply(OkUnless(problem, `Renamed to **${name}**.`));
}
