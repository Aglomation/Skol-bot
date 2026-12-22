import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { BuildTranscriptFile } from "../../../features/tickets.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { GetTicket } from "./shared.js";
import { DiscordTime } from "../../../utils/format.js";
import { RateLimit } from "../../../utils/rateLimit.js";

// reading a whole ticket takes up to 10 requests to discord, so a ticket can only be asked for once a minute
const requests = RateLimit(60 * 1000);

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("transcript")
		.setDescription("Get the messages of this ticket as a text file, only you can see it");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const ticket = await GetTicket(interaction, false, true);
	if (!ticket) return;

	const freeAt = requests.FreeAt(ticket.id);
	if (freeAt !== null) {
		await interaction.editReply(Warn(`Someone just asked for this, try again ${DiscordTime(freeAt, "R")}.`));
		return;
	}
	requests.Use(ticket.id);

	try {
		const file = await BuildTranscriptFile(ticket, interaction.user, "Requested by");
		await interaction.editReply({ ...Ok("Here's the transcript."), files: [file] });
	} catch (error) {
		await interaction.editReply(Fail(`Couldn't make the transcript: ${ExplainError(error)}`));
	}
}
