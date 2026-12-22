import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, OverwriteType } from "discord.js";
import { GetTicketClaimer, GetTicketOwner, IsTicketClosed } from "../../../features/tickets.js";
import { COLORS } from "../../../utils/embeds.js";
import { GetTicket } from "./shared.js";
import { DiscordTime } from "../../../utils/format.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("info")
		.setDescription("Show who owns this ticket, who is helping and who was added");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const ticket = await GetTicket(interaction, false, true);
	if (!ticket) return;

	const ownerId = GetTicketOwner(ticket);
	const claimerId = await GetTicketClaimer(ticket);

	// the people that were added with /ticket add, the staff get in through their roles
	const added = ticket.permissionOverwrites.cache
		.filter((overwrite) => overwrite.type === OverwriteType.Member && overwrite.id !== ownerId && overwrite.id !== interaction.client.user.id)
		.map((overwrite) => `<@${overwrite.id}>`);

	const embed = new EmbedBuilder()
		.setTitle(ticket.name)
		.setColor(IsTicketClosed(ticket) ? COLORS.error : COLORS.success)
		.addFields(
			{ name: "Owner", value: ownerId ? `<@${ownerId}>` : "Unknown", inline: true },
			{ name: "Status", value: IsTicketClosed(ticket) ? "Closed" : "Open", inline: true },
			{ name: "Handled by", value: claimerId ? `<@${claimerId}>` : "Nobody yet", inline: true },
			{ name: "Created", value: DiscordTime(ticket.createdTimestamp, "R"), inline: true },
			{ name: "Added people", value: added.length > 0 ? added.join(", ").slice(0, 1024) : "Nobody" },
		);

	await interaction.editReply({ embeds: [embed] });
}
