import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { CanSeeVoters, FindPoll } from "../../../features/poll.js";
import { COLORS, Fail } from "../../../utils/embeds.js";
import { Cut, GroupBySize, JoinInChunks } from "../../../utils/format.js";
import { CanView } from "../../../utils/permissions.js";
import { RespondWithMany } from "../../../utils/respond.js";

const MAX_TITLE_LENGTH = 256;
const MAX_FIELD_VALUE_LENGTH = 1024;
const MAX_FIELDS = 25;
// one embed holds 6000 and the title has to fit too
const MAX_FIELDS_LENGTH = 5500;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("voters")
		.setDescription("See who voted for what in a poll that isn't anonymous (hidden ones: admins only)")
		.addStringOption((option) => option.setName("poll").setDescription("The poll").setAutocomplete(true).setRequired(true));

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const poll = await FindPoll(interaction.guild.id, interaction.options.getString("poll", true));
	if (!poll || !CanView(interaction.member, poll.channelId)) {
		await interaction.editReply(Fail("Poll not found, pick one from the list."));
		return;
	}
	if (!CanSeeVoters(poll, interaction.memberPermissions.has(PermissionFlagsBits.Administrator))) {
		await interaction.editReply(Fail(poll.anonymous ? "🕵️ That poll is anonymous, nobody can see who voted." : "🙈 That poll hides its results until it ends."));
		return;
	}

	const votersByOption = poll.options.map((_, index) =>
		Object.entries(poll.picks)
			.filter(([, picks]) => picks.includes(index))
			.map(([userId]) => `<@${userId}>`),
	);
	const fields = poll.options.flatMap((option, index) => {
		const name = `${index + 1}. ${option} (${votersByOption[index]?.length ?? 0})`;
		const values = JoinInChunks(votersByOption[index] ?? [], MAX_FIELD_VALUE_LENGTH);
		return (values.length > 0 ? values : ["-# Nobody"]).map((value, part) => ({ name: Cut(part === 0 ? name : `${name}, more`, MAX_TITLE_LENGTH), value }));
	});

	const embeds = GroupBySize(fields, (field) => field.name.length + field.value.length, MAX_FIELDS_LENGTH, MAX_FIELDS).map((group) => new EmbedBuilder().setColor(COLORS.info).addFields(group));
	embeds[0]?.setTitle(Cut(`📊 ${poll.question}`, MAX_TITLE_LENGTH));
	await RespondWithMany(interaction, embeds.map((embed) => ({ embeds: [embed] })));
}
