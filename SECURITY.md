# Política de Segurança

## Reportar uma vulnerabilidade

Se encontrares uma falha de segurança neste projeto, **não abras issue pública**.
Reporta em privado para o dono do repositório através de:

- https://github.com/thiagoberesford/healthcontroller/issues (se o teu finding não for sensível), ou
- contacto direto com o owner da conta (ver perfil do repositório).

Inclui: passos para reproduzir, impacto, e (se possível) uma prova de conceito.
Resposta inicial em 72h; correções conforme a severidade.

## Âmbito

Dentro do âmbito: a app em https://thiagoberesford.github.io/healthcontroller/, as
Edge Functions do projeto Supabase associado, e o backend local (FastAPI) quando
corrido no Mac do dono.

Fora do âmbito: ataques que exigem acesso físico ao Mac, DoS de recursos da
Supabase/GitHub, e problemas nos serviços de terceiros (Garmin, Suunto, Treinus,
Mistral, wger, Open Food Facts).

## O que já está implementado

- RLS no Supabase limitado ao dono (`allowed_users` + `is_allowed()`), sign-ups
  desativados, `verify_jwt` nas Edge Functions, buckets de storage privados com
  signed URLs.
- Edge Functions com verificação de JWT, rate limit, validação de input e caps.
- Backend local com bearer token obrigatório, CORS restrito, apenas loopback.
- CSP no frontend, sem segredos no repositório, `npm ci` no deploy e auditorias
  agendadas (`.github/workflows/security-audit.yml`).

## Boas práticas para quem corre o projeto

- Segredos só em `.env` local (gitignored) — nunca em commits.
- Tokens de acesso da Supabase com validade curta e âmbitos mínimos.
- Rota as passwords (Treinus/Suunto/Garmin) se suspeitares de fuga.
