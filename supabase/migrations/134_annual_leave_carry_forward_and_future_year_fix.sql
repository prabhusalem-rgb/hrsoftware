-- Migration 134: Annual Leave Year-to-Year Carry-Forward Rollover & Future-Year Fix
--
-- Policy implemented:
-- 1. 2026 is the system's baseline year (opening_leave_balance = opening balance as of Jan 1, 2026).
--    Starting from 2027 (`year >= 2027`), Annual Leave `carried_forward` rolls over from `year - 1`'s
--    full-year ending balance (uncapped positive rollover; HR manages expired days via manual `lapsed`).
-- 2. Negative balances (overdrafts) also carry forward into the next year.
-- 3. `employees.opening_leave_balance` applies for baseline years (`year < 2027`) or when no
--    `year - 1` balance record exists.
-- 4. Progressive accrual returns 0 earned days for future years (`year > CURRENT_YEAR`), while
--    prior year's full-year ending balance carries forward into `carried_forward`.
-- 5. `sync_leave_balance_used` computes proper `entitled` and `carried_forward` on INSERT (fixing
--    the bug where approving a future-year leave inserted a 0-entitlement row) and cascades
--    `carried_forward` updates to any existing subsequent-year (`>= 2027`) Annual Leave balance rows.

-- 1. Helper: Full-year Annual Leave entitlement (through Dec 31 of `p_year`)
CREATE OR REPLACE FUNCTION public.calculate_employee_full_year_entitlement(
  p_employee_id UUID,
  p_year INTEGER
) RETURNS NUMERIC(5,1)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_join_date DATE;
  v_year_start DATE;
  v_cutoff DATE;
  v_prev_year_end DATE;
  v_total_months_service INTEGER;
  v_total_months_at_prev_year_end INTEGER;
  v_effective_start DATE;
  v_months_in_year INTEGER;
  v_entitlement NUMERIC(5,1);
BEGIN
  SELECT join_date INTO v_join_date
  FROM public.employees
  WHERE id = p_employee_id;

  IF v_join_date IS NULL THEN
    RETURN 0.0;
  END IF;

  v_year_start := MAKE_DATE(p_year, 1, 1);
  v_cutoff := MAKE_DATE(p_year, 12, 31);

  IF v_join_date > v_cutoff THEN
    RETURN 0.0;
  END IF;

  v_total_months_service :=
    (DATE_PART('year', v_cutoff)::INT * 12 + DATE_PART('month', v_cutoff)::INT) -
    (DATE_PART('year', v_join_date)::INT * 12 + DATE_PART('month', v_join_date)::INT) + 1;

  IF v_total_months_service < 6 THEN
    RETURN 0.0;
  END IF;

  v_prev_year_end := MAKE_DATE(p_year - 1, 12, 31);
  v_total_months_at_prev_year_end :=
    (DATE_PART('year', v_prev_year_end)::INT * 12 + DATE_PART('month', v_prev_year_end)::INT) -
    (DATE_PART('year', v_join_date)::INT * 12 + DATE_PART('month', v_join_date)::INT) + 1;

  IF v_total_months_at_prev_year_end < 6 AND v_join_date < v_year_start THEN
    v_effective_start := v_join_date;
  ELSE
    v_effective_start := GREATEST(v_join_date, v_year_start);
  END IF;

  IF v_effective_start > v_cutoff THEN
    RETURN 0.0;
  END IF;

  v_months_in_year :=
    (DATE_PART('year', v_cutoff)::INT * 12 + DATE_PART('month', v_cutoff)::INT) -
    (DATE_PART('year', v_effective_start)::INT * 12 + DATE_PART('month', v_effective_start)::INT) + 1;

  IF v_months_in_year < 0 THEN
    RETURN 0.0;
  END IF;

  v_entitlement := ROUND(v_months_in_year * 2.5, 1);
  RETURN LEAST(v_entitlement, 30.0);
END;
$$;

