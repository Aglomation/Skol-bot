import type { APIEmbedField, Client, Guild, GuildAuditLogsEntry, GuildMember, Message, PartialGuildMember, PartialMessage, PartialUser, User, VoiceState } from "discord.js";
import { AttachmentBuilder, AuditLogEvent, EmbedBuilder, PermissionsBitField } from "discord.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS } from "../utils/embeds.js";
import { Cut, DiscordTime, JoinWithAnd, MessageLink, Plural } from "../utils/format.js";
import { QuoteMessage, SendToChannel } from "../utils/logChannel.js";
import { SeenByAllReaders } from "../utils/permissions.js";
import type { UsedInvite } from "./invites.js";

const FIELD_LENGTH = 1024;
const DESCRIPTION_LENGTH = 4000;
const VALUE_LENGTH = 100;

type ServerEvent = {
	title: string;
	color: number;
	user?: User;
	text?: string;
	fields?: APIEmbedField[];
	thumbnail?: string;
	files?: AttachmentBuilder[];
	important?: boolean;
};

async function LogServerEvent(client: Client, guildId: string, event: ServerEvent): Promise<void> {
	const channelId = await GetServerConfig(guildId, event.important ? "logChannel" : "serverLogChannel");
	if (!channelId) return;

	const embed = new EmbedBuilder()
		.setTitle(event.title)
		.setColor(event.color)
		.setTimestamp();
	if (event.user) {
		embed.setAuthor({ name: event.user.username, iconURL: event.user.displayAvatarURL() }).setFooter({ text: `ID: ${event.user.id}` });
	}

	const description = event.text ?? (event.user ? `<@${event.user.id}>` : null);
	if (description) embed.setDescription(description);
	if (event.fields) embed.addFields(event.fields);
	if (event.thumbnail) embed.setThumbnail(event.thumbnail);

	await SendToChannel(client, channelId, { embeds: [embed], files: event.files });
}

const BeforeAndAfter = (before: string | null, after: string | null): APIEmbedField[] => [
	{ name: "Before", value: Cut(before || "*nothing*", FIELD_LENGTH) },
	{ name: "After", value: Cut(after || "*nothing*", FIELD_LENGTH) },
];

const RoleList = (member: GuildMember | PartialGuildMember): string[] =>
	member.roles.cache.filter((role) => role.id !== member.guild.id).map((role) => `<@&${role.id}>`);

export async function LogJoin(member: GuildMember, invite: UsedInvite | null = null): Promise<void> {
	const invitedBy = invite ? `\nInvited by <@${invite.inviterId}> (\`${invite.code}\`)` : "";
	await LogServerEvent(member.client, member.guild.id, {
		title: "Member joined",
		color: COLORS.success,
		user: member.user,
		text: `<@${member.id}>\nAccount created ${DiscordTime(member.user.createdTimestamp, "R")}${invitedBy}`,
	});
}

export async function LogLeave(member: GuildMember | PartialGuildMember): Promise<void> {
	const roles = member.partial ? [] : RoleList(member);
	await LogServerEvent(member.client, member.guild.id, {
		title: "Member left",
		color: COLORS.warning,
		user: member.user,
		text: `<@${member.id}>${roles.length > 0 ? `\nHad ${Cut(roles.join(" "), 2000)}` : ""}`,
	});
}

export async function LogMemberChanges(before: GuildMember | PartialGuildMember, after: GuildMember): Promise<void> {
	if (before.partial) return;

	const log = (event: Omit<ServerEvent, "user" | "color">) =>
		LogServerEvent(after.client, after.guild.id, { ...event, color: COLORS.info, user: after.user });

	if (before.nickname !== after.nickname) {
		await log({ title: "Nickname changed", fields: BeforeAndAfter(before.nickname, after.nickname) });
	}

	if (before.avatar !== after.avatar) {
		await log({ title: "Server avatar changed", thumbnail: after.displayAvatarURL({ size: 256 }) });
	}

	const added = after.roles.cache.filter((role) => !before.roles.cache.has(role.id)).map((role) => `<@&${role.id}>`);
	const removed = before.roles.cache.filter((role) => !after.roles.cache.has(role.id)).map((role) => `<@&${role.id}>`);
	if (added.length === 0 && removed.length === 0) return;

	const lines = [`<@${after.id}>`];
	if (added.length > 0) lines.push(`Added ${JoinWithAnd(added)}`);
	if (removed.length > 0) lines.push(`Removed ${JoinWithAnd(removed)}`);
	await log({ title: "Roles changed", text: lines.join("\n") });
}

