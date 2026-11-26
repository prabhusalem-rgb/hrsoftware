-- ============================================================
-- Migration 132: Update Leave Types and Limits per Revised Oman Labour Law (RD 53/2023)
-- ============================================================
-- 1. Sick Leave Tier 4 (Days 71-182): Updated to 35% of gross wage (Article 82).
-- 2. Bereavement / Compassionate Leave (Article 84):
--    - Death of Spouse or Child: 10 days (previously 3 days).
--    - Death of Parent, Sibling, or Grandparent: 3 days (previously 2 days).
--    - Death of Uncle or Aunt: 2 days (previously 1 day).
-- 3. Add new statutory leaves under RD 53/2023:
--    - Iddah Leave (Muslim Widow): 130 days, Paid.
--    - Iddah Leave (Non-Muslim Widow): 14 days, Paid.
--    - Patient Accompanying Leave: 15 days, Paid.
--    - Childcare Unpaid Leave: 365 days, Unpaid.
-- ============================================================

-- 1. Update the automatic seeding trigger function for all new companies
CREATE OR REPLACE FUNCTION seed_company_leave_types()
RETURNS TRIGGER AS $$
BEGIN
  -- Standard Omani Leave Types (Royal Decree 53/2023)
  INSERT INTO leave_types (company_id, name, is_paid, max_days, carry_forward_max, payment_tiers)
  VALUES
    (NEW.id, 'Annual Leave', TRUE, 30, 30, '[]'::jsonb),
    (NEW.id, 'Sick Leave', TRUE, 182, 0, '[{"min_day": 1, "max_day": 21, "percentage": 1.0}, {"min_day": 22, "max_day": 35, "percentage": 0.75}, {"min_day": 36, "max_day": 70, "percentage": 0.50}, {"min_day": 71, "max_day": 182, "percentage": 0.35}]'::jsonb),
    (NEW.id, 'Maternity Leave', TRUE, 98, 0, '[]'::jsonb),
    (NEW.id, 'Paternity Leave', TRUE, 7, 0, '[]'::jsonb),
    (NEW.id, 'Marriage Leave', TRUE, 3, 0, '[]'::jsonb),
    (NEW.id, 'Hajj Leave', TRUE, 15, 0, '[]'::jsonb),
    (NEW.id, 'Compassionate (Spouse/Child)', TRUE, 10, 0, '[]'::jsonb),
    (NEW.id, 'Compassionate (Sibling/Grandparent)', TRUE, 3, 0, '[]'::jsonb),
    (NEW.id, 'Compassionate (Uncle/Aunt)', TRUE, 2, 0, '[]'::jsonb),
    (NEW.id, 'Iddah Leave (Muslim Widow)', TRUE, 130, 0, '[]'::jsonb),
    (NEW.id, 'Iddah Leave (Non-Muslim Widow)', TRUE, 14, 0, '[]'::jsonb),
    (NEW.id, 'Patient Accompanying Leave', TRUE, 15, 0, '[]'::jsonb),
    (NEW.id, 'Examination Leave', TRUE, 15, 0, '[]'::jsonb),
    (NEW.id, 'Emergency Leave', TRUE, 6, 0, '[]'::jsonb),
    (NEW.id, 'Childcare Unpaid Leave', FALSE, 365, 0, '[]'::jsonb),
    (NEW.id, 'Unpaid Leave', FALSE, 90, 0, '[]'::jsonb)
  ON CONFLICT (company_id, LOWER(TRIM(name))) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 2. Update existing leave types across all existing companies to RD 53/2023 limits

-- 2a. Update Sick Leave payment tiers (tier 4 -> 35%)
UPDATE leave_types
SET payment_tiers = '[{"min_day": 1, "max_day": 21, "percentage": 1.0}, {"min_day": 22, "max_day": 35, "percentage": 0.75}, {"min_day": 36, "max_day": 70, "percentage": 0.50}, {"min_day": 71, "max_day": 182, "percentage": 0.35}]'::jsonb
WHERE LOWER(TRIM(name)) = 'sick leave';

-- 2b. Update Compassionate Leave (Spouse/Child) -> 10 days
UPDATE leave_types
SET max_days = 10
WHERE LOWER(TRIM(name)) IN (
  'compassionate (spouse/child)',
  'compassionate (spouse/child/parent)',
  'compassionate leave (spouse/child)'
) OR (LOWER(TRIM(name)) LIKE '%compassionate%' AND (LOWER(TRIM(name)) LIKE '%spouse%' OR LOWER(TRIM(name)) LIKE '%child%'));

-- 2c. Update Compassionate Leave (Parent/Sibling/Grandparent) -> 3 days
UPDATE leave_types
SET max_days = 3
WHERE LOWER(TRIM(name)) IN (
  'compassionate (sibling/grandparent)',
  'compassionate leave (sibling/grandparent)',
  'compassionate (parent/sibling/grandparent)'
) OR (LOWER(TRIM(name)) LIKE '%compassionate%' AND (LOWER(TRIM(name)) LIKE '%sibling%' OR LOWER(TRIM(name)) LIKE '%grandparent%'));

-- 2d. Update Compassionate Leave (Uncle/Aunt) -> 2 days
UPDATE leave_types
SET max_days = 2
WHERE LOWER(TRIM(name)) IN (
  'compassionate (uncle/aunt)',
  'compassionate leave (uncle/aunt)'
) OR (LOWER(TRIM(name)) LIKE '%compassionate%' AND (LOWER(TRIM(name)) LIKE '%uncle%' OR LOWER(TRIM(name)) LIKE '%aunt%'));

-- 3. Insert newly added statutory leave types for all existing companies if not present
INSERT INTO leave_types (company_id, name, is_paid, max_days, carry_forward_max, payment_tiers)
SELECT c.id, t.name, t.is_paid, t.max_days, t.carry_forward_max, t.payment_tiers::jsonb
FROM companies c
CROSS JOIN (
  VALUES
    ('Iddah Leave (Muslim Widow)', TRUE, 130, 0, '[]'),
    ('Iddah Leave (Non-Muslim Widow)', TRUE, 14, 0, '[]'),
    ('Patient Accompanying Leave', TRUE, 15, 0, '[]'),
    ('Childcare Unpaid Leave', FALSE, 365, 0, '[]')
) AS t(name, is_paid, max_days, carry_forward_max, payment_tiers)
WHERE NOT EXISTS (
  SELECT 1 FROM leave_types lt
  WHERE lt.company_id = c.id
    AND LOWER(TRIM(lt.name)) = LOWER(TRIM(t.name))
);

-- Notify schema cache reload
NOTIFY pgrst, 'reload schema';
