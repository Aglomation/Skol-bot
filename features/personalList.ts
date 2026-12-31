import { randomUUID } from "node:crypto";
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from "discord.js";
import { GetPage } from "../utils/arrays.js";
import type { Choice } from "../utils/choices.js";
import { FindChoices, MAX_CHOICES, ToChoice } from "../utils/choices.js";
import { LayoutMessage, PageButtons, PageFromId, Text, TextWithButton } from "../utils/components.js";
import { DAY_MS } from "../utils/duration.js";
import { DiscordTime } from "../utils/format.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import type { ClockTime } from "../utils/swedenTime.js";
import { ParseSwedenTime } from "../utils/swedenTime.js";

const MAX_PER_USER = MAX_CHOICES;
export const MAX_AHEAD_MS = 365 * DAY_MS;

export type PersonalItem = { id: string; userId: string; guildId: string; text: string; createdAt: number; dueAt: number };

export function ParseDueAt(text: string, defaultTime: ClockTime, examples: string): number | Problem {
	const now = Date.now();
	const dueAt = ParseSwedenTime(text, defaultTime, now);
	if (dueAt === null) return `I couldn't read that. Write it like ${examples}.`;
	if (dueAt <= now) return `${DiscordTime(dueAt)} has already passed, pick a later time.`;
	if (dueAt - now > MAX_AHEAD_MS) return "That's more than a year away, pick an earlier time.";
	return dueAt;
}

type ListLook<T> = { title: string; color: number; empty: string; buttonLabel: string; describe: (item: T) => string };

const ITEMS_PER_PAGE = 10;
const REMOVE = "remove";

/** The name is also the id of the buttons on the list */
export function CreatePersonalList<T extends PersonalItem>(name: string, nameOf: (item: T) => string, look: ListLook<T>) {
	const store = CreateJsonStore<Record<string, T[]>>(`./cache/${name}.json`, () => ({ [name]: [] }));

	const All = async (): Promise<T[]> => (await store.Get())[name];

	const Of = async (guildId: string, userId: string): Promise<T[]> =>
		(await All()).filter((item) => item.guildId === guildId && item.userId === userId).sort((a, b) => a.dueAt - b.dueAt);

	const Put = async (item: T): Promise<void> => {
		(await All()).push(item);
		await store.Save();
	};

	const TakeOut = async (matches: (item: T) => boolean): Promise<T[]> => {
		const data = await store.Get();
		const taken = data[name].filter(matches);
		if (taken.length === 0) return [];

		data[name] = data[name].filter((item) => !taken.includes(item));
		await store.Save();
		return taken;
	};

	const Add = async (item: Omit<T, "id" | "createdAt">, howToMakeRoom: string): Promise<T | Problem> => {
		if ((await Of(item.guildId, item.userId)).length >= MAX_PER_USER) return `You already have ${MAX_PER_USER} ${name}, ${howToMakeRoom} first.`;

		const added = { ...item, id: randomUUID().slice(0, 8), createdAt: Date.now() } as T;
		await Put(added);
		return added;
	};

	const Remove = async (guildId: string, userId: string, id: string): Promise<T | null> =>
		(await TakeOut((item) => item.id === id && item.guildId === guildId && item.userId === userId))[0] ?? null;

	const RemoveUser = async (guildId: string, userId: string): Promise<void> => {
		await TakeOut((item) => item.guildId === guildId && item.userId === userId);
	};

	const UserIds = async (guildId: string): Promise<string[]> => (await All()).filter((item) => item.guildId === guildId).map((item) => item.userId);

	const Choices = async (guildId: string, userId: string, typed: string): Promise<Choice[]> =>
		FindChoices(await Of(guildId, userId), typed, (item) => item.text, (item) => ToChoice(nameOf(item), item.id));

	const BuildList = async (guildId: string, userId: string, wantedPage = 1) => {
		const items = await Of(guildId, userId);
		const box = new ContainerBuilder().setAccentColor(look.color);
		if (items.length === 0) return LayoutMessage(box.addTextDisplayComponents(Text(look.empty)));

		const { shown, page, pageCount } = GetPage(items, wantedPage, ITEMS_PER_PAGE);
		const RemoveButton = ({ id }: T) => new ButtonBuilder().setCustomId([name, page, REMOVE, id].join(":")).setLabel(look.buttonLabel).setStyle(ButtonStyle.Secondary);
		box
			.addTextDisplayComponents(Text(`### ${look.title}`))
			.addSectionComponents(shown.map((item) => TextWithButton(look.describe(item), RemoveButton(item))))
			.addTextDisplayComponents(Text(`-# ${items.length}/${MAX_PER_USER}`));
		return LayoutMessage(box, ...(pageCount > 1 ? [PageButtons(name, page, pageCount)] : []));
	};

	const PressButton = async (interaction: GuildButtonInteraction): Promise<void> => {
		const { customId, guildId, user } = interaction;
		const [, , action, id] = customId.split(":");
		if (action === REMOVE) await Remove(guildId, user.id, id);
		await interaction.update(await BuildList(guildId, user.id, PageFromId(customId)));
	};

	return { BuildList, PressButton, All, Of, Put, TakeOut, Add, Remove, RemoveUser, UserIds, Choices, Save: store.Save };
}