export async function LogUserChanges(before: User | PartialUser, after: User): Promise<void> {
	if (before.partial || after.bot) return;

	const events: Omit<ServerEvent, "user" | "color">[] = [];
	if (before.avatar !== after.avatar) events.push({ title: "Avatar changed", thumbnail: after.displayAvatarURL({ size: 256 }) });
	if (before.username !== after.username) events.push({ title: "Username changed", fields: BeforeAndAfter(before.username, after.username) });
	if (before.globalName !== after.globalName) events.push({ title: "Display name changed", fields: BeforeAndAfter(before.globalName, after.globalName) });
	if (events.length === 0) return;

	for (const guild of after.client.guilds.cache.values()) {
		if (!guild.members.cache.has(after.id)) continue;
		for (const event of events) await LogServerEvent(after.client, guild.id, { ...event, color: COLORS.info, user: after });
	}
}

const HIDDEN_TEXT = "-# Content not shown, not everyone who reads this log can see that channel.";

async function CanShowContent(client: Client, guildId: string, channelId: string): Promise<boolean> {
	const logId = await GetServerConfig(guildId, "serverLogChannel");
	const log = logId ? client.channels.cache.get(logId) : null;
	const source = client.channels.cache.get(channelId);
	return !!log && !!source && !log.isDMBased() && !source.isDMBased() && SeenByAllReaders(source, log);
}

const IsFromPerson = (message: Message | PartialMessage): message is Message => !message.partial && !message.author.bot && !message.webhookId;

export async function LogDeleted(message: Message | PartialMessage): Promise<void> {
	if (!message.guildId || !IsFromPerson(message)) return;
	const shown = await CanShowContent(message.client, message.guildId, message.channelId);

	await LogServerEvent(message.client, message.guildId, {
		title: "Message deleted",
		color: COLORS.error,
		user: message.author,
		text: `<@${message.author.id}> in <#${message.channelId}>\n${shown ? QuoteMessage(message) : HIDDEN_TEXT}`,
	});
}

export async function LogBulkDeleted(messages: (Message | PartialMessage)[]): Promise<void> {
	const [first] = messages;
	if (!first?.guildId) return;
	const shown = await CanShowContent(first.client, first.guildId, first.channelId);

	const lines = messages
		.filter(IsFromPerson)
		.sort((a, b) => a.createdTimestamp - b.createdTimestamp)
		.map((message) => {
			const files = message.attachments.size > 0 ? ` [${Plural(message.attachments.size, "file")}]` : "";
			return `${new Date(message.createdTimestamp).toISOString()} ${message.author.username} (${message.author.id}): ${message.content}${files}`;
		});

	await LogServerEvent(first.client, first.guildId, {
		title: "Messages deleted",
		color: COLORS.error,
		text: `${Plural(messages.length, "message")} in <#${first.channelId}>${shown ? "" : `\n${HIDDEN_TEXT}`}`,
		files: shown && lines.length > 0 ? [new AttachmentBuilder(Buffer.from(lines.join("\n")), { name: "deleted.txt" })] : [],
	});
}

export async function LogEdited(before: Message | PartialMessage, after: Message): Promise<void> {
	if (!after.guildId || before.partial || !IsFromPerson(after)) return;
	const shown = await CanShowContent(after.client, after.guildId, after.channelId);

	await LogServerEvent(after.client, after.guildId, {
		title: "Message edited",
		color: COLORS.info,
		user: after.author,
		text: `<@${after.author.id}> in <#${after.channelId}> · [Jump](${after.url})${shown ? "" : `\n${HIDDEN_TEXT}`}`,
		fields: shown ? BeforeAndAfter(before.content, after.content) : undefined,
	});
}

