import { ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { Row } from "../../utils/components.js";
import { COLORS } from "../../utils/embeds.js";

export const VERIFY_BUTTON_ID = "verify";

export const BuildReadButtons = (): ButtonBuilder[] => [
	new ButtonBuilder().setCustomId(`${VERIFY_BUTTON_ID}:rules`).setLabel("Regler").setStyle(ButtonStyle.Secondary),
	new ButtonBuilder().setCustomId(`${VERIFY_BUTTON_ID}:privacy`).setLabel("Integritetspolicy").setStyle(ButtonStyle.Secondary),
];

export function BuildTermsStep() {
	const embed = new EmbedBuilder()
		.setTitle("Regler och integritetspolicy")
		.setDescription(
			"Läs igenom båda innan du går vidare, du måste godkänna för att verifiera dig.\n" +
				"-# De kan ändras när som helst, större ändringar meddelas i servern.",
		)
		.setColor(COLORS.sky);
	const accept = new ButtonBuilder().setCustomId(`${VERIFY_BUTTON_ID}:accept`).setLabel("Jag godkänner").setStyle(ButtonStyle.Success);

	return { embeds: [embed], components: [Row(...BuildReadButtons(), accept)] };
}
