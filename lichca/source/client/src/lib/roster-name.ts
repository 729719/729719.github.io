const trailingShiftCode = /\s+(?:0600_9|0830_9|1400_9|2200_9)$/;

export const displayName = (name: string): string => name.replace(trailingShiftCode, "").trim();

export const avatarInitial = (name: string): string => {
  const words = displayName(name).split(/\s+/).filter(Boolean);
  return words.at(-1)?.charAt(0).toUpperCase() ?? "";
};
