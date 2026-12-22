import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { BuildStep } from "../../../features/verify/flow.js";
import { Fail } from "../../../utils/embeds.js";
import { IsVerified, VERIFY_FIRST_TEXT } from "../../../utils/permissions.js";
import { SendRoutineLog } from "../../../utils/logChannel.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("all")
		.setDescription("Change your city, class, year and pronoun roles");

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	// only verified members, the others use the verify button
	const member = interaction.member as GuildMember;
	if (!(await IsVerified(member))) {
		await interaction.editReply(Fail(VERIFY_FIRST_TEXT));
		return;
	}
	const previousRoles = member.roles.cache
		.filter((role) => role.id !== interaction.guild?.roles.everyone.id)
		.map((role) => role.name)
		.join(", ");
	await SendRoutineLog(interaction.client, interaction.guild.id, `${member.user.tag} (${member.id}) used \`/roles all\`. Previous roles: ${previousRoles || "none"}`);
	// the same questions as the verify button, the last step gives the roles straight away
	await interaction.editReply(BuildStep("city", [], "roles"));
}
