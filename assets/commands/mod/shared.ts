import type {
	ChatInputCommandInteraction,
	GuildMember,
	GuildTextBasedChannel,
} from "discord.js";
import { MessageFlags } from "discord.js";
import { Fail } from "../../../utils/embeds.js";
import { CheckHierarchy } from "../../../utils/permissions.js";

// the choices of the deletemessages option, the value goes through ParseDuration
export const DELETE_MESSAGES_CHOICES = [
	{ name: "None", value: "0" },
	{ name: "1 Hour", value: "1h" },
	{ name: "3 Hours", value: "3h" },
	{ name: "6 Hours", value: "6h" },
	{ name: "12 Hours", value: "12h" },
	{ name: "1 Day", value: "24h" },
	{ name: "2 Days", value: "48h" },
];

/**
 * Defers in public if the announce option is on, otherwise only the moderator sees the reply
 */
export async function DeferForAnnounce(interaction: ChatInputCommandInteraction): Promise<void> {
	if (interaction.options.getBoolean("announce")) {
		await interaction.deferReply();
	} else {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	}
}

/**
 * Replies with why the moderator can't act on the member
 * Someone that isn't in the server has no roles to compare, so null always passes
 * @returns True if it was denied
 */
export async function IsDenied(interaction: ChatInputCommandInteraction, member: GuildMember | null): Promise<boolean> {
	if (!member) return false;

	const denied = CheckHierarchy(interaction.member as GuildMember, member);
	if (!denied) return false;

	await interaction.editReply(Fail(denied));
	return true;
}

// in unix seconds for discord timestamps, null when it never ends
export const ExpiresAt = (duration: number) =>
	Number.isFinite(duration) ? Math.floor((Date.now() + duration) / 1000) : null;

export const EndsText = (expiresAt: number | null) =>
	expiresAt ? `<t:${expiresAt}:F> (<t:${expiresAt}:R>)` : "Never (permanent)";

export const LogEndsText = (expiresAt: number | null) => (expiresAt ? `<t:${expiresAt}>` : "Indefinite");

/**
 * The text channels the member can see, to purge their messages in
 */
export function VisibleTextChannels(member: GuildMember): GuildTextBasedChannel[] {
	return member.guild.channels.cache
		.filter((channel) => channel.isTextBased() && channel.permissionsFor(member)?.has("ViewChannel"))
		.map((channel) => channel as GuildTextBasedChannel);
}

export const CountDeleted = (results: number[]) => results.reduce((total, count) => total + count, 0);
