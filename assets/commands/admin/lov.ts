import type { SlashCommandSubcommandGroupBuilder } from "discord.js";
import { builder as addLovBuilder } from "./lov/add.js";
import { builder as removeLovBuilder } from "./lov/remove.js";

export const builder = (group: SlashCommandSubcommandGroupBuilder) =>
    group
        .setName("lov")
        .setDescription("The school breaks /lov counts down to")
        .addSubcommand(addLovBuilder)
        .addSubcommand(removeLovBuilder);