export async function LogVoice(before: VoiceState, after: VoiceState): Promise<void> {
	const member = after.member ?? before.member;
	if (!member || member.user.bot || before.channelId === after.channelId) return;

	// not mentions, a temporary channel is gone by the time someone reads this
	const from = before.channel && `**${before.channel.name}**`;
	const to = after.channel && `**${after.channel.name}**`;
	const [title, color, what] =
		from && to ? ["Moved voice channel", COLORS.info, `moved from ${from} to ${to}`]
		: to ? ["Joined voice", COLORS.success, `joined ${to}`]
		: ["Left voice", COLORS.warning, `left ${from ?? "voice"}`];

	await LogServerEvent(member.client, member.guild.id, { title, color, user: member.user, text: `<@${member.id}> ${what}` });
}

const AUDIT_TITLES: Partial<Record<AuditLogEvent, string>> = {
	[AuditLogEvent.GuildUpdate]: "Server settings changed",
	[AuditLogEvent.ChannelCreate]: "Channel created",
	[AuditLogEvent.ChannelUpdate]: "Channel changed",
	[AuditLogEvent.ChannelDelete]: "Channel deleted",
	[AuditLogEvent.ChannelOverwriteCreate]: "Channel permissions added",
	[AuditLogEvent.ChannelOverwriteUpdate]: "Channel permissions changed",
	[AuditLogEvent.ChannelOverwriteDelete]: "Channel permissions removed",
	[AuditLogEvent.ThreadCreate]: "Thread created",
	[AuditLogEvent.ThreadUpdate]: "Thread changed",
	[AuditLogEvent.ThreadDelete]: "Thread deleted",
	[AuditLogEvent.RoleCreate]: "Role created",
	[AuditLogEvent.RoleUpdate]: "Role changed",
	[AuditLogEvent.RoleDelete]: "Role deleted",
	[AuditLogEvent.MemberKick]: "Member kicked",
	[AuditLogEvent.MemberPrune]: "Inactive members removed",
	[AuditLogEvent.MemberBanAdd]: "Member banned",
	[AuditLogEvent.MemberBanRemove]: "Member unbanned",
	[AuditLogEvent.MemberUpdate]: "Voice mute changed",
	[AuditLogEvent.MemberMove]: "Members moved to another voice channel",
	[AuditLogEvent.MemberDisconnect]: "Members disconnected from voice",
	[AuditLogEvent.BotAdd]: "Bot added",
	[AuditLogEvent.InviteCreate]: "Invite created",
	[AuditLogEvent.InviteDelete]: "Invite deleted",
	[AuditLogEvent.WebhookCreate]: "Webhook created",
	[AuditLogEvent.WebhookUpdate]: "Webhook changed",
	[AuditLogEvent.WebhookDelete]: "Webhook deleted",
	[AuditLogEvent.EmojiCreate]: "Emoji added",
	[AuditLogEvent.EmojiUpdate]: "Emoji changed",
	[AuditLogEvent.EmojiDelete]: "Emoji removed",
	[AuditLogEvent.StickerCreate]: "Sticker added",
	[AuditLogEvent.StickerUpdate]: "Sticker changed",
	[AuditLogEvent.StickerDelete]: "Sticker removed",
	[AuditLogEvent.MessagePin]: "Message pinned",
	[AuditLogEvent.MessageUnpin]: "Message unpinned",
	[AuditLogEvent.GuildScheduledEventCreate]: "Event created",
	[AuditLogEvent.GuildScheduledEventUpdate]: "Event changed",
	[AuditLogEvent.GuildScheduledEventDelete]: "Event deleted",
};

const IMPORTANT_ACTIONS = new Set([
	AuditLogEvent.MemberKick,
	AuditLogEvent.MemberPrune,
	AuditLogEvent.MemberBanAdd,
	AuditLogEvent.MemberBanRemove,
	AuditLogEvent.BotAdd,
	AuditLogEvent.WebhookCreate,
]);

