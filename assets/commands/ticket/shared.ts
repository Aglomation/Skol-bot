import type { ChatInputCommandInteraction, GuildMember, TextChannel } from "discord.js";
import { Fail } from "../../../utils/embeds.js";
import { GetTicketForMember } from "../../../utils/tickets.js";

/**
 * The ticket the command was used in, replies with why if they can't manage it
 * Needs a deferred reply
 * @param staffOnly The owner of the ticket isn't enough
 */
export async function GetTicket(interaction: ChatInputCommandInteraction, staffOnly = false): Promise<TextChannel | null> {
	if (!interaction.guild) return null;

	const ticket = await GetTicketForMember(interaction.guild, interaction.channelId, interaction.member as GuildMember, staffOnly);
	if (typeof ticket === "string") {
		await interaction.editReply(Fail(ticket));
		return null;
	}
	return ticket;
}
