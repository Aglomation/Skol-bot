import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { BuildStep } from "../../../features/verify/questions.js";
import { LogAction, SendRoutineLog } from "../../../utils/logChannel.js";
import { CheckVerified } from "../../../utils/permissions.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("all")
		.setDescription("Change your city, class, year and pronoun roles");

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	if (!(await CheckVerified(interaction))) return;

	const { guild, member } = interaction;
	const previousRoles = member.roles.cache
		.filter((role) => role.id !== guild.roles.everyone.id)
		.map((role) => role.name)
		.join(", ");
	await LogAction(interaction, `used \`/roles all\`. Previous roles: ${previousRoles || "none"}`, SendRoutineLog);
	await interaction.editReply(BuildStep("city", [], "roles"));
}
