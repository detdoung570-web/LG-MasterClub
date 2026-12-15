-- Optional equivalent USD option price on rewards.
-- Null or <= 0 values are hidden in the UI.
ALTER TABLE public.rewards
  ADD COLUMN IF NOT EXISTS option_price NUMERIC(10, 2);