-- 2. Update progressive entitlement calculation (future years return 0; past years full year)
CREATE OR REPLACE FUNCTION public.calculate_employee_entitlement(
  p_employee_id UUID,
  p_year INTEGER DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER
) RETURNS NUMERIC(5,1)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_join_date DATE;
  v_year_start DATE;
  v_cutoff DATE;
  v_prev_year_end DATE;
  v_total_months_service INTEGER;
  v_total_months_at_prev_year_end INTEGER;
  v_effective_start DATE;
  v_months_in_year INTEGER;
  v_entitlement NUMERIC(5,1);
  v_current_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER;
BEGIN
  -- Future years have 0 completed months under progressive accrual
  IF p_year > v_current_year THEN
    RETURN 0.0;
  END IF;

  -- Past years use full-year entitlement
  IF p_year < v_current_year THEN
    RETURN public.calculate_employee_full_year_entitlement(p_employee_id, p_year);
  END IF;

  SELECT join_date INTO v_join_date
  FROM public.employees
  WHERE id = p_employee_id;

  IF v_join_date IS NULL THEN
    RETURN 0.0;
  END IF;

  v_year_start := MAKE_DATE(p_year, 1, 1);
  v_cutoff := (DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '1 day')::DATE;

  IF v_join_date > v_cutoff THEN
    RETURN 0.0;
  END IF;

  v_total_months_service :=
    (DATE_PART('year', v_cutoff)::INT * 12 + DATE_PART('month', v_cutoff)::INT) -
    (DATE_PART('year', v_join_date)::INT * 12 + DATE_PART('month', v_join_date)::INT) + 1;

  IF v_total_months_service < 6 THEN
    RETURN 0.0;
  END IF;

  v_prev_year_end := MAKE_DATE(p_year - 1, 12, 31);
  v_total_months_at_prev_year_end :=
    (DATE_PART('year', v_prev_year_end)::INT * 12 + DATE_PART('month', v_prev_year_end)::INT) -
    (DATE_PART('year', v_join_date)::INT * 12 + DATE_PART('month', v_join_date)::INT) + 1;

  IF v_total_months_at_prev_year_end < 6 AND v_join_date < v_year_start THEN
    v_effective_start := v_join_date;
  ELSE
    v_effective_start := GREATEST(v_join_date, v_year_start);
  END IF;

  IF v_effective_start > v_cutoff THEN
    RETURN 0.0;
  END IF;

  v_months_in_year :=
    (DATE_PART('year', v_cutoff)::INT * 12 + DATE_PART('month', v_cutoff)::INT) -
    (DATE_PART('year', v_effective_start)::INT * 12 + DATE_PART('month', v_effective_start)::INT) + 1;

  IF v_months_in_year < 0 THEN
    RETURN 0.0;
  END IF;

  v_entitlement := ROUND(v_months_in_year * 2.5, 1);
  RETURN LEAST(v_entitlement, 30.0);
END;
$$;

-- 3. Helper: Annual leave carry-forward from year - 1 (uncapped, including negatives)
--    Applies for year >= 2027 (2026 is the baseline year); falls back to opening_leave_balance
--    for year < 2027 or when no year - 1 record exists.
CREATE OR REPLACE FUNCTION public.calculate_annual_carry_forward(
  p_employee_id UUID,
  p_leave_type_id UUID,
  p_year INTEGER
) RETURNS NUMERIC(5,1)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_is_annual_leave BOOLEAN := FALSE;
  v_prev RECORD;
  v_join_date DATE;
  v_opening_balance NUMERIC(5,1);
  v_prev_entitled NUMERIC(5,1);
BEGIN
  SELECT (LOWER(name) LIKE '%annual%') INTO v_is_annual_leave
  FROM public.leave_types
  WHERE id = p_leave_type_id;

  IF NOT COALESCE(v_is_annual_leave, FALSE) THEN
    RETURN 0.0;
  END IF;

  SELECT join_date, COALESCE(opening_leave_balance, 0)
  INTO v_join_date, v_opening_balance
  FROM public.employees
  WHERE id = p_employee_id;

  -- Baseline year 2026 and earlier always use employees.opening_leave_balance
  IF p_year < 2027 THEN
    RETURN ROUND(COALESCE(v_opening_balance, 0), 1);
  END IF;

  SELECT entitled, carried_forward, used, lapsed
  INTO v_prev
  FROM public.leave_balances
  WHERE employee_id = p_employee_id
    AND leave_type_id = p_leave_type_id
    AND year = p_year - 1;

  IF FOUND THEN
    IF v_join_date IS NOT NULL THEN
      v_prev_entitled := public.calculate_employee_full_year_entitlement(p_employee_id, p_year - 1);
    ELSE
      v_prev_entitled := COALESCE(v_prev.entitled, 0);
    END IF;

    RETURN ROUND(
      v_prev_entitled +
      COALESCE(v_prev.carried_forward, 0) -
      COALESCE(v_prev.used, 0) -
      COALESCE(v_prev.lapsed, 0),
      1
    );
  END IF;

  RETURN ROUND(COALESCE(v_opening_balance, 0), 1);
