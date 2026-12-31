import { ChannelType } from "discord.js";
import { DEFAULT_THRESHOLD } from "./starboard.js";
import type { ServerConfigKey } from "../utils/configManager.js";

export type SettingKey = Exclude<ServerConfigKey, "id" | "isDevServer">;

type SettingChannelType =
	| ChannelType.GuildText
	| ChannelType.GuildAnnouncement
	| ChannelType.GuildVoice
	| ChannelType.GuildCategory;

export type Setting = {
	name: string;
	key: SettingKey;
	label: string;
	description: string;
	type: "channel" | "role" | "number" | "boolean";
	channelTypes?: SettingChannelType[];
	fallback?: number | boolean;
};

export const MAX_NUMBER = 100;
export const TEXT_CHANNELS: SettingChannelType[] = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

export const SETTINGS: Setting[] = [
	{ name: "honeypot", key: "honeypotChannel", label: "Honeypot channel", description: "Anyone who writes here gets timed out and their messages wiped", type: "channel" },
	{ name: "log", key: "logChannel", label: "Mod log channel", description: "Moderation, verification and other things staff should see", type: "channel" },
	{ name: "server_log", key: "serverLogChannel", label: "Server log channel", description: "Joins, leaves, voice, edits, deletes, and changes to channels, roles and the server", type: "channel" },
	{ name: "automod", key: "automod", label: "Automod", description: "Mute, warn, remove or flag messages with bad words (on by default)", type: "boolean", fallback: true },
	{ name: "welcome", key: "welcomeChannel", label: "Welcome channel", description: "Where new members get welcomed", type: "channel" },
	{ name: "birthday", key: "birthdayChannel", label: "Birthday channel", description: "Where birthday messages are sent", type: "channel" },
	{ name: "police", key: "policeChannel", label: "Police channel", description: "Where the police events are posted", type: "channel" },
	{ name: "support", key: "supportChannel", label: "Support channel", description: "The channel with the ticket button (/admin post ticket)", type: "channel" },
	{ name: "ticket_category", key: "ticketCategory", label: "Ticket category", description: "The category tickets are made in", type: "channel", channelTypes: [ChannelType.GuildCategory] },
	{ name: "verification", key: "verificationChannelId", label: "Verification channel", description: "The channel with the verify message", type: "channel" },
	{ name: "tempvc_channel", key: "tempVcMainChannel", label: "Temp VC channel", description: "Joining this voice channel creates a temporary one", type: "channel", channelTypes: [ChannelType.GuildVoice] },
	{ name: "tempvc_category", key: "tempvcCategory", label: "Temp VC category", description: "The category temporary voice channels are made in", type: "channel", channelTypes: [ChannelType.GuildCategory] },
	{ name: "verified_role", key: "verifiedRoleId", label: "Verified role", description: "Given to members when they verify", type: "role" },
	{ name: "teacher_role", key: "teacherRoleId", label: "Teacher role", description: "Given to verified teachers", type: "role" },
	{ name: "mod_role", key: "modRoleId", label: "Mod role", description: "The moderator role", type: "role" },
	{ name: "admin_role", key: "adminRoleId", label: "Admin role", description: "The admin role", type: "role" },
	{ name: "birthday_role", key: "birthdayRoleId", label: "Birthday role", description: "Given to members on their birthday, taken back the day after", type: "role" },
	{ name: "starboard", key: "starboardChannel", label: "Starboard channel", description: "Where messages with enough starboard reactions are posted", type: "channel" },
	{ name: "starboard_threshold", key: "starboardThreshold", label: "Starboard threshold", description: `How many people have to react (default ${DEFAULT_THRESHOLD})`, type: "number", fallback: DEFAULT_THRESHOLD },
];

const OnOff = (value: unknown): string => (value ? "On" : "Off");

export function Mention(setting: Setting, value: string | number | boolean): string {
	if (setting.type === "boolean") return `**${OnOff(value)}**`;
	if (setting.type === "number") return `**${value}**`;
	return setting.type === "role" ? `<@&${value}>` : `<#${value}>`;
}

function NotSet(setting: Setting): string {
	if (setting.fallback === undefined) return "Not set";
	return `Not set (${typeof setting.fallback === "boolean" ? OnOff(setting.fallback) : setting.fallback})`;
}

export const ShowSetting = (setting: Setting, value: string | number | boolean | null | undefined): string => (value == null ? NotSet(setting) : Mention(setting, value));

export function RoleProblem(role: { id: string; managed?: boolean }, guildId: string): Problem | null {
	if (role.managed) return "That role belongs to a bot or integration, pick another one.";
	return role.id === guildId ? "It can't be @everyone, pick another role." : null;
}
