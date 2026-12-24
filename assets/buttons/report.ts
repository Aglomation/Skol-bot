import { MessageFlags } from "discord.js";
import { REPORT_BUTTON_ID, ReportRow } from "../../features/reports.js";
import { OneAtATime } from "../../utils/async.js";
import { COLORS, Fail, Notice, Warn } from "../../utils/embeds.js";
import { ReadHandledBy, WithHandledBy } from "../../utils/handledBy.js";
import { QUESTIONS_FOOTER, SendDirectMessage } from "../../utils/modDm.js";
import { IsStaff } from "../../utils/permissions.js";

const HandleAlone = OneAtATime();

async function TellReporter({ client, guild }: GuildButtonInteraction, reporterId: string): Promise<boolean> {
	const embed = Notice("success", "The staff looked at the message you reported, thanks for telling us.", `Your report in ${guild.name}`).setFooter({ text: QUESTIONS_FOOTER });

	const reporter = await client.users.fetch(reporterId).catch(() => null);
	return !!reporter && (await SendDirectMessage(reporter, embed));
}

async function HandleReport(interaction: GuildButtonInteraction): Promise<Problem | null> {
	const [, action, reporterId, writerId] = interaction.customId.split(":");
	const { member } = interaction;
	if (!(await IsStaff(member))) return "Only the staff can do that.";
	if (writerId === member.id) return "This report is about you, someone else has to take it.";

	// interaction.message can be from before someone else pressed
	const { embeds: [card], components } = await interaction.fetchReply();
	if (components.length === 0) return "This report is already done.";
	if (!card) return "Someone removed the text of this report, so I can't change it.";

	if (action === "done") {
		const done = WithHandledBy(card, member.id).setTitle("✅ Report done").setColor(COLORS.success);
		await interaction.editReply({ embeds: [done], components: [] });
		if (!(await TellReporter(interaction, reporterId))) {
			const notTold = Warn(`I couldn't DM <@${reporterId}> that it's done, their DMs are probably closed.`);
			await interaction.followUp({ ...notTold, flags: MessageFlags.Ephemeral });
		}
		return null;
	}

	const handler = ReadHandledBy(card);
	if (handler && handler !== member.id) return `<@${handler}> is already on it.`;

	const taking = !handler;
	const updated = WithHandledBy(card, taking ? member.id : null).setColor(taking ? COLORS.info : COLORS.orange);
	await interaction.editReply({ embeds: [updated], components: [ReportRow(reporterId, writerId, taking)] });
	return null;
}

const button: Button = {
	data: { customId: REPORT_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		await interaction.deferUpdate();

		const problem = await HandleAlone<string | null>(interaction.message.id, "Someone else pressed at the same time, look again.", () => HandleReport(interaction));
		if (problem) await interaction.followUp({ ...Fail(problem), flags: MessageFlags.Ephemeral });
	},
};

export default button;
