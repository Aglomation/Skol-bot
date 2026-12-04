import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { SendLog } from "../../../utils/logChannel.js";
import { IsVerified } from "../../../utils/permissions.js";
import { BuildStep } from "../../../utils/verifyFlow.js";
import { Fail } from "../../../utils/embeds.js";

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
		await interaction.editReply(Fail("Du måste vara verifierad."));
		return;
	}
	// the old roles are logged since /roles all replaces them
	const previousRoles = member.roles.cache.filter((role) => role.id !== member.guild.id).map((role) => role.name).join(", ");
	await SendLog(interaction.client, interaction.guild.id, `${member.user.tag} (${member.id}) used /roles all. Previous roles: ${previousRoles || "none"}`);
	// the same questions as the verify button, the last step gives the roles straight away
	await interaction.editReply(BuildStep("city", [], "roles"));
}
