import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { CanControl, GetSession, SetSleepTimer } from "../../../features/radio/player.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { DiscordTime } from "../../../utils/format.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("sleep")
		.setDescription("Stop the radio by itself after a while")
		.addIntegerOption((option) =>
			option
				.setName("after")
				.setDescription("When it stops")
				.setRequired(true)
				.addChoices(
					{ name: "15 minutes", value: 15 },
					{ name: "30 minutes", value: 30 },
					{ name: "45 minutes", value: 45 },
					{ name: "1 hour", value: 60 },
					{ name: "1.5 hours", value: 90 },
					{ name: "2 hours", value: 120 },
					{ name: "Turn it off", value: 0 },
				),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const session = GetSession(interaction.guild.id);
	if (!session) {
		await interaction.editReply(Fail("The radio isn't playing."));
		return;
	}
	if (!(await CanControl(session, interaction.member as GuildMember))) {
		await interaction.editReply(Fail(`Join <#${session.channelId}> to control the radio.`));
		return;
	}

	const minutes = interaction.options.getInteger("after", true);
	if (minutes === 0) {
		const hadOne = session.sleepAt !== null;
		SetSleepTimer(session, null);
		await interaction.editReply(Ok(hadOne ? "💤 Sleep timer off, it plays until you stop it." : "💤 There was no sleep timer."));
		return;
	}

	SetSleepTimer(session, minutes * 60 * 1000);
	await interaction.editReply(Ok(`💤 The radio stops ${DiscordTime(session.sleepAt ?? Date.now(), "R")}.\n-# Pick **Turn it off** to cancel.`));
}
