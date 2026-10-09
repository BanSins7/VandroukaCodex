-- BELTRIP: budgets are user-controlled.
-- Remove historical generated estimate expenses and rebuild category spent totals
-- strictly from the remaining expenses users actually kept/added.

BEGIN;

WITH generated_expenses AS (
  SELECT id
  FROM public.budget_expenses
  WHERE
    (estimated = TRUE AND source_kind IN ('lodging', 'food', 'transport', 'reserve'))
    OR source IN ('configured-fallback', 'estimated', 'provider-estimate', 'stale-provider-estimate')
    OR title ~* '^Accommodation estimate:'
    OR title ~* '^Meals estimate:'
    OR title = 'Estimated route transport'
    OR title ~* '^Miscellaneous reserve(?: \(10%\))?$'
)
DELETE FROM public.budget_expenses e
USING generated_expenses g
WHERE e.id = g.id;

UPDATE public.budget_categories bc
SET spent_amount = COALESCE((
  SELECT SUM(be.amount)
  FROM public.budget_expenses be
  WHERE be.trip_id = bc.trip_id
    AND be.category_id = bc.id
), 0);

COMMIT;
