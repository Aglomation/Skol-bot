import type { Message, MessageContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, EmbedBuilder, InteractionContextType, LabelBuilder, MessageFlags, ModalBuilder, TextInputStyle } from "discord.js";
import { FindGiveaway } from "../../features/giveaway.js";
import { GetPoll } from "../../features/poll.js";
import { ReportRow } from "../../features/reports.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { MINUTE_MS } from "../../utils/duration.js";
import { COLORS, Fail, Info, InlineFields, Ok } from "../../utils/embeds.js";
import { HandledByField } from "../../utils/handledBy.js";
import { QuoteMessage, SendLog } from "../../utils/logChannel.js";
import { AskWithModal, TextInput } from "../../utils/modals.js";
import { RateLimit } from "../../utils/rateLimit.js";
import { Respond } from "../../utils/respond.js";

const MAX_REASON_LENGTH = 300;

const reports = RateLimit(10 * MINUTE_MS, 3);
const reportedMessageIds = new Set<string>();

async function FindWriter(message: Message<true>): Promise<string | null> {
	if (!message.author.bot) return message.author.id;

	const post = (await GetPoll(message.id)) ?? (await FindGiveaway(message.guildId, message.id));
	return post?.ownerId || message.interactionMetadata?.user.id || null;
}

function BuildReport(message: Message, quote: string, writerId: string | null, reporterId: string, reason: string) {
	const { author, channelId, url } = message;
	const embed = new EmbedBuilder()
		.setTitle("🚩 Reported message")
		.setColor(COLORS.orange)
		.setDescription(quote || "-# It has no text.")
		.addFields(
			...(reason ? [{ name: "Reason", value: reason }] : []),
			...InlineFields({
				From: `<@${author.id}>${writerId && writerId !== author.id ? ` for <@${writerId}>` : ""}`,
				In: `<#${channelId}> · [Jump](${url})`,
				"Reported by": `<@${reporterId}>`,
			}),
			HandledByField(null),
		);
	return { embeds: [embed], components: [ReportRow(reporterId, writerId)] };
}

function ReportProblem(message: Message, writerId: string | null, userId: string): Problem | null {
	if (writerId === userId) return "You can't report your own message.";
	if (reportedMessageIds.has(message.id)) return "The staff already got a report about that message.";
	if (reports.FreeAt(userId) !== null) return "You've sent a few reports just now, try again in a bit.";
	return null;
}

const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder().setName("Report to staff").setType(ApplicationCommandType.Message).setContexts(InteractionContextType.Guild),

	async execute(interaction: MessageContextMenuCommandInteraction<"cached">) {
		const message = interaction.targetMessage;
		const writerId = await FindWriter(message);
		// quoted before the form, they can edit the message while it's open
		const quote = QuoteMessage(message);

		const logChannelId = await GetServerConfig(interaction.guildId, "logChannel");
		const problem = logChannelId ? ReportProblem(message, writerId, interaction.user.id) : "Reports aren't set up here, open a ticket instead.";
		if (problem) {
			await Respond(interaction, Info(problem));
			return;
		}

		const form = new ModalBuilder()
			.setTitle("Report to staff")
			.addLabelComponents(
				new LabelBuilder()
					.setLabel("What's wrong with it?")
					.setDescription("Only the staff see this. You can leave it empty.")
					.setTextInputComponent(TextInput("reason", TextInputStyle.Paragraph, { maxLength: MAX_REASON_LENGTH })),
			);
		const submitted = await AskWithModal(interaction, form);
		if (!submitted) return;
		await submitted.deferReply({ flags: MessageFlags.Ephemeral });

		// someone else can have reported it while the form was open
		const late = ReportProblem(message, writerId, interaction.user.id);
		if (late) {
			await submitted.editReply(Info(late));
			return;
		}
		reports.Use(interaction.user.id);
		reportedMessageIds.add(message.id);

		const reason = submitted.fields.getTextInputValue("reason").trim();
		const sent = await SendLog(interaction.client, interaction.guildId, BuildReport(message, quote, writerId, interaction.user.id, reason));
		if (!sent) reportedMessageIds.delete(message.id);

		await submitted.editReply(sent ? Ok("Sent to the staff, thanks. You'll get a DM when they've looked at it.") : Fail("Couldn't send it, open a ticket instead."));
	},
};

export default contextMenu;
