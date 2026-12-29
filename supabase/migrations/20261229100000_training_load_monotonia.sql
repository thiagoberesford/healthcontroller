-- Monotonia e strain (Foster) por dia, calculados no training_load_sync
-- a partir do TSS diário: monotonia = média(7d)/desvio(7d);
-- strain = carga semanal (soma 7d) x monotonia.
alter table public.training_load
  add column if not exists monotonia real,
  add column if not exists strain real;
