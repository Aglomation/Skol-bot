import type { SlashCommandSubcommandBuilder } from "discord.js";
import { IsTicketClosed, TICKET_PERMISSIONS } from "../../../features/tickets/ticket.js";
import { MINUTE_MS } from "../../../utils/duration.js";
import { Fail, Notice, OkUnless } from "../../../utils/embeds.js";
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
	const ticket = await StartTicketCommand(interaction, { allowClosed: true });
	if (!ticket) return;

	const user = interaction.options.getUser("user", true);
	const target = await interaction.guild.members.fetch(user.id).catch(() => null);
	if (!target || target.user.bot) {
		await interaction.editReply(Fail("Pick someone in this server, not a bot."));
		return;
	}

	if (IsTicketClosed(ticket)) {
		await interaction.editReply(Fail("This ticket is closed, open it again first."));
		return;
	}

	const permissions = Object.fromEntries(TICKET_PERMISSIONS.map((permission) => [permission, true]));
	const problem = await Attempt("add them to the ticket", ticket.permissionOverwrites.edit(target, permissions));
	await interaction.editReply(OkUnless(problem, `Added <@${target.id}>.`));

	if (problem || !addPings.Try(`${ticket.id}:${target.id}`)) return;
	await ticket.send({
		content: `<@${target.id}>`,
		embeds: [Notice("info", `<@${target.id}> was added by <@${interaction.user.id}>`)],
		allowedMentions: { users: [target.id] },
	}).catch(() => null);
}
