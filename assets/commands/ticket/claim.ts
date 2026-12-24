import type { SlashCommandSubcommandBuilder } from "discord.js";
import { ClaimCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("claim")
		.setDescription("Take this ticket so others know you're on it (staff)");

export default ClaimCommand(true, "You're handling this ticket now.");
