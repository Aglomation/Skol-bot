import type { ButtonInteraction, GuildMember, TextChannel } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, MessageFlags } from "discord.js";
import {
	ChangeClaim,
	CloseConfirmRow,
	CloseQuestion,
	CloseTicket,
	CreateTicket,
	GetTicketClaimer,
	GetTicketForMember,
	IsTicketClosed,
	IsTicketUrgency,
	OpenTicket,
	SetCloseReason,
	TakeCloseReason,
	TICKET_BUTTON_ID,
	TICKET_URGENCIES,
} from "../../features/tickets.js";
import { Fail, Info, Ok, Warn } from "../../utils/embeds.js";
import { ExplainError } from "../../utils/errorText.js";
import { SendLog } from "../../utils/logChannel.js";

/** The panel button: asks who should be pinged, the ticket is made when they pick */
async function AskWhoToPing(interaction: ButtonInteraction) {
	const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
		Object.entries(TICKET_URGENCIES).map(([urgency, choice]) =>
			new ButtonBuilder()
				.setCustomId(`${TICKET_BUTTON_ID}:new:${urgency}`)
				.setLabel(choice.label)
				.setEmoji(choice.emoji)
				.setStyle(choice.style),
		),
	);

	await interaction.reply({
		...Info("Who should be pinged?\n-# No rush pings nobody, the staff see it when they can. Verification problems: pick Admins.", "🎫 New ticket"),
		components: [row],
		flags: MessageFlags.Ephemeral,
	});
}

/** The close button: asks "are you sure" before anything happens */
async function AskToClose(interaction: ButtonInteraction, guildId: string) {
	// the button has no reason, an old one from /ticket close shouldn't come along
	SetCloseReason(interaction.user.id, interaction.channelId, null);
	await interaction.reply({
		...Warn(await CloseQuestion(guildId)),
		components: [CloseConfirmRow()],
		flags: MessageFlags.Ephemeral,
	});
}

async function ReopenTicket(interaction: ButtonInteraction, ticket: TextChannel) {
	// the "closed" message stays as it is, opening takes its buttons away
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const error = await OpenTicket(ticket, interaction.user);
	await interaction.editReply(error ? Fail(error) : Ok("Ticket opened.")).catch(() => null);
}

/** The "yes, close it" button of the question AskToClose asked */
async function CloseConfirmed(interaction: ButtonInteraction, ticket: TextChannel) {
	await interaction.update({ ...Info("Closing the ticket..."), components: [] });

	const error = await CloseTicket(ticket, interaction.user, TakeCloseReason(interaction.user.id, ticket.id));
	await interaction.editReply(error ? Fail(error) : Ok("Ticket closed.")).catch(() => null);
}

async function DeleteTicket(interaction: ButtonInteraction, guildId: string, ticket: TextChannel) {
	// an open ticket has no saved copy of the messages yet, closing it makes one
	if (!IsTicketClosed(ticket)) {
		await interaction.reply({ ...Warn("Close the ticket first, that saves a copy of the messages. Then it can be deleted."), flags: MessageFlags.Ephemeral });
		return;
	}
	await interaction.reply({ ...Info("Deleting the ticket..."), flags: MessageFlags.Ephemeral });

	try {
		await ticket.delete(`Ticket deleted by ${interaction.user.username}`);
		await SendLog(interaction.client, guildId, `Ticket **${ticket.name}** was deleted by <@${interaction.user.id}>.`);
	} catch (error) {
		await interaction.editReply(Fail(`Couldn't delete it: ${ExplainError(error)}`));
	}
}

/** The claim button is a switch: it takes the ticket if nobody has it, and lets go of it if you have it */
async function ToggleClaim(interaction: ButtonInteraction, ticket: TextChannel, member: GuildMember) {
	await interaction.deferUpdate();

	const error = await ChangeClaim(ticket, member, !(await GetTicketClaimer(ticket, interaction.message)), interaction.message);
	if (error) await interaction.followUp({ ...Fail(error), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
}

// the id of the buttons is "ticket:<action>"
const button: Button = {
	data: {
		customId: TICKET_BUTTON_ID,
	},
	async execute(interaction: ButtonInteraction) {
		if (!interaction.guild) {
			await interaction.reply({ ...Fail("This button only works in a server."), flags: MessageFlags.Ephemeral });
			return;
		}

		const [, action, urgency] = interaction.customId.split(":");

		// the button in the panel and the choice after it, everything else is a button inside a ticket
		if (action === "create") {
			await AskWhoToPing(interaction);
			return;
		}
		if (action === "new") {
			if (IsTicketUrgency(urgency)) await CreateTicket(interaction, urgency);
			else await interaction.update({ ...Fail("Unknown choice."), components: [] });
			return;
		}

		// the owner and the staff can use them, but deleting and opening a closed ticket is only for the staff (and works on closed tickets)
		const member = interaction.member as GuildMember;
		const staffOnly = action === "delete" || action === "open";
		const ticket = await GetTicketForMember(interaction.guild, interaction.channelId, member, staffOnly, staffOnly);

		if (typeof ticket === "string") {
			if (action === "confirm" || action === "cancel") await interaction.update({ ...Fail(ticket), components: [] });
			else await interaction.reply({ ...Fail(ticket), flags: MessageFlags.Ephemeral });
			return;
		}

		switch (action) {
			case "close":
				return await AskToClose(interaction, interaction.guild.id);
			case "open":
				return await ReopenTicket(interaction, ticket);
			case "confirm":
				return await CloseConfirmed(interaction, ticket);
			case "delete":
				return await DeleteTicket(interaction, interaction.guild.id, ticket);
			case "cancel":
				SetCloseReason(interaction.user.id, ticket.id, null);
				await interaction.update({ ...Info("The ticket stays open."), components: [] });
				return;
			case "claim":
				return await ToggleClaim(interaction, ticket, member);
			default:
				await interaction.reply({ ...Fail("Unknown button."), flags: MessageFlags.Ephemeral });
		}
	},
};

export default button;
