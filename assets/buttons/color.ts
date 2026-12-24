import { EmbedBuilder, MessageFlags } from "discord.js";
import { COLOR_BUTTON_ID, EmbedColor, GetColorRoles, NO_COLOR, SetColor } from "../../features/colorRoles.js";
import { COLORS, Fail } from "../../utils/embeds.js";
import { CheckVerified } from "../../utils/permissions.js";

const GONE_TEXT = "Den färgen finns inte längre, välj en annan.";
const SET_COLOR_ERRORS = {
	gone: GONE_TEXT,
	"missing-permission": "Jag kan inte ge dig den rollen, be en administratör flytta upp min roll.",
	failed: "Något gick fel, försök igen.",
};

const button: Button = {
	data: { customId: COLOR_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		if (!(await CheckVerified(interaction))) return;

		const [, key] = interaction.customId.split(":");
		const colors = GetColorRoles(interaction.guild);
		const color = colors?.options.find(({ roleId }) => roleId === key) ?? null;
		if (!colors || (!color && key !== NO_COLOR)) {
			await interaction.editReply(Fail(GONE_TEXT));
			return;
		}

		const result = await SetColor(interaction.member, colors, color);
		if (result !== "ok") {
			await interaction.editReply(Fail(SET_COLOR_ERRORS[result]));
			return;
		}

		const text = color ? `Din färg är nu **${color.label}**.` : "Din färg är borttagen.";
		await interaction.editReply({ embeds: [new EmbedBuilder().setColor(color?.hex ? EmbedColor(color.hex) : COLORS.sky).setDescription(text)] });
	},
};

export default button;
