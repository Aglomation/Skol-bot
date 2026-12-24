import { SafeError } from "../utils/errorText.js";
import { Download } from "../utils/http.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { CITIES } from "./verify/options.js";

const UNIT_CODES: Record<string, number> = {
	bor: 86888278,
	got: 53231578,
	hal: 47264019,
	hel: 68240485,
	jon: 18594470,
	kun: 64569393, // Drottning Blankas Gymnasieskola 🤢
	lin: 86787111,
	lun: 51449748,
	mal: 97931189,
	nyk: 44285075,
	sthn: 18106851,
	sths: 46256929,
	tro: 21400668,
	vax: 17083056,
	ore: 94207720,
};

// by the name of the city, id is its role
export type Schools = Record<string, { id: string; studentCount: number }>;

const store = CreateJsonStore<Schools>("./cache/schools.json", () => ({}));

export const GetSchools = (): Promise<Schools> => store.Get();

type Statistics = { body?: { totalNumberOfPupils?: { valueType: string; value: string }[] } };

async function FetchStudentCount(unitCode: number): Promise<number | null> {
	try {
		const { data } = await Download<Statistics>(`https://api.skolverket.se/planned-educations/v4/school-units/${unitCode}/statistics/gy`);
		const students = data?.body?.totalNumberOfPupils?.[0];
		if (!students) return null;
		return students.valueType === "EXISTS" ? Number(students.value.replace(/\D/g, "")) : 0;
	} catch (error) {
		console.error(`Could not get the number of students of ${unitCode}:`, SafeError(error));
		return null;
	}
}

export async function RefreshSchools(): Promise<void> {
	const old = await store.Get();
	const schools: Schools = {};

	for (const { key, label, roleId } of CITIES) {
		if (!UNIT_CODES[key] || !roleId) continue;
		schools[label] = { id: roleId, studentCount: (await FetchStudentCount(UNIT_CODES[key])) ?? old[label]?.studentCount ?? 0 };
	}

	await store.Save(schools);
}
