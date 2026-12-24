import { MessageFlags } from "discord.js";
import { KickBanned } from "../../features/joinChecks.js";
import { SendPrivacyPolicy } from "../../features/privacyPolicy.js";
import { BuildRulesEmbeds, MENTIONED_CHANNELS_MESSAGE } from "../../features/rules.js";
import { BuildStep } from "../../features/verify/questions.js";
import { BuildTermsStep, VERIFY_BUTTON_ID } from "../../features/verify/terms.js";
import { Fail } from "../../utils/embeds.js";
import { GetActiveBan } from "../../utils/moderationManager.js";
import { GetProfileStrict } from "../../utils/profileManager.js";

const button: Button = {
	data: { customId: VERIFY_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		const action = interaction.customId.split(":")[1];

		if (action === "accept") await interaction.deferUpdate();
		else await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		// a banned member can still be here, the kick when they joined can have failed
		if (GetActiveBan(await GetProfileStrict(interaction.user.id, interaction.guild.id))) {
			if (!(await KickBanned(interaction.member, "pressed verify"))) await interaction.editReply(Fail("Du är avstängd från servern."));
			return;
		}

		switch (action) {
			case "privacy":
				await SendPrivacyPolicy(interaction, interaction.locale.startsWith("sv") ? "sv" : "en");
				break;
			case "rules":
				await interaction.editReply({ content: MENTIONED_CHANNELS_MESSAGE, embeds: BuildRulesEmbeds(interaction.guild) });
				break;
			case "accept":
				await interaction.editReply(BuildStep("city", [], "verify"));
				break;
			default:
				await interaction.editReply(BuildTermsStep());
		}
	},
};

export default button;
