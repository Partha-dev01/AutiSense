"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_CALM_SETTINGS,
  getCalmSettings,
  subscribeToCalmSettings,
  type CalmSettings,
} from "../lib/calmSettings";

export function useCalmSettings(): CalmSettings {
  return useSyncExternalStore(subscribeToCalmSettings, getCalmSettings, () => DEFAULT_CALM_SETTINGS);
}
