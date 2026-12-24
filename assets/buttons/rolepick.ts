import { ComponentType, MessageFlags } from "discord.js";
import { ReadRoleButton, ROLE_BUTTON_ID, SelfRoleProblem } from "../../features/rolePanel.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { Fail, Ok } from "../../utils/embeds.js";
import { SafeError } from "../../utils/errorText.js";
import { ChangeRoles } from "../../utils/memberUtils.js";
import { CheckVerified } from "../../utils/permissions.js";

function OtherPanelRoles(interaction: GuildButtonInteraction, picked: string): string[] {
	return interaction.message.components
		.flatMap((row) => (row.type === ComponentType.ActionRow ? row.components : []))
		.map((component) => ("customId" in component && component.customId ? ReadRoleButton(component.customId)?.roleId : undefined))
		.filter((roleId): roleId is string => !!roleId && roleId !== picked);
}

const button: Button = {
	data: { customId: ROLE_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		const clicked = ReadRoleButton(interaction.customId);
		if (!clicked) return;
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const { guild, member } = interaction;
		if ((await GetServerConfig(guild.id, "verifiedRoleId")) && !(await CheckVerified(interaction))) return;

		const role = guild.roles.cache.get(clicked.roleId);
		if (!role) {
			await interaction.editReply(Fail("Den rollen finns inte längre."));
			return;
		}

		try {
			if (member.roles.cache.has(role.id)) {
				await member.roles.remove(role);
				await interaction.editReply(Ok(`Tog bort <@&${role.id}>.`));
				return;
			}

			if (await SelfRoleProblem(role)) {
				await interaction.editReply(Fail("Den rollen kan man inte välja längre."));
				return;
			}

			await ChangeRoles(member, { add: [role.id], remove: clicked.oneOnly ? OtherPanelRoles(interaction, role.id) : [] });
			await interaction.editReply(Ok(`Du har nu <@&${role.id}>.`));
		} catch (error) {
			console.error("Could not change a self role:", SafeError(error));
			await interaction.editReply(Fail("Kunde inte ändra rollen.\n-# Skapa en ticket så fixar staff det."));
		}
	},
};

export default button;
