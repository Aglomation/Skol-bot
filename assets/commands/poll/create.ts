import type { ChatInputCommandInteraction, GuildMember, ModalSubmitInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { LabelBuilder, MessageFlags, ModalBuilder, PermissionFlagsBits, StringSelectMenuBuilder, TextInputStyle } from "discord.js";
import type { Poll } from "../../../features/poll.js";
import { BuildPollMessage, DEFAULT_DURATION_MS, MAX_DURATION_MS, MAX_OPTION_LENGTH, MAX_OPTIONS, MAX_QUESTION_LENGTH, ParseOptions, SavePoll } from "../../../features/poll.js";
import { FormatDuration, ParseDuration } from "../../../utils/duration.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { MODAL_TIMEOUT_MS, TextInput } from "../../../utils/modals.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("create").setDescription("Make a poll in this channel, a form opens");

// what the bot needs in the channel to post the poll
const NEEDED = [
	[PermissionFlagsBits.ViewChannel, "View Channel"],
	[PermissionFlagsBits.SendMessages, "Send Messages"],
	[PermissionFlagsBits.EmbedLinks, "Embed Links"],
] as const;

function PollModal(customId: string): ModalBuilder {
	const settings = new StringSelectMenuBuilder()
		.setCustomId("settings")
		.setRequired(false)
		.setMinValues(0)
		.setMaxValues(2)
		.addOptions(
			{ label: "Anonymous", value: "anonymous", emoji: "🕵️", description: "Nobody can see who voted what. One pick, can't be changed" },
			{ label: "Hide the results until it ends", value: "hide", emoji: "🙈", description: "Only how many voted is shown before" },
		);
	const choices = new StringSelectMenuBuilder()
		.setCustomId("choices")
		.addOptions(Array.from({ length: MAX_OPTIONS }, (_, i) => ({ label: String(i + 1), value: String(i + 1), default: i === 0 })));

	return new ModalBuilder()
		.setCustomId(customId)
		.setTitle("📊 New poll")
		.addLabelComponents(
			new LabelBuilder()
				.setLabel("Question")
				.setTextInputComponent(TextInput("question", TextInputStyle.Short, MAX_QUESTION_LENGTH).setRequired(true)),
			new LabelBuilder()
				.setLabel("Options")
				.setDescription(`One per line, 2 to ${MAX_OPTIONS}, ${MAX_OPTION_LENGTH} characters each at most`)
				.setTextInputComponent(TextInput("options", TextInputStyle.Paragraph, 4000, "", "Pizza\nTacos\nSushi").setRequired(true)),
			new LabelBuilder()
				.setLabel("Duration")
				.setDescription(`Like 30m, 2h or 3d. Empty is ${FormatDuration(DEFAULT_DURATION_MS, "long")}, ${FormatDuration(MAX_DURATION_MS, "long")} at most`)
				.setTextInputComponent(TextInput("duration", TextInputStyle.Short, 20, "", "1d")),
			new LabelBuilder().setLabel("How many can each person pick").setStringSelectMenuComponent(choices),
			new LabelBuilder().setLabel("Settings").setStringSelectMenuComponent(settings),
		);
}

/** The poll from the form, or what is wrong with it */
function ReadPoll(submitted: ModalSubmitInteraction): Omit<Poll, "guildId" | "channelId" | "ownerId"> | string {
	const question = submitted.fields.getTextInputValue("question").trim();
	if (!question) return "The question is empty.";
	const options = ParseOptions(submitted.fields.getTextInputValue("options"));
	if (typeof options === "string") return options;

	const typed = submitted.fields.getTextInputValue("duration").trim();
	const durationMs = typed ? ParseDuration(typed) : DEFAULT_DURATION_MS;
	if (durationMs === null || !Number.isFinite(durationMs) || durationMs < 60 * 1000) return "The duration has to be at least 1 minute, like `30m`, `2h` or `3d`.";
	if (durationMs > MAX_DURATION_MS) return `A poll can run for ${FormatDuration(MAX_DURATION_MS, "long")} at most.`;

	const settings = submitted.fields.getStringSelectValues("settings");
	const picked = Number(submitted.fields.getStringSelectValues("choices")[0] ?? 1);
	const anonymous = settings.includes("anonymous");
	return {
		question,
		options,
		// more picks than options would just be all of them, an anonymous vote is one pick (more would have to be saved together)
		maxChoices: anonymous ? 1 : Math.min(picked, options.length),
		anonymous,
		hideResults: settings.includes("hide"),
		endsAt: Date.now() + durationMs,
		votes: {},
		...(anonymous ? { voted: [], tally: options.map(() => 0) } : {}),
	};
}

export default async function command(interaction: ChatInputCommandInteraction) {
	const channel = interaction.channel;
	const guild = interaction.guild;
	if (!guild || !channel?.isTextBased() || channel.isDMBased()) return;

	// discord's own poll permission decides who can make one, so a server can turn it off per channel like normal polls
	const theirs = channel.permissionsFor(interaction.member as GuildMember);
	if (!theirs?.has(PermissionFlagsBits.SendMessages) || !theirs.has(PermissionFlagsBits.SendPolls)) {
		await interaction.reply({ ...Fail("You can't make polls in this channel."), flags: MessageFlags.Ephemeral });
		return;
	}
	const mine = guild.members.me ? channel.permissionsFor(guild.members.me) : null;
	const missing = NEEDED.filter(([flag]) => !mine?.has(flag)).map(([, name]) => name);
	if (missing.length > 0) {
		await interaction.reply({ ...Fail(`I need these permissions here: ${missing.join(", ")}.`), flags: MessageFlags.Ephemeral });
		return;
	}

	// the form is the first answer, so this can't be deferred
	const customId = `pollmodal:${interaction.id}`;
	await interaction.showModal(PollModal(customId));
	const submitted = await interaction.awaitModalSubmit({ time: MODAL_TIMEOUT_MS, filter: (modal) => modal.customId === customId }).catch(() => null);
	if (!submitted) return;
	await submitted.deferReply({ flags: MessageFlags.Ephemeral });

	const read = ReadPoll(submitted);
	if (typeof read === "string") {
		await submitted.editReply(Fail(read));
		return;
	}

	try {
		const poll: Poll = { guildId: guild.id, channelId: channel.id, ownerId: interaction.user.id, ...read };
		const message = await channel.send(await BuildPollMessage(interaction.client, poll));
		await SavePoll(message.id, poll);
		const note = poll.anonymous && Number(submitted.fields.getStringSelectValues("choices")[0] ?? 1) > 1 ? "\n-# Anonymous polls are one pick each, so it's 1." : "";
		await submitted.editReply(Ok(`📊 Your poll is up: ${message.url}${note}`));
	} catch (error) {
		console.error("Could not post a poll:", error);
		await submitted.editReply(Fail(`Couldn't post the poll: ${ExplainError(error)}`));
	}
}
