-- Migration 133: Create supplier_agencies table for Supply Labour Module
-- Supports registering and managing manpower vendor/supplier agencies per company

CREATE TABLE IF NOT EXISTS public.supplier_agencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cr_number TEXT DEFAULT '',
  contact_person TEXT DEFAULT '',
  contact_phone TEXT DEFAULT '',
  contact_email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Unique index per tenant on normalized agency name
CREATE INDEX IF NOT EXISTS idx_supplier_agencies_company_id ON public.supplier_agencies(company_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_supplier_agencies_company_name ON public.supplier_agencies(company_id, LOWER(TRIM(name)));

-- Row Level Security
ALTER TABLE public.supplier_agencies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable all for authenticated users on supplier_agencies" ON public.supplier_agencies;
CREATE POLICY "Enable all for authenticated users on supplier_agencies" 
  ON public.supplier_agencies FOR ALL 
  TO authenticated 
  USING (true) 
  WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all for service_role on supplier_agencies" ON public.supplier_agencies;
CREATE POLICY "Enable all for service_role on supplier_agencies" 
  ON public.supplier_agencies FOR ALL 
  TO service_role 
  USING (true) 
  WITH CHECK (true);

-- Automatically register any existing supplier names from employees
INSERT INTO public.supplier_agencies (company_id, name)
SELECT DISTINCT company_id, TRIM(supplier_name)
FROM public.employees
WHERE category = 'SUPPLY_LABOUR'
  AND supplier_name IS NOT NULL
  AND TRIM(supplier_name) <> ''
ON CONFLICT (company_id, LOWER(TRIM(name))) DO NOTHING;
