import type { AnySelectMenuInteraction } from "discord.js";
import type { Setting } from "../../features/serverSettings.js";
import { RoleProblem } from "../../features/serverSettings.js";
import { BuildSettingsPanel, FindSetting, MayChangeSettings, SaveSetting, SETTINGS_PANEL_ID } from "../../features/settingsPanel.js";

function PickedProblem(interaction: AnySelectMenuInteraction<"cached">, setting: Setting): Problem | null {
	const role = setting.type === "role" ? interaction.guild.roles.cache.get(interaction.values[0]) : null;
	return role ? RoleProblem(role, interaction.guild.id) : null;
}

const selectMenu: SelectMenu = {
	data: { customId: SETTINGS_PANEL_ID },

	async execute(interaction: AnySelectMenuInteraction<"cached">) {
		if (!(await MayChangeSettings(interaction))) return;
		await interaction.deferUpdate();

		const [value] = interaction.values;
		const guildId = interaction.guild.id;
		const [, , name] = interaction.customId.split(":");
		if (!name) {
			await interaction.editReply(await BuildSettingsPanel(guildId, FindSetting(value)));
			return;
		}

		const setting = FindSetting(name);
		const problem = PickedProblem(interaction, setting);
		await interaction.editReply(problem ? await BuildSettingsPanel(guildId, setting, `❌ ${problem}`) : await SaveSetting(guildId, setting, value));
	},
};

export default selectMenu;
