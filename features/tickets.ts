import type { ButtonInteraction, Guild, GuildBasedChannel, GuildMember, Message, TextChannel, User } from "discord.js";
import {
	ActionRowBuilder,
	AttachmentBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	EmbedBuilder,
	OverwriteType,
	PermissionFlagsBits,
} from "discord.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS, Fail, Ok, Warn } from "../utils/embeds.js";
import { ExplainError, SafeError } from "../utils/errorText.js";
import { SendLog, SendToChannel } from "../utils/logChannel.js";
import { IsStaff } from "../utils/permissions.js";

export const TICKET_BUTTON_ID = "ticket";

const MAX_CHANNELS_IN_CATEGORY = 50;

const MAX_TRANSCRIPT_PAGES = 10;

// closing a ticket and opening a new one straight away would still ping the staff every time
const CREATE_COOLDOWN_MS = 5 * 60 * 1000;
const recentTickets = new Map<string, number>();

// what the owner and the mods can do in a ticket
const TICKET_PERMISSIONS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.ReadMessageHistory,
	PermissionFlagsBits.AttachFiles,
	PermissionFlagsBits.EmbedLinks,
];

export interface TicketTopicData {
	ownerId: string | null;
	displayName: string | null;
	claimerId: string | null;
}

const TOPIC_ID = /^\d{15,25}$/;

/**
 * Reads the topic of a ticket channel ("ticket:<owner> | displayName:<name>")
 * The topic is only written when the ticket is made, discord allows 2 name/topic edits per 10 minutes
 * "claimed:<staff>" is only in tickets from before the claimer moved to the first message
 * The ids have to be real ids, the topic can be edited by anyone with Manage Channels
 */
export function ParseTicketTopic(topic: string | null | undefined): TicketTopicData {
	const data: TicketTopicData = { ownerId: null, displayName: null, claimerId: null };
	if (!topic) return data;

	for (const part of topic.split("|").map((item) => item.trim())) {
		if (part.startsWith("ticket:")) {
			const id = part.slice("ticket:".length).trim();
			if (TOPIC_ID.test(id)) data.ownerId = id;
		} else if (part.startsWith("displayName:")) {
			data.displayName = part.slice("displayName:".length).trim() || null;
		} else if (part.startsWith("claimed:")) {
			const id = part.slice("claimed:".length).trim();
			if (TOPIC_ID.test(id)) data.claimerId = id;
		}
	}

	return data;
}

/**
 * Who opened the ticket
 * @returns null if it isn't a ticket
 */
export function GetTicketOwner(channel: GuildBasedChannel): string | null {
	if (channel.type !== ChannelType.GuildText) return null;

	return ParseTicketTopic(channel.topic).ownerId;
}

/**
 * A ticket is a text channel in the ticket category that has an owner in its topic
 * Other channels an admin put in the category are not tickets, so nobody can close them
 */
export function IsTicketChannel(channel: GuildBasedChannel, categoryId: string): channel is TextChannel {
	return channel.type === ChannelType.GuildText && channel.parentId === categoryId && GetTicketOwner(channel) !== null;
}

// the claimer lives in a field of the first message, only the bot can edit that message and editing it isn't rate limited like the topic
const HANDLED_BY = "Handled by";
const HANDLED_BY_VALUE = /^<@(\d{15,25})>$/;

const HandledByField = (claimerId: string | null) => ({ name: HANDLED_BY, value: claimerId ? `<@${claimerId}>` : "Nobody yet", inline: true });

/**
 * The staff member who took the ticket
 * Tickets from before the field existed still have it in the topic
 * @param panel The first message of the ticket, it is looked for if it isn't given
 */
export async function GetTicketClaimer(channel: TextChannel, panel?: Message | null): Promise<string | null> {
	const message = panel ?? (await FindTicketPanel(channel));
	const field = message?.embeds[0]?.fields.find((item) => item.name === HANDLED_BY);
	if (!field) return ParseTicketTopic(channel.topic).claimerId;

	return field.value.match(HANDLED_BY_VALUE)?.[1] ?? null;
}

