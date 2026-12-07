const trailingShiftCode = /\s+(?:0600_9|0830_9|1400_9|2200_9)$/;

export const displayName = (name: string): string => name.replace(trailingShiftCode, "").trim();
