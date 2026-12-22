import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { FindBlockedWord } from "../../../features/automod.js";
import type { LfgSession } from "../../../features/lfg.js";
import { AddSession, BuildEmbed, BuildRows, ParseWhen, REMIND_BEFORE_MS } from "../../../features/lfg.js";
import { Fail } from "../../../utils/embeds.js";
import { BotPermissionProblem, IsVerified, VERIFY_FIRST_TEXT } from "../../../utils/permissions.js";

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

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;

	const member = interaction.member as GuildMember;
	const refuse = (text: string) => interaction.reply({ ...Fail(text), flags: MessageFlags.Ephemeral });

	if (!(await IsVerified(member))) {
		await refuse(VERIFY_FIRST_TEXT);
		return;
	}

	// the reminders and "time to play" are posted in this channel later, not as an answer
	const channel = interaction.channel;
	if (!channel || channel.isDMBased() || !channel.permissionsFor(member)?.has(PermissionFlagsBits.SendMessages)) {
		await refuse("You can't send messages here, use it in a channel you can write in.");
		return;
	}
	const problem = BotPermissionProblem(channel, [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks]);
	if (problem) {
		await refuse(problem);
		return;
	}

	const game = interaction.options.getString("game", true).trim();
	if (!game) {
		await refuse("Write which game you want to play.");
		return;
	}

	const note = interaction.options.getString("note")?.trim() || null;
	if (await FindBlockedWord(interaction.guild.id, game, note)) {
		await refuse("That has words that aren't allowed here.");
		return;
	}

	const now = Date.now();
	const startsAt = ParseWhen(interaction.options.getString("when") ?? "now", now);

	if (startsAt === null) {
		await refuse("Couldn't read that time. Try `20:00`, `tomorrow 19:30`, `friday 21:00` or `in 2h`.");
		return;
	}
	if (startsAt < now - 60 * 1000) {
		await refuse("That time has already passed.");
		return;
	}

	const startsNow = startsAt - now < 5000;
	const session: LfgSession = {
		id: "",
		guildId: interaction.guild.id,
		channelId: interaction.channelId,
		hostId: member.id,
		game,
		note,
		startsAt: Math.max(startsAt, now),
		maxPlayers: interaction.options.getInteger("players"),
		going: [member.id],
		maybe: [],
		waitlist: [],
		status: startsNow ? "started" : "open",
		remindedAt: startsAt - now <= REMIND_BEFORE_MS ? now : null,
		startedAt: startsNow ? now : null,
		closedAt: null,
		createdAt: now,
	};

	await interaction.reply({
		embeds: [BuildEmbed(session)],
		components: BuildRows(session),
	});

	session.id = (await interaction.fetchReply()).id;
	await AddSession(session);
}