/**
 * A closed ticket is one where the owner can't write anymore, closing it stops everyone, so this is not kept in the topic
 */
export function IsTicketClosed(channel: TextChannel): boolean {
	const ownerId = GetTicketOwner(channel);
	if (!ownerId) return false;

	return channel.permissionOverwrites.cache.get(ownerId)?.deny.has(PermissionFlagsBits.SendMessages) ?? false;
}

export function BuildClosedRows(): ActionRowBuilder<ButtonBuilder>[] {
	return [
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:delete`).setLabel("Delete ticket").setEmoji("🗑️").setStyle(ButtonStyle.Danger),
			new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:open`).setLabel("Open ticket").setEmoji("🔓").setStyle(ButtonStyle.Success),
		),
	];
}

export function BuildTicketRows(claimed: boolean): ActionRowBuilder<ButtonBuilder>[] {
	return [
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:close`).setLabel("Close ticket").setEmoji("🔒").setStyle(ButtonStyle.Danger),
			new ButtonBuilder()
				.setCustomId(`${TICKET_BUTTON_ID}:claim`)
				.setLabel(claimed ? "Unclaim" : "Claim")
				.setEmoji("✋")
				.setStyle(ButtonStyle.Secondary),
		),
	];
}

/**
 * Finds the ticket someone is using a command or button in, and checks that they are allowed to
 * @param staffOnly Only the staff can do it, the owner of the ticket can't
 * @returns The ticket, or why it isn't allowed
 */
export async function GetTicketForMember(guild: Guild, channelId: string, member: GuildMember, staffOnly = false, allowClosed = false): Promise<TextChannel | string> {
	const categoryId = await GetServerConfig(guild.id, "ticketCategory");
	const channel = guild.channels.cache.get(channelId);
	if (!categoryId || !channel || !IsTicketChannel(channel, categoryId)) return "This isn't a ticket.";
	if (IsTicketClosed(channel) && !allowClosed) return "This ticket is closed.";

	const isOwner = GetTicketOwner(channel) === member.id;
	if ((staffOnly || !isOwner) && !(await IsStaff(member))) {
		return staffOnly ? "Only the staff can do that." : "Only the owner of the ticket and the staff can do that.";
	}

	return channel;
}

// a name for the channel, only letters, numbers and - are left
export function Slug(name: string): string {
	return name
		.toLowerCase()
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 80) || "user";
}

// The "ticket ping" role: the moderators and admins that take tickets, there are too many mods to ping them all
const TICKET_PING_ROLE_ID: string = "1560617409998757992";

export type TicketUrgency = "none" | "mods" | "admins" | "owner";

/** What the owner picks when opening a ticket: who gets pinged */
export const TICKET_URGENCIES: Record<TicketUrgency, { label: string; emoji: string; style: ButtonStyle }> = {
	none: { label: "No rush", emoji: "💤", style: ButtonStyle.Secondary },
	mods: { label: "Moderators", emoji: "🛡️", style: ButtonStyle.Primary },
	admins: { label: "Admins", emoji: "⭐", style: ButtonStyle.Primary },
	owner: { label: "Owner", emoji: "👑", style: ButtonStyle.Danger },
};

// the urgency comes from a button id, and anyone can send any id
export const IsTicketUrgency = (value: string | undefined): value is TicketUrgency =>
	!!value && Object.hasOwn(TICKET_URGENCIES, value);

/** What the bot needs in the ticket category to make the channels */
const BOT_PERMISSIONS_IN_CATEGORY = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.ManageChannels,
	PermissionFlagsBits.ManageRoles,
];

/**
 * The ticket category of the server, if it is set up and the bot can work in it
 * Tells the person what is wrong when it is not
 */
async function FindTicketCategory(interaction: ButtonInteraction, guild: Guild) {
	const categoryId = await GetServerConfig(guild.id, "ticketCategory");
	const category = categoryId ? guild.channels.cache.get(categoryId) : undefined;
	if (!category || category.type !== ChannelType.GuildCategory) {
		await interaction.editReply({ ...Fail("Tickets aren't set up here, contact a moderator."), components: [] });
		return null;
	}

	const botMember = guild.members.me;
	if (!botMember || !category.permissionsFor(botMember).has(BOT_PERMISSIONS_IN_CATEGORY)) {
		await interaction.editReply({ ...Fail("I'm missing permissions in the ticket category, contact an admin."), components: [] });
		return null;
	}

	return { category, botMember };
}

/** The roles of the moderators and the admins, the ones that exist in the server */
async function FindStaffRoleIds(guild: Guild): Promise<string[]> {
	const modRoleId = await GetServerConfig(guild.id, "modRoleId");
	const adminRoleId = await GetServerConfig(guild.id, "adminRoleId");

	return [modRoleId, adminRoleId].filter((id): id is string => !!id && guild.roles.cache.has(id));
}

type TicketPing = { roleId?: string; userId?: string };

/**
 * Who the welcome message pings, from what the owner picked
 * A role that isn't set up (or was deleted) falls back to the next one, so a ticket that wanted a ping always gets one
 */
async function FindTicketPing(guild: Guild, urgency: TicketUrgency): Promise<TicketPing> {
	if (urgency === "none") return {};
	if (urgency === "owner") return { userId: guild.ownerId };

	const modRoleId = await GetServerConfig(guild.id, "modRoleId");
	const adminRoleId = await GetServerConfig(guild.id, "adminRoleId");
	// "mods" is the ticket ping role, other servers (or if it's deleted) ping their mod role
	const order = urgency === "mods" ? [TICKET_PING_ROLE_ID, modRoleId, adminRoleId] : [adminRoleId, TICKET_PING_ROLE_ID, modRoleId];

	return { roleId: order.find((id): id is string => !!id && guild.roles.cache.has(id)) };
}

// one open ticket each, so nobody can fill the category and ping the staff over and over
function FindOpenTicket(guild: Guild, categoryId: string, ownerId: string): TextChannel | undefined {
	return guild.channels.cache.find(
		(channel): channel is TextChannel => IsTicketChannel(channel, categoryId) && GetTicketOwner(channel) === ownerId && !IsTicketClosed(channel),
	);
}

/**
 * Takes the cooldown for a new ticket, before the channel is made so two fast presses can't both get through
 * @returns When they can open one again, null if they can now (and the cooldown is taken)
 */
function ReserveTicketCooldown(userId: string): number | null {
	const now = Date.now();
	for (const [id, time] of recentTickets) {
		if (now - time >= CREATE_COOLDOWN_MS) recentTickets.delete(id);
	}

	const lastCreated = recentTickets.get(userId);
	if (lastCreated !== undefined) return lastCreated + CREATE_COOLDOWN_MS;

	recentTickets.set(userId, now);
	return null;
}

/** Only the owner, the staff and the bot can see the ticket */
function BuildTicketOverwrites(guild: Guild, ownerId: string, staffRoleIds: string[], botMemberId: string) {
	return [
		{ id: guild.roles.everyone.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
		{ id: ownerId, type: OverwriteType.Member, allow: TICKET_PERMISSIONS },
		...staffRoleIds.map((id) => ({
			id,
			type: OverwriteType.Role,
			allow: [...TICKET_PERMISSIONS, PermissionFlagsBits.ManageMessages],
		})),
		{ id: botMemberId, type: OverwriteType.Member, allow: [...TICKET_PERMISSIONS, PermissionFlagsBits.ManageChannels] },
	];
}

/** The first message of a ticket: explains what to do, pings the owner and who they picked, and has the close and claim buttons */
async function SendWelcomeMessage(channel: TextChannel, ownerId: string, urgency: TicketUrgency, ping: TicketPing) {
	const choice = TICKET_URGENCIES[urgency];
	const mention = ping.roleId ? ` <@&${ping.roleId}>` : ping.userId ? ` <@${ping.userId}>` : "";

	const embed = new EmbedBuilder()
		.setTitle("🎫 Ticket")
		.setColor(COLORS.info)
		.setDescription(
			`Hi <@${ownerId}>, describe what you need help with.\n` +
				`-# A copy of the messages is saved for the staff when it's closed.`,
		)
		.addFields(HandledByField(null))
		.setFooter({ text: `${choice.emoji} ${choice.label}` });

	await channel
		.send({
			content: `<@${ownerId}>${mention}`,
			embeds: [embed],
			components: BuildTicketRows(false),
			// only the owner and who they picked, nobody else that ends up in the text
			allowedMentions: { users: ping.userId ? [ownerId, ping.userId] : [ownerId], roles: ping.roleId ? [ping.roleId] : [] },
		})
		.catch((error) => console.error("Could not send the welcome message in a ticket:", SafeError(error)));
}

