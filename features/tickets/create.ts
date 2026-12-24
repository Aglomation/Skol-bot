import type { CategoryChannel, Guild, GuildBasedChannel, TextChannel, User } from "discord.js";
import { ButtonStyle, ChannelType, EmbedBuilder, OverwriteType, PermissionFlagsBits } from "discord.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { MINUTE_MS } from "../../utils/duration.js";
import { COLORS, Fail, Ok, Warn } from "../../utils/embeds.js";
import { SafeError } from "../../utils/errorText.js";
import { DiscordTime } from "../../utils/format.js";
import { HandledByField } from "../../utils/handledBy.js";
import { SendLog } from "../../utils/logChannel.js";
import { GetStaffRoleIds } from "../../utils/permissions.js";
import { RateLimit } from "../../utils/rateLimit.js";
import { BuildTicketRows } from "./claim.js";
import { GetTicketOwner, IsTicketChannel, IsTicketClosed, Slug, TICKET_PERMISSIONS } from "./ticket.js";

const MAX_CHANNELS_IN_CATEGORY = 50;

// the mods and admins who take tickets, there are too many mods to ping them all
const TICKET_PING_ROLE_ID = "1560617409998757992";

const ticketCreations = RateLimit(5 * MINUTE_MS);

const BOT_PERMISSIONS_IN_CATEGORY = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.ManageChannels,
	PermissionFlagsBits.ManageRoles,
];

type TicketUrgency = "none" | "mods" | "admins" | "owner";

export const TICKET_URGENCIES: Record<TicketUrgency, { label: string; style: ButtonStyle }> = {
	none: { label: "No rush", style: ButtonStyle.Secondary },
	mods: { label: "Moderators", style: ButtonStyle.Primary },
	admins: { label: "Admins", style: ButtonStyle.Primary },
	owner: { label: "Owner", style: ButtonStyle.Danger },
};

export const IsTicketUrgency = (value: string | undefined): value is TicketUrgency => !!value && Object.hasOwn(TICKET_URGENCIES, value);

async function FindTicketCategory(interaction: GuildButtonInteraction): Promise<CategoryChannel | null> {
	const guild = interaction.guild;
	const category = guild.channels.cache.get((await GetServerConfig(guild.id, "ticketCategory")) ?? "");
	if (category?.type !== ChannelType.GuildCategory) {
		await interaction.editReply(Fail("Tickets aren't set up here, contact a moderator."));
		return null;
	}
	if (!guild.members.me || !category.permissionsFor(guild.members.me).has(BOT_PERMISSIONS_IN_CATEGORY)) {
		await interaction.editReply(Fail("I'm missing permissions in the ticket category, contact an admin."));
		return null;
	}
	return category;
}

type TicketPing = { roleId?: string; userId?: string };

async function FindTicketPing(guild: Guild, urgency: TicketUrgency): Promise<TicketPing> {
	if (urgency === "none") return {};
	if (urgency === "owner") return { userId: guild.ownerId };

	const modRoleId = await GetServerConfig(guild.id, "modRoleId");
	const adminRoleId = await GetServerConfig(guild.id, "adminRoleId");
	const order = urgency === "mods" ? [TICKET_PING_ROLE_ID, modRoleId, adminRoleId] : [adminRoleId, TICKET_PING_ROLE_ID, modRoleId];

	return { roleId: order.find((id): id is string => !!id && guild.roles.cache.has(id)) };
}

const FindOpenTicket = ({ id, guild }: CategoryChannel, ownerId: string): GuildBasedChannel | undefined =>
	guild.channels.cache.find((channel) => IsTicketChannel(channel, id) && GetTicketOwner(channel) === ownerId && !IsTicketClosed(channel));

async function CreateTicketChannel(category: CategoryChannel, owner: User): Promise<TextChannel> {
	const guild = category.guild;
	const staff = await GetStaffRoleIds(guild);

	return guild.channels.create({
		name: `ticket-${Slug(owner.username)}`,
		type: ChannelType.GuildText,
		parent: category.id,
		// not the nickname, that can hold a | which would break the topic
		topic: `ticket:${owner.id} | displayName:${owner.username}`,
		permissionOverwrites: [
			{ id: guild.roles.everyone.id, type: OverwriteType.Role, deny: ["ViewChannel"] },
			{ id: owner.id, type: OverwriteType.Member, allow: TICKET_PERMISSIONS },
			...staff.map((id) => ({ id, type: OverwriteType.Role, allow: [...TICKET_PERMISSIONS, "ManageMessages" as const] })),
			{ id: guild.client.user.id, type: OverwriteType.Member, allow: [...TICKET_PERMISSIONS, "ManageChannels"] },
		],
		reason: `Ticket opened by ${owner.username}`,
	});
}

async function SendWelcomeMessage(channel: TextChannel, ownerId: string, urgency: TicketUrgency, { roleId, userId }: TicketPing): Promise<void> {
	const mentions = [`<@${ownerId}>`, roleId ? `<@&${roleId}>` : null, userId ? `<@${userId}>` : null];
	const embed = new EmbedBuilder()
		.setTitle("Ticket")
		.setColor(COLORS.info)
		.setDescription(`Hi <@${ownerId}>, what do you need help with?\n-# A copy of the messages is saved for staff when the ticket closes.`)
		.addFields(HandledByField(null))
		.setFooter({ text: TICKET_URGENCIES[urgency].label });

	await channel
		.send({
			content: mentions.filter(Boolean).join(" "),
			embeds: [embed],
			components: BuildTicketRows(false),
			allowedMentions: { users: userId ? [ownerId, userId] : [ownerId], roles: roleId ? [roleId] : [] },
		})
		.catch((error) => console.error("Could not send the welcome message in a ticket:", SafeError(error)));
}

export async function CreateTicket(interaction: GuildButtonInteraction, urgency: TicketUrgency): Promise<void> {
	await interaction.deferUpdate();

	const category = await FindTicketCategory(interaction);
	if (!category) return;
	const { client, guild, user } = interaction;

	const existing = FindOpenTicket(category, user.id);
	if (existing) {
		await interaction.editReply(Warn(`You already have a ticket open: <#${existing.id}>`));
		return;
	}
	const freeAt = ticketCreations.FreeAt(user.id);
	if (freeAt !== null) {
		await interaction.editReply(Warn(`You can open a new ticket ${DiscordTime(freeAt, "R")}.`));
		return;
	}
	if (guild.channels.cache.filter((channel) => channel.parentId === category.id).size >= MAX_CHANNELS_IN_CATEGORY) {
		await interaction.editReply(Fail("There are too many tickets right now, ask a moderator in the chat instead."));
		await SendLog(client, guild.id, `<@${user.id}> couldn't open a ticket, the ticket category is full. Delete some closed tickets.`);
		return;
	}

	ticketCreations.Use(user.id);
	try {
		const ping = await FindTicketPing(guild, urgency);
		const channel = await CreateTicketChannel(category, user);
		await SendWelcomeMessage(channel, user.id, urgency, ping);
		await interaction.editReply(Ok(`Ticket created: <#${channel.id}>`)).catch(() => null);
		await SendLog(client, guild.id, `<@${user.id}> opened a ticket: <#${channel.id}> (${TICKET_URGENCIES[urgency].label})`);
	} catch (error) {
		console.error("Could not create a ticket:", SafeError(error));
		ticketCreations.Forget(user.id);
		await interaction.editReply(Fail("Couldn't create your ticket, contact a moderator."));
	}
}
