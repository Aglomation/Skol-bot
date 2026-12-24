import type { ActionRowBuilder, GuildMember, Message, TextChannel } from "discord.js";
import { ButtonBuilder, ButtonStyle } from "discord.js";
import { OneAtATime } from "../../utils/async.js";
import { Row } from "../../utils/components.js";
import { Notice } from "../../utils/embeds.js";
import { Attempt } from "../../utils/errorText.js";
import { ReadHandledBy, WithHandledBy } from "../../utils/handledBy.js";
import { IsStaff } from "../../utils/permissions.js";
import { ParseTicketTopic, TICKET_BUTTON_ID } from "./ticket.js";

const ClaimAlone = OneAtATime();

export async function GetTicketClaimer(channel: TextChannel, panel?: Message): Promise<string | null> {
	const message = panel ?? (await FindTicketPanel(channel));
	const claimer = ReadHandledBy(message?.embeds[0]);
	// older tickets have it in the topic
	return claimer === undefined ? ParseTicketTopic(channel.topic).claimerId : claimer;
}

async function FindTicketPanel(channel: TextChannel): Promise<Message | null> {
	const first = (await channel.messages.fetch({ after: "0", limit: 1 }).catch(() => null))?.first();

	return first && first.author.id === channel.client.user.id && first.components.length > 0 ? first : null;
}

export function BuildTicketRows(claimed: boolean): ActionRowBuilder<ButtonBuilder>[] {
	return [
		Row(
			new ButtonBuilder().setCustomId(`${TICKET_BUTTON_ID}:close`).setLabel("Close ticket").setEmoji("🔒").setStyle(ButtonStyle.Danger),
			new ButtonBuilder()
				.setCustomId(`${TICKET_BUTTON_ID}:claim`)
				.setLabel(claimed ? "Unclaim" : "Claim")
				.setStyle(ButtonStyle.Secondary),
		),
	];
}

export const ChangeClaim = (channel: TextChannel, member: GuildMember, claiming: boolean, panel?: Message): Promise<Problem | null> =>
	ClaimAlone<string | null>(channel.id, "Someone else is changing who handles this ticket, try again in a moment.", () => ClaimNow(channel, member, claiming, panel));

async function ClaimNow(channel: TextChannel, member: GuildMember, claiming: boolean, panel?: Message): Promise<Problem | null> {
	if (!(await IsStaff(member))) return "Only the staff can do that.";

	const message = panel ?? (await FindTicketPanel(channel));
	const embed = message?.embeds[0];
	if (!message || !embed) return "I couldn't find the first message of this ticket, so I can't save who handles it.";

	const claimer = await GetTicketClaimer(channel, message);
	if (claiming && claimer === member.id) return "You are already handling this ticket.";
	if (claiming && claimer) return `<@${claimer}> is already handling this ticket.`;
	if (!claiming && !claimer) return "Nobody is handling this ticket.";
	if (!claiming && claimer !== member.id) return `<@${claimer}> is handling this ticket, only they can let go of it.`;

	const updated = WithHandledBy(embed, claiming ? member.id : null);
	// older tickets showed the claimer in the footer
	if (embed.footer?.text.startsWith("Claimed by")) updated.setFooter(null);

	const problem = await Attempt("change the ticket", message.edit({ embeds: [updated], components: BuildTicketRows(claiming) }));
	if (problem) return problem;

	const news = claiming ? `<@${member.id}> will help with this ticket.` : `<@${member.id}> is no longer handling this ticket.`;
	await channel.send({ embeds: [Notice("info", news)] }).catch(() => null);
	return null;
}
