import type { ThreadChannel } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, Events } from "discord.js";
import button from "../assets/buttons/ping.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS } from "../utils/embeds.js";

export default {
    name: Events.ThreadCreate,
    once: false,
    async execute(thread: ThreadChannel, newlyCreated: boolean) {
        if (!newlyCreated) return;
        if (thread.parentId !== await GetServerConfig(thread.guildId, "supportChannel")) return;

        const embed = new EmbedBuilder()
            .setTitle("🛟 Support")
            .setDescription(
                "Describe your issue, staff will be with you soon.\nUrgent? Ping them below.\n" +
                "-# Verification issues: ping an administrator or the owner, not a moderator.",
            )
            .setColor(COLORS.info);

        const row = new ActionRowBuilder<ButtonBuilder>();

        // a role that isn't set has no button, it would ping nobody
        // the "&" in the id tells the ping button it is a role, not a user
        const modRoleId = await GetServerConfig(thread.guildId, "modRoleId");
        if (modRoleId) {
            row.addComponents(
                new ButtonBuilder()
                    .setCustomId(`${button.data.customId}:&${modRoleId}`)
                    .setLabel("Moderator")
                    .setEmoji("🛡️")
                    .setStyle(ButtonStyle.Primary),
            );
        }

        const adminRoleId = await GetServerConfig(thread.guildId, "adminRoleId");
        if (adminRoleId) {
            row.addComponents(
                new ButtonBuilder()
                    .setCustomId(`${button.data.customId}:&${adminRoleId}`)
                    .setLabel("Administrator")
                    .setEmoji("🐦")
                    .setStyle(ButtonStyle.Secondary),
            );
        }

        row.addComponents(
            new ButtonBuilder()
                .setCustomId(`${button.data.customId}:${thread.guild.ownerId}`)
                .setLabel("Owner")
                .setEmoji("👑")
                .setStyle(ButtonStyle.Danger),
        );

        await thread.send({ embeds: [embed], components: [row] }).catch((error) =>
            console.error("Could not send the support thread message:", error),
        );
    },
};
