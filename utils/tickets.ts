import type { ButtonInteraction, Guild, GuildBasedChannel, GuildMember, Message, TextChannel, User } from "discord.js";
import {
	ActionRowBuilder,
	AttachmentBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	EmbedBuilder,
	MessageFlags,
	OverwriteType,
	PermissionFlagsBits,
} from "discord.js";
import { GetServerConfig } from "./configManager.js";
import { COLORS, Fail, Ok, Warn } from "./embeds.js";
import { ExplainError } from "./errorText.js";
import { SendLog, SendToChannel } from "./logChannel.js";

export const TICKET_BUTTON_ID = "ticket";

const MAX_CHANNELS_IN_CATEGORY = 50;

const MAX_TRANSCRIPT_PAGES = 10;

const TICKET_PING_ROLE = "1560617409998757992";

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

// what the bot needs in the category to make a ticket and set who can see it
const BOT_CATEGORY_PERMISSIONS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.ManageChannels,
	PermissionFlagsBits.ManageRoles,
];

/**
 * Who opened the ticket
 * @returns null if it isn't a ticket
 */
export function GetTicketOwner(channel: GuildBasedChannel): string | null {
	if (channel.type !== ChannelType.GuildText) return null;

	const match = channel.topic?.match(/^ticket:(\d{15,25})/);
	return match ? match[1] : null;
}

/**
 * A ticket is a text channel in the ticket category that has an owner in its topic
 * Other channels an admin put in the category are not tickets, so nobody can close them
 */
export function IsTicketChannel(channel: GuildBasedChannel, categoryId: string): channel is TextChannel {
	return channel.type === ChannelType.GuildText && channel.parentId === categoryId && GetTicketOwner(channel) !== null;
}

const CLAIM_TOPIC = /\s*\| claimed:(\d{15,25})/;

/**
 * The staff member who took the ticket, it is kept in the topic after the owner
 */
export function GetTicketClaimer(channel: TextChannel): string | null {
	return channel.topic?.match(CLAIM_TOPIC)?.[1] ?? null;
}

export async function SetTicketClaimer(channel: TextChannel, userId: string | null): Promise<void> {
	const base = (channel.topic ?? "").replace(CLAIM_TOPIC, "").trimEnd();
	await channel.setTopic(userId ? `${base} | claimed:${userId}` : base);
}

const CLOSED_TOPIC = / \| closed$/;

export const IsTicketClosed = (channel: TextChannel) => CLOSED_TOPIC.test(channel.topic ?? "");

export function BuildClosedRows(): ActionRowBuilder<ButtonBuilder>[] {
	return [
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:delete`).setLabel("Delete ticket").setEmoji("🗑️").setStyle(ButtonStyle.Danger),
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

async function GetStaffRoles(guildId: string) {
	return {
		modRoleId: await GetServerConfig(guildId, "modRoleId"),
		adminRoleId: await GetServerConfig(guildId, "adminRoleId"),
	};
}

/**
 * Staff are the admins and the people with the mod or admin role of the server
 */
export async function IsStaff(member: GuildMember): Promise<boolean> {
	if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;

	const { modRoleId, adminRoleId } = await GetStaffRoles(member.guild.id);
	return [modRoleId, adminRoleId].some((id) => !!id && member.roles.cache.has(id));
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

/**
 * Makes a ticket for the person that pressed the button, a private text channel in the ticket category
 * Only they and the staff can see it, and nobody gets in by being mentioned there
 */
export async function CreateTicket(interaction: ButtonInteraction): Promise<void> {
	const guild = interaction.guild;
	if (!guild) return;

	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const categoryId = await GetServerConfig(guild.id, "ticketCategory");
	const category = categoryId ? guild.channels.cache.get(categoryId) : undefined;
	if (!category || category.type !== ChannelType.GuildCategory) {
		await interaction.editReply(Fail("Tickets aren't set up here, contact a moderator."));
		return;
	}

	const me = guild.members.me;
	if (!me || !category.permissionsFor(me).has(BOT_CATEGORY_PERMISSIONS)) {
		await interaction.editReply(Fail("I'm missing permissions in the ticket category, contact an admin."));
		return;
	}

	const user = interaction.user;

	// one open ticket each, so nobody can fill the category and ping the staff over and over
	const existing = guild.channels.cache.find(
		(channel) => IsTicketChannel(channel, category.id) && GetTicketOwner(channel) === user.id && !IsTicketClosed(channel),
	);
	if (existing) {
		await interaction.editReply(Warn(`You already have a ticket open: <#${existing.id}>`));
		return;
	}

	const lastCreated = recentTickets.get(user.id) ?? 0;
	if (Date.now() - lastCreated < CREATE_COOLDOWN_MS) {
		await interaction.editReply(Warn(`You can open a new ticket <t:${Math.ceil((lastCreated + CREATE_COOLDOWN_MS) / 1000)}:R>.`));
		return;
	}

	// taken before the channel is made, two fast presses would otherwise both get through
	for (const [id, time] of recentTickets) {
		if (Date.now() - time >= CREATE_COOLDOWN_MS) recentTickets.delete(id);
	}
	recentTickets.set(user.id, Date.now());

	try {
		if (guild.channels.cache.filter((channel) => channel.parentId === category.id).size >= MAX_CHANNELS_IN_CATEGORY) {
			recentTickets.delete(user.id);
			await interaction.editReply(Fail("Too many tickets are open right now, contact an admin."));
			return;
		}

		const { modRoleId, adminRoleId } = await GetStaffRoles(guild.id);
		const staffRoleIds = [modRoleId, adminRoleId].filter(
			(id): id is string => !!id && guild.roles.cache.has(id),
		);

		// the username, not the nickname: it can't hold a | that would fake "| claimed:" or "| closed" in the topic
		const channel = await guild.channels.create({
			name: `ticket-${Slug(user.username)}`,
			type: ChannelType.GuildText,
			parent: category.id,
			topic: `ticket:${user.id} | ${user.username}`,
			permissionOverwrites: [
				{ id: guild.roles.everyone.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
				{ id: user.id, type: OverwriteType.Member, allow: TICKET_PERMISSIONS },
				...staffRoleIds.map((id) => ({
					id,
					type: OverwriteType.Role,
					allow: [...TICKET_PERMISSIONS, PermissionFlagsBits.ManageMessages],
				})),
				{ id: me.id, type: OverwriteType.Member, allow: [...TICKET_PERMISSIONS, PermissionFlagsBits.ManageChannels] },
			],
			reason: `Ticket opened by ${user.username}`,
		});

		// the staff get a ping, one role is enough
		// the ticket ping role of the main server, other servers (or if it's deleted) ping their own staff role
		const pingRoleId = guild.roles.cache.has(TICKET_PING_ROLE)
			? TICKET_PING_ROLE
			: [adminRoleId, modRoleId].find((id) => !!id && staffRoleIds.includes(id));

		const embed = new EmbedBuilder()
			.setTitle("🎫 Ticket")
			.setColor(COLORS.info)
			.setDescription(
				`Hi <@${user.id}>, describe what you need help with.\n` +
				`-# Verification issues go to administrators. A copy of the messages is saved for the staff when it's closed.`,
			);

		await channel
			.send({
				content: `<@${user.id}>${pingRoleId ? ` <@&${pingRoleId}>` : ""}`,
				embeds: [embed],
				components: BuildTicketRows(false),
				// only the owner and the staff role, nobody else that ends up in the text
				allowedMentions: { users: [user.id], roles: pingRoleId ? [pingRoleId] : [] },
			})
			.catch((error) => console.error("Could not send the welcome message in a ticket:", error));

		await interaction.editReply(Ok(`Ticket created: <#${channel.id}>`));
		await SendLog(interaction.client, guild.id, `<@${user.id}> opened a ticket: <#${channel.id}>`);
	} catch (error) {
		console.error("Could not create a ticket:", error);
		recentTickets.delete(user.id);
		await interaction.editReply(Fail("Couldn't create your ticket, contact a moderator.")).catch(() => null);
	}
}

/**
 * The question before a ticket is closed
 */
export async function CloseQuestion(guildId: string): Promise<string> {
	const logChannelId = await GetServerConfig(guildId, "logChannel");

	return "Close this ticket?" + (logChannelId ? "" : "\n-# No log channel is set, so no copy is saved.");
}

export function CloseConfirmRow(): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:confirm`).setLabel("Close ticket").setEmoji("🔒").setStyle(ButtonStyle.Danger),
		new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:cancel`).setLabel("Cancel").setEmoji("✖️").setStyle(ButtonStyle.Secondary),
	);
}

