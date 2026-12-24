import type { TextChannel } from "discord.js";
import { ButtonBuilder, MessageFlags } from "discord.js";
import { ChangeClaim, GetTicketClaimer } from "../../features/tickets/claim.js";
import { AskToClose, CloseTicket, OpenTicket, TakeCloseReason } from "../../features/tickets/close.js";
import { CreateTicket, IsTicketUrgency, TICKET_URGENCIES } from "../../features/tickets/create.js";
import { GetTicketForMember, IsTicketClosed, TICKET_BUTTON_ID } from "../../features/tickets/ticket.js";
import { Row } from "../../utils/components.js";
import { Fail, Info, OkUnless, Warn } from "../../utils/embeds.js";
import { Attempt } from "../../utils/errorText.js";
import { SendLog } from "../../utils/logChannel.js";
import { Respond } from "../../utils/respond.js";

async function AskWhoToPing(interaction: GuildButtonInteraction): Promise<void> {
	const buttons = Object.entries(TICKET_URGENCIES).map(([urgency, { label, style }]) =>
		new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:new:${urgency}`).setLabel(label).setStyle(style),
	);
	await Respond(interaction, {
		...Info("Who should be pinged?\n-# No rush pings nobody. For verification problems, pick Admins.", "New ticket"),
		components: [Row(...buttons)],
	});
}

async function ReopenTicket(interaction: GuildButtonInteraction, ticket: TextChannel): Promise<void> {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const problem = await OpenTicket(ticket, interaction.user);
	await interaction.editReply(OkUnless(problem, "Ticket opened."));
}

async function AnswerCloseQuestion(interaction: GuildButtonInteraction, ticket: TextChannel, close: boolean): Promise<void> {
	const reason = TakeCloseReason(interaction.user.id, ticket.id);
	if (!close) {
		await interaction.update(Info("The ticket stays open."));
		return;
	}

	await interaction.update(Info("Closing the ticket..."));
	const problem = await CloseTicket(ticket, interaction.user, reason);
	await interaction.editReply(OkUnless(problem, "Ticket closed."));
}

async function DeleteTicket(interaction: GuildButtonInteraction, ticket: TextChannel): Promise<void> {
	if (!IsTicketClosed(ticket)) {
		await Respond(interaction, Warn("Close the ticket first so a copy gets saved, then delete it."));
		return;
	}
	await Respond(interaction, Info("Deleting the ticket..."));

	const problem = await Attempt("delete the ticket", ticket.delete(`Ticket deleted by ${interaction.user.username}`));
	if (problem) await interaction.editReply(Fail(problem));
	else await SendLog(interaction.client, interaction.guildId, `Ticket **${ticket.name}** was deleted by <@${interaction.user.id}>.`);
}

async function ToggleClaim(interaction: GuildButtonInteraction, ticket: TextChannel): Promise<void> {
	await interaction.deferUpdate();

	const { member, message } = interaction;
	const problem = await ChangeClaim(ticket, member, !(await GetTicketClaimer(ticket, message)), message);
	if (problem) await interaction.followUp({ ...Fail(problem), flags: MessageFlags.Ephemeral });
}

const button: Button = {
	data: { customId: TICKET_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		const [, action, urgency] = interaction.customId.split(":");

		if (action === "create") {
			await AskWhoToPing(interaction);
			return;
		}
		if (action === "new") {
			if (IsTicketUrgency(urgency)) await CreateTicket(interaction, urgency);
			else await interaction.update(Fail("Unknown choice."));
			return;
		}

		const forClosed = action === "delete" || action === "open";
		const ticket = await GetTicketForMember(interaction.member, interaction.channelId, { staffOnly: forClosed, allowClosed: forClosed });
		if (typeof ticket === "string") {
			if (action === "confirm" || action === "cancel") await interaction.update(Fail(ticket));
			else await Respond(interaction, Fail(ticket));
			return;
		}

		switch (action) {
			case "close":
				return AskToClose(interaction);
			case "confirm":
			case "cancel":
				return AnswerCloseQuestion(interaction, ticket, action === "confirm");
			case "open":
				return ReopenTicket(interaction, ticket);
			case "delete":
				return DeleteTicket(interaction, ticket);
			case "claim":
				return ToggleClaim(interaction, ticket);
			default:
				return Respond(interaction, Fail("Unknown button."));
		}
	},
};

export default button;
