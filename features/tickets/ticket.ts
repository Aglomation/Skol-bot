import type { GuildBasedChannel, GuildMember, TextChannel } from "discord.js";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { IsStaff } from "../../utils/permissions.js";

export const TICKET_BUTTON_ID = "ticket";

export const TICKET_PERMISSIONS = ["ViewChannel", "SendMessages", "ReadMessageHistory", "AttachFiles", "EmbedLinks"] as const;

// "ticket:<owner id> | displayName:<name>"
export const GetTicketOwner = (channel: TextChannel): string | null => channel.topic?.match(/^ticket:(\d+)/)?.[1] ?? null;

export function IsTicketChannel(channel: GuildBasedChannel | undefined, categoryId: string | null | undefined): channel is TextChannel {
	return channel?.type === ChannelType.GuildText && channel.parentId === categoryId && GetTicketOwner(channel) !== null;
}

export function Slug(name: string): string {
	return name
		.toLowerCase()
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

export function IsTicketClosed(channel: TextChannel): boolean {
	return channel.permissionOverwrites.cache.get(GetTicketOwner(channel) ?? "")?.deny.has(PermissionFlagsBits.SendMessages) ?? false;
}

export type TicketRules = {
	staffOnly?: boolean;
	allowClosed?: boolean;
};

export async function GetTicketForMember(member: GuildMember, channelId: string, { staffOnly = false, allowClosed = false }: TicketRules = {}): Promise<TextChannel | Problem> {
	const categoryId = await GetServerConfig(member.guild.id, "ticketCategory");
	const channel = member.guild.channels.cache.get(channelId);
	if (!IsTicketChannel(channel, categoryId)) return "This isn't a ticket.";
	if (IsTicketClosed(channel) && !allowClosed) return "This ticket is closed.";

	const isOwner = GetTicketOwner(channel) === member.id;
	if ((isOwner && !staffOnly) || (await IsStaff(member))) return channel;
	return staffOnly ? "Only the staff can do that." : "Only the owner of the ticket and the staff can do that.";
}
