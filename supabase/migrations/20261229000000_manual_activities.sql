-- Treinos registados manualmente no site (source='manual'): o utilizador
-- autenticado pode inserir/apagar apenas as suas linhas manuais; as fuentes
-- garmin/suunto continuam só de escrita pelos scripts (service role).
drop policy if exists "insert manual activities" on public.activities;
create policy "insert manual activities" on public.activities
  for insert to authenticated with check (source = 'manual');

drop policy if exists "delete manual activities" on public.activities;
create policy "delete manual activities" on public.activities
  for delete to authenticated using (source = 'manual');

drop policy if exists "update manual activities" on public.activities;
create policy "update manual activities" on public.activities
  for update to authenticated using (source = 'manual') with check (source = 'manual');
