import type { GuildMember, UserContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { FormatBirthday } from "../../features/birthdays.js";
import type { VerifyStep } from "../../features/verify/options.js";
import { QUESTIONS } from "../../features/verify/options.js";
import { COLORS, Info, InlineFields } from "../../utils/embeds.js";
import { DiscordTime } from "../../utils/format.js";
import { IsTeacher, IsVerified } from "../../utils/permissions.js";
import { GetProfile } from "../../utils/profileManager.js";

const Picked = (member: GuildMember, step: VerifyStep): string =>
	QUESTIONS[step].options
		.filter(({ roleId }) => roleId && member.roles.cache.has(roleId))
		.map(({ label }) => label)
		.join(", ");

async function Badge(member: GuildMember): Promise<string> {
	if (await IsTeacher(member)) return " 👨‍🏫";
	return (await IsVerified(member)) ? " ✅" : "";
}

const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder()
		.setName("Profile")
		.setType(ApplicationCommandType.User)
		.setContexts(InteractionContextType.Guild),

	async execute(interaction: UserContextMenuCommandInteraction<"cached">) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const member = await interaction.guild.members.fetch(interaction.targetId).catch(() => null);
		if (!member) {
			await interaction.editReply(Info("They aren't in the server anymore."));
			return;
		}

		const birthday = (await GetProfile(member.id, interaction.guild.id))?.birthday ?? null;
		const pronouns = Picked(member, "pronouns");
		const embed = new EmbedBuilder()
			.setColor(member.displayColor || COLORS.neutral)
			.setTitle(`${member.displayName}${await Badge(member)}`)
			.setDescription(`@${member.user.username}${pronouns ? ` · ${pronouns}` : ""}`)
			.setThumbnail(member.displayAvatarURL({ size: 256 }))
			.addFields(
				InlineFields({
					City: Picked(member, "city"),
					Program: Picked(member, "class"),
					Year: Picked(member, "year"),
					Birthday: birthday === null ? null : FormatBirthday(birthday),
					Joined: member.joinedTimestamp ? DiscordTime(member.joinedTimestamp, "D") : null,
					"Account created": DiscordTime(member.user.createdTimestamp, "D"),
				}),
			);

		await interaction.editReply({ embeds: [embed] });
	},
};

export default contextMenu;
