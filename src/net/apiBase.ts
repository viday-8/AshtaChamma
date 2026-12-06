/** Where the room server runs. Dev defaults to the local Worker; production can set VITE_API_URL. */
export const API_BASE: string =
  (import.meta.env.VITE_API_URL as string | undefined) ?? (import.meta.env.DEV ? 'http://localhost:8787' : '');
