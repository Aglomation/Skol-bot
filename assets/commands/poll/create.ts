import type { ModalSubmitInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { LabelBuilder, MessageFlags, ModalBuilder, PermissionFlagsBits, StringSelectMenuBuilder, TextInputStyle } from "discord.js";
import { BLOCKED_WORD_TEXT, FindBlockedWord } from "../../../features/automod.js";
import type { Poll } from "../../../features/poll.js";
import { BuildPollMessage, DEFAULT_DURATION_MS, MAX_DURATION_MS, MAX_OPTIONS, MAX_QUESTION_LENGTH, ParseOptions, SavePoll } from "../../../features/poll.js";
import { FormatDuration, MINUTE_MS, ParseDuration } from "../../../utils/duration.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { CouldNot } from "../../../utils/errorText.js";
import { AskWithModal, TextInput } from "../../../utils/modals.js";
import { PostProblem } from "../../../utils/permissions.js";
import { Respond } from "../../../utils/respond.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("create").setDescription("Make a poll in this channel, a form opens");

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
				.setDescription(`Like 30m, 2h or 3d. Default ${FormatDuration(DEFAULT_DURATION_MS)}, max ${FormatDuration(MAX_DURATION_MS)}`)
				.setTextInputComponent(TextInput("duration", TextInputStyle.Short, { maxLength: 20, placeholder: "1d" })),
			new LabelBuilder().setLabel("Picks per person").setStringSelectMenuComponent(choices),
			new LabelBuilder().setLabel("Settings").setStringSelectMenuComponent(settings),
		);
}

function ReadPoll(submitted: ModalSubmitInteraction): Omit<Poll, "guildId" | "channelId" | "ownerId"> | Problem {
	const question = submitted.fields.getTextInputValue("question").trim();
	if (!question) return "Write a question.";
	const options = ParseOptions(submitted.fields.getTextInputValue("options"));
	if (typeof options === "string") return options;

	const typedDuration = submitted.fields.getTextInputValue("duration").trim();
	const durationMs = typedDuration ? ParseDuration(typedDuration, { min: MINUTE_MS, max: MAX_DURATION_MS }) : DEFAULT_DURATION_MS;
	if (durationMs === null) return `Use a duration between 1 minute and ${FormatDuration(MAX_DURATION_MS)}, like \`30m\`, \`2h\` or \`3d\`.`;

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

export default async function command(interaction: GuildCommandInteraction) {
	const { channel, guild, member } = interaction;

	const problem = channel?.permissionsFor(member).has(PermissionFlagsBits.SendPolls) ? PostProblem(channel, member) : "You can't make polls in this channel.";
	if (!channel || problem) {
		await Respond(interaction, Fail(problem ?? "I can't see this channel."));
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
		await submitted.editReply(Fail(BLOCKED_WORD_TEXT));
		return;
	}

	try {
		const poll: Poll = { guildId: guild.id, channelId: channel.id, ownerId: interaction.user.id, ...read };
		const message = await channel.send(await BuildPollMessage(interaction.client, poll));
		await SavePoll(message.id, poll);
		await submitted.editReply(Ok(`[Your poll](${message.url}) is up.`));
	} catch (error) {
		await submitted.editReply(Fail(CouldNot("post the poll", error)));
	}
}
