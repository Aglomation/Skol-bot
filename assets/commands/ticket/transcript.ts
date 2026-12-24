import type { SlashCommandSubcommandBuilder } from "discord.js";
import { BuildTranscriptFile } from "../../../features/tickets/transcript.js";
import { MINUTE_MS } from "../../../utils/duration.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { CouldNot } from "../../../utils/errorText.js";
import { DiscordTime } from "../../../utils/format.js";
import { RateLimit } from "../../../utils/rateLimit.js";
import { StartTicketCommand } from "./shared.js";

// reading a whole ticket takes up to 10 requests to discord
const requests = RateLimit(MINUTE_MS);

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("transcript")
		.setDescription("Get the messages of this ticket as a text file, only you can see it");

export default async function command(interaction: GuildCommandInteraction) {
	const ticket = await StartTicketCommand(interaction, { allowClosed: true });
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
		await interaction.editReply(Fail(CouldNot("make the transcript", error)));
	}
}
