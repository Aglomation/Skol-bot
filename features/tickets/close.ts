import type { ActionRowBuilder, Message, TextChannel, User } from "discord.js";
import { ButtonBuilder, ButtonStyle, EmbedBuilder, OverwriteType } from "discord.js";
import { OneAtATime } from "../../utils/async.js";
import { Row } from "../../utils/components.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { MINUTE_MS } from "../../utils/duration.js";
import { COLORS, Warn } from "../../utils/embeds.js";
import { CouldNot } from "../../utils/errorText.js";
import { ExpiringMap } from "../../utils/expiringMap.js";
import { SendLog, SendToChannel } from "../../utils/logChannel.js";
import { SendDirectMessage } from "../../utils/modDm.js";
import { Respond } from "../../utils/respond.js";
import { GetTicketClaimer } from "./claim.js";
import { GetTicketOwner, IsTicketClosed, TICKET_BUTTON_ID } from "./ticket.js";
import { BuildTranscriptFile } from "./transcript.js";

const BUSY_TEXT = "This ticket is being closed or opened right now, wait a moment.";
const ChangeAlone = OneAtATime();

const Change = (channel: TextChannel, what: string, run: () => Promise<Problem | null>): Promise<Problem | null> =>
	ChangeAlone<string | null>(channel.id, BUSY_TEXT, () => run().catch((error) => CouldNot(what, error)));

const closeReasons = ExpiringMap<string | null>(15 * MINUTE_MS);

export const TakeCloseReason = (userId: string, channelId: string): string | null => closeReasons.Take(`${userId}:${channelId}`);

export async function AskToClose(interaction: GuildCommandInteraction | GuildButtonInteraction, reason: string | null = null): Promise<void> {
	const { guildId, channelId, user } = interaction;
	// saved without a reason too, so an old one doesn't come along
	closeReasons.Save(`${user.id}:${channelId}`, reason);

	const lines = [
		"Close this ticket? Only the staff can write in it after, and they can open it again.",
		(await GetServerConfig(guildId, "logChannel")) ? null : "-# No log channel is set, so no copy is saved.",
		reason ? `Reason: ${reason}` : null,
	];
	const buttons = Row(
		new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:confirm`).setLabel("Close ticket").setEmoji("🔒").setStyle(ButtonStyle.Danger),
		new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:cancel`).setLabel("Cancel").setStyle(ButtonStyle.Secondary),
	);
	await Respond(interaction, { ...Warn(lines.filter(Boolean).join("\n")), components: [buttons] });
}

async function SetPeopleCanWrite(channel: TextChannel, canWrite: boolean): Promise<void> {
	// null is neither allowed nor denied, the server's roles decide
	const permissions = canWrite ? { SendMessages: true, AddReactions: null } : { SendMessages: false, AddReactions: false };

	for (const { id, type } of channel.permissionOverwrites.cache.values()) {
		// the type is needed, someone who left can't be looked up
		if (type === OverwriteType.Member && id !== channel.client.user.id) await channel.permissionOverwrites.edit(id, permissions, { type });
	}
}

export const TICKET_RATING_ID = "ticketrate";

const RatingRow = (guildId: string, claimerId: string | null): ActionRowBuilder<ButtonBuilder> =>
	Row(
		...[1, 2, 3, 4, 5].map((stars) =>
			new ButtonBuilder()
				.setCustomId(`${TICKET_RATING_ID}:${guildId}:${stars}:${claimerId ?? "0"}`)
				.setLabel(`${stars}`)
				.setEmoji("⭐")
				.setStyle(ButtonStyle.Secondary),
		),
	);

type Closed = { ownerId: string; claimerId: string | null; closedBy: User; reason: string | null; canRate: boolean };

