// Les réglages modifiables sans redéploiement. Liste fermée, la même qu'en base
// (contrainte app_settings_allowed).

import { plantationLimits } from "./limits";

export const switchSettings = ["donations.open", "shops.open", "comments.open", "messaging.open"] as const;
export type SwitchSetting = (typeof switchSettings)[number];

export const dailyPlantationRange = { min: 1, max: 500 } as const;

export type Settings = Record<SwitchSetting, boolean> & { "plantations.daily_limit": number };

export const defaultSettings: Settings = {
  "donations.open": true,
  "shops.open": true,
  "comments.open": true,
  "messaging.open": true,
  "plantations.daily_limit": plantationLimits.perDay,
};

export type SettingKey = keyof Settings;
export const settingKeys = Object.keys(defaultSettings) as [SettingKey, ...SettingKey[]];
