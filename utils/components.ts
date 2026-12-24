import type { ButtonBuilder, MessageActionRowComponentBuilder } from "discord.js";
import { ActionRowBuilder } from "discord.js";
import { Chunk } from "./arrays.js";

const BUTTONS_PER_ROW = 5;

export const Row = <T extends MessageActionRowComponentBuilder>(...components: T[]): ActionRowBuilder<T> => new ActionRowBuilder<T>().addComponents(components);

export const ButtonRows = (buttons: ButtonBuilder[]): ActionRowBuilder<ButtonBuilder>[] => Chunk(buttons, BUTTONS_PER_ROW).map((row) => Row(...row));
