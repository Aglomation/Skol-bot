import type { Guild, GuildMember, GuildTextBasedChannel, SlashCommandBooleanOption, SlashCommandStringOption, User } from "discord.js";
import { MessageFlags } from "discord.js";
import type { ModActionType } from "../../../db/schema.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { DiscordTime, Plural, TimeAndLeft } from "../../../utils/format.js";
import { LogAction, SendLog } from "../../../utils/logChannel.js";
import { AddModAction } from "../../../utils/moderationManager.js";
import { CheckHierarchy, HasPermission } from "../../../utils/permissions.js";
import { PurgeChannels } from "../../../utils/purgeMessages.js";

export const SERVER_INVITE = "https://discord.gg/dUYHv8Dv94";

export const INVALID_DURATION = "Invalid duration. Use e.g. `30m`, `1h` or `inf`.";

const DELETE_MESSAGES_CHOICES = [
	{ name: "None", value: "0" },
	{ name: "1 Hour", value: "1h" },
	{ name: "3 Hours", value: "3h" },
	{ name: "6 Hours", value: "6h" },
	{ name: "12 Hours", value: "12h" },
	{ name: "1 Day", value: "24h" },
	{ name: "2 Days", value: "48h" },
	{ name: "3 Days", value: "72h" },
	{ name: "1 Week", value: "168h" },
	{ name: "2 Weeks", value: "336h" },
];

export const ReasonOption = (what: string) => (option: SlashCommandStringOption) =>
	option.setName("reason").setDescription(`Reason for the ${what}`).setMaxLength(400).setRequired(true);

export const DeleteMessagesOption = (option: SlashCommandStringOption) =>
	option.setName("deletemessages").setDescription("Also delete their recent messages").setRequired(false).setChoices(...DELETE_MESSAGES_CHOICES);

export const AnnounceOption = (option: SlashCommandBooleanOption) =>
	option.setName("announce").setDescription("Show the reply to everyone in the channel").setRequired(false);

export type ModRequest = {
	interaction: GuildCommandInteraction;
	guild: Guild;
	user: User;
	member: GuildMember | null;
	reason: string;
};

export async function StartModRequest(interaction: GuildCommandInteraction, permission: bigint): Promise<ModRequest | null> {
	await interaction.deferReply(interaction.options.getBoolean("announce") ? {} : { flags: MessageFlags.Ephemeral });
	if (!(await HasPermission(interaction, permission))) return null;

	const member = interaction.options.getMember("user");
	const problem = member ? CheckHierarchy(interaction.member, member) : null;
	if (problem) {
		await interaction.editReply(Fail(problem));
		return null;
	}

	return {
		interaction,
		guild: interaction.guild,
		user: interaction.options.getUser("user", true),
		member,
		reason: interaction.options.getString("reason", true),
	};
}

export const DescribeEnd = (until: number | null): string => (until ? TimeAndLeft(until, "F") : "Never (permanent)");

export const DescribeEndForLog = (until: number | null): string => (until ? DiscordTime(until) : "Indefinite");

export const RecordCase = (
	{ interaction, guild, user, reason }: ModRequest,
	type: ModActionType,
	details: { dm: boolean; until?: number | null },
): Promise<number | null> => AddModAction(user.id, guild.id, { type, by: interaction.user.id, reason, ...details });

type Result = {
	done: string;
	until?: number | null;
	unsaved?: string;
	notes?: (string | null)[];
	partlyFailed?: boolean;
};

export async function FinishModRequest(
	{ interaction, user, reason }: ModRequest,
	caseNumber: number | null,
	{ done, until, unsaved, notes = [], partlyFailed = false }: Result,
): Promise<void> {
	const label = `case #${caseNumber ?? "?"}`;
	const lines = [`**${user.tag}** was ${done}. (${label})`, caseNumber === null && unsaved ? `Couldn't save it, so ${unsaved}.` : null, ...notes];
	await interaction.editReply((caseNumber === null || partlyFailed ? Warn : Ok)(lines.filter(Boolean).join("\n")));

	const end = until === undefined ? "" : ` until ${DescribeEndForLog(until)}`;
	await LogAction(interaction, `${done} <@${user.id}>${end}. Reason: ${reason} (${label})`);
}

export function FindChannelsToPurge(member: GuildMember | null, purgeDurationMs: number | null): GuildTextBasedChannel[] {
	if (!member || !purgeDurationMs || purgeDurationMs <= 0) return [];

	return [...member.guild.channels.cache.values()].filter((channel) => channel.isTextBased()).filter((channel) => channel.permissionsFor(member)?.has("ViewChannel"));
}

export async function PurgeAndLog(
	request: ModRequest,
	channels: GuildTextBasedChannel[],
	purgeDurationMs: number | null,
	action: "ban" | "mute",
): Promise<void> {
	if (channels.length === 0 || !purgeDurationMs) return;

	const deleted = await PurgeChannels(channels, request.user.id, purgeDurationMs);
	await SendLog(request.interaction.client, request.guild.id, `Deleted ${Plural(deleted, "message")} from <@${request.user.id}> as part of the ${action}.`);
}