/**
 * Makes the ticket once the owner picked who to ping
 * It runs from the buttons of that ephemeral question, so the answer replaces the question
 */
export async function CreateTicket(interaction: ButtonInteraction, urgency: TicketUrgency): Promise<void> {
	const guild = interaction.guild;
	if (!guild) return;

	await interaction.deferUpdate();

	const setup = await FindTicketCategory(interaction, guild);
	if (!setup) return;
	const { category, botMember } = setup;

	const user = interaction.user;

	const existing = FindOpenTicket(guild, category.id, user.id);
	if (existing) {
		await interaction.editReply({ ...Warn(`You already have a ticket open: <#${existing.id}>`), components: [] });
		return;
	}

	const nextAllowed = ReserveTicketCooldown(user.id);
	if (nextAllowed !== null) {
		await interaction.editReply({ ...Warn(`You can open a new ticket <t:${Math.ceil(nextAllowed / 1000)}:R>.`), components: [] });
		return;
	}

	// once the channel exists the cooldown stays, even if something after it fails
	let channel: TextChannel | null = null;
	try {
		if (guild.channels.cache.filter((existing) => existing.parentId === category.id).size >= MAX_CHANNELS_IN_CATEGORY) {
			recentTickets.delete(user.id);
			await interaction.editReply({ ...Fail("There are too many tickets right now, ask a moderator in the chat instead."), components: [] });
			// discord allows 50 channels in a category, closed tickets count too
			await SendLog(interaction.client, guild.id, `<@${user.id}> couldn't open a ticket, the ticket category is full. Delete some closed tickets with their 🗑️ button.`);
			return;
		}

		const staffRoleIds = await FindStaffRoleIds(guild);

		// the username, not the nickname: it can't hold a | that would break the topic
		channel = await guild.channels.create({
			name: `ticket-${Slug(user.username)}`,
			type: ChannelType.GuildText,
			parent: category.id,
			topic: `ticket:${user.id} | displayName:${user.username}`,
			permissionOverwrites: BuildTicketOverwrites(guild, user.id, staffRoleIds, botMember.id),
			reason: `Ticket opened by ${user.username}`,
		});

		await SendWelcomeMessage(channel, user.id, urgency, await FindTicketPing(guild, urgency));

		const choice = TICKET_URGENCIES[urgency];
		await interaction.editReply({ ...Ok(`Ticket created: <#${channel.id}>`), components: [] });
		await SendLog(interaction.client, guild.id, `<@${user.id}> opened a ticket: <#${channel.id}> (${choice.emoji} ${choice.label})`);
	} catch (error) {
		console.error("Could not create a ticket:", SafeError(error));
		if (channel) {
			await interaction.editReply({ ...Ok(`Ticket created: <#${channel.id}>`), components: [] }).catch(() => null);
			return;
		}
		recentTickets.delete(user.id);
		await interaction.editReply({ ...Fail("Couldn't create your ticket, contact a moderator."), components: [] }).catch(() => null);
	}
}

