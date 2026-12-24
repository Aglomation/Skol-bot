import type { GuildBasedChannel, GuildMember, TextChannel } from "discord.js";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { IsStaff } from "../../utils/permissions.js";

export const TICKET_BUTTON_ID = "ticket";

export const TICKET_PERMISSIONS = ["ViewChannel", "SendMessages", "ReadMessageHistory", "AttachFiles", "EmbedLinks"] as const;

type TicketTopic = { ownerId: string | null; displayName: string | null; claimerId: string | null };

const TOPIC_ID = /^\d{15,25}$/;

// "ticket:<owner id> | displayName:<name>", older tickets also have "claimed:<staff id>"
export function ParseTicketTopic(topic: string | null | undefined): TicketTopic {
	const data: TicketTopic = { ownerId: null, displayName: null, claimerId: null };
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

export function GetTicketOwner(channel: GuildBasedChannel): string | null {
	if (channel.type !== ChannelType.GuildText) return null;

	return ParseTicketTopic(channel.topic).ownerId;
}

export function IsTicketChannel(channel: GuildBasedChannel, categoryId: string): channel is TextChannel {
	return channel.type === ChannelType.GuildText && channel.parentId === categoryId && GetTicketOwner(channel) !== null;
}

export function Slug(name: string): string {
	return name
		.toLowerCase()
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 80) || "user";
}

export function IsTicketClosed(channel: TextChannel): boolean {
	const ownerId = GetTicketOwner(channel);
	if (!ownerId) return false;

	return channel.permissionOverwrites.cache.get(ownerId)?.deny.has(PermissionFlagsBits.SendMessages) ?? false;
}

export type TicketRules = {
	staffOnly?: boolean;
	allowClosed?: boolean;
};

export async function GetTicketForMember(member: GuildMember, channelId: string, { staffOnly = false, allowClosed = false }: TicketRules = {}): Promise<TextChannel | Problem> {
	const categoryId = await GetServerConfig(member.guild.id, "ticketCategory");
	const channel = member.guild.channels.cache.get(channelId);
	if (!categoryId || !channel || !IsTicketChannel(channel, categoryId)) return "This isn't a ticket.";
	if (IsTicketClosed(channel) && !allowClosed) return "This ticket is closed.";

	const isOwner = GetTicketOwner(channel) === member.id;
	if ((isOwner && !staffOnly) || (await IsStaff(member))) return channel;
	return staffOnly ? "Only the staff can do that." : "Only the owner of the ticket and the staff can do that.";
}
