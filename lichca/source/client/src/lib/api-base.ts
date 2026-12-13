const configuredApiBase = (import.meta.env.VITE_API_BASE as string | undefined)?.trim() || "https://lichca-api.phaivan6593.workers.dev";

export const apiUrl = (path: string) => `${configuredApiBase.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
