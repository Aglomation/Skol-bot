import type { ButtonInteraction, GuildMember } from "discord.js";
import { EmbedBuilder, MessageFlags } from "discord.js";
import { COLORS, Fail, Info, Ok, Warn } from "../../utils/embeds.js";
import { ExplainError } from "../../utils/errorText.js";
import { SendLog } from "../../utils/logChannel.js";
import {
	BuildTicketRows,
	CloseConfirmRow,
	CloseQuestion,
	CloseTicket,
	CreateTicket,
	GetTicketClaimer,
	GetTicketForMember,
	IsStaff,
	SetTicketClaimer,
	TICKET_BUTTON_ID,
} from "../../utils/tickets.js";

const button: Button = {
	data: {
		customId: TICKET_BUTTON_ID,
	},
	async execute(interaction: ButtonInteraction) {
		if (!interaction.guild) {
			await interaction.reply({ ...Fail("This button only works in a server."), flags: MessageFlags.Ephemeral });
			return;
		}

		const action = interaction.customId.split(":")[1];

		// the button in the panel
		if (action === "create") {
			await CreateTicket(interaction);
			return;
		}

		// the other buttons are in a ticket, the owner and the staff can use them
		// only the staff can delete, and a closed ticket can still be deleted
		const member = interaction.member as GuildMember;
		const isDelete = action === "delete";
		const ticket = await GetTicketForMember(interaction.guild, interaction.channelId, member, isDelete, isDelete);

		if (typeof ticket === "string") {
			if (action === "confirm" || action === "cancel") await interaction.update({ ...Fail(ticket), components: [] });
			else await interaction.reply({ ...Fail(ticket), flags: MessageFlags.Ephemeral });
			return;
		}

		switch (action) {
			case "close":
				await interaction.reply({
					...Warn(await CloseQuestion(interaction.guild.id)),
					components: [CloseConfirmRow()],
					flags: MessageFlags.Ephemeral,
				});
				break;
			case "confirm": {
				await interaction.update({ ...Info("Closing the ticket..."), components: [] });

				const error = await CloseTicket(ticket, interaction.user);
				await interaction.editReply(error ? Fail(error) : Ok("Ticket closed.")).catch(() => null);
				break;
			}
			case "delete": {
				await interaction.reply({ ...Info("Deleting the ticket..."), flags: MessageFlags.Ephemeral });

				try {
					await ticket.delete(`Ticket deleted by ${interaction.user.username}`);
					await SendLog(interaction.client, interaction.guild.id, `Ticket **${ticket.name}** was deleted by <@${interaction.user.id}>.`);
				} catch (error) {
					await interaction.editReply(Fail(`Couldn't delete it: ${ExplainError(error)}`));
				}
				break;
			}
			case "cancel":
				await interaction.update({ ...Info("The ticket stays open."), components: [] });
				break;
			case "claim": {
				const claimer = GetTicketClaimer(ticket);
				if (!(await IsStaff(member))) {
					await interaction.reply({ ...Fail("Only the staff can do that."), flags: MessageFlags.Ephemeral });
					break;
				}
				if (claimer && claimer !== member.id) {
					await interaction.reply({ ...Warn(`<@${claimer}> is already handling this ticket.`), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
					break;
				}

				const claiming = !claimer;
				await interaction.deferUpdate();

				try {
					await SetTicketClaimer(ticket, claiming ? member.id : null);
				} catch (error) {
					await interaction.followUp({ ...Fail(`Couldn't change that: ${ExplainError(error)}`), flags: MessageFlags.Ephemeral });
					break;
				}

				const embed = interaction.message.embeds[0];
				await interaction.editReply({
					embeds: embed ? [EmbedBuilder.from(embed).setFooter(claiming ? { text: `Claimed by ${member.displayName}` } : null)] : undefined,
					components: BuildTicketRows(claiming),
				});
				await ticket
					.send({
						embeds: [
							new EmbedBuilder()
								.setColor(claiming ? COLORS.success : COLORS.neutral)
								.setDescription(claiming ? `✋ <@${member.id}> will help with this ticket.` : `<@${member.id}> is no longer handling this ticket.`),
						],
						allowedMentions: { parse: [] },
					})
					.catch(() => null);
				break;
			}
			default:
				await interaction.reply({ ...Fail("Unknown button."), flags: MessageFlags.Ephemeral });
		}
	},
};

export default button;
