import type { ButtonInteraction } from "discord.js";
import {
    MessageFlags,
    PermissionFlagsBits,
} from "discord.js";
import { COLORS, Fail, Ok, Warn } from "../../utils/embeds.js";
import { DiscordTime } from "../../utils/format.js";
import { RateLimit } from "../../utils/rateLimit.js";

// the same person can ping the same staff in the same channel once per this long
const COOLDOWN_MS = 10 * 60 * 1000;
const pings = RateLimit(COOLDOWN_MS);

// a role with more people than this is too many to ping
const MAX_ROLE_MEMBERS = 30;

// a discord id, so a changed custom id can't put @everyone or anything else in the ping
const ID_PATTERN = /^\d{15,25}$/;

const button: Button = {
    data: {
        customId: "ping",
    },
    async execute(interaction: ButtonInteraction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        // "&123" is a role, "123" is a user
        const userid = interaction.customId.split(":")[1] ?? "";
        const isRole = userid.startsWith("&");
        const id = isRole ? userid.slice(1) : userid;

        if (!ID_PATTERN.test(id)) {
            await interaction.editReply(Fail("This button is broken, ask an admin to post it again."));
            return;
        }

        if (isRole) {
            const role = interaction.guild?.roles.cache.get(id);
            if (!role || role.members.size > MAX_ROLE_MEMBERS) {
                await interaction.editReply(Fail("I can't ping that role, contact an administrator."));
                return;
            }
        }

        const channel = interaction.channel;
        const me = interaction.guild?.members.me;
        const sendPermission = channel?.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages;
        if (!channel?.isSendable() || channel.isDMBased() || !me || !channel.permissionsFor(me)?.has(sendPermission)) {
            await interaction.editReply(Fail("I can't send messages here."));
            return;
        }

        const key = `${channel.id}:${interaction.user.id}:${userid}`;
        const freeAt = pings.FreeAt(key);
        if (freeAt !== null) {
            await interaction.editReply(Warn(`Already pinged, you can ping again ${DiscordTime(freeAt, "R")}.`));
            return;
        }

        await channel.send({
            content: isRole ? `<@&${id}>` : `<@${id}>`,
            embeds: [{ color: COLORS.info, description: `🔔 <@${interaction.user.id}> needs help.` }],
            // only the one that was asked for, nothing else in the message can ping
            allowedMentions: isRole ? { roles: [id] } : { users: [id] },
        });
        // only after it was sent, a ping that failed shouldn't lock them out
        pings.Use(key);

        await interaction.editReply(Ok("Staff pinged."));
    },
};

export default button;