const PERMISSION_KEYS = new Set(["permissions", "allow", "deny"]);

function ShowValue(value: unknown): string {
	if (value === undefined || value === null || value === "") return "*nothing*";
	return Cut(typeof value === "object" ? JSON.stringify(value) : String(value), VALUE_LENGTH);
}

function PermissionChange(key: string, before: unknown, after: unknown): string[] {
	const was = BigInt((before as string | undefined) ?? 0);
	const is = BigInt((after as string | undefined) ?? 0);
	const added = new PermissionsBitField(is & ~was).toArray();
	const removed = new PermissionsBitField(was & ~is).toArray();
	const name = key === "deny" ? "Denied" : "Allowed";

	return [added.length > 0 ? `${name} now: ${added.join(", ")}` : "", removed.length > 0 ? `No longer ${name.toLowerCase()}: ${removed.join(", ")}` : ""].filter(Boolean);
}

function ChangeLines(entry: GuildAuditLogsEntry): string[] {
	// nicknames and timeouts are logged from the member itself
	const wanted = entry.action === AuditLogEvent.MemberUpdate ? ["mute", "deaf"] : null;

	return entry.changes.flatMap(({ key, old, new: next }) => {
		if (key === "position" || (wanted && !wanted.includes(key))) return [];
		if (PERMISSION_KEYS.has(key)) return PermissionChange(key, old, next);
		return [`${key.replaceAll("_", " ")}: ${ShowValue(old)} → ${ShowValue(next)}`];
	});
}

function AuditSubject(entry: GuildAuditLogsEntry, guild: Guild): string {
	const extra = (entry.extra ?? {}) as { id?: string; channel?: { id: string }; messageId?: string; count?: number; days?: number; removed?: number };
	if (entry.action === AuditLogEvent.MemberPrune) return `${extra.removed} members, inactive for ${extra.days} days`;
	if (entry.action === AuditLogEvent.MemberMove) return `${extra.count} to <#${extra.channel?.id}>`;
	if (entry.action === AuditLogEvent.MemberDisconnect) return `${extra.count} disconnected`;

	const named = entry.changes.find((change) => change.key === "name" || change.key === "code");
	const target = entry.target as { name?: string } | null;
	const name = String(named?.new ?? named?.old ?? target?.name ?? "");
	// a mention of something deleted only says "unknown"
	const mentions: Partial<Record<string, string>> = { User: "@", Channel: "#", Thread: "#", Role: "@&" };
	const prefix = entry.actionType === "Delete" ? undefined : mentions[entry.targetType];
	const subject = [prefix && entry.targetId ? `<${prefix}${entry.targetId}>` : "", name ? `**${name}**` : ""].filter(Boolean).join(" ");

	if (extra.channel && extra.messageId) return `${subject}'s [message](${MessageLink(guild.id, extra.channel.id, extra.messageId)}) in <#${extra.channel.id}>`;
	if (extra.id) return `${subject} for ${guild.roles.cache.has(extra.id) ? `<@&${extra.id}>` : `<@${extra.id}>`}`;
	return subject;
}

export async function LogAuditEntry(entry: GuildAuditLogsEntry, guild: Guild): Promise<void> {
	const title = AUDIT_TITLES[entry.action];
	if (!title || entry.executorId === guild.client.user.id) return;

	const showsChanges = entry.actionType === "Update" || title.startsWith("Channel permissions");
	const changes = showsChanges ? ChangeLines(entry) : [];
	if (entry.actionType === "Update" && changes.length === 0) return;

	const lines = [AuditSubject(entry, guild), ...changes, entry.executorId ? `By <@${entry.executorId}>` : "", entry.reason ? `Reason: ${entry.reason}` : ""];
	const color = entry.actionType === "Delete" ? COLORS.error : entry.actionType === "Create" ? COLORS.success : COLORS.info;

	await LogServerEvent(guild.client, guild.id, {
		title,
		color,
		text: Cut(lines.filter(Boolean).join("\n"), DESCRIPTION_LENGTH),
		important: IMPORTANT_ACTIONS.has(entry.action),
	});
}
