import type { ButtonInteraction, GuildMember } from "discord.js";
import { ComponentType, MessageFlags } from "discord.js";
import { ReadRoleButton, ROLE_BUTTON_ID, SelfRoleProblem } from "../../features/rolePanel.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { Fail, Ok } from "../../utils/embeds.js";
import { SafeError } from "../../utils/errorText.js";
import { VERIFY_FIRST_TEXT } from "../../utils/permissions.js";

function OtherPanelRoles(interaction: ButtonInteraction, picked: string): string[] {
	return interaction.message.components
		.flatMap((row) => (row.type === ComponentType.ActionRow ? row.components : []))
		.map((component) => ("customId" in component && component.customId ? ReadRoleButton(component.customId)?.roleId : undefined))
		.filter((roleId): roleId is string => !!roleId && roleId !== picked);
}

const button: Button = {
	data: { customId: ROLE_BUTTON_ID },

	async execute(interaction: ButtonInteraction) {
		const clicked = ReadRoleButton(interaction.customId);
		if (!interaction.guild || !clicked) return;
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const member = interaction.member as GuildMember;
		const verifiedRoleId = await GetServerConfig(interaction.guild.id, "verifiedRoleId");
		if (verifiedRoleId && !member.roles.cache.has(verifiedRoleId)) {
			await interaction.editReply(Fail(VERIFY_FIRST_TEXT));
			return;
		}

		const role = interaction.guild.roles.cache.get(clicked.roleId);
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

			// checked on every click, the role may have changed since the panel was posted
			if (await SelfRoleProblem(role)) {
				await interaction.editReply(Fail("Den rollen kan man inte välja längre."));
				return;
			}

			const replaced = clicked.oneOnly ? OtherPanelRoles(interaction, role.id).filter((roleId) => member.roles.cache.has(roleId)) : [];
			if (replaced.length > 0) await member.roles.remove(replaced);
			await member.roles.add(role);
			await interaction.editReply(Ok(`Du har nu <@&${role.id}>.`));
		} catch (error) {
			console.error("Could not change a self role:", SafeError(error));
			await interaction.editReply(Fail("Kunde inte ändra rollen.\n-# Skapa en ticket så fixar staff det."));
		}
	},
};

export default button;
