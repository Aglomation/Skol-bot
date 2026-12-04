import type { GuildMember, StringSelectMenuInteraction } from "discord.js";
import { BuildColorPicker, COLOR_SELECT_ID, GetColorRoles, GetCurrentColor, ParseChoice } from "../../utils/colorRoles.js";
import { Fail } from "../../utils/embeds.js";
import { IsVerified } from "../../utils/permissions.js";
import { PickerWithError } from "../buttons/color.js";

const selectMenu: SelectMenu = {
	data: { customId: COLOR_SELECT_ID },
	async execute(interaction: StringSelectMenuInteraction) {
		if (!interaction.guild) return;

		const member = interaction.member as GuildMember;
		if (!(await IsVerified(member))) {
			await interaction.update({ ...Fail("Du måste vara verifierad för att välja en färg."), components: [] });
			return;
		}

		const colors = GetColorRoles(interaction.guild);
		if (!colors) {
			await interaction.update({ ...Fail("Det finns inga färgroller på servern längre."), components: [] });
			return;
		}

		const choice = ParseChoice(interaction.values[0], colors);
		if (!choice) {
			await interaction.update(PickerWithError(colors, member, "Den färgen finns inte längre, välj en annan."));
			return;
		}

		await interaction.update({ ...BuildColorPicker(colors, GetCurrentColor(member, colors), choice), content: "" });
	},
};

export default selectMenu;
