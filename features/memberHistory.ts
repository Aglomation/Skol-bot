import type { Guild } from "discord.js";
import { GetServerConfig } from "../utils/configManager.js";
import { DAY_MS } from "../utils/duration.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { LoadAllMembers } from "../utils/memberUtils.js";
import { SwedenDate } from "../utils/swedenTime.js";
import { CITIES } from "./verify/options.js";

type Snapshot = {
	total: number;
	cities: Record<string, number>;
};

type History = Record<string, Record<string, Snapshot>>;

const FILE = "./cache/member-history.json";
const SPARKS = "▁▂▃▄▅▆▇█";
const MAX_POINTS = 14;

const store = CreateJsonStore<History>(FILE, () => ({}));

export async function RecordSnapshot(guild: Guild): Promise<void> {
	const verified = guild.roles.cache.get((await GetServerConfig(guild.id, "verifiedRoleId")) ?? "");
	if (!verified) return;

	await LoadAllMembers(guild);
	const { members } = verified;
	const cities: Record<string, number> = {};
	for (const { label, roleId } of CITIES) cities[label] = members.filter((member) => member.roles.cache.has(roleId as string)).size;

	const all = await store.Get();
	all[guild.id] ??= {};
	all[guild.id][SwedenDate(Date.now())] = { total: members.size, cities };
	await store.Save();
}

export async function GetSnapshots(guildId: string, days: number): Promise<[string, Snapshot][]> {
	const since = SwedenDate(Date.now() - (days - 1) * DAY_MS);
	return Object.entries((await store.Get())[guildId] ?? {}).filter(([day]) => day >= since);
}

function Sparkline(values: number[]): string {
	const step = Math.ceil(values.length / MAX_POINTS);
	const points = values.filter((_, index) => (values.length - 1 - index) % step === 0);

	const min = Math.min(...points);
	const max = Math.max(...points);
	if (max === min) return SPARKS[3].repeat(points.length);

	return points.map((value) => SPARKS[Math.round(((value - min) / (max - min)) * (SPARKS.length - 1))]).join("");
}

const Signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);

export function FormatGrowth(snapshots: [string, Snapshot][]): string[] {
	const rows = [
		{ name: "Total", values: snapshots.map(([, snapshot]) => snapshot.total) },
		...CITIES.map((city) => ({ name: city.label, values: snapshots.map(([, snapshot]) => snapshot.cities[city.label] ?? 0) })),
	];

	const width = Math.max(...rows.map((row) => row.name.length));
	const change = (values: number[]) => values[values.length - 1] - values[0];
	const [total, ...cities] = rows;

	return [total, ...cities.sort((a, b) => change(b.values) - change(a.values) || b.values[b.values.length - 1] - a.values[a.values.length - 1])].map(
		(row) => `${row.name.padEnd(width)}  ${Sparkline(row.values)}  ${Signed(change(row.values)).padStart(4)}  (${row.values[0]}→${row.values[row.values.length - 1]})`,
	);
}
