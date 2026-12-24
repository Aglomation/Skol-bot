import type { TextChannel } from "discord.js";
import { MessageFlags } from "discord.js";
import { ChangeClaim } from "../../../features/tickets/claim.js";
import type { TicketRules } from "../../../features/tickets/ticket.js";
import { GetTicketForMember } from "../../../features/tickets/ticket.js";
import { Fail, OkUnless } from "../../../utils/embeds.js";

export async function StartTicketCommand(interaction: GuildCommandInteraction, rules?: TicketRules): Promise<TextChannel | null> {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const ticket = await GetTicketForMember(interaction.member, interaction.channelId, rules);
	if (typeof ticket !== "string") return ticket;

	await interaction.editReply(Fail(ticket));
	return null;
}

export const ClaimCommand =
	(claiming: boolean, done: string) =>
	async (interaction: GuildCommandInteraction): Promise<void> => {
		const ticket = await StartTicketCommand(interaction, { staffOnly: true });
		if (!ticket) return;

		const problem = await ChangeClaim(ticket, interaction.member, claiming);
		await interaction.editReply(OkUnless(problem, done));
	};
