import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";

import { PRIVACY_PREFERENCE } from "../../../db/schema.js";
import { PRIVACY_LABELS } from "../../../features/privacy.js";
import { Fail, Info, Ok } from "../../../utils/embeds.js";
import { GetProfileStrict, PROFILE_FAILED, UpdateProfile } from "../../../utils/profileManager.js";

// the moderation history always stays, so a ban still counts if they come back
const privacyChoices = [PRIVACY_PREFERENCE.KEEP_ALL, PRIVACY_PREFERENCE.DELETE_OPTIONAL, PRIVACY_PREFERENCE.DELETE_ALL].map((value) => ({
    name: PRIVACY_LABELS[value],
    value,
}));

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("options")
        .setDescription("What happens to your data when you leave the server")
        .addIntegerOption((option) =>
            option
                .setName("option")
                .setDescription("What to do with your data when you leave, leave it empty to see your choice")
                .setChoices(...privacyChoices),
        );

export default async function command(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild) {
        await interaction.reply({ ...Fail("This only works in a server."), flags: MessageFlags.Ephemeral });
        return;
    }
    // the database can be slow, discord only waits 3 seconds for an answer
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const optionValue = interaction.options.getInteger("option");
    if (optionValue === null) {
        const profile = await GetProfileStrict(interaction.user.id, interaction.guild.id).catch(() => undefined);
        if (profile === undefined) {
            await interaction.editReply(Fail("Couldn't read your choice, try again in a moment."));
            return;
        }
        const current = profile?.privacyOption || PRIVACY_PREFERENCE.DELETE_OPTIONAL;
        await interaction.editReply(Info(`🔒 When you leave: **${PRIVACY_LABELS[current]}**\n-# Change it with \`/privacy options option:\``));
        return;
    }

    const saved = await UpdateProfile(interaction.user.id, interaction.guild.id, { privacyOption: optionValue });
    if (saved === PROFILE_FAILED) {
        await interaction.editReply(Fail("Couldn't save your choice, try again later."));
        return;
    }

    await interaction.editReply(Ok(`🔒 When you leave: **${PRIVACY_LABELS[optionValue]}**`));
}
