CREATE TABLE IF NOT EXISTS public.market_paper_runs (id uuid PRIMARY KEY,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  symbol text NOT NULL CHECK (symbol ~ '^[A-Z0-9&._ -]{1,32}$'),
  source text NOT NULL CHECK (source IN ('kotak_neo','yahoo','cache','mixed')),
  plan jsonb NOT NULL CHECK (jsonb_typeof(plan) = 'object'),
  results jsonb NOT NULL CHECK (jsonb_typeof(results) = 'array' AND jsonb_array_length(results) BETWEEN 1 AND 20),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.market_paper_runs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.market_paper_runs TO authenticated;
GRANT ALL ON public.market_paper_runs TO service_role;
DROP POLICY IF EXISTS market_paper_runs_read ON public.market_paper_runs;
CREATE POLICY market_paper_runs_read ON public.market_paper_runs FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS market_paper_runs_append ON public.market_paper_runs;
CREATE POLICY market_paper_runs_append ON public.market_paper_runs FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
