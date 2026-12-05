import type { ChatInputCommandInteraction, Guild, GuildMember, SlashCommandSubcommandBuilder, User } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";

import { FormatBirthday } from "../../../features/birthdays.js";
import { PRIVACY_LABELS } from "../../../features/privacy.js";
import { COLORS, Fail, Info } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { GetActiveBan, GetActiveMute } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";
import { FindByValue } from "../../../utils/profileManager.js";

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

/** The one thing to search by, null if none or more than one was filled in */
function ReadSearch(interaction: ChatInputCommandInteraction): Search | null {
	const user = interaction.options.getUser("user");
	const email = interaction.options.getString("email")?.trim();
	const code = interaction.options.getString("code")?.trim();

	// emails and codes are saved in lowercase
	const searches: Search[] = [];
	if (user) searches.push({ by: "user", key: "discordId", value: user.id });
	if (email) searches.push({ by: "email", key: "email", value: email.toLowerCase() });
	if (code) searches.push({ by: "code", key: "verifycode", value: code.toLowerCase() });
	return searches.length === 1 ? searches[0] : null;
}

const Time = (ms: number, style = "D") => `<t:${Math.floor(ms / 1000)}:${style}>`;

/** The cases, and the mute or ban that is going on right now */
function ModerationText(profile: UserProfile): string {
	const counted = profile.moderation.filter((action) => !action.voided);
	if (counted.length === 0) return "Nothing";

	const lines = [`${counted.length} case${counted.length === 1 ? "" : "s"} · \`/moderation history\``];
	const ban = GetActiveBan(profile);
	const mute = GetActiveMute(profile);
	if (ban) lines.push(`🔨 Banned, ${ban.action.until ? `ends ${Time(ban.action.until, "R")}` : "forever"}`);
	if (mute) lines.push(`🔇 Muted, ${mute.action.until ? `ends ${Time(mute.action.until, "R")}` : "forever"}`);
	return lines.join("\n");
}

function BuildResult(profile: UserProfile, user: User | null, member: GuildMember | null, reason: string, told: string): EmbedBuilder {
	const name = member?.displayName ?? user?.username ?? "Unknown user";
	const fields = [
		{ name: "✅ Verified", value: profile.email ? "Yes" : "No" },
		{ name: "📧 Email", value: profile.email ? `\`${profile.email}\`` : null },
		{ name: "🔑 Verify code", value: profile.verifycode ? `\`${profile.verifycode}\`` : null },
		// 0 is a real date (1970-01-01)
		{ name: "🎂 Birthday", value: profile.birthday != null ? FormatBirthday(profile.birthday) : null },
		{ name: "📥 Joined", value: member?.joinedTimestamp ? Time(member.joinedTimestamp) : "Not in the server" },
		{ name: "🚪 When they leave", value: PRIVACY_LABELS[profile.privacyOption] ?? "Unknown" },
		{ name: "🛡️ Moderation", value: ModerationText(profile) },
	]
		.filter((field): field is { name: string; value: string } => !!field.value)
		.map((field) => ({ ...field, inline: true }));

	return new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(`🔎 ${name}`)
		.setDescription(`<@${profile.discordId}> · \`${profile.discordId}\``)
		.setThumbnail(member?.displayAvatarURL() ?? user?.displayAvatarURL() ?? null)
		.addFields(...fields, { name: "📝 Reason", value: reason })
		.setFooter({ text: `Logged · ${told}` });
}

/** Tells the person why their data was looked at, false if the DM couldn't be delivered */
async function TellUser(user: User | null, guild: Guild, reason: string): Promise<boolean> {
	if (!user || user.bot) return false;

	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(`🔎 An admin looked at your data in ${guild.name}`)
		.setDescription(`**Reason:** ${reason}\n-# \`/privacy mydata\` shows what is saved about you.`)
		.setFooter({ text: "Questions? Reply here and the staff will see it." });

	return await user.send({ embeds: [embed], allowedMentions: { parse: [] } }).then(
		() => true,
		() => false,
	);
}

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	// the result has emails in it, so this is checked here too and not only by discord
	if (!(await HasPermission(interaction, PermissionFlagsBits.Administrator))) return;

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

	// only profiles of this server
	const profile = await FindByValue(search.key, search.value, interaction.guild.id);
	if (!profile) {
		await interaction.editReply(Info(`Nobody found with that ${search.by}.`));
		// a search that finds nobody is logged too, without what was searched (it can be an email)
		await SendLog(interaction.client, interaction.guild.id, `🔎 <@${interaction.user.id}> searched by ${search.by} and found nobody. Reason: ${reason}`);
		return;
	}

	const member = await interaction.guild.members.fetch(profile.discordId).catch(() => null);
	const user = member?.user ?? (await interaction.client.users.fetch(profile.discordId).catch(() => null));

	// the DM is sent first, so the reply can say if it got there
	const delivered = !hidden && (await TellUser(user, interaction.guild, reason));
	const told = hidden ? "hidden from them" : delivered ? "they got a DM" : "couldn't DM them";

	await interaction.editReply({ embeds: [BuildResult(profile, user, member, reason, told)] });
	await SendLog(
		interaction.client,
		interaction.guild.id,
		`🔎 <@${interaction.user.id}> looked up <@${profile.discordId}> by ${search.by} (${told}). Reason: ${reason}`,
	);
}
