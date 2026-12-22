import type { ChatInputCommandInteraction, GuildMember, Role, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { MAX_PANEL_ROLES, RolePanelRows, SelfRoleProblem } from "../../../../features/rolePanel.js";
import { COLORS, Fail } from "../../../../utils/embeds.js";
import { HasPermission } from "../../../../utils/permissions.js";
import { GetPostChannel } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("roles")
		.setDescription("Posts buttons people press to get or remove roles")
		.addStringOption((option) => option.setName("roles").setDescription("Mention the roles, like @Gamer @Artist").setRequired(true))
		.addStringOption((option) => option.setName("title").setDescription("Heading of the message").setMaxLength(100))
		.addStringOption((option) => option.setName("text").setDescription("Text under the heading").setMaxLength(1000))
		.addBooleanOption((option) => option.setName("one_only").setDescription("Picking a role removes the others on this message"));

/** @returns the roles that were mentioned, or what is wrong with one of them */
async function ReadRoles(interaction: ChatInputCommandInteraction<"cached">): Promise<Role[] | string> {
	const ids = [...new Set([...interaction.options.getString("roles", true).matchAll(/<@&(\d+)>/g)].map((match) => match[1]))];
	if (ids.length === 0) return "Mention at least one role, type `@` in the roles option and pick it.";
	if (ids.length > MAX_PANEL_ROLES) return `One message fits ${MAX_PANEL_ROLES} roles, post the rest in another.`;

	const member = interaction.member as GuildMember;
	const roles: Role[] = [];
	for (const id of ids) {
		const role = interaction.guild.roles.cache.get(id);
		if (!role) return "One of those roles doesn't exist.";

		const problem = await SelfRoleProblem(role);
		if (problem) return `<@&${id}> ${problem}.`;
		if (member.id !== interaction.guild.ownerId && member.roles.highest.comparePositionTo(role) <= 0) {
			return `<@&${id}> isn't below your highest role.`;
		}
		roles.push(role);
	}
	return roles;
}

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.inCachedGuild()) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await HasPermission(interaction, PermissionFlagsBits.ManageRoles))) return;

	const channel = await GetPostChannel(interaction);
	if (!channel) return;

	const roles = await ReadRoles(interaction);
	if (typeof roles === "string") {
		await interaction.editReply(Fail(roles));
		return;
	}

	const oneOnly = interaction.options.getBoolean("one_only") ?? false;
	const embed = new EmbedBuilder()
		.setTitle(interaction.options.getString("title") ?? "Välj roller")
		.setDescription(
			interaction.options.getString("text") ??
				(oneOnly ? "Tryck för att välja en. Tryck igen för att ta bort den." : "Tryck för att få en roll. Tryck igen för att ta bort den."),
		)
		.setColor(COLORS.info);

	await channel.send({ embeds: [embed], components: RolePanelRows(roles, oneOnly) });
	await interaction.deleteReply();
}
