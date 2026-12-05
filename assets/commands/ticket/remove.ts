import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { GetTicketOwner } from "../../../features/tickets.js";
import { Fail, Notice, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { GetTicket } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("remove")
		.setDescription("Remove someone you added to this ticket")
		.addUserOption((option) => option.setName("user").setDescription("The person to remove").setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const ticket = await GetTicket(interaction);
	if (!ticket) return;

	const user = interaction.options.getUser("user", true);
	if (user.id === GetTicketOwner(ticket) || user.id === interaction.client.user?.id) {
		await interaction.editReply(Fail("You can't remove the owner or me."));
		return;
	}

	const overwrite = ticket.permissionOverwrites.cache.get(user.id);
	if (!overwrite) {
		await interaction.editReply(Warn("They weren't added to this ticket."));
		return;
	}

	try {
		await overwrite.delete();
	} catch (error) {
		console.error("Could not remove someone from a ticket:", error);
		await interaction.editReply(Fail(`Couldn't remove them: ${ExplainError(error)}`));
		return;
	}

	await interaction.editReply(Ok(`➖ Removed <@${user.id}>`));
	await ticket.send({
		embeds: [Notice("info", `➖ <@${user.id}> was removed by <@${interaction.user.id}>`)],
		allowedMentions: { parse: [] },
	}).catch(() => null);
}
