import { LabelBuilder, ModalBuilder, TextInputStyle } from "discord.js";
import type { Setting } from "../../features/serverSettings.js";
import { MAX_NUMBER } from "../../features/serverSettings.js";
import { BuildSettingsList, BuildSettingsPanel, FindSetting, MayChangeSettings, SaveSetting, SETTINGS_PANEL_ID } from "../../features/settingsPanel.js";
import { AskWithModal, TextInput } from "../../utils/modals.js";

async function ChangeNumber(interaction: GuildButtonInteraction, setting: Setting): Promise<void> {
	const input = TextInput("value", TextInputStyle.Short, { maxLength: 3, required: true });
	const form = new ModalBuilder().setTitle(setting.label).addLabelComponents(new LabelBuilder().setLabel(`A number from 1 to ${MAX_NUMBER}`).setTextInputComponent(input));
	const submitted = await AskWithModal(interaction, form);
	if (!submitted) return;
	await submitted.deferUpdate();

	const number = Number(submitted.fields.getTextInputValue("value"));
	const fits = Number.isInteger(number) && number >= 1 && number <= MAX_NUMBER;
	const guildId = interaction.guild.id;
	await submitted.editReply(fits ? await SaveSetting(guildId, setting, number) : await BuildSettingsPanel(guildId, setting, `❌ Write a whole number from 1 to ${MAX_NUMBER}.`));
}

const VALUES: Record<string, boolean | null> = { on: true, off: false, clear: null };

const button: Button = {
	data: { customId: SETTINGS_PANEL_ID },

	async execute(interaction: GuildButtonInteraction) {
		if (!(await MayChangeSettings(interaction))) return;

		const [, action, name] = interaction.customId.split(":");
		if (action === "number") {
			await ChangeNumber(interaction, FindSetting(name));
			return;
		}

		await interaction.deferUpdate();
		const guildId = interaction.guild.id;
		if (action === "list") await interaction.editReply(await BuildSettingsList(guildId));
		else if (action === "home") await interaction.editReply(await BuildSettingsPanel(guildId));
		else await interaction.editReply(await SaveSetting(guildId, FindSetting(name), VALUES[action]));
	},
};

export default button;
