import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	MessageFlags,
	PermissionFlagsBits,
} from "discord.js";
import { COLORS } from "../../../../utils/embeds.js";
import { HasPermission } from "../../../../utils/permissions.js";
import button from "../../../buttons/verify.js";
import { GetPostChannel } from "./shared.js";

const RULES_CHANNEL_ID = "1497140071176863759";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
		.setName("verify")
		.setDescription("Sends the message with button for verification");

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;

	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	// Ban Members assumes you're a moderator or admin
	if (!(await HasPermission(interaction, PermissionFlagsBits.BanMembers))) return;

	const embed = new EmbedBuilder()
        .setTitle("Verifiera din LBS-mejl 🔒")
		.setDescription(`Klicka på knappen nedan och läs reglerna i <#${RULES_CHANNEL_ID}> för att komma in på servern`)
		.setFooter({ text: "Använd /privacy policy för att läsa vår integritetspolicy. :3" })
        .setColor(COLORS.sky);

	const btn = new ButtonBuilder()
        .setCustomId(button.data.customId)
        .setLabel("Verifiera Här!")
        .setEmoji("✅")
        .setStyle(ButtonStyle.Success);

	const row = new ActionRowBuilder<ButtonBuilder>().addComponents(btn);

	const channel = await GetPostChannel(interaction);
	if (!channel) return;

	await channel.send({ embeds: [embed], components: [row] });

	await interaction.deleteReply();
}
