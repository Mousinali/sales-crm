-- Menus a Super Admin switched off for this user (keys from src/lib/auth/menus.ts).
-- Empty = the user sees every menu their role allows.
ALTER TABLE users ADD COLUMN IF NOT EXISTS hidden_menus TEXT[] NOT NULL DEFAULT '{}';
