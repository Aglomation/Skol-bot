import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { IsTicketClosed } from "../../../features/tickets.js";
import { Fail, Notice, Ok } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { GetTicket } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("add")
		.setDescription("Add someone to this ticket")
		.addUserOption((option) => option.setName("user").setDescription("The person to add").setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const ticket = await GetTicket(interaction, false, true);
	if (!ticket) return;

	const user = interaction.options.getUser("user", true);
	const target = await interaction.guild.members.fetch(user.id).catch(() => null);
	if (!target || target.user.bot) {
		await interaction.editReply(Fail("Pick someone in this server, not a bot."));
		return;
	}

	// only what is needed to read and write, mentioning someone in a ticket never adds them
	try {
		await ticket.permissionOverwrites.edit(target, {
			ViewChannel: true,
			SendMessages: !IsTicketClosed(ticket),
			ReadMessageHistory: true,
			AttachFiles: true,
			EmbedLinks: true,
		});
	} catch (error) {
		console.error("Could not add someone to a ticket:", error);
		await interaction.editReply(Fail(`Couldn't add them: ${ExplainError(error)}`));
		return;
	}

	await interaction.editReply(Ok(`➕ Added <@${target.id}>`));
	await ticket.send({
		content: `<@${target.id}>`,
		embeds: [Notice("info", `➕ <@${target.id}> was added by <@${interaction.user.id}>`)],
		allowedMentions: { users: [target.id] },
	}).catch(() => null);
}
