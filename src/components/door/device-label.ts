"use client";

import { useLocalStorage } from "~/hooks/use-local-storage";

/**
 * Which door this phone is, as every scan from it is tagged. Named on the
 * event picker and kept on the phone, like the app's `useDeviceLabel`.
 */
export function useDeviceLabel() {
  return useLocalStorage("atmos.door.deviceLabel");
}
