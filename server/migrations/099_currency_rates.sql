-- One shared set of exchange rates for the API and the browser (units per 1 EUR).
CREATE TABLE IF NOT EXISTS currency_rates (
  currency TEXT PRIMARY KEY,
  rate NUMERIC(20, 8) NOT NULL CHECK (rate > 0),
  rate_date DATE NOT NULL,
  source TEXT NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