/**
 * The question before a ticket is closed
 */
export async function CloseQuestion(guildId: string): Promise<string> {
	const logChannelId = await GetServerConfig(guildId, "logChannel");

	return `Close this ticket? Only the staff can write in it after, and they can open it again.${logChannelId ? "" : "\n-# No log channel is set, so no copy is saved."}`;
}

// the reason of /ticket close waits here until the confirm button is pressed, as long as the buttons work (15 minutes)
const CLOSE_REASON_TTL_MS = 15 * 60 * 1000;
const closeReasons = new Map<string, { reason: string; expires: number }>();

export function SetCloseReason(userId: string, channelId: string, reason: string | null): void {
	// reasons that were never confirmed go
	for (const [oldKey, saved] of closeReasons) {
		if (saved.expires <= Date.now()) closeReasons.delete(oldKey);
	}
	const key = `${userId}:${channelId}`;
	if (reason) closeReasons.set(key, { reason, expires: Date.now() + CLOSE_REASON_TTL_MS });
	else closeReasons.delete(key);
}

export function TakeCloseReason(userId: string, channelId: string): string | undefined {
	const key = `${userId}:${channelId}`;
	const saved = closeReasons.get(key);
	closeReasons.delete(key);
	return saved && saved.expires > Date.now() ? saved.reason : undefined;
}

