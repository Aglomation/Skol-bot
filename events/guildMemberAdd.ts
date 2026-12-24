import type { GuildMember } from "discord.js";
import { EmbedBuilder, Events } from "discord.js";
import { RecordInvite } from "../features/invites.js";
import { CheckJoined } from "../features/joinChecks.js";
import { LogJoin } from "../features/serverLog.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS } from "../utils/embeds.js";

async function SendWelcome(member: GuildMember): Promise<void> {
	if (member.user.bot) return;

	const guild = member.guild;
	const channel = guild.channels.cache.get((await GetServerConfig(guild.id, "welcomeChannel")) ?? "");
	if (!channel?.isTextBased()) return;

	const botCount = guild.members.cache.filter((other) => other.user.bot).size;
	const memberCount = guild.memberCount - botCount;

	const embed = new EmbedBuilder()
		.setTitle("👋 Välkommen")
		.setDescription("<id:customize> för en egen färg\n<id:browse> för dolda kanaler")
		.setColor(COLORS.neutral)
		.setThumbnail(member.user.displayAvatarURL())
		.setFooter({ text: `${memberCount} medlemmar ・ ${new Date().toLocaleString("sv-SE", { timeZone: "Europe/Stockholm" })}` });

	await channel.send({ content: `Välkommen ${member} till ${guild.name}!`, embeds: [embed], allowedMentions: { users: [member.id] } });
}

export default {
	name: Events.GuildMemberAdd,
	async execute(member: GuildMember) {
		// not awaited yet, the ban check mustn't wait behind the invite lookups of others joining
		const invite = RecordInvite(member);

		const allowed = await CheckJoined(member);
		await LogJoin(member, await invite);
		if (allowed) await SendWelcome(member);
	},
};
