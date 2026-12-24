import type { Channel } from "discord.js";
import { Events } from "discord.js";
import { ForgetLock } from "../features/channelLock.js";
import { RemoveSticky } from "../features/sticky.js";
import { SafeError } from "../utils/errorText.js";

export default {
    name: Events.ChannelDelete,
    once: false,
    async execute(channel: Channel) {
        await RemoveSticky(channel.client, channel.id).catch((error) => console.error("Could not remove the sticky of a deleted channel:", SafeError(error)));
        await ForgetLock(channel.id);
    },
};
