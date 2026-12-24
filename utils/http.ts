import type { AxiosRequestConfig, AxiosResponse } from "axios";
import axios from "axios";

export const USER_AGENT = "Lesbiska_Bog_Botten/6.7";

const TIMEOUT_MS = 15 * 1000;

export const Download = <T>(url: string, options: AxiosRequestConfig = {}): Promise<AxiosResponse<T>> =>
	axios.get<T>(url, { timeout: TIMEOUT_MS, ...options, headers: { "User-Agent": USER_AGENT, ...options.headers } });
