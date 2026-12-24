import type { GuildMember } from "discord.js";
import { EmbedBuilder, Events, PermissionFlagsBits } from "discord.js";
import { RecordInvite } from "../features/invites.js";
import { CheckJoined } from "../features/joinChecks.js";
import { LogJoin } from "../features/serverLog.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS } from "../utils/embeds.js";
import { SafeError } from "../utils/errorText.js";
import { BotPermissionProblem } from "../utils/permissions.js";

async function SendWelcome(member: GuildMember): Promise<void> {
	if (member.user.bot) return;

	const guild = member.guild;
	const channel = guild.channels.cache.get((await GetServerConfig(guild.id, "welcomeChannel")) ?? "");
	if (!channel?.isTextBased() || BotPermissionProblem(channel, [PermissionFlagsBits.SendMessages])) return;

	const botCount = guild.members.cache.filter((other) => other.user.bot).size;
	const memberCount = Math.max(guild.memberCount - botCount, 1);

	const embed = new EmbedBuilder()
		.setTitle("👋 Välkommen")
		.setDescription("<id:customize> för en egen färg\n<id:browse> för dolda kanaler")
		.setColor(COLORS.neutral)
		.setThumbnail(member.user.displayAvatarURL({ forceStatic: false }))
		.setFooter({ text: `${memberCount} medlemmar ・ ${new Date().toLocaleString("sv-SE", { timeZone: "Europe/Stockholm" })}` });

	await channel
		.send({ content: `Välkommen ${member} till ${guild.name}!`, embeds: [embed], allowedMentions: { users: [member.id] } })
		.catch((error) => console.error("Could not send the welcome message:", SafeError(error)));
}

export default {
	name: Events.GuildMemberAdd,
	once: false,
	async execute(member: GuildMember) {
		// not awaited yet, the ban check mustn't wait behind the invite lookups of others joining
		const invite = RecordInvite(member).catch((error) => {
			console.error("Could not record the invite:", SafeError(error));
			return null;
		});

		const allowed = await CheckJoined(member);
		await LogJoin(member, await invite);
		if (allowed) await SendWelcome(member);
	},
};
