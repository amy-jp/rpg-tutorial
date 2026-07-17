import { createClient } from '@triggair/sdk';

export const tg = createClient({
  key: import.meta.env.VITE_TG_KEY,
});

export type RunSave = {
  x: number;
  y: number;
};
