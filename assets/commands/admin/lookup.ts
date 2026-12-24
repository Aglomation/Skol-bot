import type { Guild, GuildMember, SlashCommandSubcommandBuilder, User } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";

import { FormatBirthday } from "../../../features/birthdays.js";
import { UntilText } from "../../../features/modHistory.js";
import { PRIVACY_LABELS } from "../../../features/privacy.js";
import { COLORS, Fail, Info, InlineFields } from "../../../utils/embeds.js";
import { DiscordTime, Plural } from "../../../utils/format.js";
import { LogAction } from "../../../utils/logChannel.js";
import { QUESTIONS_FOOTER, SendDirectMessage } from "../../../utils/modDm.js";
import { GetActiveBan, GetActiveMute } from "../../../utils/moderationManager.js";
import { FindByValue } from "../../../utils/profileManager.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

const MAX_REASON_LENGTH = 300;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("lookup")
		.setDescription("See the saved data of a member, for support. The reason is logged")
		.addStringOption((option) =>
			option.setName("reason").setDescription("Why, goes to the log and to them").setMaxLength(MAX_REASON_LENGTH).setRequired(true),
		)
		.addUserOption((option) => option.setName("user").setDescription("Find them by account, paste an id if they left"))
		.addStringOption((option) => option.setName("email").setDescription("Find them by email").setMaxLength(255))
		.addStringOption((option) => option.setName("code").setDescription("Find them by verify code").setMaxLength(5))
		.addBooleanOption((option) => option.setName("hide_from_user").setDescription("Don't DM them about it, the log still gets it"));

type Search = { by: "user" | "email" | "code"; key: UserProfileKey; value: string };

function ReadSearch(interaction: GuildCommandInteraction): Search | null {
	const user = interaction.options.getUser("user");
	const email = interaction.options.getString("email")?.trim();
	const code = interaction.options.getString("code")?.trim();

	const searches: Search[] = [];
	if (user) searches.push({ by: "user", key: "discordId", value: user.id });
	if (email) searches.push({ by: "email", key: "email", value: email.toLowerCase() });
	if (code) searches.push({ by: "code", key: "verifycode", value: code.toLowerCase() });
	return searches.length === 1 ? searches[0] : null;
}

function ModerationText(profile: UserProfile): string {
	const counted = profile.moderation.filter((action) => !action.voided);
	if (counted.length === 0) return "Nothing";

	const lines = [`${Plural(counted.length, "case")} · \`/moderation history\``];
	const ban = GetActiveBan(profile);
	const mute = GetActiveMute(profile);
	if (ban) lines.push(`Banned ${UntilText(ban.action)}`);
	if (mute) lines.push(`Muted ${UntilText(mute.action)}`);
	return lines.join("\n");
}

function BuildResult(profile: UserProfile, user: User | null, member: GuildMember | null, reason: string, told: string): EmbedBuilder {
	const name = member?.displayName ?? user?.username ?? "Unknown user";
	const facts = InlineFields({
		Verified: profile.email ? "Yes" : "No",
		Email: profile.email && `\`${profile.email}\``,
		"Verify code": profile.verifycode && `\`${profile.verifycode}\``,
		Birthday: profile.birthday === null ? null : FormatBirthday(profile.birthday),
		Joined: member?.joinedTimestamp ? DiscordTime(member.joinedTimestamp, "D") : "Not in the server",
		"When they leave": PRIVACY_LABELS[profile.privacyOption] ?? "Unknown",
		Moderation: ModerationText(profile),
	});

	return new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(name)
		.setDescription(`<@${profile.discordId}> · \`${profile.discordId}\``)
		.setThumbnail(member?.displayAvatarURL() ?? user?.displayAvatarURL() ?? null)
		.addFields(...facts, { name: "Reason", value: reason })
		.setFooter({ text: `Logged · ${told}` });
}

async function TellUser(user: User | null, guild: Guild, reason: string): Promise<boolean> {
	if (!user || user.bot) return false;

	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(`An admin looked at your data in ${guild.name}`)
		.setDescription(`**Reason:** ${reason}\n-# \`/privacy mydata\` shows what is saved about you.`)
		.setFooter({ text: QUESTIONS_FOOTER });

	return SendDirectMessage(user, embed);
}

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.Administrator))) return;

	const reason = interaction.options.getString("reason", true).trim();
	const hidden = interaction.options.getBoolean("hide_from_user") ?? false;
	const search = ReadSearch(interaction);
	if (!search) {
		await interaction.editReply(Fail("Fill in **one** of `user`, `email` or `code`."));
		return;
	}
	if (!reason) {
		await interaction.editReply(Fail("The reason is empty."));
		return;
	}

	const profile = await FindByValue(search.key, search.value, interaction.guild.id);
	if (!profile) {
		await interaction.editReply(Info(`Nobody found with that ${search.by}.`));
		// logged without what they searched for, it can be an email
		await LogAction(interaction, `searched by ${search.by} and found nobody. Reason: ${reason}`);
		return;
	}

	const member = await interaction.guild.members.fetch(profile.discordId).catch(() => null);
	const user = member?.user ?? (await interaction.client.users.fetch(profile.discordId).catch(() => null));

	const delivered = !hidden && (await TellUser(user, interaction.guild, reason));
	const told = hidden ? "hidden from them" : delivered ? "they got a DM" : "couldn't DM them";

	await interaction.editReply({ embeds: [BuildResult(profile, user, member, reason, told)] });
	await LogAction(interaction, `looked up <@${profile.discordId}> by ${search.by} (${told}). Reason: ${reason}`);
}