END;
$$;

-- 4. Update sync_leave_balance_used to populate real entitled & carried_forward on INSERT
--    and cascade carried_forward to any existing subsequent-year (>= 2027) Annual Leave balance rows.
CREATE OR REPLACE FUNCTION public.sync_leave_balance_used(
  p_employee_id UUID,
  p_leave_type_id UUID,
  p_year INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_leave_days NUMERIC(5,1) := 0;
  v_encash_days NUMERIC(5,1) := 0;
  v_is_annual_leave BOOLEAN := FALSE;
  v_max_days NUMERIC(5,1) := 0;
  v_entitled NUMERIC(5,1) := 0;
  v_carried_forward NUMERIC(5,1) := 0;
  v_company_id UUID;
  v_next_row RECORD;
BEGIN
  SELECT company_id INTO v_company_id FROM public.employees WHERE id = p_employee_id;
  IF v_company_id IS NULL THEN
    RETURN;
  END IF;

  SELECT (LOWER(name) LIKE '%annual%'), COALESCE(max_days, 0)
  INTO v_is_annual_leave, v_max_days
  FROM public.leave_types
  WHERE id = p_leave_type_id;

  -- 1. Sum of approved leave days of this type in this year (based on start_date)
  SELECT COALESCE(SUM(days), 0) INTO v_leave_days
  FROM public.leaves
  WHERE employee_id = p_employee_id
    AND leave_type_id = p_leave_type_id
    AND status = 'approved'
    AND EXTRACT(YEAR FROM start_date)::integer = p_year;

  -- 2. If it is Annual Leave, add encashment days from completed payroll items
  IF COALESCE(v_is_annual_leave, FALSE) THEN
    SELECT COALESCE(SUM(
      ROUND(pi.leave_encashment / (NULLIF(e.basic_salary, 0) / 30.0))
    ), 0) INTO v_encash_days
    FROM public.payroll_items pi
    JOIN public.employees e ON e.id = pi.employee_id
    WHERE pi.employee_id = p_employee_id
      AND pi.type IN ('leave_encashment', 'final_settlement')
      AND pi.leave_encashment > 0
      AND EXTRACT(YEAR FROM pi.settlement_date)::integer = p_year;

    v_entitled := public.calculate_employee_entitlement(p_employee_id, p_year);
    v_carried_forward := public.calculate_annual_carry_forward(p_employee_id, p_leave_type_id, p_year);
  ELSE
    v_entitled := v_max_days;
    v_carried_forward := 0;
  END IF;

  -- 3. Upsert into leave_balances (new rows get real entitled & carried_forward instead of 0)
  INSERT INTO public.leave_balances (
    employee_id,
    leave_type_id,
    year,
    entitled,
    used,
    carried_forward,
    company_id,
    lapsed,
    lapsed_reason
  )
  VALUES (
    p_employee_id,
    p_leave_type_id,
    p_year,
    v_entitled,
    v_leave_days + v_encash_days,
    v_carried_forward,
    v_company_id,
    0,
    NULL
  )
  ON CONFLICT (employee_id, leave_type_id, year)
  DO UPDATE SET used = v_leave_days + v_encash_days;

  -- 4. Cascade carried_forward to any existing subsequent-year (>= 2027) Annual Leave rows
  IF COALESCE(v_is_annual_leave, FALSE) THEN
    FOR v_next_row IN
      SELECT id, year
      FROM public.leave_balances
      WHERE employee_id = p_employee_id
        AND leave_type_id = p_leave_type_id
        AND year > p_year
        AND year >= 2027
      ORDER BY year ASC
    LOOP
      UPDATE public.leave_balances
      SET carried_forward = public.calculate_annual_carry_forward(p_employee_id, p_leave_type_id, v_next_row.year)
      WHERE id = v_next_row.id;
    END LOOP;
  END IF;
END;
$$;

-- 5. Update employee trigger so opening_leave_balance applies ONLY for baseline years or when no prior-year balance exists
CREATE OR REPLACE FUNCTION public.sync_employee_leave_balances()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_current_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER;
  leave_type_rec RECORD;
  v_next_row RECORD;
  v_entitled NUMERIC(5,1);
  v_carried_forward NUMERIC(5,1);
BEGIN
  FOR leave_type_rec IN
    SELECT id, name, max_days
    FROM public.leave_types
    WHERE company_id = NEW.company_id
  LOOP
    IF LOWER(leave_type_rec.name) LIKE '%annual%' THEN
      v_entitled := public.calculate_employee_entitlement(NEW.id, v_current_year);
      v_carried_forward := public.calculate_annual_carry_forward(NEW.id, leave_type_rec.id, v_current_year);
    ELSE
      v_entitled := COALESCE(leave_type_rec.max_days, 0);
      v_carried_forward := 0;
    END IF;

    INSERT INTO public.leave_balances (employee_id, leave_type_id, year, entitled, used, carried_forward, company_id)
    VALUES (NEW.id, leave_type_rec.id, v_current_year, v_entitled, 0, v_carried_forward, NEW.company_id)
    ON CONFLICT (employee_id, leave_type_id, year)
    DO UPDATE SET
      entitled = EXCLUDED.entitled,
      carried_forward = EXCLUDED.carried_forward;

    IF LOWER(leave_type_rec.name) LIKE '%annual%' THEN
      FOR v_next_row IN
        SELECT id, year
        FROM public.leave_balances
        WHERE employee_id = NEW.id
          AND leave_type_id = leave_type_rec.id
          AND year > v_current_year
          AND year >= 2027
        ORDER BY year ASC
      LOOP
        UPDATE public.leave_balances
        SET carried_forward = public.calculate_annual_carry_forward(NEW.id, leave_type_rec.id, v_next_row.year)
        WHERE id = v_next_row.id;
      END LOOP;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

-- 6. Backfill existing rollover-year (>= 2027) Annual Leave rows:
--    a) Fix entitled for future years (e.g. 2027 becomes 0 while still in 2026)
--    b) In ascending year order, roll over carried_forward from year - 1's full-year ending balance
--    Note: 2026 (baseline year) and earlier rows are intentionally NOT modified.
DO $$
DECLARE
  v_current_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER;
  r RECORD;
