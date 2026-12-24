import type { SlashCommandSubcommandBuilder } from "discord.js";
import { GetTicketOwner } from "../../../features/tickets/ticket.js";
import { Fail, Notice, OkUnless, Warn } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
import { UserOption } from "../../../utils/options.js";
import { StartTicketCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("remove")
		.setDescription("Remove someone you added to this ticket")
		.addUserOption(UserOption("The person to remove"));

export default async function command(interaction: GuildCommandInteraction) {
	const ticket = await StartTicketCommand(interaction);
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

	const problem = await Attempt("remove them from the ticket", overwrite.delete());
	await interaction.editReply(OkUnless(problem, `Removed <@${user.id}>.`));
	if (problem) return;
	await ticket.send({ embeds: [Notice("info", `<@${user.id}> was removed by <@${interaction.user.id}>`)] }).catch(() => null);
}
