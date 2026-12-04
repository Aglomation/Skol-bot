import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { GetActiveBan, GetActiveMute, GetModProfiles } from "../../../utils/moderationManager.js";
import { Info } from "../../../utils/embeds.js";
import { MakePages, PageFooter, SendPages, StartLookup, TYPE_INFO, UntilText } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("active")
		.setDescription("See who is muted or banned right now");

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	const guild = await StartLookup(interaction);
	if (!guild) return;

	const profiles = await GetModProfiles(guild.id, ["mute", "softban"]);

	const lines: { at: number; text: string }[] = [];
	for (const profile of profiles) {
		const profileData = { moderation: profile.actions };

		const ban = GetActiveBan(profileData);
		if (ban) {
			lines.push({
				at: ban.action.at,
				text: `🔨 <@${profile.userId}> • banned ${UntilText(ban.action.until)} (case #${ban.number})\n> ${ban.action.reason.slice(0, 200)}\n`,
			});
		}

		const mute = GetActiveMute(profileData);
		if (mute) {
			lines.push({
				at: mute.action.at,
				text: `🔇 <@${profile.userId}> • muted ${UntilText(mute.action.until)} (case #${mute.number})\n> ${mute.action.reason.slice(0, 200)}\n`,
			});
		}
	}

	if (lines.length === 0) {
		await interaction.editReply(Info("Nobody is muted or banned right now."));
		return;
	}

	// newest first
	lines.sort((a, b) => b.at - a.at);
	const pages = MakePages(lines.map((line) => line.text), 3000, 8);

	await SendPages(interaction, pages, (text, page, total) =>
		new EmbedBuilder()
			.setTitle("🔒 Active mutes and bans")
			.setDescription(text)
			.setColor(TYPE_INFO.mute.color)
			.setFooter({ text: PageFooter(page, total, `${lines.length} active`, "from the bot's history") }),
	);
}
