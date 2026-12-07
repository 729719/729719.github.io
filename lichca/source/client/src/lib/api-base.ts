const configuredApiBase = (import.meta.env.VITE_API_BASE as string | undefined)?.trim() ?? "";

export const apiUrl = (path: string) => `${configuredApiBase.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
