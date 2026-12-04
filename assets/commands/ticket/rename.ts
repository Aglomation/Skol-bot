import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { Slug } from "../../../features/tickets.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { GetTicket } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("rename")
		.setDescription("Rename this ticket (staff only)")
		.addStringOption((option) => option.setName("name").setDescription("The new name").setMinLength(1).setMaxLength(50).setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	// staff only, discord allows 2 name/topic changes per 10 minutes so an owner renaming could hold up closing it
	const ticket = await GetTicket(interaction, true);
	if (!ticket) return;

	const name = `ticket-${Slug(interaction.options.getString("name", true))}`;
	if (ticket.name === name) {
		await interaction.editReply(Warn("It already has that name."));
		return;
	}

	try {
		await ticket.setName(name, `Renamed by ${interaction.user.username}`);
		await interaction.editReply(Ok(`✏️ Renamed to **${name}**`));
	} catch (error) {
		await interaction.editReply(Fail(`Couldn't rename the ticket: ${ExplainError(error)}`));
	}
}
