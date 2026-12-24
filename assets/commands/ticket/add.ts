import type { SlashCommandSubcommandBuilder } from "discord.js";
import { TICKET_PERMISSIONS } from "../../../features/tickets/ticket.js";
import { MINUTE_MS } from "../../../utils/duration.js";
import { Notice, OkUnless } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
import { UserOption } from "../../../utils/options.js";
import { RateLimit } from "../../../utils/rateLimit.js";
import { StartTicketCommand } from "./shared.js";

const addPings = RateLimit(10 * MINUTE_MS);

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("add")
		.setDescription("Add someone to this ticket")
		.addUserOption(UserOption("The person to add"));

export default async function command(interaction: GuildCommandInteraction) {
	const ticket = await StartTicketCommand(interaction);
	if (!ticket) return;

	const user = interaction.options.getUser("user", true);
	const permissions = Object.fromEntries(TICKET_PERMISSIONS.map((permission) => [permission, true]));
	const problem = await Attempt("add them to the ticket", ticket.permissionOverwrites.edit(user, permissions));
	await interaction.editReply(OkUnless(problem, `Added <@${user.id}>.`));

	if (problem || !addPings.Try(`${ticket.id}:${user.id}`)) return;
	await ticket.send({
		content: `<@${user.id}>`,
		embeds: [Notice("info", `<@${user.id}> was added by <@${interaction.user.id}>`)],
		allowedMentions: { users: [user.id] },
	});
}
