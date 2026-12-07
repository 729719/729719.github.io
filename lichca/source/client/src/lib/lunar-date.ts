import { toLunar } from "@nhatnguyet/am-lich";

export type VietnameseLunarDate = {
  day: number;
  month: number;
  year: number;
  leap: boolean;
};

/** Convert a civil ISO date using Vietnam's UTC+7 lunar calendar. */
export function getVietnameseLunarDate(isoDate: string): VietnameseLunarDate {
  const lunar = toLunar(isoDate, { country: "VN", lang: "vi" });
  return {
    day: lunar.day,
    month: lunar.month,
    year: lunar.year,
    leap: lunar.leap,
  };
}
