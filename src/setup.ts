import { LocalStorage, open } from "@raycast/api";

export const DIDA_SETTINGS_URL = "https://dida365.com/webapp#q/all/tasks?modalType=settings";
export const SETUP_OPENED_KEY = "dida365-settings-opened";

export class MissingApiTokenError extends Error {
  constructor() {
    super("请在扩展设置中填写滴答清单 API 口令。");
    this.name = "MissingApiTokenError";
  }
}

export async function openDidaSettingsOnce() {
  const opened = await LocalStorage.getItem<string>(SETUP_OPENED_KEY);

  if (opened) {
    return;
  }

  await LocalStorage.setItem(SETUP_OPENED_KEY, "true");
  await open(DIDA_SETTINGS_URL);
}

export function isMissingApiToken(error: unknown): boolean {
  return error instanceof MissingApiTokenError;
}
