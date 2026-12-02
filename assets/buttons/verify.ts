import type { ButtonInteraction, GuildMember } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } from "discord.js";

import { BuildRulesEmbed, MENTIONED_CHANNELS_MESSAGE } from "../../features/rules.js";
import { BuildStep } from "../../features/verify/flow.js";
import { GetActiveBan } from "../../utils/moderationManager.js";
import { GetProfileStrict } from "../../utils/profileManager.js";
import { getPrivacyPolicyEmbeds } from "../commands/privacy/policy.js";

// the buttons that show the rules and the privacy policy, the answer is only seen by the person who pressed
export function BuildReadButtons() {
	return [
		new ButtonBuilder().setCustomId("verify:rules").setLabel("Regler").setEmoji("📋").setStyle(ButtonStyle.Secondary),
		new ButtonBuilder().setCustomId("verify:privacy").setLabel("Integritetspolicy").setEmoji("📜").setStyle(ButtonStyle.Secondary),
	];
}

// what they get when they press verify, the questions start when they accept
function BuildTermsStep() {
	const embed = new EmbedBuilder()
		.setTitle("Regler och integritetspolicy 📜")
		.setDescription(
			"Innan du verifierar behöver du läsa reglerna och integritetspolicyn\n\n" +
			"Genom att trycka på **Jag godkänner** godkänner du reglerna och integritetspolicyn, och du godkänner att de kan ändras när som helst. Större ändringar meddelas i servern. \n\nGodkänner du inte kan du inte verifiera dig.",
		)
		.setFooter({ text: "Du kan läsa reglerna och integritetspolicyn genom att trycka på knapparna nedan." })
		.setColor(0x87CFEB);
	const accept = new ButtonBuilder().setCustomId("verify:accept").setLabel("Jag godkänner").setEmoji("✅").setStyle(ButtonStyle.Success);

	return { embeds: [embed], components: [new ActionRowBuilder<ButtonBuilder>().addComponents(...BuildReadButtons(), accept)] };
}

const button: Button = {
	data: {
		customId: "verify",
	},
	async execute(interaction: ButtonInteraction) {
		if (!interaction.guild) {
			// this should never happen, but ts was being angry about maybe being null
			await interaction.reply({
				content: "This button can only be used in a server.",
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		// accepting turns the message with the terms into the first question, the others are answered in a message of their own
		if (interaction.customId === "verify:accept") {
			await interaction.deferUpdate();
		} else {
			await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		}

		// In case the autoban failed, check an extra time
		// if the database doesn't answer nobody gets through, they can try again
		let profile: UserProfile | null;
		try {
			profile = await GetProfileStrict(interaction.user.id, interaction.guild.id);
		} catch (error) {
			console.error("Could not check the ban list in the verify button:", error);
			await interaction.editReply("Något gick fel, försök igen om en stund.");
			return;
		}

		if (GetActiveBan(profile)) {
			const member = interaction.member as GuildMember;
			if (!member) {
				await interaction.editReply("Något gick fel, försök igen om en stund.");
				return;
			}

			await member.kick();
			return;
		}
		if (interaction.customId === "verify:privacy") {
			const userLocale = interaction.locale;
			const language = userLocale.startsWith("sv") ? "sv" : "en";
			const embeds = getPrivacyPolicyEmbeds(language);

			await interaction.editReply({embeds, components: []});
			return
		}

		if (interaction.customId === "verify:rules") {
			await interaction.editReply({ content: MENTIONED_CHANNELS_MESSAGE, embeds: [BuildRulesEmbed(interaction.guild)], components: [] });
			return;
		}
		if (interaction.customId === "verify:accept") {
			await interaction.editReply(BuildStep("city", [], "verify"));
			return;
		}

		await interaction.editReply(BuildTermsStep());
	},
};

export default button;
