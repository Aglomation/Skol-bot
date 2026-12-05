import type { GuildMember, UserContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { FormatBirthday } from "../../features/birthdays.js";
import type { VerifyOption } from "../../features/verify/options.js";
import { CITIES, CLASSES, PRONOUNS, YEARS } from "../../features/verify/options.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { COLORS, Info } from "../../utils/embeds.js";
import { IsVerified } from "../../utils/permissions.js";
import { GetProfile } from "../../utils/profileManager.js";
import { DiscordTime } from "../../utils/format.js";


/** The options of one verify question that the member has the role of, like "🐟 Göteborg" */
function PickedOptions(member: GuildMember, options: VerifyOption[]): string | null {
	const picked = options.filter((option) => option.roleId && member.roles.cache.has(option.roleId));
	return picked.length > 0 ? picked.map((option) => (option.emoji ? `${option.emoji} ${option.label}` : option.label)).join(", ") : null;
}

/** Verified, teacher or neither, shown next to the name */
async function Badge(member: GuildMember): Promise<string> {
	const teacherRoleId = await GetServerConfig(member.guild.id, "teacherRoleId");
	if (teacherRoleId && member.roles.cache.has(teacherRoleId)) return "👨‍🏫";
	return (await IsVerified(member)) ? "✅" : "";
}

// the Apps menu of a member: the answers from verifying and the dates, the same things anyone can already see in the roles
const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder()
		.setName("Profile")
		.setType(ApplicationCommandType.User)
		.setContexts(InteractionContextType.Guild),

	async execute(interaction: UserContextMenuCommandInteraction) {
		if (!interaction.guild) return;
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const member = await interaction.guild.members.fetch(interaction.targetId).catch(() => null);
		if (!member) {
			await interaction.editReply(Info("They aren't in the server anymore."));
			return;
		}

		const profile = await GetProfile(member.id, interaction.guild.id);
		const pronouns = PickedOptions(member, PRONOUNS);
		const badge = await Badge(member);

		const fields = [
			{ name: "🏙️ City", value: PickedOptions(member, CITIES) },
			{ name: "🎓 Program", value: PickedOptions(member, CLASSES) },
			{ name: "📅 Year", value: PickedOptions(member, YEARS) },
			// 0 is a real date (1970-01-01)
			{ name: "🎂 Birthday", value: profile?.birthday != null ? FormatBirthday(profile.birthday) : null },
			{ name: "📥 Joined", value: member.joinedTimestamp ? DiscordTime(member.joinedTimestamp, "D") : null },
			{ name: "🗓️ Account made", value: DiscordTime(member.user.createdTimestamp, "D") },
		]
			.filter((field): field is { name: string; value: string } => !!field.value)
			.map((field) => ({ ...field, inline: true }));

		const embed = new EmbedBuilder()
			.setColor(member.displayColor || COLORS.neutral)
			.setTitle(`${member.displayName}${badge ? ` ${badge}` : ""}`)
			.setDescription(`@${member.user.username}${pronouns ? ` · ${pronouns}` : ""}`)
			.setThumbnail(member.displayAvatarURL({ size: 256 }))
			.addFields(fields);

		await interaction.editReply({ embeds: [embed] });
	},
};

export default contextMenu;
