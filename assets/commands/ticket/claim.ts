import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { ChangeClaim } from "../../../features/tickets.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { GetTicket } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("claim")
		.setDescription("Take this ticket, so the others know you are helping (staff only)");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const ticket = await GetTicket(interaction, true);
	if (!ticket) return;

	const error = await ChangeClaim(ticket, interaction.member as GuildMember, true);
	await interaction.editReply({ ...(error ? Fail(error) : Ok("✋ You're handling this ticket now.")), allowedMentions: { parse: [] } });
}