// the messages of a ticket as text, oldest first
async function BuildTranscript(channel: TextChannel, ownerId: string | null, closedBy: User): Promise<string> {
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
		`Closed by: ${closedBy.username} (${closedBy.id}) at ${time(Date.now())}`,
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
 * Saves a copy of the messages in the log channel, locks the ticket and renames it to closed-
 * The channel itself is deleted later with the Delete ticket button
 * The ticket is only closed if the copy was saved, or if there is no log channel
 * @returns Why it couldn't be closed, null if it was
 */
export async function CloseTicket(channel: TextChannel, closedBy: User, reason?: string): Promise<string | null> {
	try {
		const ownerId = GetTicketOwner(channel);
		const claimerId = GetTicketClaimer(channel);
		const logChannelId = await GetServerConfig(channel.guild.id, "logChannel");

		if (logChannelId) {
			const transcript = await BuildTranscript(channel, ownerId, closedBy);
			const file = new AttachmentBuilder(Buffer.from(transcript, "utf-8"), { name: `${channel.name}.txt` });

			const saved = await SendToChannel(
				channel.client,
				logChannelId,
				`Ticket **${channel.name}** of <@${ownerId}> was closed by <@${closedBy.id}>.`,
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
					.setDescription(`Closed by <@${closedBy.id}>.`),
			],
			components: BuildClosedRows(),
			allowedMentions: { parse: [] },
		});
		await channel.setTopic(`${channel.topic ?? ""} | closed`);

		// they know if they closed it themselves, unless they can rate the help
		const canRate = !!logChannelId && !!ownerId;
		if (ownerId && (ownerId !== closedBy.id || canRate)) {
			const owner = await channel.client.users.fetch(ownerId).catch(() => null);
			const why = reason ?? (ownerId === closedBy.id ? "You closed it." : `Closed by **${closedBy.username}**. Need more help? Open a new one.`);

			await owner
				?.send({
					embeds: [
						new EmbedBuilder()
							.setColor(COLORS.neutral)
							.setTitle(`🔒 Your ticket in ${channel.guild.name} was closed`)
							.setDescription(`${why}${canRate ? "\n\nHow was the help?\n-# The staff can see who rated." : ""}`),
					],
					components: canRate ? [BuildRatingRow(channel.guild.id, claimerId)] : [],
				})
				.catch(() => null);
		}

		try {
			await channel.setName(channel.name.replace(/^ticket-/, "closed-"), `Ticket closed by ${closedBy.username}`);
		} catch (error) {
			return `The ticket is closed, but I couldn't rename it: ${ExplainError(error)}`;
		}

		return null;
	} catch (error) {
		console.error("Could not close the ticket:", error);
		return `Could not close the ticket: ${ExplainError(error)}`;
	}
}
