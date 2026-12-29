-- Migration 135: Auto-complete fully paid loans in update_loan_balance_from_schedule
--
-- Root cause:
--   `update_loan_balance_from_schedule()` recalculated `loans.balance_remaining` when
--   `loan_schedule` rows were marked paid, but never transitioned `loans.status` from
--   `'active'` to `'completed'` once balance reached 0 and all installments were paid.
--
-- Fix:
--   1. Update `update_loan_balance_from_schedule()` to:
--      - Automatically mark active loans as `'completed'` when `balance_remaining <= 0`
--        and all scheduled installments are `'paid'` (`total_count > 0 AND unpaid_count = 0`).
--      - Automatically reopen `'completed'` loans back to `'active'` if a paid installment
--        is explicitly reversed (`OLD.status = 'paid' AND NEW.status <> 'paid'` or deleted)
--        and remaining balance becomes `> 0` (while keeping settlement-closed `'completed'`
--        and `'pre_closed'`/`'cancelled'` loans intact).
--      - Pin `SET search_path = public` for security best practices.
--   2. Backfill existing `'active'` loans that already have `balance_remaining <= 0`
--      and all scheduled installments `'paid'` to `status = 'completed'`.

CREATE OR REPLACE FUNCTION public.update_loan_balance_from_schedule()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_loan_id UUID;
  v_total_paid NUMERIC;
  v_principal NUMERIC;
  v_interest NUMERIC;
  v_loan_status TEXT;
  v_new_balance NUMERIC;
  v_unpaid_count INTEGER;
  v_total_count INTEGER;
  v_is_payment_reversal BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_loan_id := OLD.loan_id;
    v_is_payment_reversal := (OLD.status = 'paid');
  ELSE
    v_loan_id := NEW.loan_id;
    v_is_payment_reversal := (TG_OP = 'UPDATE' AND OLD.status = 'paid' AND NEW.status <> 'paid');
  END IF;

  SELECT principal_amount, COALESCE(total_interest, 0), status
  INTO v_principal, v_interest, v_loan_status
  FROM public.loans
  WHERE id = v_loan_id;

  IF NOT FOUND THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  -- Manually pre-closed or cancelled loans stay at 0 balance and keep their status
  IF v_loan_status IN ('pre_closed', 'cancelled') THEN
    UPDATE public.loans
    SET balance_remaining = 0,
        updated_at = NOW()
    WHERE id = v_loan_id;
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  -- Recalculate paid total and installment counts from schedule
  SELECT
    COALESCE(SUM(CASE WHEN status = 'paid' THEN COALESCE(paid_amount, total_due) ELSE 0 END), 0),
    COUNT(*),
    COUNT(*) FILTER (WHERE status <> 'paid')
  INTO v_total_paid, v_total_count, v_unpaid_count
  FROM public.loan_schedule
  WHERE loan_id = v_loan_id;

  v_new_balance := GREATEST(0, (v_principal + v_interest) - v_total_paid);

  IF v_loan_status = 'completed' THEN
    -- Keep settlement-closed completed loans at 0 unless a paid installment was explicitly reversed
    IF v_is_payment_reversal AND v_new_balance > 0 THEN
      UPDATE public.loans
      SET status = 'active',
          balance_remaining = v_new_balance,
          updated_at = NOW()
      WHERE id = v_loan_id;
    ELSE
      UPDATE public.loans
      SET balance_remaining = 0,
          updated_at = NOW()
      WHERE id = v_loan_id;
    END IF;
  ELSE
    -- Auto-complete loan once remaining balance hits 0 and all scheduled installments are paid
    IF v_new_balance <= 0 AND v_total_count > 0 AND v_unpaid_count = 0 THEN
      UPDATE public.loans
      SET balance_remaining = 0,
          status = 'completed',
          updated_at = NOW()
      WHERE id = v_loan_id;
    ELSE
      UPDATE public.loans
      SET balance_remaining = v_new_balance,
          updated_at = NOW()
      WHERE id = v_loan_id;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;

-- Backfill: mark existing fully-paid active loans as 'completed'
UPDATE public.loans l
SET status = 'completed',
    balance_remaining = 0,
    updated_at = NOW()
WHERE l.status = 'active'
  AND l.balance_remaining <= 0
  AND EXISTS (
    SELECT 1
    FROM public.loan_schedule ls
    WHERE ls.loan_id = l.id
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.loan_schedule ls
    WHERE ls.loan_id = l.id
      AND ls.status <> 'paid'
  );

-- Log migration
INSERT INTO public.migration_log (migration_name, applied_at)
VALUES ('135_auto_complete_paid_loans', NOW())
ON CONFLICT (migration_name) DO NOTHING;
