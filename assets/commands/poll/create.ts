import type { ChatInputCommandInteraction, GuildMember, ModalSubmitInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { LabelBuilder, MessageFlags, ModalBuilder, PermissionFlagsBits, StringSelectMenuBuilder, TextInputStyle } from "discord.js";
import { FindBlockedWord } from "../../../features/automod.js";
import type { Poll } from "../../../features/poll.js";
import { BuildPollMessage, DEFAULT_DURATION_MS, MAX_DURATION_MS, MAX_OPTIONS, MAX_QUESTION_LENGTH, ParseOptions, SavePoll } from "../../../features/poll.js";
import { FormatDuration, ParseDuration } from "../../../utils/duration.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { AskWithModal, TextInput } from "../../../utils/modals.js";
import { BotPermissionProblem } from "../../../utils/permissions.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("create").setDescription("Make a poll in this channel, a form opens");

const MIN_DURATION_MS = 60 * 1000;
const BOT_NEEDS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];

function PollModal(): ModalBuilder {
	const choices = new StringSelectMenuBuilder()
		.setCustomId("choices")
		.addOptions(Array.from({ length: MAX_OPTIONS }, (_, i) => ({ label: String(i + 1), value: String(i + 1), default: i === 0 })));
	const settings = new StringSelectMenuBuilder()
		.setCustomId("settings")
		.setRequired(false)
		.setMinValues(0)
		.setMaxValues(2)
		.addOptions(
			{ label: "Anonymous", value: "anonymous", description: "Nobody sees who picked what. One final pick each" },
			{ label: "Hide the results until it ends", value: "hide", description: "Only the number of voters shows until then" },
		);

	return new ModalBuilder()
		.setTitle("New poll")
		.addLabelComponents(
			new LabelBuilder()
				.setLabel("Question")
				.setTextInputComponent(TextInput("question", TextInputStyle.Short, { maxLength: MAX_QUESTION_LENGTH, required: true })),
			new LabelBuilder()
				.setLabel("Options")
				.setDescription(`One per line, 2 to ${MAX_OPTIONS} options`)
				.setTextInputComponent(TextInput("options", TextInputStyle.Paragraph, { maxLength: 4000, placeholder: "Pizza\nTacos\nSushi", required: true })),
			new LabelBuilder()
				.setLabel("Duration")
				.setDescription(`Like 30m, 2h or 3d. Default ${FormatDuration(DEFAULT_DURATION_MS, "long")}, max ${FormatDuration(MAX_DURATION_MS, "long")}`)
				.setTextInputComponent(TextInput("duration", TextInputStyle.Short, { maxLength: 20, placeholder: "1d" })),
			new LabelBuilder().setLabel("Picks per person").setStringSelectMenuComponent(choices),
			new LabelBuilder().setLabel("Settings").setStringSelectMenuComponent(settings),
		);
}

/** @returns the poll from the form, or what is wrong with it */
function ReadPoll(submitted: ModalSubmitInteraction): Omit<Poll, "guildId" | "channelId" | "ownerId"> | string {
	const question = submitted.fields.getTextInputValue("question").trim();
	if (!question) return "Write a question.";
	const options = ParseOptions(submitted.fields.getTextInputValue("options"));
	if (typeof options === "string") return options;

	const typedDuration = submitted.fields.getTextInputValue("duration").trim();
	const durationMs = typedDuration ? ParseDuration(typedDuration) : DEFAULT_DURATION_MS;
	if (durationMs === null || !Number.isFinite(durationMs) || durationMs < MIN_DURATION_MS) return "Use a duration of at least 1 minute, like `30m`, `2h` or `3d`.";
	if (durationMs > MAX_DURATION_MS) return `Polls can run for ${FormatDuration(MAX_DURATION_MS, "long")} at most.`;

	const settings = submitted.fields.getStringSelectValues("settings");
	const anonymous = settings.includes("anonymous");
	const maxChoices = Number(submitted.fields.getStringSelectValues("choices")[0] ?? 1);
	return {
		question,
		options,
		maxChoices: anonymous ? 1 : Math.min(maxChoices, options.length),
		anonymous,
		hideResults: settings.includes("hide"),
		endsAt: Date.now() + durationMs,
		picks: {},
		...(anonymous ? { voterHashes: [], tally: options.map(() => 0) } : {}),
	};
}

export default async function command(interaction: ChatInputCommandInteraction) {
	const channel = interaction.channel;
	const guild = interaction.guild;
	if (!guild || !channel?.isTextBased() || channel.isDMBased()) return;

	// discord's own poll permission decides who can make one, so servers can turn polls off per channel as usual
	const theirs = channel.permissionsFor(interaction.member as GuildMember);
	if (!theirs?.has(PermissionFlagsBits.SendMessages) || !theirs.has(PermissionFlagsBits.SendPolls)) {
		await interaction.reply({ ...Fail("You can't make polls in this channel."), flags: MessageFlags.Ephemeral });
		return;
	}
	const problem = BotPermissionProblem(channel, BOT_NEEDS);
	if (problem) {
		await interaction.reply({ ...Fail(problem), flags: MessageFlags.Ephemeral });
		return;
	}

	const submitted = await AskWithModal(interaction, PollModal());
	if (!submitted) return;
	await submitted.deferReply({ flags: MessageFlags.Ephemeral });

	const read = ReadPoll(submitted);
	if (typeof read === "string") {
		await submitted.editReply(Fail(read));
		return;
	}

	if (await FindBlockedWord(guild.id, read.question, ...read.options)) {
		await submitted.editReply(Fail("The poll has words that aren't allowed here."));
		return;
	}

	try {
		const poll: Poll = { guildId: guild.id, channelId: channel.id, ownerId: interaction.user.id, ...read };
		const message = await channel.send(await BuildPollMessage(interaction.client, poll));
		await SavePoll(message.id, poll);
		await submitted.editReply(Ok(`[Your poll](${message.url}) is up.`));
	} catch (error) {
		console.error("Could not post a poll:", error);
		await submitted.editReply(Fail(`Couldn't post the poll: ${ExplainError(error)}`));
	}
}