export function CloseConfirmRow(): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:confirm`).setLabel("Close ticket").setEmoji("🔒").setStyle(ButtonStyle.Danger),
		new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:cancel`).setLabel("Cancel").setEmoji("✖️").setStyle(ButtonStyle.Secondary),
	);
}

// the messages of a ticket as text, oldest first
async function BuildTranscript(channel: TextChannel, ownerId: string | null, by: User, label: string): Promise<string> {
	const messages: Message[] = [];
	let before: string | undefined;
	let reachedStart = false;

	for (let page = 0; page < MAX_TRANSCRIPT_PAGES; page++) {
		const fetched = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
		messages.push(...fetched.values());

		if (fetched.size < 100) {
			reachedStart = true;
			break;
		}
		before = fetched.last()?.id;
	}

	messages.sort((a, b) => a.createdTimestamp - b.createdTimestamp);

	const time = (timestamp: number) => new Date(timestamp).toLocaleString("sv-SE", { timeZone: "Europe/Stockholm" });

	const lines = [
		`Ticket: ${channel.name}`,
		`Owner: ${ownerId}`,
		`${label}: ${by.username} (${by.id}) at ${time(Date.now())}`,
		...(reachedStart ? [] : [`The ${messages.length} newest messages are in here, older ones are left out.`]),
		"",
	];

	for (const message of messages) {
		lines.push(`[${time(message.createdTimestamp)}] ${message.author.username} (${message.author.id}): ${message.content}`);

		for (const embed of message.embeds) {
			if (embed.title || embed.description) lines.push(`  [embed] ${embed.title ?? ""} ${embed.description ?? ""}`.trimEnd());
		}
		for (const attachment of message.attachments.values()) {
			lines.push(`  [attachment] ${attachment.name}: ${attachment.url}`);
		}
	}

	return lines.join("\n");
}

export const TICKET_RATING_ID = "ticketrate";

function BuildRatingRow(guildId: string, claimerId: string | null): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		[1, 2, 3, 4, 5].map((stars) =>
			new ButtonBuilder()
				.setCustomId(`${TICKET_RATING_ID}:${guildId}:${stars}:${claimerId ?? "0"}`)
				.setLabel(`${stars}`)
				.setEmoji("⭐")
				.setStyle(ButtonStyle.Secondary),
		),
	);
}

/**
 * The messages of a ticket as a text file
 * @param label What the person did with it, "Closed by" or "Requested by"
 */
export async function BuildTranscriptFile(channel: TextChannel, by: User, label: string): Promise<AttachmentBuilder> {
	const transcript = await BuildTranscript(channel, GetTicketOwner(channel), by, label);

	return new AttachmentBuilder(Buffer.from(transcript, "utf-8"), { name: `${channel.name}.txt` });
}

/**
 * Takes a ticket for a staff member or lets go of it, and updates the buttons in the ticket
 * @param panel The message with the close and claim buttons, it is looked for if it isn't given
 * @returns null if it worked, otherwise why it didn't
 */