async function TellOwnerClosed({ client, guild }: TextChannel, { ownerId, claimerId, closedBy, reason, canRate }: Closed): Promise<void> {
	const why = ownerId === closedBy.id ? "You closed it." : `Closed by **${closedBy.username}**${reason ? `: ${reason}` : ""}.\nNeed more help? Open a new ticket.`;
	const rate = canRate ? "\n\nHow was the help?\n-# The staff can see who rated. Feedback written in this DM goes to the staff." : "";
	const embed = new EmbedBuilder().setColor(COLORS.neutral).setTitle(`🔒 Your ticket in ${guild.name} was closed`).setDescription(`${why}${rate}`);

	const owner = await client.users.fetch(ownerId).catch(() => null);
	if (owner) await SendDirectMessage(owner, embed, canRate ? [RatingRow(guild.id, claimerId)] : []);
}

const ClosedRow = (): ActionRowBuilder<ButtonBuilder> =>
	Row(
		new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:delete`).setLabel("Delete ticket").setStyle(ButtonStyle.Danger),
		new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:open`).setLabel("Open ticket").setStyle(ButtonStyle.Success),
	);

// no rename to show it's closed, discord allows 2 per 10 minutes and the next one hangs until then
async function CloseNow(channel: TextChannel, closedBy: User, reason: string | null): Promise<Problem | null> {
	const ownerId = GetTicketOwner(channel);
	const claimerId = await GetTicketClaimer(channel);
	const logChannelId = await GetServerConfig(channel.guild.id, "logChannel");
	const reasonLine = reason ? `\nReason: ${reason}` : "";

	if (logChannelId) {
		const copy = await BuildTranscriptFile(channel, closedBy, "Closed by");
		const text = `Ticket **${channel.name}** of <@${ownerId}> was closed by <@${closedBy.id}>.${reasonLine}`;
		if (!(await SendToChannel(channel.client, logChannelId, text, [copy]))) {
			return "I couldn't save a copy of the messages in the log channel, so the ticket is still open.";
		}
	}

	await SetPeopleCanWrite(channel, false);
	const embed = new EmbedBuilder().setColor(COLORS.error).setTitle("🔒 Ticket closed").setDescription(`Closed by <@${closedBy.id}>.${reasonLine}`);
	await channel.send({ embeds: [embed], components: [ClosedRow()] });

	const canRate = !!logChannelId;
	if (ownerId && (ownerId !== closedBy.id || canRate)) await TellOwnerClosed(channel, { ownerId, claimerId, closedBy, reason, canRate });
	return null;
}

export async function CloseTicket(channel: TextChannel, closedBy: User, reason: string | null): Promise<Problem | null> {
	if (IsTicketClosed(channel)) return "This ticket is already closed.";
	return Change(channel, "close the ticket", () => CloseNow(channel, closedBy, reason));
}

async function RemoveClosedButtons(channel: TextChannel): Promise<void> {
	const HasOpenButton = (message: Message) =>
		message.components.some((row) => "components" in row && row.components.some((part) => "customId" in part && part.customId === `${TICKET_BUTTON_ID}:open`));

	const recent = await channel.messages.fetch({ limit: 50 }).catch(() => null);
	for (const message of recent?.values() ?? []) {
		if (message.author.id === channel.client.user.id && HasOpenButton(message)) await message.edit({ components: [] }).catch(() => null);
	}
}

async function OpenNow(channel: TextChannel, openedBy: User): Promise<null> {
	await SetPeopleCanWrite(channel, true);

	const embed = new EmbedBuilder().setColor(COLORS.success).setTitle("🔓 Ticket opened").setDescription(`Opened by <@${openedBy.id}>, you can write here again.`);
	await channel.send({ embeds: [embed] });

	await RemoveClosedButtons(channel);
	await SendLog(channel.client, channel.guild.id, `Ticket **${channel.name}** of <@${GetTicketOwner(channel)}> was opened by <@${openedBy.id}>.`);
	return null;
}

export async function OpenTicket(channel: TextChannel, openedBy: User): Promise<Problem | null> {
	if (!IsTicketClosed(channel)) return "This ticket is already open.";
	return Change(channel, "open the ticket", () => OpenNow(channel, openedBy));
}
