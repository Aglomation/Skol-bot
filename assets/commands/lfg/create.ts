import type { SlashCommandSubcommandBuilder } from "discord.js";
import { BLOCKED_WORD_TEXT, FindBlockedWord } from "../../../features/automod.js";
import { FindGameLogo } from "../../../features/gameLogos.js";
import type { LfgSession } from "../../../features/lfg.js";
import { AddSession, BuildSessionMessage, ParseWhen, REMIND_BEFORE_MS } from "../../../features/lfg.js";
import { DAY_MS, MINUTE_MS } from "../../../utils/duration.js";
import { Fail } from "../../../utils/embeds.js";
import { CheckVerified, PostProblem } from "../../../utils/permissions.js";
import { Respond } from "../../../utils/respond.js";

const MAX_AHEAD_MS = 60 * DAY_MS;
// the name is shown in links and bold text, these could break out of them
const FORMATTING = /[[\]<>*_~`|\\]/g;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("create")
		.setDescription("Post a game session people can sign up for")
		.addStringOption((option) =>
			option.setName("game").setDescription("What you want to play").setMaxLength(60).setRequired(true).setAutocomplete(true),
		)
		.addStringOption((option) =>
			option
				.setName("when")
				.setDescription("20:00, tomorrow 19:30, friday 21:00, in 2h, 2026-12-24 18:00 (default: now)")
				.setMaxLength(40),
		)
		.addIntegerOption((option) =>
			option.setName("players").setDescription("How many can join, you included (default: no limit)").setMinValue(2).setMaxValue(100),
		)
		.addStringOption((option) => option.setName("note").setDescription("Anything people should know").setMaxLength(200));

async function ReadSession(interaction: GuildCommandInteraction): Promise<LfgSession | Problem> {
	const game = interaction.options.getString("game", true).replace(FORMATTING, "").trim();
	if (!game) return "Write the name of the game.";

	const note = interaction.options.getString("note");
	if (await FindBlockedWord(interaction.guild.id, game, note)) return BLOCKED_WORD_TEXT;

	const now = Date.now();
	const startsAt = ParseWhen(interaction.options.getString("when") ?? "now", now);
	if (startsAt === null) return "Couldn't read that time. Try `20:00`, `tomorrow 19:30`, `friday 21:00` or `in 2h`.";
	if (startsAt < now - MINUTE_MS) return "That time has already passed.";
	if (startsAt - now > MAX_AHEAD_MS) return "That's more than 60 days away, pick an earlier time.";

	const startsNow = startsAt - now < 5000;
	return {
		id: "",
		guildId: interaction.guild.id,
		channelId: interaction.channelId,
		hostId: interaction.user.id,
		game,
		logoUrl: FindGameLogo(game),
		note,
		startsAt,
		maxPlayers: interaction.options.getInteger("players"),
		going: [interaction.user.id],
		maybe: [],
		waitlist: [],
		status: startsNow ? "started" : "open",
		remindedAt: startsAt - now <= REMIND_BEFORE_MS ? now : null,
		startedAt: startsNow ? now : null,
		closedAt: null,
	};
}

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await CheckVerified(interaction))) return;

	// the reminders are posted in this channel later, not as an answer
	const problem = interaction.channel ? PostProblem(interaction.channel, interaction.member) : "I can't see this channel.";
	const session = problem ?? (await ReadSession(interaction));
	if (typeof session === "string") {
		await Respond(interaction, Fail(session));
		return;
	}

	await interaction.reply(BuildSessionMessage(session));

	session.id = (await interaction.fetchReply()).id;
	await AddSession(session);
}