export async function ChangeClaim(channel: TextChannel, member: GuildMember, claiming: boolean, panel?: Message | null): Promise<string | null> {
	// two staff pressing claim at once would both see "nobody" and both take it
	const key = `claim:${channel.id}`;
	if (busy.has(key)) return "Someone else is changing who handles this ticket, try again in a moment.";
	busy.add(key);
	try {
		return await ClaimNow(channel, member, claiming, panel);
	} finally {
		busy.delete(key);
	}
}

async function ClaimNow(channel: TextChannel, member: GuildMember, claiming: boolean, panel?: Message | null): Promise<string | null> {
	if (!(await IsStaff(member))) return "Only the staff can do that.";

	const message = panel ?? (await FindTicketPanel(channel));
	const embed = message?.embeds[0];
	if (!message || !embed) return "I couldn't find the first message of this ticket, so I can't save who handles it.";

	const claimer = await GetTicketClaimer(channel, message);
	if (claiming && claimer === member.id) return "You are already handling this ticket.";
	if (claiming && claimer) return `<@${claimer}> is already handling this ticket.`;
	if (!claiming && !claimer) return "Nobody is handling this ticket.";
	if (!claiming && claimer !== member.id) return `<@${claimer}> is handling this ticket, only they can let go of it.`;

	// the field is the saved claimer, the buttons say Claim or Unclaim
	const updated = EmbedBuilder.from(embed).setFields(
		...embed.fields.filter((field) => field.name !== HANDLED_BY),
		HandledByField(claiming ? member.id : null),
	);
	// older tickets showed the claimer in the footer
	if (embed.footer?.text.startsWith("Claimed by")) updated.setFooter(null);

	try {
		await message.edit({ embeds: [updated], components: BuildTicketRows(claiming) });
	} catch (error) {
		return `I couldn't change that: ${ExplainError(error)}`;
	}

	await channel
		.send({
			embeds: [
				new EmbedBuilder()
					.setColor(COLORS.info)
					.setDescription(claiming ? `✋ <@${member.id}> will help with this ticket.` : `👋 <@${member.id}> is no longer handling this ticket.`),
			],
			allowedMentions: { parse: [] },
		})
		.catch(() => null);

	return null;
}

/**
 * The first message of a ticket, the one the bot sent with the close and claim buttons
 */
async function FindTicketPanel(channel: TextChannel): Promise<Message | null> {
	const first = (await channel.messages.fetch({ after: "0", limit: 1 }).catch(() => null))?.first();

	return first && first.author.id === channel.client.user.id && first.components.length > 0 ? first : null;
}

// tickets being closed or opened right now, a double click would log and DM it twice
const busy = new Set<string>();
const BUSY_TEXT = "This ticket is being closed or opened right now, wait a moment.";

/**
 * Saves a copy of the messages in the log channel and closes the ticket: only the staff can write in it after
 * The ticket is only closed if the copy was saved, or if there is no log channel
 * @returns Why it couldn't be closed, null if it was
 */