BEGIN
  -- a) Recalculate entitled for future Annual Leave rows (year > current_year)
  UPDATE public.leave_balances lb
  SET entitled = public.calculate_employee_entitlement(lb.employee_id, lb.year)
  FROM public.leave_types lt
  WHERE lt.id = lb.leave_type_id
    AND LOWER(lt.name) LIKE '%annual%'
    AND lb.year > v_current_year;

  -- b) Recalculate carried_forward for rollover years (>= 2027) in ascending year order
  FOR r IN
    SELECT lb.id, lb.employee_id, lb.leave_type_id, lb.year
    FROM public.leave_balances lb
    JOIN public.leave_types lt ON lt.id = lb.leave_type_id
    WHERE LOWER(lt.name) LIKE '%annual%'
      AND lb.year >= 2027
      AND EXISTS (
        SELECT 1
        FROM public.leave_balances prev
        WHERE prev.employee_id = lb.employee_id
          AND prev.leave_type_id = lb.leave_type_id
          AND prev.year = lb.year - 1
      )
    ORDER BY lb.year ASC
  LOOP
    UPDATE public.leave_balances
    SET carried_forward = public.calculate_annual_carry_forward(r.employee_id, r.leave_type_id, r.year)
    WHERE id = r.id;
  END LOOP;
END $$;

-- 7. Log the migration
INSERT INTO public.migration_log (migration_name, applied_at)
VALUES ('134_annual_leave_carry_forward_and_future_year_fix', NOW())
ON CONFLICT (migration_name) DO NOTHING;