export async function CloseTicket(channel: TextChannel, closedBy: User, reason?: string): Promise<string | null> {
	if (IsTicketClosed(channel)) return "This ticket is already closed.";
	if (busy.has(channel.id)) return BUSY_TEXT;
	busy.add(channel.id);

	try {
		const ownerId = GetTicketOwner(channel);
		const claimerId = await GetTicketClaimer(channel);
		const logChannelId = await GetServerConfig(channel.guild.id, "logChannel");

		if (logChannelId) {
			const file = await BuildTranscriptFile(channel, closedBy, "Closed by");

			const saved = await SendToChannel(
				channel.client,
				logChannelId,
				`Ticket **${channel.name}** of <@${ownerId}> was closed by <@${closedBy.id}>.${reason ? `\nReason: ${reason}` : ""}`,
				[file],
			);
			if (!saved) return "I couldn't save a copy of the messages in the log channel, so the ticket is still open.";
		}

		for (const overwrite of channel.permissionOverwrites.cache.values()) {
			if (overwrite.type === OverwriteType.Member && overwrite.id !== channel.client.user.id) {
				await channel.permissionOverwrites.edit(overwrite.id, { SendMessages: false, AddReactions: false });
			}
		}

		await channel.send({
			embeds: [
				new EmbedBuilder()
					.setColor(COLORS.error)
					.setTitle("🔒 Ticket closed")
					.setDescription(`Closed by <@${closedBy.id}>.${reason ? `\nReason: ${reason}` : ""}`),
			],
			components: BuildClosedRows(),
			allowedMentions: { parse: [] },
		});

		// they know if they closed it themselves, unless they can rate the help
		const canRate = !!logChannelId && !!ownerId;
		if (ownerId && (ownerId !== closedBy.id || canRate)) {
			const owner = await channel.client.users.fetch(ownerId).catch(() => null);
			const why = ownerId === closedBy.id ? "You closed it." : `Closed by **${closedBy.username}**${reason ? `: ${reason}` : ""}.\nNeed more help? Open a new ticket.`;

			await owner
				?.send({
					embeds: [
						new EmbedBuilder()
							.setColor(COLORS.neutral)
							.setTitle(`🔒 Your ticket in ${channel.guild.name} was closed`)
							.setDescription(`${why}${canRate ? "\n\nHow was the help?\n-# The staff can see who rated. Feedback written in this DM goes to the staff." : ""}`),
					],
					components: canRate ? [BuildRatingRow(channel.guild.id, claimerId)] : [],
				})
				.catch(() => null);
		}

		// no rename: discord allows 2 name/topic edits per 10 minutes and waits for the next one,
		// closing and opening a few times would hang for minutes. Closed is read from the permissions instead
		return null;
	} catch (error) {
		console.error("Could not close the ticket:", SafeError(error));
		return `Could not close the ticket: ${ExplainError(error)}`;
	} finally {
		busy.delete(channel.id);
	}
}

/**
 * Opens a closed ticket again, the owner and everyone that was added can write in it
 * @returns null if it worked, otherwise why it didn't
 */
export async function OpenTicket(channel: TextChannel, openedBy: User, reason?: string): Promise<string | null> {
	if (!IsTicketClosed(channel)) return "This ticket is already open.";
	if (busy.has(channel.id)) return BUSY_TEXT;
	busy.add(channel.id);

	try {
		// the people can write again, reactions go back to what the channel says (what closing took away)
		for (const overwrite of channel.permissionOverwrites.cache.values()) {
			if (overwrite.type === OverwriteType.Member && overwrite.id !== channel.client.user.id) {
				await channel.permissionOverwrites.edit(overwrite.id, { SendMessages: true, AddReactions: null });
			}
		}

		await channel.send({
			embeds: [
				new EmbedBuilder()
					.setColor(COLORS.success)
					.setTitle("🔓 Ticket opened")
					.setDescription(`Opened by <@${openedBy.id}>, you can write here again.${reason ? `\nReason: ${reason}` : ""}`),
			],
			allowedMentions: { parse: [] },
		});

		// the delete and open buttons of the "closed" message don't fit anymore
		await RemoveClosedButtons(channel);

		// the log is only for the staff, it doesn't stop the ticket from opening
		await SendLog(channel.client, channel.guild.id, `Ticket **${channel.name}** of <@${GetTicketOwner(channel)}> was opened by <@${openedBy.id}>.${reason ? ` Reason: ${reason}` : ""}`);

		return null;
	} catch (error) {
		console.error("Could not open the ticket:", SafeError(error));
		return `Could not open the ticket: ${ExplainError(error)}`;
	} finally {
		busy.delete(channel.id);
	}
}

/** Takes the buttons off the bot's "Ticket closed" messages, for a ticket that was opened again */
async function RemoveClosedButtons(channel: TextChannel): Promise<void> {
	const recent = await channel.messages.fetch({ limit: 50 }).catch(() => null);
	if (!recent) return;

	const closedMessages = recent.filter(
		(message) =>
			message.author.id === channel.client.user.id &&
			message.components.some((row) => "components" in row && row.components.some((part) => "customId" in part && part.customId === `${TICKET_BUTTON_ID}:open`)),
	);
	for (const message of closedMessages.values()) {
		await message.edit({ components: [] }).catch(() => null);
	}
}
